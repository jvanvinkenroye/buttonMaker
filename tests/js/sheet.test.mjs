// Unit tests for the A4 layout and the PDF writer.
// Run with: node --test "tests/js/*.test.mjs"
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  A4_MM,
  SHEET_GAP_MM,
  SHEET_MARGIN_MM,
  buildPdf,
  buildPdfDocument,
  planSheets,
  sheetContent,
  sheetLayout,
} from "../../src/buttonmaker/static/js/sheet.js";

// Paper insert diameters from sizes.py and the expected copies per A4 page.
const SIZES = [
  { paper: 41.4, count: 30 },
  { paper: 51.0, count: 18 },
  { paper: 61.1, count: 13 },
  { paper: 69.8, count: 11 },
];

for (const { paper, count } of SIZES) {
  test(`layout for ${paper} mm paper insert`, () => {
    const points = sheetLayout(paper);
    assert.equal(points.length, count);

    const r = paper / 2;
    const pitch = paper + SHEET_GAP_MM;
    for (const [i, p] of points.entries()) {
      assert.ok(p.x - r >= SHEET_MARGIN_MM - 1e-6, `left margin of #${i}`);
      assert.ok(p.y - r >= SHEET_MARGIN_MM - 1e-6, `top margin of #${i}`);
      assert.ok(A4_MM.width - (p.x + r) >= SHEET_MARGIN_MM - 1e-6, `right margin of #${i}`);
      assert.ok(A4_MM.height - (p.y + r) >= SHEET_MARGIN_MM - 1e-6, `bottom margin of #${i}`);
      for (const q of points.slice(i + 1)) {
        assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= pitch - 1e-6, "circles too close");
      }
    }
  });
}

test("block is centred on the page", () => {
  const paper = 41.4;
  const points = sheetLayout(paper);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const left = Math.min(...xs) - paper / 2;
  const right = A4_MM.width - (Math.max(...xs) + paper / 2);
  const top = Math.min(...ys) - paper / 2;
  const bottom = A4_MM.height - (Math.max(...ys) + paper / 2);
  assert.ok(Math.abs(left - right) < 1e-6);
  assert.ok(Math.abs(top - bottom) < 1e-6);
});

test("a circle larger than the page yields no layout", () => {
  assert.deepEqual(sheetLayout(400), []);
});

test("content stream places one image per point", () => {
  const points = sheetLayout(41.4);
  const content = sheetContent(points, 41.4);
  assert.equal(content.match(/\/Im1 Do/g).length, points.length);
  // Each placement is clipped (W n) and gets a cut line (S).
  assert.equal(content.match(/^W n$/gm).length, points.length);
  assert.equal(content.match(/ S Q$|^S Q$/gm).length, points.length);
});

test("PDF structure: header, xref offsets and trailer", async () => {
  const imageData = new Uint8Array([1, 2, 3, 4]);
  const blob = buildPdf({
    imageWidth: 2,
    imageHeight: 2,
    imageData,
    content: sheetContent(sheetLayout(41.4), 41.4),
    title: "Test (A4) \\ sheet",
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const text = new TextDecoder("latin1").decode(bytes);

  assert.ok(text.startsWith("%PDF-1.4\n"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));

  const startxref = Number(text.match(/startxref\n(\d+)\n%%EOF/)[1]);
  assert.ok(text.slice(startxref).startsWith("xref\n"));

  const table = text.slice(startxref).split("\n");
  const [first, size] = table[1].split(" ").map(Number);
  assert.equal(first, 0);
  for (let n = 1; n < size; n++) {
    const offset = Number(table[2 + n].slice(0, 10));
    assert.ok(text.slice(offset).startsWith(`${n} 0 obj\n`), `xref entry for object ${n}`);
  }

  // Brackets and backslashes in the title are escaped in the PDF string.
  assert.ok(text.includes("/Title (Test \\(A4\\) \\\\ sheet)"));
  assert.ok(text.includes("/MediaBox [0 0 595.28 841.89]"));
});

// Every xref entry must point at "n 0 obj"; shared by the PDF tests.
function assertXref(text) {
  const startxref = Number(text.match(/startxref\n(\d+)\n%%EOF/)[1]);
  const table = text.slice(startxref).split("\n");
  const size = Number(table[1].split(" ")[1]);
  for (let n = 1; n < size; n++) {
    const offset = Number(table[2 + n].slice(0, 10));
    assert.ok(text.slice(offset).startsWith(`${n} 0 obj\n`), `xref entry for object ${n}`);
  }
  return size;
}

test("planning groups sizes onto their own pages", () => {
  const pages = planSheets([
    { paper_mm: 41.4, qty: 20, image: "Im1" },
    { paper_mm: 61.1, qty: 5, image: "Im2" },
    { paper_mm: 41.4, qty: 25, image: "Im3" },
  ]);
  // 45 x 32 mm need two pages of 30; 5 x 50 mm fit one page of 13.
  assert.deepEqual(
    pages.map((p) => [p.paper_mm, p.placements.length]),
    [
      [41.4, 30],
      [41.4, 15],
      [61.1, 5],
    ],
  );
  // List order is kept: the first design fills the first slots.
  const first = pages[0].placements.map((p) => p.image);
  assert.deepEqual(first.slice(0, 20), Array(20).fill("Im1"));
  assert.deepEqual(first.slice(20), Array(10).fill("Im3"));
  // Placements reuse the slots of the single-size layout.
  assert.deepEqual(
    pages[2].placements.map(({ x, y }) => ({ x, y })),
    sheetLayout(61.1).slice(0, 5),
  );
});

test("planning skips empty quantities and returns nothing for an empty list", () => {
  assert.deepEqual(planSheets([]), []);
  assert.deepEqual(planSheets([{ paper_mm: 41.4, qty: 0, image: "Im1" }]), []);
});

test("multi-page PDF: pages, shared images, valid xref", async () => {
  const image = (name) => ({ name, width: 1, height: 1, data: new Uint8Array([9, 9, 9]) });
  const pages = planSheets([
    { paper_mm: 41.4, qty: 31, image: "Im1" },
    { paper_mm: 51.0, qty: 2, image: "Im2" },
  ]);
  const blob = buildPdfDocument({
    images: [image("Im1"), image("Im2")],
    pages: pages.map((p) => ({ content: sheetContent(p.placements, p.paper_mm) })),
    title: "Mixed",
  });
  const text = new TextDecoder("latin1").decode(new Uint8Array(await blob.arrayBuffer()));

  assert.equal(pages.length, 3);
  assert.ok(text.includes("/Count 3"));
  assert.equal(text.match(/\/Type \/Page /g).length, 3);
  assert.equal(text.match(/\/Subtype \/Image/g).length, 2);
  assert.equal(text.match(/\/Im1 Do/g).length, 31);
  assert.equal(text.match(/\/Im2 Do/g).length, 2);
  // 2 fixed + 2 images + 2 per page + info, plus the free entry 0.
  assert.equal(assertXref(text), 2 + 2 + 2 * 3 + 1 + 1);
});
