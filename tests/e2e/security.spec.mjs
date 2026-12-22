// The Content-Security-Policy (a meta tag on GitHub Pages) must not block anything.
import { expect, test } from "@playwright/test";

import { downloadBytes, upload, waitReady } from "./helpers.mjs";

async function collectViolations(page) {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
}

test("no CSP violations in the editor", async ({ page }) => {
  await collectViolations(page);
  await page.goto("en/");
  await waitReady(page);
  await upload(page);
  await page.check('input[name="text-shape"][value="top"]', { force: true });
  await page.fill("#text-value", "CSP CHECK");
  await page.click("#add-text");
  await downloadBytes(page, "#download");
  await downloadBytes(page, "#download-pdf");
  // The preview image is a data: URL that has to load under img-src.
  await expect
    .poll(() => page.evaluate(() => document.getElementById("preview").naturalWidth))
    .toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
});

for (const lang of ["en", "de"]) {
  test(`no CSP violations in the ${lang} guide`, async ({ page }) => {
    await collectViolations(page);
    await page.goto(`${lang}/guide/`);
    // Screenshots are lazy-loaded; scroll so all of them are requested.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
  });
}

test("every page carries the CSP meta tag", async ({ page }) => {
  for (const path of ["", "en/", "de/", "en/guide/", "de/guide/"]) {
    await page.goto(path);
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("unsafe-inline");
  }
});
