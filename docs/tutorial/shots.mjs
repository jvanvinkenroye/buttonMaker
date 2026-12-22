// Guide screenshots in both languages, taken from the static build.
// Run: npm run shots   (builds dist/, then writes site/static/tutorial/<lang>/*.png)
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";

import { chromium } from "@playwright/test";

const PORT = 5190;
const BASE = `http://127.0.0.1:${PORT}/buttonMaker/`;
const HELPER = readFileSync(new URL("helper.js", import.meta.url), "utf8");
const DESKTOP = { width: 1280, height: 820 };

// name, helper step, and what to capture: the viewport, one element (with padding)
// or the bounding box around several elements.
const SHOTS = [
  { name: "01-overview", step: "start" },
  { name: "02-image", step: "upload" },
  { name: "03-text", step: "text" },
  { name: "04-curved-text", step: "curved" },
  { name: "05-curve-controls", step: "curved", selectors: [".panel section:nth-of-type(2)"], padding: 8 },
  { name: "06-background", step: "background", selectors: [".canvas-wrap"], padding: 16 },
  { name: "07-size", step: "size", selectors: [".canvas-wrap", ".legend"] },
  { name: "08-preview", step: "final", selectors: [".preview .badge", ".preview-label"] },
  { name: "09-phone", step: "curved", viewport: { width: 390, height: 844 } },
];

async function clipAround(page, selectors, padding = 0) {
  const boxes = await Promise.all(selectors.map((s) => page.locator(s).boundingBox()));
  const x = Math.min(...boxes.map((b) => b.x)) - padding;
  const y = Math.min(...boxes.map((b) => b.y)) - padding;
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + padding;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + padding;
  return { x: Math.max(0, x), y: Math.max(0, y), width: right - x, height: bottom - y };
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("static server did not start");
}

const server = spawn(process.execPath, ["scripts/serve.mjs", String(PORT)], { stdio: "ignore" });
try {
  await waitForServer();
  const browser = await chromium.launch();
  for (const lang of ["en", "de"]) {
    await mkdir(`site/static/tutorial/${lang}`, { recursive: true });
    for (const shot of SHOTS) {
      // A fresh context per shot: no design restored from the previous one. The
      // helper is loaded as a blob module, which only this script's CSP bypass allows.
      const context = await browser.newContext({
        viewport: shot.viewport ?? DESKTOP,
        deviceScaleFactor: 2,
        bypassCSP: true,
      });
      const page = await context.newPage();
      await page.goto(`${BASE}${lang}/`);
      await page.locator("html[data-ready]").waitFor({ state: "attached" });
      await page.evaluate(
        async ({ source, step }) => {
          const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
          const helper = await import(url);
          await helper.step(step);
        },
        { source: HELPER, step: shot.step },
      );
      const path = `site/static/tutorial/${lang}/${shot.name}.png`;
      const clip = shot.selectors ? await clipAround(page, shot.selectors, shot.padding) : undefined;
      // fullPage lets the clip reach below the viewport (the page is not scrolled).
      await page.screenshot({ path, clip, fullPage: Boolean(clip) });
      console.log(path);
      await context.close();
    }
  }
  await browser.close();
} finally {
  server.kill();
}
