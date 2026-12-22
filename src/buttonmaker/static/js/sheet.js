// A4-Bogen als PDF: mehrere Kopien des Motivs moeglichst dicht auf eine Seite setzen.
// Das PDF wird im Browser geschrieben, damit Bilder den Rechner nicht verlassen.

export const A4_MM = { width: 210, height: 297 };
// Rand, den die meisten Buero-Drucker nicht bedrucken koennen.
export const SHEET_MARGIN_MM = 5;
// Abstand zwischen den Schnittkreisen, damit Kreisschneider oder Schere Platz haben.
export const SHEET_GAP_MM = 2;

const PT_PER_MM = 72 / 25.4;
// Kontrollpunkt-Faktor fuer einen Viertelkreis als kubische Bezierkurve.
const KAPPA = 0.5522847498;

function countAlong(length, diameter, pitch, offset = 0) {
  const free = length - diameter - offset;
  return free < 0 ? 0 : Math.floor(free / pitch + 1e-9) + 1;
}

// Reihen entlang `along`, gestapelt entlang `across`. Bei `hex` werden jede zweite
// Reihe um eine halbe Teilung versetzt und die Reihen enger zusammengeschoben.
function rowLayout(along, across, diameter, pitch, hex) {
  const rowPitch = hex ? (pitch * Math.sqrt(3)) / 2 : pitch;
  const rows = countAlong(across, diameter, rowPitch);
  const points = [];
  for (let r = 0; r < rows; r++) {
    const shift = hex && r % 2 === 1 ? pitch / 2 : 0;
    const n = countAlong(along, diameter, pitch, shift);
    for (let i = 0; i < n; i++) {
      points.push({ a: diameter / 2 + shift + i * pitch, b: diameter / 2 + r * rowPitch });
    }
  }
  return points;
}

// Probiert Raster und versetzte Anordnung in beiden Richtungen und nimmt die mit den
// meisten Kreisen. Liefert Mittelpunkte in mm, Ursprung oben links auf dem Blatt.
export function sheetLayout(
  diameter,
  { page = A4_MM, margin = SHEET_MARGIN_MM, gap = SHEET_GAP_MM } = {},
) {
  const w = page.width - 2 * margin;
  const h = page.height - 2 * margin;
  const pitch = diameter + gap;

  const candidates = [];
  for (const hex of [false, true]) {
    candidates.push(rowLayout(w, h, diameter, pitch, hex).map((p) => ({ x: p.a, y: p.b })));
    candidates.push(rowLayout(h, w, diameter, pitch, hex).map((p) => ({ x: p.b, y: p.a })));
  }
  const best = candidates.reduce((a, b) => (b.length > a.length ? b : a));
  if (best.length === 0) return [];

  // Gesamtblock auf der Seite zentrieren, damit der Rand ringsum gleich ist.
  const r = diameter / 2;
  const minX = Math.min(...best.map((p) => p.x)) - r;
  const maxX = Math.max(...best.map((p) => p.x)) + r;
  const minY = Math.min(...best.map((p) => p.y)) - r;
  const maxY = Math.max(...best.map((p) => p.y)) + r;
  const dx = (page.width - (maxX - minX)) / 2 - minX;
  const dy = (page.height - (maxY - minY)) / 2 - minY;
  return best.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

// --- PDF ------------------------------------------------------------------

function circlePath(cx, cy, r) {
  const k = r * KAPPA;
  const f = (n) => n.toFixed(3);
  return [
    `${f(cx + r)} ${f(cy)} m`,
    `${f(cx + r)} ${f(cy + k)} ${f(cx + k)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} c`,
    `${f(cx - k)} ${f(cy + r)} ${f(cx - r)} ${f(cy + k)} ${f(cx - r)} ${f(cy)} c`,
    `${f(cx - r)} ${f(cy - k)} ${f(cx - k)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} c`,
    `${f(cx + k)} ${f(cy - r)} ${f(cx + r)} ${f(cy - k)} ${f(cx + r)} ${f(cy)} c`,
  ].join("\n");
}

export function sheetContent(points, diameterMm, pageHeightMm = A4_MM.height) {
  const d = diameterMm * PT_PER_MM;
  const r = d / 2;
  const ops = [];
  for (const p of points) {
    const cx = p.x * PT_PER_MM;
    const cy = (pageHeightMm - p.y) * PT_PER_MM; // PDF zaehlt y von unten
    ops.push("q", circlePath(cx, cy, r), "W n");
    ops.push(`${d.toFixed(3)} 0 0 ${d.toFixed(3)} ${(cx - r).toFixed(3)} ${(cy - r).toFixed(3)} cm`);
    ops.push("/Im1 Do", "Q");
    // Haarlinie als Schnittkante, sonst ist auf weissem Hintergrund kein Rand sichtbar.
    ops.push("q 0.6 G 0.25 w", circlePath(cx, cy, r), "S Q");
  }
  return ops.join("\n");
}

const encoder = new TextEncoder();

export function buildPdf({ imageWidth, imageHeight, imageData, content, title }) {
  const pageW = (A4_MM.width * PT_PER_MM).toFixed(2);
  const pageH = (A4_MM.height * PT_PER_MM).toFixed(2);
  const contentBytes = encoder.encode(content);
  const safeTitle = title.replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, "?");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
      "/Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>",
    {
      dict:
        `<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${imageData.length} >>`,
      stream: imageData,
    },
    { dict: `<< /Length ${contentBytes.length} >>`, stream: contentBytes },
    `<< /Title (${safeTitle}) /Producer (Button-Designer) >>`,
  ];

  const parts = [];
  let offset = 0;
  const push = (chunk) => {
    const bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk;
    parts.push(bytes);
    offset += bytes.length;
  };

  // Die Binaer-Kommentarzeile signalisiert Werkzeugen, dass die Datei 8-Bit-Daten enthaelt.
  push("%PDF-1.4\n");
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const xref = [];
  objects.forEach((obj, i) => {
    xref.push(offset);
    push(`${i + 1} 0 obj\n`);
    if (typeof obj === "string") {
      push(`${obj}\n`);
    } else {
      push(`${obj.dict}\nstream\n`);
      push(obj.stream);
      push("\nendstream\n");
    }
    push("endobj\n");
  });

  const xrefStart = offset;
  const size = objects.length + 1;
  let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (const pos of xref) table += `${String(pos).padStart(10, "0")} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${size} /Root 1 0 R /Info ${size - 1} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  return new Blob(parts, { type: "application/pdf" });
}

// Motiv auf Weiss legen (Ecken ausserhalb des Kreises), Alphakanal verwerfen und
// zlib-komprimieren, wie es FlateDecode erwartet.
export async function canvasToFlateRgb(canvasEl) {
  const w = canvasEl.width;
  const h = canvasEl.height;
  const flat = document.createElement("canvas");
  flat.width = w;
  flat.height = h;
  const ctx = flat.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(canvasEl, 0, 0);
  const rgba = ctx.getImageData(0, 0, w, h).data;

  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i];
    rgb[j + 1] = rgba[i + 1];
    rgb[j + 2] = rgba[i + 2];
  }
  const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream("deflate"));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  return { width: w, height: h, data };
}
