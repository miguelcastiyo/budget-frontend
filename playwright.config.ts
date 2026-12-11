import { defineConfig, devices } from "@playwright/test"
import os from "node:os"
import path from "node:path"

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? path.join(os.tmpdir(), "budget-playwright-results", String(process.pid)),

  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
      },
    },
    {
      name: "webkit",
      use: {
        ...devices["Desktop Safari"],
      },
    },
  ],

  webServer: {
    command: "npm run e2e:serve",
    url: "http://127.0.0.1:3100",
    // Off by default so a run never tests a stale server by accident. With PW_REUSE=1, Playwright uses a
    // server already started with `npm run e2e:serve` (restart it after changing app code).
    reuseExistingServer: process.env.PW_REUSE === "1",
    timeout: 180_000,
  },
})
