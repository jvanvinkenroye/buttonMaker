// Browser tests against the static build in dist/, served like GitHub Pages.
// Run `npm run build` first (npm run test:e2e does both).
import { defineConfig, devices } from "@playwright/test";

const PORT = 5180;

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.mjs",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}/buttonMaker/`,
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 820 },
  },
  webServer: {
    command: `node scripts/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/buttonMaker/`,
    reuseExistingServer: !process.env.CI,
  },
});
