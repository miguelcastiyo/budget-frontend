import { expect, test, type Page } from "@playwright/test"
import type { DeviceSession } from "../../lib/api/devices"
import { VAULT_PASSPHRASE, openSettings, reloadFromUnlockGrace, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

function device(id: string, patch: Partial<DeviceSession> = {}): DeviceSession {
  return { id, device_id: id, client_type: "web", label: id, created_at: "2026-11-01T10:00:00Z", last_seen_at: "2026-12-12T10:00:00Z", expires_at: "2027-01-12T10:00:00Z", revoked_at: null, is_current: false, status: "active", quick_unlock: { status: "not_enabled" }, ...patch }
}

/**
 * A platform authenticator that is there but whose prompts are cancelled. `window.__webauthn` counts
 * the Quick Unlock prompts (`get`) and setups (`create`) the page started.
 */
async function cancellingAuthenticator(page: Page) {
  await page.addInitScript(() => {
    const api = window.PublicKeyCredential as unknown as Record<string, unknown>
    api.isUserVerifyingPlatformAuthenticatorAvailable = async () => true
    api.getClientCapabilities = async () => ({ prf: true })
    const calls = { get: 0, create: 0 }
    Object.assign(window, { __webauthn: calls })
    const cancel = () => Promise.reject(new DOMException("The operation was cancelled.", "NotAllowedError"))
    // On the prototype: WebKit ignores plain assignment to navigator.credentials methods.
    Object.defineProperty(CredentialsContainer.prototype, "get", { configurable: true, value: () => { calls.get++; return cancel() } })
    Object.defineProperty(CredentialsContainer.prototype, "create", { configurable: true, value: () => { calls.create++; return cancel() } })
  })
}
const webauthnCalls = (page: Page) => page.evaluate(() => (window as unknown as { __webauthn: { get: number; create: number } }).__webauthn)

/** `freshVault` sets up a new Vault, so the fixture returns the recovery key its kit showed. */
async function openVault(page: Page, setupRoutes?: () => Promise<void>, options: { freshVault?: boolean } = {}) {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00"))
  const fixture = await setupEncryptedFixture(page, false, { unlockGrace: true, ...options })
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
  return fixture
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
  await cancellingAuthenticator(page)
  let enrolled = true
  let disableCalls = 0
  await openVault(page, async () => {
    await page.route("**/api/v1/me/vault/quick-unlock/assertion/options", (route) => route.fulfill({ json: { challenge_id: "qa-1", challenge: "AAAA", allowCredentials: [] } }))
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
    await reloadFromUnlockGrace(page)
  })
  await expect(page.getByTestId("vault-status")).toContainText("Unlocked on this device")
  const quickUnlock = page.getByRole("region", { name: "How you unlock" }).getByRole("switch")
  await expect(quickUnlock).toBeChecked()
  await quickUnlock.click()
  const confirmation = page.getByRole("dialog", { name: /^Turn off (Windows Hello|Touch ID)\?$/ })
  // Reopened from unlock grace, so there's no copyable key: turning off asks Quick Unlock one last time.
  await expect(confirmation).toContainText(/You'll confirm with (Windows Hello|Touch ID) one last time, so you can turn it back on without your passphrase\./)
  await confirmation.getByRole("button", { name: "Turn off", exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(quickUnlock).not.toBeChecked()
  // Cancelling that prompt still turns Quick Unlock off.
  expect(await webauthnCalls(page)).toEqual({ get: 1, create: 0 })
  expect(disableCalls).toBe(1)
  await expect(page.getByRole("status").filter({ hasText: /Quick Unlock|passphrase/ })).toHaveCount(0)
})

for (const method of ["passphrase", "recovery key"] as const) {
  test(`Privacy & Vault: turning Quick Unlock on without a copyable key asks for the ${method} in place`, async ({ page }) => {
    await cancellingAuthenticator(page)
    let registrationOptions = 0
    const { recoveryCode } = await openVault(page, async () => {
      await page.route("**/api/v1/me/vault/quick-unlock/registration/options", async (route) => {
        registrationOptions++
        await route.fulfill({ json: { challenge_id: "qr-1", challenge: "AAAA", rp: { name: "Budget" }, user: { id: "AAAA", name: "Budget user", displayName: "Budget user" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }] } })
      })
      // Reopen from unlock grace: the Vault is open with only its working key.
      await reloadFromUnlockGrace(page)
    }, { freshVault: method === "recovery key" })
    const status = page.getByTestId("vault-status")
    await expect(status).toContainText("Unlocked on this device")
    const quickUnlock = page.getByRole("region", { name: "How you unlock" }).getByRole("switch")
    await expect(quickUnlock).not.toBeChecked()
    await quickUnlock.click()

    const sheet = page.getByRole("dialog", { name: /^Turn on (Windows Hello|Touch ID)$/ })
    await expect(sheet).toContainText(/Enter your Vault passphrase to turn on (Windows Hello|Touch ID) on this device\./)
    expect(registrationOptions).toBe(0)
    let field = sheet.getByLabel("Vault passphrase", { exact: true })
    let wrong = "not the vault passphrase"
    let right = VAULT_PASSPHRASE
    if (method === "recovery key") {
      await sheet.getByRole("button", { name: "Use your recovery kit instead" }).click()
      await expect(sheet).toContainText(/Enter the key from your recovery kit to turn on/)
      field = sheet.getByLabel("Recovery key", { exact: true })
      wrong = "0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000"
      right = recoveryCode!.toLowerCase().replace(/-/g, " ")
    }
    await field.fill(wrong)
    await sheet.getByRole("button", { name: "Continue" }).click()
    await expect(sheet.getByRole("alert")).toHaveText(method === "passphrase" ? "That passphrase didn't match. Try again, or use your recovery kit." : "That recovery key didn't open your Vault. Check it, or use your newest kit.")
    // A wrong entry leaves the Vault open.
    await expect(status).toContainText("Unlocked on this device")

    await field.fill(right)
    await sheet.getByRole("button", { name: "Continue" }).click()
    await expect(sheet).toBeHidden()
    // Setup goes ahead with the copyable key; cancelling the device prompt leaves the switch off quietly.
    await expect.poll(() => webauthnCalls(page)).toEqual({ get: 0, create: 1 })
    expect(registrationOptions).toBe(1)
    await expect(quickUnlock).not.toBeChecked()
    await expect(quickUnlock).toBeEnabled()
    await expect(page.getByText(/Unlock your Vault with your passphrase once|Enter your Vault passphrase or recovery key/)).toHaveCount(0)
    await expect(status).toContainText("Unlocked on this device")
  })
}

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

test("Privacy & Vault: a wrong current passphrase leaves the Vault open, and later changes still work", async ({ page }) => {
  await openVault(page)
  const status = page.getByTestId("vault-status")
  const unlockGroup = page.getByRole("region", { name: "How you unlock" })
  const changePassphrase = async (current: string) => {
    await unlockGroup.getByRole("button", { name: /Passphrase/ }).click()
    const sheet = page.getByRole("dialog", { name: "Change passphrase" })
    await sheet.getByLabel("Current Vault passphrase").fill(current)
    await sheet.getByLabel("New Vault passphrase", { exact: true }).fill("a brand new passphrase 2026")
    await sheet.getByLabel("Confirm new Vault passphrase").fill("a brand new passphrase 2026")
    await sheet.getByRole("button", { name: "Change passphrase", exact: true }).click()
    return sheet
  }

  const sheet = await changePassphrase("not the vault passphrase")
  await expect(sheet.getByRole("alert")).toHaveText("That passphrase didn't match. Check it and try again.")
  await page.keyboard.press("Escape")
  await expect(sheet).toHaveCount(0)
  await expect(status).toContainText("Unlocked on this device")

  // The Vault kept its copyable key: a new kit is used without asking for the passphrase.
  await unlockGroup.getByRole("button", { name: /Recovery kit.*Make a new kit/ }).click()
  const kit = page.getByRole("dialog", { name: "Make a new kit" })
  await kit.getByRole("button", { name: "Download kit" }).click()
  await kit.getByRole("button", { name: "Use this kit" }).click()
  await expect(kit).toBeHidden()
  await expect(page.getByText("New recovery kit saved")).toBeVisible()

  await changePassphrase(VAULT_PASSPHRASE)
  await expect(page.getByRole("dialog", { name: "Change passphrase" })).toBeHidden()
  await expect(page.getByText("Passphrase changed")).toBeVisible()
  await expect(status).toContainText("Unlocked on this device")
})

test("Privacy & Vault: a wrong passphrase for a new kit leaves the Vault open", async ({ page }) => {
  // Reopen from unlock grace: the Vault is open with only its working key, so the kit asks for the passphrase.
  await openVault(page, () => reloadFromUnlockGrace(page))
  const status = page.getByTestId("vault-status")
  await expect(status).toContainText("Unlocked on this device")
  let recoveryPuts = 0
  page.on("request", (request) => { if (request.url().endsWith("/api/v1/me/vault/recovery") && request.method() === "PUT") recoveryPuts++ })

  await page.getByRole("region", { name: "How you unlock" }).getByRole("button", { name: /Recovery kit.*Make a new kit/ }).click()
  const kit = page.getByRole("dialog", { name: "Make a new kit" })
  await kit.getByRole("button", { name: "Download kit" }).click()
  await kit.getByRole("button", { name: "Use this kit" }).click()
  await expect(kit.getByText("Enter your Vault passphrase to switch to the new kit.")).toBeVisible()

  await kit.getByLabel("Vault passphrase", { exact: true }).fill("not the vault passphrase")
  await kit.getByRole("button", { name: "Use this kit" }).click()
  await expect(kit.getByRole("alert")).toHaveText("That passphrase didn't match. Check it and try again.")
  await expect(status).toContainText("Unlocked on this device")
  expect(recoveryPuts).toBe(0)

  await kit.getByLabel("Vault passphrase", { exact: true }).fill(VAULT_PASSPHRASE)
  await kit.getByRole("button", { name: "Use this kit" }).click()
  await expect(kit).toBeHidden()
  await expect(page.getByText("New recovery kit saved")).toBeVisible()
  expect(recoveryPuts).toBe(1)
  await expect(status).toContainText("Unlocked on this device")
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
