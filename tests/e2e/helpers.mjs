// Shared helpers for the browser tests.
import { deflateSync } from "node:zlib";

import { expect } from "@playwright/test";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

export const PT_PER_MM = 72 / 25.4;

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// RGB PNG with a horizontal gradient (bluish), written without extra libraries.
export function makePng(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = Math.floor((x * 255) / width);
    row[2 + x * 3] = 80;
    row[3 + x * 3] = 160;
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export const PHOTO = { name: "photo.png", mimeType: "image/png", buffer: makePng(1200, 800) };

export async function waitReady(page) {
  await page.locator("html[data-ready]").waitFor({ state: "attached" });
}

export async function openEditor(page, lang = "en") {
  await page.goto(`${lang}/`);
  await waitReady(page);
}

// page.waitForFunction compiles predicates with eval in the page, which the CSP
// blocks; page.evaluate goes through the DevTools protocol and is not affected.
export async function waitUntil(page, fn, arg) {
  await expect.poll(() => page.evaluate(fn, arg), { timeout: 10_000 }).toBeTruthy();
}

export const contentCount = (page) =>
  page.evaluate(() => window.buttonEditor.contentObjects().length);

export async function upload(page, file = PHOTO) {
  const before = await contentCount(page);
  await page.setInputFiles("#upload", file);
  await waitUntil(page, (n) => window.buttonEditor.contentObjects().length > n, before);
}

export async function downloadBytes(page, selector) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.click(selector)]);
  const stream = await download.createReadStream();
  const parts = [];
  for await (const part of stream) parts.push(part);
  return { name: download.suggestedFilename(), data: Buffer.concat(parts) };
}

export function pngChunks(data) {
  expect(data.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const chunks = {};
  for (let pos = 8; pos < data.length; ) {
    const length = data.readUInt32BE(pos);
    const type = data.toString("latin1", pos + 4, pos + 8);
    chunks[type] ??= data.subarray(pos + 8, pos + 8 + length);
    pos += 12 + length;
  }
  return chunks;
}

// Reads the PDF with pdf-lib (an independent parser) and returns per page its size,
// its image XObjects ({ name: [width, height] }) and its content stream as text.
export async function readPdf(data) {
  const doc = await PDFDocument.load(data);
  return doc.getPages().map((page) => {
    const xobjects = page.node.Resources().lookup(PDFName.of("XObject"));
    const images = {};
    for (const [name, ref] of xobjects.entries()) {
      const stream = doc.context.lookup(ref, PDFRawStream);
      const num = (key) => stream.dict.lookup(PDFName.of(key)).asNumber();
      images[name.asString().slice(1)] = [num("Width"), num("Height")];
    }
    const contents = doc.context.lookup(page.node.get(PDFName.of("Contents")), PDFRawStream);
    return {
      ...page.getSize(),
      images,
      content: Buffer.from(contents.contents).toString("latin1"),
    };
  });
}

export const countOf = (text, needle) => text.split(needle).length - 1;

// Dispatches a two-finger gesture around the selected object's centre: the fingers
// start `startGap` px apart horizontally and end at `endGap` px apart, turned by
// `turnDeg`. Returns the active object's state afterwards.
export function pinchSelected(page, { startGap = 40, endGap = 80, turnDeg = 0, lift = true } = {}) {
  return page.evaluate(
    ({ startGap, endGap, turnDeg, lift }) => {
      const ed = window.buttonEditor;
      const el = ed.canvas.upperCanvasEl;
      const rect = el.getBoundingClientRect();
      const k = rect.width / ed.canvas.width;
      const c = ed.canvas.getActiveObject().getCenterPoint();
      const x = rect.left + c.x * k;
      const y = rect.top + c.y * k;
      const touch = (id, tx, ty) =>
        new Touch({ identifier: id, target: el, clientX: tx, clientY: ty });
      const fire = (type, touches, changed) =>
        el.dispatchEvent(
          new TouchEvent(type, {
            touches,
            targetTouches: touches,
            changedTouches: changed ?? touches,
            bubbles: true,
            cancelable: true,
          }),
        );
      const rad = (turnDeg * Math.PI) / 180;
      const dx = (Math.cos(rad) * endGap) / 2;
      const dy = (Math.sin(rad) * endGap) / 2;
      const a = touch(1, x - startGap / 2, y);
      const b = touch(2, x + startGap / 2, y);
      fire("touchstart", [a, b]);
      const a2 = touch(1, x - dx, y - dy);
      const b2 = touch(2, x + dx, y + dy);
      fire("touchmove", [a2, b2]);
      if (lift) {
        fire("touchend", [b2], [a2]);
        fire("touchend", [], [b2]);
      }
      const obj = ed.canvas.getActiveObject();
      return {
        scale: obj.scaleX,
        angle: obj.angle,
        editing: Boolean(obj.isEditing),
        locked: obj.lockMovementX || obj.lockMovementY,
      };
    },
    { startGap, endGap, turnDeg, lift },
  );
}
