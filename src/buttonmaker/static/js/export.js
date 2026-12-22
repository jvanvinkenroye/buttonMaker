import { CANVAS_PX } from "./editor.js";
import { buildPdf, canvasToFlateRgb, sheetContent, sheetLayout } from "./sheet.js";

export const EXPORT_DPI = 300;
const MM_PER_INCH = 25.4;

export function exportPixelSize(size) {
  return Math.round((size.paper_mm / MM_PER_INCH) * EXPORT_DPI);
}

export async function exportPng(editor) {
  const targetPx = exportPixelSize(editor.size);
  const canvasEl = editor.render({ multiplier: targetPx / CANVAS_PX });
  const blob = await new Promise((resolve) => canvasEl.toBlob(resolve, "image/png"));
  const withDpi = await setPngDpi(blob, EXPORT_DPI);
  download(withDpi, `button-${editor.size.key}mm-${EXPORT_DPI}dpi.png`);
}

// Gleiche Aufloesung wie das PNG, damit der Bogen genauso scharf druckt.
export async function exportSheetPdf(editor) {
  const size = editor.size;
  const points = sheetLayout(size.paper_mm);
  const targetPx = exportPixelSize(size);
  const canvasEl = editor.render({ multiplier: targetPx / CANVAS_PX });
  const image = await canvasToFlateRgb(canvasEl);
  const pdf = buildPdf({
    imageWidth: image.width,
    imageHeight: image.height,
    imageData: image.data,
    content: sheetContent(points, size.paper_mm),
    title: `Buttons ${size.label} A4`,
  });
  download(pdf, `buttons-${size.key}mm-a4-${points.length}x.pdf`);
}

export function previewDataUrl(editor, outputPx = 240) {
  // Vorschau zeigt nur die sichtbare Front (Aussendurchmesser), der Rest wird umgeklappt.
  const r = editor.radiusPx("outer");
  const center = CANVAS_PX / 2;
  const canvasEl = editor.render({
    multiplier: outputPx / (2 * r),
    crop: { left: center - r, top: center - r, width: 2 * r, height: 2 * r },
  });
  return canvasEl.toDataURL("image/png");
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Browser schreiben keine Aufloesung ins PNG; ohne pHYs-Chunk nehmen Druckprogramme
// meist 72 dpi an und der Button kaeme viel zu gross aus dem Drucker.
async function setPngDpi(blob, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const ihdrEnd = 8 + 4 + 4 + 13 + 4; // Signatur + IHDR (Laenge, Typ, Daten, CRC)
  const pxPerMeter = Math.round(dpi / 0.0254);

  const chunk = new Uint8Array(4 + 4 + 9 + 4);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  view.setUint32(8, pxPerMeter);
  view.setUint32(12, pxPerMeter);
  chunk[16] = 1; // Einheit: Meter
  view.setUint32(17, crc32(chunk.subarray(4, 17)));

  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, ihdrEnd), 0);
  out.set(chunk, ihdrEnd);
  out.set(bytes.subarray(ihdrEnd), ihdrEnd + chunk.length);
  return new Blob([out], { type: "image/png" });
}

let crcTable = null;
function crc32(data) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of data) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
