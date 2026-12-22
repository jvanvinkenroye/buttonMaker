// A4 sheets as PDF: one or more designs, possibly in several sizes, on as many pages
// as needed. The PDF is written in the browser so images never leave the device.

export const A4_MM = { width: 210, height: 297 };
// Margin most office printers cannot print on.
export const SHEET_MARGIN_MM = 5;
// Gap between the cut circles, leaving room for a circle cutter or scissors.
export const SHEET_GAP_MM = 2;

const PT_PER_MM = 72 / 25.4;
// Control point factor for a quarter circle as a cubic Bezier curve.
const KAPPA = 0.5522847498;

function countAlong(length, diameter, pitch, offset = 0) {
  const free = length - diameter - offset;
  return free < 0 ? 0 : Math.floor(free / pitch + 1e-9) + 1;
}

// Rows along `along`, stacked along `across`. With `hex`, every second row is shifted
// by half a pitch and the rows move closer together.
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

// Tries a grid and a staggered layout in both orientations and keeps the one with the
// most circles. Returns centres in mm, origin at the top left of the page.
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

  // Centre the whole block on the page so the margin is equal all round.
  const r = diameter / 2;
  const minX = Math.min(...best.map((p) => p.x)) - r;
  const maxX = Math.max(...best.map((p) => p.x)) + r;
  const minY = Math.min(...best.map((p) => p.y)) - r;
  const maxY = Math.max(...best.map((p) => p.y)) + r;
  const dx = (page.width - (maxX - minX)) / 2 - minX;
  const dy = (page.height - (maxY - minY)) / 2 - minY;
  return best.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

// --- Planning ---------------------------------------------------------------

// entries: [{ paper_mm, qty, image }] in list order. Designs of one size share pages;
// each size starts a new page, sizes in order of first appearance.
// Returns [{ paper_mm, placements: [{ x, y, image }] }].
export function planSheets(entries, options = {}) {
  const bySize = new Map();
  for (const e of entries) {
    if (!(e.qty > 0)) continue;
    if (!bySize.has(e.paper_mm)) bySize.set(e.paper_mm, []);
    for (let i = 0; i < e.qty; i++) bySize.get(e.paper_mm).push(e.image);
  }
  const pages = [];
  for (const [paperMm, images] of bySize) {
    const slots = sheetLayout(paperMm, options);
    if (!slots.length) continue;
    for (let start = 0; start < images.length; start += slots.length) {
      const chunk = images.slice(start, start + slots.length);
      pages.push({
        paper_mm: paperMm,
        placements: chunk.map((image, i) => ({ ...slots[i], image })),
      });
    }
  }
  return pages;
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

// points may carry `image` (the XObject name without slash); default "Im1".
export function sheetContent(points, diameterMm, pageHeightMm = A4_MM.height) {
  const d = diameterMm * PT_PER_MM;
  const r = d / 2;
  const ops = [];
  for (const p of points) {
    const cx = p.x * PT_PER_MM;
    const cy = (pageHeightMm - p.y) * PT_PER_MM; // PDF counts y from the bottom
    ops.push("q", circlePath(cx, cy, r), "W n");
    ops.push(`${d.toFixed(3)} 0 0 ${d.toFixed(3)} ${(cx - r).toFixed(3)} ${(cy - r).toFixed(3)} cm`);
    ops.push(`/${p.image ?? "Im1"} Do`, "Q");
    // Hairline as cut edge, otherwise a white background shows no edge.
    ops.push("q 0.6 G 0.25 w", circlePath(cx, cy, r), "S Q");
  }
  return ops.join("\n");
}

const encoder = new TextEncoder();

// Single design on one page (the original sheet export).
export function buildPdf({ imageWidth, imageHeight, imageData, content, title }) {
  return buildPdfDocument({
    images: [{ name: "Im1", width: imageWidth, height: imageHeight, data: imageData }],
    pages: [{ content }],
    title,
  });
}

// images: [{ name, width, height, data }] (Flate RGB), shared by all pages;
// pages: [{ content }]. Object numbers: 1 catalog, 2 pages, then the images, then a
// page object and its content stream per page, and the info dictionary last.
export function buildPdfDocument({ images, pages, title }) {
  const pageW = (A4_MM.width * PT_PER_MM).toFixed(2);
  const pageH = (A4_MM.height * PT_PER_MM).toFixed(2);
  const safeTitle = title.replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, "?");

  const firstImage = 3;
  const firstPage = firstImage + images.length;
  const pageRef = (i) => `${firstPage + 2 * i} 0 R`;
  const xobjects = images.map((img, i) => `/${img.name} ${firstImage + i} 0 R`).join(" ");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => pageRef(i)).join(" ")}] /Count ${pages.length} >>`,
    ...images.map((img) => ({
      dict:
        `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${img.data.length} >>`,
      stream: img.data,
    })),
  ];
  pages.forEach((page, i) => {
    const contentBytes = encoder.encode(page.content);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
        `/Resources << /XObject << ${xobjects} >> >> /Contents ${firstPage + 2 * i + 1} 0 R >>`,
      { dict: `<< /Length ${contentBytes.length} >>`, stream: contentBytes },
    );
  });
  objects.push(`<< /Title (${safeTitle}) /Producer (Button-Designer) >>`);

  const parts = [];
  let offset = 0;
  const push = (chunk) => {
    const bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk;
    parts.push(bytes);
    offset += bytes.length;
  };

  // The binary comment line tells tools that the file contains 8-bit data.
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

// Put the design on white (corners outside the circle), drop the alpha channel and
// zlib-compress it, as FlateDecode expects. Takes a canvas or an ImageBitmap.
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
