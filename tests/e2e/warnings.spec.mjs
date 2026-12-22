// Print warnings under the preview.
import { expect, test } from "@playwright/test";

import { makePng, openEditor, upload } from "./helpers.mjs";

const SMALL = { name: "small.png", mimeType: "image/png", buffer: makePng(400, 300) };

const warnings = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("#warnings li")].map((li) => li.dataset.warning),
  );

const setRange = (page, selector, value) =>
  page.locator(selector).evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event("input"));
  }, value);

test("low resolution warning", async ({ page }) => {
  await openEditor(page);
  await upload(page, SMALL);
  await page.waitForTimeout(100);
  expect(await warnings(page)).toEqual([]); // 400x300 filling 32 mm is ~184 dpi

  await setRange(page, "#image-scale", 200);
  await expect(page.locator('[data-warning="warn_low_dpi"]')).toContainText("92 dpi");
  await page.click("#fit-image");
  await expect(page.locator("#warnings li")).toHaveCount(0);
});

test("text outside the safe zone", async ({ page }) => {
  await openEditor(page);
  await page.fill("#text-value", "Summer");
  await page.click("#add-text");
  await page.waitForTimeout(100);
  expect(await warnings(page)).toEqual([]); // 40 px text in the middle
  await setRange(page, "#text-size", 120);
  await expect(page.locator('[data-warning="warn_text_outside"]')).toBeVisible();
});

test("curved text outside the safe zone", async ({ page }) => {
  await openEditor(page);
  await page.check('input[name="text-shape"][value="top"]', { force: true });
  await page.fill("#text-value", "ARC");
  await page.click("#add-text");
  await page.waitForTimeout(100);
  expect(await warnings(page)).toEqual([]);
  await setRange(page, "#curve-radius", 110);
  await expect(page.locator('[data-warning="warn_text_outside"]')).toBeVisible();
});

test("warnings are translated", async ({ page }) => {
  await openEditor(page, "de");
  await upload(page, SMALL);
  await setRange(page, "#image-scale", 200);
  await expect(page.locator("#warnings li")).toContainText("Geringe Bildauflösung");
});
