import { expect, test, type Page } from "@playwright/test"
import { openActivity, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

function storedGrace(page: Page) {
  return page.evaluate(() => new Promise<Record<string, string> | null>((resolve) => {
    const request = indexedDB.open("budget-vault", 1)
    request.onupgradeneeded = () => { request.result.createObjectStore("unlock-grace") }
    request.onerror = () => resolve(null)
    request.onsuccess = () => {
      const db = request.result
      const get = db.transaction("unlock-grace", "readonly").objectStore("unlock-grace").get("current")
      get.onsuccess = () => { db.close(); resolve((get.result as Record<string, string> | undefined) ?? null) }
      get.onerror = () => { db.close(); resolve(null) }
    }
  }))
}

const lockScreen = (page: Page) => page.getByTestId("encrypted-vault-locked-boundary")
const activityCalls = (calls: string[]) => calls.filter((call) => call.startsWith("activity:")).length
const signalVisible = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))

async function addTransaction(page: Page, description: string) {
  await page.getByRole("button", { name: "Add Transaction" }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill("9.25")
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Coffee")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
}

test("a reload within the grace window reopens and decrypts the Vault without unlocking again", async ({ page }) => {
  test.setTimeout(90000)
  const { unlockGrace } = await setupEncryptedFixture(page, false, { unlockGrace: true })

  await expect.poll(() => storedGrace(page)).not.toBeNull()
  const stored = await storedGrace(page)
  expect(Object.keys(stored!).sort()).toEqual(["account_id", "grace_id", "vault_id", "wrapped_vault_key"])
  expect(stored).toMatchObject({ account_id: "test-v2", vault_id: "test-vault", grace_id: "grace-1" })
  // Only the wrapped Vault key is on the device, never the server's grace key.
  expect(JSON.stringify(stored)).not.toContain(unlockGrace.lastGraceKey()!)

  await addTransaction(page, "Grace latte")
  await page.reload()
  await openActivity(page)
  await expect(page.getByRole("main").getByRole("button", { name: /Grace latte/ })).toBeVisible({ timeout: 20000 })
  await expect(lockScreen(page)).toHaveCount(0)
  expect(unlockGrace.calls).toContain("redeem:grace-1")
  // Redeeming keeps the original grace; only a real unlock creates one.
  expect(unlockGrace.calls.filter((call) => call === "create")).toHaveLength(1)
})

test("a grace the server no longer honours shows the lock screen and is removed from the device", async ({ page }) => {
  test.setTimeout(90000)
  const { unlockGrace } = await setupEncryptedFixture(page, false, { unlockGrace: true })
  await expect.poll(() => storedGrace(page)).not.toBeNull()

  unlockGrace.expire()
  await page.reload()
  await expect(lockScreen(page)).toBeVisible({ timeout: 20000 })
  expect(unlockGrace.calls).toContain("redeem:grace-1")
  await expect.poll(() => storedGrace(page)).toBeNull()
})

test("Lock now ends the grace on the device and the server", async ({ page }) => {
  test.setTimeout(90000)
  const { unlockGrace } = await setupEncryptedFixture(page, false, { unlockGrace: true })
  await expect.poll(() => storedGrace(page)).not.toBeNull()

  await page.goto("/settings/vault")
  await page.getByRole("button", { name: /Lock now/ }).click()
  await expect(page.getByRole("button", { name: /Lock now/ })).toHaveCount(0)
  expect(unlockGrace.calls).toContain("delete")
  await expect.poll(() => storedGrace(page)).toBeNull()

  const redeemsBefore = unlockGrace.calls.filter((call) => call.startsWith("redeem:")).length
  await page.goto("/")
  await expect(lockScreen(page)).toBeVisible({ timeout: 20000 })
  expect(unlockGrace.calls.filter((call) => call.startsWith("redeem:")).length).toBe(redeemsBefore)
})

test("activity is sent only while visible, and a refused activity drops the device half but keeps the Vault open", async ({ page }) => {
  test.setTimeout(90000)
  const { unlockGrace } = await setupEncryptedFixture(page, false, { unlockGrace: true })
  await expect.poll(() => storedGrace(page)).not.toBeNull()

  await expect.poll(async () => { await signalVisible(page); return activityCalls(unlockGrace.calls) }).toBeGreaterThan(0)

  await page.waitForTimeout(500) // let activity requests from the polling above land
  const sentWhileVisible = activityCalls(unlockGrace.calls)
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" })
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await page.waitForTimeout(500)
  expect(activityCalls(unlockGrace.calls)).toBe(sentWhileVisible)

  unlockGrace.expire()
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" })
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await expect.poll(() => storedGrace(page)).toBeNull()
  await expect(lockScreen(page)).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Overview", exact: true }).filter({ visible: true }).first()).toBeVisible()
})

test("without server support a reload shows the normal lock screen and nothing is stored", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  await page.waitForTimeout(500)
  expect(await storedGrace(page)).toBeNull()

  await page.reload()
  await expect(lockScreen(page)).toBeVisible({ timeout: 20000 })
})

test("a reload that can't reach the server keeps you signed in, and Try again reopens the Vault", async ({ page }) => {
  test.setTimeout(90000)
  const { unlockGrace } = await setupEncryptedFixture(page, false, { unlockGrace: true })
  await expect.poll(() => storedGrace(page)).not.toBeNull()

  let offline = true
  await page.route("**/api/v1/me", (route) => offline ? route.abort("failed") : route.fallback())
  await page.reload()
  await expect(page.getByTestId("auth-load-failed")).toBeVisible({ timeout: 20000 })
  await expect(page).not.toHaveURL(/sign-in/)
  // Not a sign-out: the device half of the unlock grace stays.
  expect(await storedGrace(page)).not.toBeNull()

  offline = false
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByTestId("auth-load-failed")).toHaveCount(0)
  await expect.poll(() => unlockGrace.calls, { timeout: 20000 }).toContain("redeem:grace-1")
  await expect(page.getByRole("heading", { name: /budget$/ })).toBeVisible({ timeout: 20000 })
  await expect(lockScreen(page)).toHaveCount(0)
})
