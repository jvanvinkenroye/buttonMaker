// Export formats, curved text, touch gestures and languages.
import { expect, test } from "@playwright/test";

import {
  PT_PER_MM,
  countOf,
  downloadBytes,
  openEditor,
  pinchSelected,
  pngChunks,
  readPdf,
  upload,
  waitReady,
} from "./helpers.mjs";

for (const [size, pixels] of [
  ["32", 489],
  ["50", 722],
]) {
  test(`PNG export ${size} mm has ${pixels} px and 300 dpi`, async ({ page }) => {
    await openEditor(page);
    await upload(page);
    await page.selectOption("#size", size);
    const { name, data } = await downloadBytes(page, "#download");
    expect(name).toBe(`button-${size}mm-300dpi.png`);
    const chunks = pngChunks(data);
    expect([chunks.IHDR.readUInt32BE(0), chunks.IHDR.readUInt32BE(4)]).toEqual([pixels, pixels]);
    const ppm = Math.round(300 / 0.0254);
    expect([chunks.pHYs.readUInt32BE(0), chunks.pHYs.readUInt32BE(4), chunks.pHYs[8]]).toEqual([
      ppm,
      ppm,
      1,
    ]);
  });
}

test("PDF sheet is A4 with the 300 dpi image placed 30 times", async ({ page }) => {
  await openEditor(page);
  await upload(page);
  const { name, data } = await downloadBytes(page, "#download-pdf");
  expect(name).toBe("buttons-32mm-a4-30x.pdf");
  const pages = await readPdf(data);
  expect(pages).toHaveLength(1);
  expect(pages[0].width).toBeCloseTo(210 * PT_PER_MM, 1);
  expect(pages[0].height).toBeCloseTo(297 * PT_PER_MM, 1);
  expect(pages[0].images).toEqual({ Im1: [489, 489] });
  expect(countOf(pages[0].content, "/Im1 Do")).toBe(30);
});

test("curved text has one object per character", async ({ page }) => {
  await openEditor(page);
  await page.check('input[name="text-shape"][value="top"]', { force: true });
  await page.fill("#text-value", "HELLO WORLD");
  await page.click("#add-text");
  const spec = await page.evaluate(() => {
    const obj = window.buttonEditor.canvas.getActiveObject();
    return { text: obj.curvedText.text, side: obj.curvedText.side, glyphs: obj.getObjects().length };
  });
  expect(spec).toEqual({ text: "HELLO WORLD", side: "top", glyphs: 11 });
});

test("switching the shape converts the selected text", async ({ page }) => {
  await openEditor(page);
  await page.fill("#text-value", "Badge");
  await page.click("#add-text");
  await page.check('input[name="text-shape"][value="bottom"]', { force: true });
  const side = await page.evaluate(
    () => window.buttonEditor.canvas.getActiveObject().curvedText?.side,
  );
  expect(side).toBe("bottom");
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("pinch scales and rotates the selected image", async ({ page }) => {
    // An image: a tap on selected text would be a different case (next test).
    await openEditor(page);
    await upload(page);
    const before = await page.evaluate(() => {
      const o = window.buttonEditor.canvas.getActiveObject();
      return { scale: o.scaleX, angle: o.angle };
    });
    const after = await pinchSelected(page, { startGap: 40, endGap: 80, turnDeg: 90 });
    expect(after.scale).toBeCloseTo(before.scale * 2, 5);
    expect(after.angle).toBeCloseTo(before.angle + 90, 5);
    expect(after.locked).toBe(false);
  });

  test("pinch on selected text does not start editing", async ({ page }) => {
    await openEditor(page);
    await page.fill("#text-value", "Pinch me");
    await page.click("#add-text");
    const result = await pinchSelected(page, { startGap: 40, endGap: 80 });
    expect(result.scale).toBeCloseTo(2, 5);
    expect(result.editing).toBe(false); // no keyboard popping up on phones
    expect(result.locked).toBe(false);
    // A plain tap on the selected text still starts editing.
    const box = await page.locator(".upper-canvas").boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect
      .poll(() => page.evaluate(() => window.buttonEditor.canvas.getActiveObject().isEditing))
      .toBe(true);
  });
});

test("language switch translates client strings and is remembered", async ({ page }) => {
  await openEditor(page);
  await expect(page.locator("#sheet-info")).toHaveText("A4 sheet: 30 buttons");
  await page.click('.lang-switch a[hreflang="de"]');
  await expect(page).toHaveURL(/\/buttonMaker\/de\/$/);
  await expect(page.locator("#sheet-info")).toHaveText("A4-Bogen: 30 Buttons");
  await expect(page.locator(".legend")).toContainText("41,4 mm");
  // The entry page now goes to German, whatever the browser prefers.
  await page.goto("");
  await expect(page).toHaveURL(/\/buttonMaker\/de\/$/);
});

for (const [locale, lang] of [
  ["de-DE", "de"],
  ["en-US", "en"],
  ["fr-FR", "en"],
]) {
  test(`entry page picks ${lang} for browser locale ${locale}`, async ({ browser }) => {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    await page.goto("");
    await expect(page).toHaveURL(new RegExp(`/buttonMaker/${lang}/$`));
    await waitReady(page);
    await context.close();
  });
}

test("guide links and old German URL", async ({ page }) => {
  await openEditor(page);
  await page.click(".help-link");
  await expect(page).toHaveURL(/\/en\/guide\/$/);
  await page.click('.lang-switch a[hreflang="de"]');
  await expect(page).toHaveURL(/\/de\/guide\/$/);
  await expect(page.locator("h1")).toHaveText("Anleitung");
  await page.goto("anleitung/");
  await expect(page).toHaveURL(/\/de\/guide\/$/);
});
