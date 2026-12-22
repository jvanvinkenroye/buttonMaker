// Bundled fonts are loaded before text is measured.
import { expect, test } from "@playwright/test";

import { openEditor } from "./helpers.mjs";

for (const family of ["Inter", "Source Serif 4", "Bebas Neue", "Pacifico"]) {
  test(`${family} is loaded at startup`, async ({ page }) => {
    await openEditor(page);
    expect(await page.evaluate((f) => document.fonts.check(`40px "${f}"`), family)).toBe(true);
    const loaded = await page.evaluate(() =>
      [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replaceAll('"', "")),
    );
    expect(loaded).toContain(family);
  });
}

test("text uses the bundled font metrics", async ({ page }) => {
  await openEditor(page);
  const widths = {};
  for (const option of ["Inter, Arial, sans-serif", "'Bebas Neue', Impact, sans-serif"]) {
    await page.selectOption("#font", option);
    await page.evaluate(() => window.buttonEditor.canvas.discardActiveObject());
    await page.fill("#text-value", "BUTTONS");
    await page.click("#add-text");
    widths[option] = await page.evaluate(() => window.buttonEditor.canvas.getActiveObject().width);
  }
  // Bebas Neue is condensed: much narrower than Inter at the same size.
  expect(widths["'Bebas Neue', Impact, sans-serif"]).toBeLessThan(
    0.8 * widths["Inter, Arial, sans-serif"],
  );
});
