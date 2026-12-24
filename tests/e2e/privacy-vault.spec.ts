import { expect, test, type Page } from "@playwright/test"
import type { DeviceSession } from "../../lib/api/devices"
import { openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

function device(id: string, patch: Partial<DeviceSession> = {}): DeviceSession {
  return { id, device_id: id, client_type: "web", label: id, created_at: "2026-11-01T10:00:00Z", last_seen_at: "2026-12-12T10:00:00Z", expires_at: "2027-01-12T10:00:00Z", revoked_at: null, is_current: false, status: "active", quick_unlock: { status: "not_enabled" }, ...patch }
}

async function openVault(page: Page, setupRoutes?: () => Promise<void>) {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00"))
  await setupEncryptedFixture(page, false, { unlockGrace: true })
  // Routes added later run first: anything not handled here falls through to the Vault fixture.
  await page.route("**/api/v1/me/devices", (route) => route.fulfill({ json: { items: [
    device("Safari on iPhone", { is_current: true }),
    device("Chrome on desktop"),
    device("Web browser", { status: "revoked", revoked_at: "2026-12-01T10:00:00Z" }),
  ] } }))
  await setupRoutes?.()
  await openSettings(page)
  await page.locator("main").getByRole("link", { name: /^Privacy & Vault/ }).click()
  await expect(page.getByRole("heading", { name: "Privacy & Vault", exact: true })).toBeVisible()
}

test("Privacy & Vault: status, how you unlock, devices and how privacy works", async ({ page }) => {
  await openVault(page)
  const status = page.getByTestId("vault-status")
  await expect(status).toContainText("Unlocked on this device")
  await expect(status).toContainText("Stays unlocked if you're back within 10 minutes")

  const unlockGroup = page.getByRole("region", { name: "How you unlock" })
  // Named for the device: Windows Hello in Chromium's desktop profile, Touch ID in WebKit's.
  await expect(unlockGroup.getByRole("switch", { name: /^(Windows Hello|Touch ID)$/ })).toBeVisible()
  await expect(unlockGroup.getByRole("button", { name: /^Passphrase\s*Change$/ })).toBeVisible()
  await expect(unlockGroup.getByRole("button", { name: /Recovery kit.*Make a new kit/ })).toBeVisible()
  await expect(page.locator("main").getByRole("link", { name: /^Devices/ }).getByTestId("settings-row-value")).toHaveText("2")

  const how = page.getByRole("region", { name: "How your privacy works" })
  await expect(how.getByRole("listitem")).toHaveText([/^Encrypted here\./, /^Only you hold the keys\./, /^Lose both, lose the data\./])

  await unlockGroup.getByRole("button", { name: /Passphrase/ }).click()
  await expect(page.getByRole("dialog", { name: "Change passphrase" })).toBeVisible()
})

test("Privacy & Vault: Turn off Quick Unlock uses the device-wide action", async ({ page }) => {
  await page.addInitScript(() => {
    const api = window.PublicKeyCredential as unknown as Record<string, unknown>
    api.isUserVerifyingPlatformAuthenticatorAvailable = async () => true
    api.getClientCapabilities = async () => ({ prf: true })
  })
  let enrolled = true
  let disableCalls = 0
  await openVault(page, async () => {
    await page.route("**/api/v1/me/vault/quick-unlock", async (route) => {
      if (route.request().method() === "DELETE") {
        disableCalls++
        enrolled = false
        await route.fulfill({ status: 204 })
        return
      }
      await route.fulfill({ json: {
        status: enrolled ? "enrolled" : "not_enrolled",
        quick_unlock_id: enrolled ? "quick-oldest" : null,
        profile_version: 1,
      } })
    })
    // Refresh the provider's status after overriding the shared fixture's default.
    await page.reload()
  })
  await expect(page.getByTestId("vault-status")).toContainText("Unlocked on this device")
  const quickUnlock = page.getByRole("region", { name: "How you unlock" }).getByRole("switch")
  await expect(quickUnlock).toBeChecked()
  await quickUnlock.click()
  const confirmation = page.getByRole("dialog", { name: /^Turn off (Windows Hello|Touch ID)\?$/ })
  await confirmation.getByRole("button", { name: "Turn off", exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(quickUnlock).not.toBeChecked()
  expect(disableCalls).toBe(1)
})

test("Privacy & Vault: the passphrase tray keeps its title while it closes and opens empty again", async ({ page }) => {
  await openVault(page)
  const open = page.getByRole("region", { name: "How you unlock" }).getByRole("button", { name: /Passphrase/ })
  await open.click()
  const sheet = page.getByRole("dialog", { name: "Change passphrase" })
  await sheet.getByLabel("Current Vault passphrase").fill("typed before closing")
  // Record every tray title shown from here until the tray is gone.
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { trayTitles: string[] }).trayTitles = seen
    new MutationObserver(() => document.querySelectorAll("[role=dialog] h2").forEach((h) => seen.push(h.textContent ?? ""))).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  await page.keyboard.press("Escape")
  await expect(sheet).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { trayTitles: string[] }).trayTitles)).not.toContain("Unlock your Vault")

  await open.click()
  await expect(page.getByRole("dialog", { name: "Change passphrase" }).getByLabel("Current Vault passphrase")).toHaveValue("")
})

test("Privacy & Vault: Lock now, then Unlock from the status card", async ({ page }) => {
  await openVault(page)
  const status = page.getByTestId("vault-status")
  await status.getByRole("button", { name: "Lock now" }).click()
  await expect(status).toContainText("Locked")
  await expect(status).toContainText("Unlock to see and change your budget on this device.")
  await expect(page.getByRole("region", { name: "How you unlock" }).getByRole("switch")).toBeDisabled()
  // This test browser has no Quick Unlock, which the row says rather than repeating the lock.
  await expect(page.getByRole("region", { name: "How you unlock" })).toContainText("Not available on this device")

  await status.getByRole("button", { name: "Unlock", exact: true }).click()
  const sheet = page.getByRole("dialog", { name: "Unlock your Vault" })
  await sheet.getByLabel("Vault passphrase", { exact: true }).fill("test v2 vault password 2026")
  await sheet.getByRole("button", { name: /^Unlock/ }).click()
  await expect(status).toContainText("Unlocked on this device")
})

test("Privacy & Vault: a recovery key typed by hand, in any case and spacing, restores the Vault", async ({ page }) => {
  const { recoveryCode } = await setupEncryptedFixture(page, false, { freshVault: true })
  expect(recoveryCode).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/)
  let newPassphraseWrap: unknown = null
  await page.route("**/api/v1/me/vault/passphrase", async (route) => {
    newPassphraseWrap = route.request().postDataJSON().passphrase_wrap
    await route.fulfill({ json: {} })
  })
  await page.route("**/api/v1/me/devices", (route) => route.fulfill({ json: { items: [device("Safari on iPhone", { is_current: true })] } }))
  await openSettings(page)
  await page.locator("main").getByRole("link", { name: /^Privacy & Vault/ }).click()
  const status = page.getByTestId("vault-status")
  await status.getByRole("button", { name: "Lock now" }).click()
  await status.getByRole("button", { name: "Unlock", exact: true }).click()
  await page.getByRole("dialog", { name: "Unlock your Vault" }).getByRole("button", { name: "Forgot passphrase? Use your recovery kit" }).click()

  const sheet = page.getByRole("dialog", { name: "Recover your Vault" })
  await sheet.getByLabel("Recovery key", { exact: true }).fill(recoveryCode!.toLowerCase().replace(/-/g, " "))
  await sheet.getByRole("button", { name: "Continue" }).click()
  await sheet.getByLabel("New Vault passphrase", { exact: true }).fill("a brand new passphrase 2026")
  await sheet.getByLabel("Confirm new Vault passphrase").fill("a brand new passphrase 2026")
  await sheet.getByRole("button", { name: "Restore Vault" }).click()
  await expect(status).toContainText("Unlocked on this device")
  expect(newPassphraseWrap).toMatchObject({ kdf: "PBKDF2", wrap_algorithm: "AES-KW" })
})
