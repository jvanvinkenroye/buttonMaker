// Coloured outline around straight and curved text.
import { expect, test } from "@playwright/test";

import { openEditor, waitUntil } from "./helpers.mjs";

const GREEN = "#00ff00";

// Pixels of the rendered design (guides off) that are pure green, i.e. outline only.
const greenPixels = (page) =>
  page.evaluate(() => {
    const c = window.buttonEditor.render();
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 200 && d[i] < 60 && d[i + 2] < 60) n++;
    return n;
  });

async function setOutline(page, width, color = GREEN) {
  await page.locator("#outline-color").evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, color);
  await page.locator("#text-outline").evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, width);
}

test("straight text gets an outline that follows the font size", async ({ page }) => {
  await openEditor(page);
  await page.fill("#text-value", "Summer");
  await page.click("#add-text");
  expect(await greenPixels(page)).toBe(0);

  await setOutline(page, 10);
  const obj = () =>
    page.evaluate(() => {
      const o = window.buttonEditor.canvas.getActiveObject();
      return { stroke: o.stroke, width: o.strokeWidth, size: o.fontSize, paint: o.paintFirst };
    });
  const before = await obj();
  expect(before).toMatchObject({ stroke: GREEN, paint: "stroke" });
  expect(before.width).toBeCloseTo((before.size * 10) / 50, 5);
  expect(await greenPixels(page)).toBeGreaterThan(100);

  await page.locator("#text-size").evaluate((el) => {
    el.value = "80";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect((await obj()).width).toBeCloseTo((80 * 10) / 50, 5);

  await setOutline(page, 0);
  expect(await greenPixels(page)).toBe(0);
});

test("curved text outline survives conversion and reload", async ({ page }) => {
  await openEditor(page);
  await page.fill("#text-value", "Summer");
  await page.click("#add-text");
  await setOutline(page, 12);
  await page.check('input[name="text-shape"][value="top"]', { force: true });

  const curved = () =>
    page.evaluate(() => {
      const o = window.buttonEditor.contentObjects()[0];
      return {
        outline: o.curvedText?.outline,
        color: o.curvedText?.outlineColor,
        glyphStroke: o.getObjects?.()[0].stroke,
      };
    });
  expect(await curved()).toEqual({ outline: 12, color: GREEN, glyphStroke: GREEN });
  expect(await greenPixels(page)).toBeGreaterThan(100);

  // Autosave runs debounced; wait until it reached storage, then reload.
  await page.waitForTimeout(800);
  await page.reload();
  await waitUntil(page, () => window.buttonEditor?.contentObjects().length === 1);
  expect(await curved()).toEqual({ outline: 12, color: GREEN, glyphStroke: GREEN });

  // Selecting the text puts its outline back into the controls.
  await page.evaluate(() => {
    const ed = window.buttonEditor;
    ed.canvas.setActiveObject(ed.contentObjects()[0]);
    ed.canvas.fire("selection:created", { selected: [ed.contentObjects()[0]] });
  });
  await expect(page.locator("#text-outline")).toHaveValue("12");
  await expect(page.locator("#outline-color")).toHaveValue(GREEN);
});
