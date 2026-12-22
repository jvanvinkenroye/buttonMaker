// Undo/redo, autosave in IndexedDB and image downscaling.
import { expect, test } from "@playwright/test";

import { makePng, openEditor, upload, waitReady } from "./helpers.mjs";

const content = (page) =>
  page.evaluate(() =>
    window.buttonEditor
      .contentObjects()
      .map((o) => (o.curvedText ? `curved:${o.curvedText.text}` : `${o.type}:${o.text ?? ""}`)),
  );

async function addText(page, text) {
  // With a selection, typing would edit the selected text instead.
  await page.evaluate(() => window.buttonEditor.canvas.discardActiveObject());
  await page.fill("#text-value", text);
  await page.click("#add-text");
  // The undo step is recorded after a short pause.
  await expect(page.locator("#undo")).toBeEnabled();
}

test("undo and redo with buttons and keys", async ({ page }) => {
  await openEditor(page);
  await expect(page.locator("#undo")).toBeDisabled();
  await addText(page, "First");
  await page.waitForTimeout(400);
  await addText(page, "Second");
  await page.waitForTimeout(400);
  expect(await content(page)).toEqual(["i-text:First", "i-text:Second"]);

  await page.click("#undo");
  await expect.poll(() => content(page)).toEqual(["i-text:First"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => content(page)).toEqual([]);
  await expect(page.locator("#undo")).toBeDisabled();

  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(() => content(page)).toEqual(["i-text:First"]);
  await page.click("#redo");
  await expect.poll(() => content(page)).toEqual(["i-text:First", "i-text:Second"]);
  await expect(page.locator("#redo")).toBeDisabled();
});

test("undo restores size and image scale", async ({ page }) => {
  await openEditor(page);
  await upload(page);
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => window.buttonEditor.contentObjects()[0].scaleX);
  await page.selectOption("#size", "50");
  await page.waitForTimeout(400);
  await page.click("#undo");
  await expect(page.locator("#size")).toHaveValue("32");
  await expect.poll(() => page.evaluate(() => window.buttonEditor.size.key)).toBe("32");
  const restored = await page.evaluate(() => window.buttonEditor.contentObjects()[0].scaleX);
  expect(restored).toBeCloseTo(before, 3);
});

test("design survives a reload; clearing empties storage", async ({ page }) => {
  await openEditor(page);
  await upload(page);
  await page.check('input[name="text-shape"][value="top"]', { force: true });
  await addText(page, "KEEP ME");
  await page.selectOption("#size", "38");
  await page.waitForTimeout(1000); // record and save debounce

  await page.reload();
  await waitReady(page);
  await expect(page.locator("#restored")).toBeVisible();
  await expect(page.locator("#size")).toHaveValue("38");
  expect(await content(page)).toEqual(["image:", "curved:KEEP ME"]);

  await page.click("#clear");
  await page.waitForTimeout(1000);
  await page.reload();
  await waitReady(page);
  await expect(page.locator("#restored")).toBeHidden();
  expect(await content(page)).toEqual([]);
  const storedImages = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open("buttonmaker");
        open.onsuccess = () => {
          const req = open.result.transaction("images").objectStore("images").count();
          req.onsuccess = () => resolve(req.result);
        };
      }),
  );
  expect(storedImages).toBe(0);
});

test("large images are scaled down to 3000 px", async ({ page }) => {
  await openEditor(page);
  await upload(page, { name: "wide.png", mimeType: "image/png", buffer: makePng(4000, 1000) });
  const size = await page.evaluate(() => {
    const o = window.buttonEditor.contentObjects()[0];
    return [o.width, o.height];
  });
  expect(size).toEqual([3000, 750]);
});
