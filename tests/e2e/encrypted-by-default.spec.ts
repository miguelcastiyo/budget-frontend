import { test, expect, type Page, type TestInfo } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import path from "node:path"
import { completeOnboarding } from "./encrypted-fixture"

const backendRoot = path.resolve(process.cwd(), "../budget-backend")
test.skip(process.env.BUDGET_REAL_BACKEND_E2E !== "1", "Requires the local PHP backend and the MySQL parity database on :3307")
type SeededAccount = { email: string; password: string; session_token: string; csrf_token: string; recent_auth_token: string }

function seed(testInfo: TestInfo) {
  const suffix = `${testInfo.project.name}${randomBytes(8).toString("hex")}`
  const raw = execFileSync("php", ["scripts/seed_encrypted_default_browser_account.php"], { cwd: backendRoot, env: { ...process.env, PRIVACY_PARITY_TEST: "1", DB_DSN: "mysql:host=127.0.0.1;port=3307;dbname=budget_privacy_parity_test;charset=utf8mb4", DB_USER: "parity", DB_PASS: "parity_test_only", ENCRYPTED_DEFAULT_BROWSER_SUFFIX: suffix }, encoding: "utf8" })
  return JSON.parse(raw) as SeededAccount
}

async function signIn(page: Page, account: SeededAccount) {
  await page.goto("/sign-in")
  await page.getByText("Sign in with email and password").click()
  await page.locator("#email").fill(account.email)
  await page.locator("#password").fill(account.password)
  await page.getByRole("button", { name: "Sign In", exact: true }).click()
  await page.context().addCookies([
    { name: "sid", value: account.session_token, domain: "127.0.0.1", path: "/", httpOnly: true },
    { name: "sid_recent", value: account.recent_auth_token, domain: "127.0.0.1", path: "/", httpOnly: true },
  ])
  await page.evaluate((csrf) => window.localStorage.setItem("budget.csrf_token", csrf), account.csrf_token)
}

test("new account completes Vault setup without migration", async ({ page }, testInfo) => {
  const account = seed(testInfo)
  await signIn(page, account)
  await page.goto("/")
  await expect(page).toHaveURL(/\/onboarding$/)
  await completeOnboarding(page, "new account vault passphrase")
  const privacy = await page.evaluate(async () => (await fetch("/api/v1/me/privacy")).json()) as { financial_privacy_state: string }
  expect(privacy.financial_privacy_state).toBe("encrypted")
  await unlockFromVaultSettings(page, "new account vault passphrase")
})

/** Locks the Vault on Privacy & Vault if it is open, then unlocks it there with the passphrase. */
async function unlockFromVaultSettings(page: Page, passphrase: string) {
  await page.goto("/settings/vault")
  const status = page.getByTestId("vault-status")
  await expect(status).toContainText(/Unlocked on this device|Locked/)
  if (await status.getByRole("button", { name: "Lock now" }).isVisible()) await status.getByRole("button", { name: "Lock now" }).click()
  await status.getByRole("button", { name: "Unlock", exact: true }).click()
  await page.getByRole("dialog", { name: "Unlock your Vault" }).getByLabel("Vault passphrase", { exact: true }).fill(passphrase)
  await page.getByRole("dialog", { name: "Unlock your Vault" }).getByRole("button", { name: /^Unlock/ }).click()
  await expect(status).toContainText("Unlocked on this device")
}

test("accepted Vault initialization can be retried after a lost response", async ({ page }, testInfo) => {
  test.setTimeout(90000)
  const account = seed(testInfo)
  await signIn(page, account)
  await page.goto("/onboarding")
  await page.getByRole("button", { name: "Get started" }).click()
  await expect(page.getByLabel("Recovery key", { exact: true })).toBeVisible({ timeout: 20000 })
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download kit" }).click()
  await download
  let submissions = 0
  let firstPayload = ""
  await page.route("**/api/v1/me/vault", async route => {
    if (route.request().method() !== "POST") return route.continue()
    submissions++
    const body = route.request().postData() ?? ""
    if (submissions === 1) {
      firstPayload = body
      const result = await route.fetch()
      expect(result.ok()).toBe(true)
      await route.abort("failed")
    } else {
      expect(body).toBe(firstPayload)
      await route.continue()
    }
  })
  await page.getByRole("button", { name: "Continue", exact: true }).click()
  await expect(page.getByRole("alert")).toBeVisible()
  await page.getByRole("button", { name: "Continue", exact: true }).click()
  await expect(page.getByTestId("onboarding-unlock").or(page.getByTestId("onboarding-passphrase"))).toBeVisible({ timeout: 20000 })
  expect(submissions).toBe(2)
  if (await page.getByTestId("onboarding-unlock").isVisible()) {
    await page.getByText("A passphrase", { exact: true }).click()
    await page.getByRole("button", { name: "Continue", exact: true }).click()
  }
  await page.getByLabel("Passphrase", { exact: true }).fill("isolated retry vault passphrase")
  await page.getByRole("button", { name: "Save passphrase" }).click()
  await expect(page).toHaveURL(/\/$/, { timeout: 20000 })
  await unlockFromVaultSettings(page, "isolated retry vault passphrase")
  const browser = page.context().browser()
  if (!browser) throw new Error("Browser context unavailable")
  const secondContext = await browser.newContext({ baseURL: new URL(page.url()).origin })
  try {
    secondContext.setDefaultTimeout(10000)
    const secondPage = await secondContext.newPage()
    await secondPage.goto("/sign-in")
    await secondPage.getByText("Sign in with email and password").click()
    await secondPage.locator("#email").fill(account.email)
    await secondPage.locator("#password").fill(account.password)
    await secondPage.getByRole("button", { name: "Sign In", exact: true }).click()
    await expect(secondPage).toHaveURL(/\/$/)
    await secondPage.goto("/settings/vault")
    await secondPage.getByRole("button", { name: /Vault Locked/ }).click()
    await secondPage.getByLabel("Vault passphrase", { exact: true }).fill("isolated retry vault passphrase")
    const synchronized = secondPage.waitForResponse(response => response.url().includes("/me/encrypted-records/sync") && response.ok(), { timeout: 10000 })
    await secondPage.getByRole("button", { name: "Unlock Vault" }).click()
    await expect(secondPage.getByText("Unlocked on this device")).toBeVisible()
    await synchronized
    await secondPage.goto("/")
    await expect(secondPage.getByTestId("encrypted-vault-locked-boundary")).toHaveCount(0)
  } finally { await secondContext.close().catch(() => {}) }
})
