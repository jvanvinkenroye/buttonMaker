// Mixed and multi-page A4 sheets from the sheet list.
import { expect, test } from "@playwright/test";

import { countOf, downloadBytes, openEditor, readPdf, upload, waitReady } from "./helpers.mjs";

async function addToSheet(page, qty) {
  const before = await page.locator("#sheet-list li").count();
  await page.fill("#sheet-qty", String(qty));
  await page.click("#sheet-add");
  await expect(page.locator("#sheet-list li")).toHaveCount(before + 1);
}

test("mixed sizes make a multi-page PDF", async ({ page }) => {
  await openEditor(page);
  await upload(page);
  await expect(page.locator("#sheet-qty")).toHaveValue("30"); // one full page
  await addToSheet(page, 31);
  await page.selectOption("#size", "50");
  await addToSheet(page, 2);
  await expect(page.locator("#sheet-info")).toHaveText("A4 sheets: 33 buttons on 3 pages");

  const { name, data } = await downloadBytes(page, "#download-pdf");
  expect(name).toBe("buttons-a4-33x-3p.pdf");
  const pages = await readPdf(data);
  expect(pages).toHaveLength(3);
  // 32 mm (489 px) fills one page of 30, then 1; 50 mm (722 px) gets its own page.
  expect(pages[0].images).toEqual({ Im1: [489, 489], Im2: [722, 722] });
  expect(pages.map((p) => countOf(p.content, "/Im1 Do"))).toEqual([30, 1, 0]);
  expect(pages.map((p) => countOf(p.content, "/Im2 Do"))).toEqual([0, 0, 2]);
});

test("sheet list survives a reload and can be edited", async ({ page }) => {
  await openEditor(page);
  await upload(page);
  await addToSheet(page, 5);
  await addToSheet(page, 7);
  await page.waitForTimeout(300);
  await page.reload();
  await waitReady(page);
  await expect(page.locator("#sheet-list li")).toHaveCount(2);
  await expect(page.locator("#sheet-info")).toHaveText("A4 sheet: 12 buttons");

  const qty = page.locator("#sheet-list li").nth(1).locator("input");
  await qty.fill("40");
  await qty.dispatchEvent("change");
  await expect(page.locator("#sheet-info")).toHaveText("A4 sheets: 45 buttons on 2 pages");

  await page.locator("#sheet-list li").first().getByRole("button").click();
  await expect(page.locator("#sheet-list li")).toHaveCount(1);
  await page.click("#sheet-clear");
  await expect(page.locator("#sheet-list li")).toHaveCount(0);
  // An empty list falls back to one page of the current design.
  await expect(page.locator("#sheet-info")).toHaveText("A4 sheet: 30 buttons");
  const { name } = await downloadBytes(page, "#download-pdf");
  expect(name).toBe("buttons-32mm-a4-30x.pdf");
});

test("sheet list is translated", async ({ page }) => {
  await openEditor(page, "de");
  await upload(page);
  await addToSheet(page, 31);
  await expect(page.locator("#sheet-info")).toHaveText("A4-Bögen: 31 Buttons auf 2 Seiten");
  await expect(page.locator("#sheet-list li span")).toHaveText("32 mm Button");
});
