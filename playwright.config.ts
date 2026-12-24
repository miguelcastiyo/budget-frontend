import { defineConfig, devices } from "@playwright/test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

// With PW_REUSE=1 the tests run against a server already started by `npm run e2e:serve`. Refuse to
// start when app code changed after that build began: the run would test the old code.
const APP_INPUTS = ["app", "components", "lib", "hooks", "public", "proxy.ts", "next.config.mjs", "postcss.config.mjs", "package-lock.json"]
function newestChange(entry: string): number {
  const stat = fs.statSync(entry, { throwIfNoEntry: false })
  if (!stat) return 0
  if (!stat.isDirectory()) return stat.mtimeMs
  return Math.max(stat.mtimeMs, ...fs.readdirSync(entry).map((name) => newestChange(path.join(entry, name))))
}
if (process.env.PW_REUSE === "1") {
  const started = fs.statSync("node_modules/.cache/e2e-build-started", { throwIfNoEntry: false })?.mtimeMs
  const stale = !started || !fs.existsSync(".next-playwright/BUILD_ID") ? ["(no build yet)"] : APP_INPUTS.filter((entry) => newestChange(entry) > started)
  if (stale.length) {
    console.error(`PW_REUSE=1: the e2e server is older than ${stale.join(", ")}. Restart \`npm run e2e:serve\` first.`)
    process.exit(1)
  }
}

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  // Locally one character per test (failures still print in full); CI keeps a line per test.
  reporter: process.env.CI ? "list" : "dot",
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? path.join(os.tmpdir(), "budget-playwright-results", String(process.pid)),

  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // Skips the transitions that honour prefers-reduced-motion, so clicks don't wait for them to settle.
    // Measured on the full Chromium run: about 9% faster.
    contextOptions: { reducedMotion: "reduce" },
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
