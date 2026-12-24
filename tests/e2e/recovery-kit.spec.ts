import { expect, test, type Page } from "@playwright/test"
import { openSettings, reloadFromUnlockGrace, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

const PASSPHRASE = "test v2 vault password 2026"

async function openPrivacyAndVault(page: Page) {
  await page.route("**/api/v1/me/devices", (route) => route.fulfill({ json: { items: [] } }))
  await openSettings(page)
  await page.locator("main").getByRole("link", { name: /^Privacy & Vault/ }).click()
  await expect(page.getByRole("heading", { name: "Privacy & Vault", exact: true })).toBeVisible()
}

async function openNewKit(page: Page) {
  await page.getByRole("region", { name: "How you unlock" }).getByRole("button", { name: /Recovery kit.*Make a new kit/ }).click()
  const sheet = page.getByRole("dialog", { name: "Make a new kit" })
  await expect(sheet.getByLabel("Recovery key", { exact: true })).toBeVisible()
  const key = await sheet.locator("[data-recovery-key]").getAttribute("data-recovery-key")
  expect(key).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/)
  return { sheet, key: key! }
}

async function recoverFromLockScreen(page: Page, key: string, passphrase: string) {
  await page.getByRole("button", { name: "Use Vault passphrase" }).click()
  await page.getByRole("dialog", { name: "Unlock your Vault" }).getByRole("button", { name: "Forgot passphrase? Use your recovery kit" }).click()
  const sheet = page.getByRole("dialog", { name: "Recover your Vault" })
  await sheet.getByLabel("Recovery key", { exact: true }).fill(key)
  await sheet.getByRole("button", { name: "Continue" }).click()
  // Continue only moves on: nothing is checked until Restore Vault.
  await expect(sheet.getByRole("alert")).toHaveCount(0)
  await sheet.getByLabel("New Vault passphrase", { exact: true }).fill(passphrase)
  await sheet.getByLabel("Confirm new Vault passphrase").fill(passphrase)
  await sheet.getByRole("button", { name: "Restore Vault" }).click()
  return sheet
}

test("Recovery kit: a new kit is saved before it's used, replaces the old key, and opens the Vault from the lock screen", async ({ page }) => {
  const { recoveryCode: oldKey } = await setupEncryptedFixture(page, false, { freshVault: true })
  await openPrivacyAndVault(page)
  const recoveryPuts: unknown[] = []
  page.on("request", (request) => { if (request.url().endsWith("/api/v1/me/vault/recovery") && request.method() === "PUT") recoveryPuts.push(request.postDataJSON()) })

  const { sheet, key } = await openNewKit(page)
  expect(key).not.toBe(oldKey)
  await expect(sheet.getByRole("button", { name: "Use this kit" })).toHaveCount(0)

  // Print shows the kit alone.
  await page.emulateMedia({ media: "print" })
  await expect(page.locator(".recovery-kit-print")).toBeVisible()
  await expect(page.locator(".recovery-kit-print")).toContainText(key.split("-").slice(0, 4).join("  "))
  await expect(sheet).toBeHidden()
  await page.emulateMedia({ media: "screen" })

  const download = page.waitForEvent("download")
  await sheet.getByRole("button", { name: "Download kit" }).click()
  expect((await download).suggestedFilename()).toBe("Budget recovery kit.pdf")
  await expect(sheet.getByRole("status")).toContainText("Kit saved")
  expect(recoveryPuts).toHaveLength(0)

  await sheet.getByRole("button", { name: "Use this kit" }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText("New recovery kit saved")).toBeVisible()
  expect(recoveryPuts).toEqual([expect.objectContaining({ recovery_wrap: expect.objectContaining({ wrap_algorithm: "AES-KW" }) })])

  // The old key no longer opens the Vault; the new one does, from the main lock screen.
  await page.goto("/")
  const recover = await recoverFromLockScreen(page, oldKey!, "a brand new passphrase 2026")
  await expect(recover.getByRole("alert")).toHaveText("That recovery key didn't open your Vault. Check it, or use your newest kit.")
  await recover.getByRole("button", { name: "Back to the recovery key" }).click()
  await recover.getByLabel("Recovery key", { exact: true }).fill(key.toLowerCase().replace(/-/g, " "))
  await recover.getByRole("button", { name: "Continue" }).click()
  await recover.getByRole("button", { name: "Restore Vault" }).click()
  await expect(page.getByRole("link", { name: "Overview", exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 })
})

test("Recovery kit: after the Vault reopens without a passphrase, using a new kit asks for the passphrase first", async ({ page }) => {
  await setupEncryptedFixture(page, false, { unlockGrace: true })
  // A reload reopens the Vault from the unlock grace, which leaves no copyable key on this device.
  await reloadFromUnlockGrace(page)
  await openPrivacyAndVault(page)
  await expect(page.getByTestId("vault-status")).toContainText("Unlocked on this device")

  const { sheet } = await openNewKit(page)
  await sheet.getByRole("button", { name: "Download kit" }).click()
  await sheet.getByRole("button", { name: "Use this kit" }).click()
  await expect(sheet.getByText("Enter your Vault passphrase to switch to the new kit.")).toBeVisible()

  const put = page.waitForRequest((request) => request.url().endsWith("/api/v1/me/vault/recovery") && request.method() === "PUT")
  await sheet.getByLabel("Vault passphrase", { exact: true }).fill(PASSPHRASE)
  await sheet.getByRole("button", { name: "Use this kit" }).click()
  await put
  await expect(sheet).toBeHidden()
  await expect(page.getByText("New recovery kit saved")).toBeVisible()
})

test("Change passphrase: with Quick Unlock on, it confirms with Quick Unlock instead of the current passphrase", async ({ page }) => {
  await page.addInitScript(() => {
    const api = window.PublicKeyCredential as unknown as Record<string, unknown>
    api.isUserVerifyingPlatformAuthenticatorAvailable = async () => true
    api.getClientCapabilities = async () => ({ prf: true })
    // The person dismisses the prompt.
    Object.defineProperty(CredentialsContainer.prototype, "get", { configurable: true, value: async () => {
      ;(window as unknown as { quickUnlockAsked: number }).quickUnlockAsked = ((window as unknown as { quickUnlockAsked?: number }).quickUnlockAsked ?? 0) + 1
      throw new DOMException("The prompt was dismissed", "NotAllowedError")
    } })
  })
  await setupEncryptedFixture(page, false, { unlockGrace: true })
  await page.route("**/api/v1/me/vault/quick-unlock", (route) => route.fulfill({ json: { status: "enrolled", quick_unlock_id: "quick-1", profile_version: 1 } }))
  await page.route("**/api/v1/me/vault/quick-unlock/assertion/options", (route) => route.fulfill({ json: { challenge_id: 1, challenge: "AQID", rpId: "127.0.0.1", userVerification: "required", allowCredentials: [{ type: "public-key", id: "BAUG", transports: ["internal"] }] } }))
  let passphraseWrites = 0
  await page.route("**/api/v1/me/vault/passphrase", async (route) => { passphraseWrites++; await route.fulfill({ json: {} }) })
  // Reload so the app reads Quick Unlock as on; the unlock grace reopens the Vault.
  await reloadFromUnlockGrace(page)
  await openPrivacyAndVault(page)
  await expect(page.getByRole("region", { name: "How you unlock" }).getByRole("switch")).toBeChecked()

  await page.getByRole("region", { name: "How you unlock" }).getByRole("button", { name: /Passphrase/ }).click()
  const sheet = page.getByRole("dialog", { name: "Change passphrase" })
  await expect(sheet.getByText(/^You'll confirm with .+\. Your encrypted financial data stays the same\.$/)).toBeVisible()
  await expect(sheet.getByLabel("Current Vault passphrase")).toHaveCount(0)
  await sheet.getByLabel("New Vault passphrase", { exact: true }).fill("a brand new passphrase 2026")
  await sheet.getByLabel("Confirm new Vault passphrase").fill("a brand new passphrase 2026")
  await sheet.getByRole("button", { name: "Change passphrase" }).click()
  // The change asks for Quick Unlock, and nothing is written when it doesn't finish.
  await expect(sheet.getByRole("alert")).toHaveText(/didn't finish\. Try again\.$/)
  expect(await page.evaluate(() => (window as unknown as { quickUnlockAsked?: number }).quickUnlockAsked)).toBe(1)
  expect(passphraseWrites).toBe(0)

  await sheet.getByRole("button", { name: "Use your current passphrase instead" }).click()
  await sheet.getByLabel("Current Vault passphrase").fill(PASSPHRASE)
  await sheet.getByRole("button", { name: "Change passphrase" }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText("Passphrase changed")).toBeVisible()
  expect(passphraseWrites).toBe(1)
  await page.getByRole("region", { name: "How you unlock" }).getByRole("button", { name: /Passphrase/ }).click()
  // Opening it again starts with Quick Unlock.
  await expect(sheet.getByLabel("Current Vault passphrase")).toHaveCount(0)
  await expect(sheet.getByRole("button", { name: "Use your current passphrase instead" })).toBeVisible()
})
