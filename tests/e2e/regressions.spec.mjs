// Undo and autosave right after a change, single selection, unreadable images,
// line breaks on an arc and shortcuts while a slider has the focus.
import { expect, test } from "@playwright/test";

import { contentCount, openEditor, upload, waitReady } from "./helpers.mjs";

// Longer than the pause before an undo step is recorded.
const settle = (page) => page.waitForTimeout(400);

test("undo right after a change keeps that change for redo", async ({ page }) => {
  await openEditor(page);
  for (let i = 0; i < 2; i++) {
    await page.click("#add-text");
    await settle(page);
  }
  // Same task, so the third text is certainly not recorded yet.
  await page.evaluate(() => {
    document.getElementById("add-text").click();
    document.getElementById("undo").click();
  });
  await expect.poll(() => contentCount(page)).toBe(2);
  await page.click("#redo");
  await expect.poll(() => contentCount(page)).toBe(3);
});

test("a change right before leaving the page is saved", async ({ page }) => {
  await openEditor(page);
  // Chromium may still drop the very first write to a new database on a reload, so
  // one regular save comes first.
  await page.click("#add-text");
  await page.waitForTimeout(1000);
  await upload(page);
  await page.click("#add-text");
  await page.reload();
  await waitReady(page);
  expect(await contentCount(page)).toBe(3);
});

test("size and background survive a reload without content", async ({ page }) => {
  await openEditor(page);
  await page.selectOption("#size", "59");
  await page.fill("#bg-color", "#ff0000");
  await page.waitForTimeout(1000);
  await page.reload();
  await waitReady(page);
  await expect(page.locator("#size")).toHaveValue("59");
  await expect(page.locator("#bg-color")).toHaveValue("#ff0000");
  expect(await page.evaluate(() => window.buttonEditor.canvas.backgroundColor)).toBe("#ff0000");
  await expect(page.locator("#restored")).toBeHidden();
});

test("only one object can be selected", async ({ page }) => {
  await openEditor(page);
  await page.click("#add-text");
  await page.evaluate(() => {
    const ed = window.buttonEditor;
    ed.contentObjects()[0].set({ top: 150 }).setCoords();
  });
  await page.evaluate(() => window.buttonEditor.canvas.discardActiveObject());
  await page.click("#add-text");
  const box = await page.locator("canvas.upper-canvas").boundingBox();
  const k = box.width / 520;
  const at = (x, y) => [box.x + x * k, box.y + y * k];
  const selected = () =>
    page.evaluate(() => window.buttonEditor.canvas.getActiveObjects().map((o) => o.top));

  await page.mouse.click(...at(260, 260));
  expect(await selected()).toEqual([260]);
  await page.keyboard.down("Shift");
  await page.mouse.click(...at(260, 150));
  await page.keyboard.up("Shift");
  expect(await selected()).toEqual([150]);

  await page.mouse.move(...at(100, 80));
  await page.mouse.down();
  await page.mouse.move(...at(420, 400), { steps: 5 });
  await page.mouse.up();
  expect(await selected()).toEqual([]);
});

test("unreadable images show a message until one loads", async ({ page }) => {
  await openEditor(page, "de");
  const error = page.locator("#image-error");
  await expect(error).toBeHidden();
  await page.setInputFiles("#upload", {
    name: "broken.png",
    mimeType: "image/png",
    buffer: Buffer.from("not an image"),
  });
  await expect(error).toContainText("Dieses Bild kann der Browser nicht öffnen");
  expect(await contentCount(page)).toBe(0);
  await upload(page);
  await expect(error).toBeHidden();
});

test("a line break in curved text acts as a space", async ({ page }) => {
  await openEditor(page);
  await page.check('input[name="text-shape"][value="top"]', { force: true });
  const glyphs = async (text) => {
    await page.click("#clear");
    await page.fill("#text-value", text);
    await page.click("#add-text");
    return page.evaluate(() =>
      window.buttonEditor.contentObjects()[0].getObjects().map((o) => [o.text, o.left, o.top]),
    );
  };
  expect(await glyphs("AB\nCD")).toEqual(await glyphs("AB CD"));
});

test("undo and delete work while a slider has the focus", async ({ page }) => {
  await openEditor(page);
  await page.click("#add-text");
  await settle(page);
  const fontSize = () => page.evaluate(() => window.buttonEditor.contentObjects()[0]?.fontSize);
  const before = await fontSize();
  await page.focus("#text-size");
  await page.keyboard.press("ArrowRight");
  await settle(page);
  expect(await fontSize()).toBe(before + 1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(fontSize).toBe(before);

  await page.evaluate(() => {
    const ed = window.buttonEditor;
    ed.canvas.setActiveObject(ed.contentObjects()[0]);
  });
  // In a text field the key belongs to the field.
  await page.focus("#text-value");
  await page.keyboard.press("Delete");
  expect(await contentCount(page)).toBe(1);
  await page.focus("#text-size");
  await page.keyboard.press("Delete");
  expect(await contentCount(page)).toBe(0);
});
