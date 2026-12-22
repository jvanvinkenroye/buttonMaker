// Snapping to the centre and image filters.
import { expect, test } from "@playwright/test";

import { openEditor, upload, waitReady } from "./helpers.mjs";

const centrePixel = (page) =>
  page.evaluate(() => {
    const c = window.buttonEditor.render();
    return [...c.getContext("2d").getImageData(c.width / 2, c.height / 2, 1, 1).data.slice(0, 3)];
  });

// Drags the selected object by (dx, dy) canvas px; returns its new centre.
async function dragSelectedBy(page, dx, dy, alt = false) {
  const box = await page.locator(".upper-canvas").boundingBox();
  const k = box.width / 520;
  const x = box.x + 260 * k;
  const y = box.y + 260 * k;
  if (alt) await page.keyboard.down("Alt");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx * k, y + dy * k, { steps: 5 });
  await page.mouse.up();
  if (alt) await page.keyboard.up("Alt");
  return page.evaluate(() => {
    const c = window.buttonEditor.canvas.getActiveObject().getCenterPoint();
    return [c.x, c.y];
  });
}

test("moving snaps to the centre, Alt places freely", async ({ page }) => {
  await openEditor(page);
  await upload(page);
  const [x0, y0] = await dragSelectedBy(page, 4, -3);
  expect(x0).toBeCloseTo(260, 2);
  expect(y0).toBeCloseTo(260, 2);
  const [x1, y1] = await dragSelectedBy(page, 40, 0);
  expect(Math.abs(x1 - 300)).toBeLessThan(1);
  expect(y1).toBeCloseTo(260, 2);
  const [x2, y2] = await dragSelectedBy(page, -37, 4, true);
  expect(Math.abs(x2 - 263)).toBeLessThan(1);
  expect(Math.abs(y2 - 264)).toBeLessThan(1);
});

test("snap lines are guides and never exported", async ({ page }) => {
  await openEditor(page);
  const allGuides = await page.evaluate(() =>
    window.buttonEditor.canvas
      .getObjects()
      .filter((o) => o.type === "line")
      .every((o) => o.isGuide),
  );
  expect(allGuides).toBe(true);
});

test("black and white, and reset", async ({ page }) => {
  await openEditor(page);
  await upload(page);
  let [r, g, b] = await centrePixel(page);
  expect(b - g).toBeGreaterThan(40); // the test image is bluish
  await expect(page.locator("#grayscale")).toBeHidden(); // collapsed by default
  await page.click(".adjust-box summary");
  await page.check("#grayscale");
  [r, g, b] = await centrePixel(page);
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(2);
  await page.click("#reset-adjust");
  [r, g, b] = await centrePixel(page);
  expect(b - g).toBeGreaterThan(40);
  await expect(page.locator("#grayscale")).not.toBeChecked();
});

test("adjustments survive a reload", async ({ page }) => {
  await openEditor(page);
  await upload(page);
  await page.locator("#brightness").evaluate((el) => {
    el.value = 30;
    el.dispatchEvent(new Event("input"));
  });
  const before = await centrePixel(page);
  await page.waitForTimeout(1000); // record and save debounce
  await page.reload();
  await waitReady(page);
  expect(
    await page.evaluate(() => window.buttonEditor.contentObjects()[0].adjust.brightness),
  ).toBe(30);
  expect(await centrePixel(page)).toEqual(before);
  await page.evaluate(() => {
    const ed = window.buttonEditor;
    ed.canvas.setActiveObject(ed.contentObjects()[0]);
    ed.canvas.fire("selection:created", {});
  });
  await expect(page.locator("#brightness")).toHaveValue("30");
});
