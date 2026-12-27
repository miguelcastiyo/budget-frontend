import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import { reloadFromUnlockGrace, setupEncryptedFixture } from "./encrypted-fixture"

const PASSPHRASE = "maple orbit canvas river"
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1"

/** Counts what reaches the server's Vault endpoints. */
function watchVaultWrites(page: Page) {
  const writes: string[] = []
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname
    if (request.method() !== "GET" && /^\/api\/v1\/me\/vault(\/passphrase|\/recovery|\/quick-unlock\/.*)?$/.test(path)) writes.push(`${request.method()} ${path}`)
  })
  return writes
}

test("a new account is sent to setup, saves its kit, sets a passphrase and its income", async ({ page }) => {
  await setupEncryptedFixture(page, false, { skipSetup: true, showGetStarted: true })
  const writes = watchVaultWrites(page)
  await page.goto("/")
  await expect(page).toHaveURL(/\/onboarding$/)
  await expect(page.getByRole("heading", { name: "Only you can see your budget" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0)

  // A kit that was never finished is never valid: going back makes a new one, and nothing is stored yet.
  await page.getByRole("button", { name: "Get started" }).click()
  const kit = page.getByTestId("onboarding-kit")
  await expect(kit.getByRole("progressbar", { name: "Setup progress" })).toHaveAttribute("aria-valuenow", "1")
  const key = kit.getByLabel("Recovery key", { exact: true })
  await expect(key).toBeVisible({ timeout: 20000 })
  const firstKey = await key.getAttribute("data-recovery-key")
  expect(firstKey).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/)
  await expect(kit.getByText("test@example.test · ")).toBeVisible()
  await expect(kit.getByRole("button", { name: "Continue" })).toHaveCount(0)
  await kit.getByRole("button", { name: "Back" }).click()
  await page.getByRole("button", { name: "Get started" }).click()
  await expect(key).toBeVisible({ timeout: 20000 })
  const recoveryKey = (await key.getAttribute("data-recovery-key"))!
  expect(recoveryKey).not.toBe(firstKey)
  expect(writes).toEqual([])

  // Downloading the kit gives a PDF with the key on it, and unlocks Continue.
  const downloading = page.waitForEvent("download")
  await kit.getByRole("button", { name: "Download kit" }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe("Budget recovery kit.pdf")
  const pdf = (await readFile((await download.path())!)).toString("latin1")
  expect(pdf.startsWith("%PDF-1.4")).toBe(true)
  expect(pdf).toContain(`(${recoveryKey.split("-").slice(0, 4).join("  ")}) Tj`)
  await expect(kit.getByRole("status")).toContainText("Kit saved")
  await kit.getByRole("button", { name: "Continue" }).click()

  // This browser has no built-in authenticator, so a passphrase is the way in.
  const create = page.getByTestId("onboarding-passphrase")
  await expect(create.getByRole("heading", { name: "Create a passphrase" })).toBeVisible({ timeout: 20000 })
  expect(writes).toEqual(["POST /api/v1/me/vault"])
  await expect(create.getByRole("progressbar", { name: "Setup progress" })).toHaveAttribute("aria-valuenow", "2")
  await expect(create.getByText("2 of 3")).toBeVisible()
  await expect(create.getByRole("button", { name: /instead$/ })).toHaveCount(0)
  const field = create.getByLabel("Passphrase", { exact: true })
  await field.fill("short")
  await expect(create.getByRole("button", { name: "Save passphrase" })).toBeDisabled()
  await expect(create.getByRole("listitem").filter({ hasText: "12 or more characters" })).toContainText("(not yet)")
  await field.fill("passwordpassword")
  await expect(create.getByRole("listitem").filter({ hasText: "Not a common word or pattern" })).toContainText("(not yet)")
  await expect(create.getByRole("button", { name: "Save passphrase" })).toBeDisabled()
  await field.fill(PASSPHRASE)
  await expect(create.getByRole("button", { name: "Save passphrase" })).toBeEnabled()
  await create.getByRole("button", { name: "Hide passphrase" }).click()
  await expect(field).toHaveAttribute("type", "password")
  await create.getByRole("button", { name: "Save passphrase" }).click()

  // Income: one number, and a 50/30/20 plan from it.
  const income = page.getByTestId("onboarding-income")
  await expect(income.getByRole("heading", { name: "What do you take home each month?" })).toBeVisible({ timeout: 20000 })
  await expect(income.getByText("3 of 3")).toBeVisible()
  expect(writes).toEqual(["POST /api/v1/me/vault", "PUT /api/v1/me/vault/passphrase"])
  await expect(income.getByRole("button", { name: "Finish setup" })).toBeDisabled()
  // An amount that doesn't read cleanly is not taken as the first number in it.
  const takeHome = income.getByLabel("Monthly take-home pay")
  const plan = income.getByRole("region", { name: "Your starting plan" })
  await takeHome.fill("4.5.0")
  await expect(takeHome).toHaveAttribute("aria-invalid", "true")
  await expect(income.getByText("Enter an amount like 25 or 25.50.")).toBeVisible()
  await expect(income.getByRole("button", { name: "Finish setup" })).toBeDisabled()
  await expect(plan.getByRole("listitem").filter({ hasText: "Needs" })).toContainText("$0")
  // A decimal comma is refused too: "42,50" is not $4,250.
  await takeHome.fill("42,50")
  await expect(takeHome).toHaveAttribute("aria-invalid", "true")
  await expect(income.getByRole("button", { name: "Finish setup" })).toBeDisabled()
  await takeHome.fill("4,200")
  await expect(takeHome).toHaveAttribute("aria-invalid", "false")
  await expect(plan).toContainText("50 / 30 / 20")
  await expect(plan.getByRole("listitem").filter({ hasText: "Needs" })).toContainText("$2,100")
  await expect(plan.getByRole("listitem").filter({ hasText: "Wants" })).toContainText("$1,260")
  await expect(plan.getByRole("listitem").filter({ hasText: "Savings" })).toContainText("$840")
  await income.getByRole("button", { name: "Finish setup" }).click()

  // Overview, unlocked, says so once, and Get started has the budget ticked.
  await expect(page).toHaveURL(/\/$/, { timeout: 20000 })
  await expect(page.getByTestId("encrypted-vault-locked-boundary")).toHaveCount(0)
  await expect(page.getByText("You’re all set. Your budget is private.")).toBeVisible()
  const getStarted = page.getByRole("region", { name: "Get started" })
  await expect(getStarted).toContainText("1 of 4 done")
  await expect(getStarted.getByRole("listitem").filter({ hasText: "Set your monthly budget" })).toContainText("(done)")
  await expect(getStarted.getByRole("button", { name: /Log a purchase/ })).toBeVisible()
  await expect(getStarted.getByRole("button", { name: /Add bills that repeat/ })).toBeVisible()
  await expect(getStarted.getByRole("button", { name: /Bring in past spending/ })).toBeVisible()
  await expect(page.getByRole("region", { name: "To do" })).toHaveCount(0)
  const dismissed = page.waitForRequest((request) => request.url().endsWith("/api/v1/me/onboarding-state") && request.method() === "PATCH")
  await getStarted.getByRole("button", { name: "Hide Get started" }).click()
  expect((await dismissed).postDataJSON()).toEqual({ onboarding_dismissed: true })
  await expect(getStarted).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(localStorage).filter((name) => name.startsWith("budget.onboarding")))).toEqual([])
  // Without unlock grace, a reload locks it.
  await page.goto("/settings/vault")
  const status = page.getByTestId("vault-status")
  await expect(status).toContainText("Locked")
  await status.getByRole("button", { name: "Unlock", exact: true }).click()
  const sheet = page.getByRole("dialog", { name: "Unlock your Vault" })
  await sheet.getByLabel("Vault passphrase", { exact: true }).fill(PASSPHRASE)
  await sheet.getByRole("button", { name: /^Unlock/ }).click()
  await expect(status).toContainText("Unlocked on this device")
})

test.describe("on an iPhone", () => {
  test.use({ userAgent: IPHONE })

  test("Face ID is the recommended way in, and turning it on moves on to income", async ({ page }) => {
    await setupEncryptedFixture(page, false, { skipSetup: true, unlockGrace: true })
    // A stand-in for the phone's share sheet and Face ID: this test is about the flow, not WebAuthn.
    await page.addInitScript(() => {
      const state = window as unknown as { __shared?: string[] }
      state.__shared = []
      // Defined rather than assigned: WebKit ignores assignments to some of these.
      const stub = (target: object, name: string, value: unknown) => Object.defineProperty(target, name, { value, configurable: true, writable: true })
      stub(navigator, "canShare", () => true)
      stub(navigator, "share", async (data?: ShareData) => { state.__shared!.push(...(data?.files ?? []).map((file) => file.name)) })
      stub(PublicKeyCredential, "isUserVerifyingPlatformAuthenticatorAvailable", async () => true)
      stub(PublicKeyCredential, "getClientCapabilities", async () => ({ prf: true }))
      stub(CredentialsContainer.prototype, "create", async () => {
        const credential = Object.create(PublicKeyCredential.prototype)
        const bytes = (length: number, fill: number) => new Uint8Array(length).fill(fill).buffer
        Object.defineProperties(credential, {
          id: { value: "credential-1" },
          type: { value: "public-key" },
          rawId: { value: bytes(16, 1) },
          response: { value: { clientDataJSON: bytes(8, 2), attestationObject: bytes(8, 3), getTransports: () => ["internal"] } },
          getClientExtensionResults: { value: () => ({ prf: { enabled: true, results: { first: bytes(32, 7) } } }) },
        })
        return credential
      })
    })
    let enrolled: Record<string, unknown> | null = null
    await page.route("**/api/v1/me/vault/quick-unlock/registration/options", (route) => route.fulfill({ json: { challenge_id: "challenge-1", challenge: "AAAAAAAAAAAAAAAAAAAAAA", rp: { name: "Budget" }, user: { id: "dXNlci0x", name: "test@example.test", displayName: "Tester" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }] } }))
    await page.route("**/api/v1/me/vault/quick-unlock/registration/complete", (route) => { enrolled = route.request().postDataJSON(); return route.fulfill({ json: { status: "enrolled" } }) })

    await page.goto("/onboarding")
    await expect(page.getByText("After setup, Face ID unlocks it in a glance.")).toBeVisible()
    await page.getByRole("button", { name: "Get started" }).click()
    const kit = page.getByTestId("onboarding-kit")
    await expect(kit.getByLabel("Recovery key", { exact: true })).toBeVisible({ timeout: 20000 })
    const recoveryKey = await kit.locator("[data-recovery-key]").getAttribute("data-recovery-key")
    // On a phone, Download kit hands the PDF to the share sheet.
    await kit.getByRole("button", { name: "Download kit" }).click()
    await expect(kit.getByRole("status")).toContainText("Kit saved")
    expect(await page.evaluate(() => (window as unknown as { __shared: string[] }).__shared)).toEqual(["Budget recovery kit.pdf"])
    await kit.getByRole("button", { name: "Continue" }).click()

    const choice = page.getByTestId("onboarding-unlock")
    await expect(choice.getByRole("heading", { name: "How do you want to unlock?" })).toBeVisible({ timeout: 20000 })
    await expect(choice.getByRole("button", { name: "Back" })).toHaveCount(0)
    await expect(choice.getByRole("radio", { name: /Face ID/ })).toBeChecked()
    // Looking at the passphrase option and coming back.
    await choice.getByText("A passphrase", { exact: true }).click()
    await choice.getByRole("button", { name: "Continue" }).click()
    await page.getByTestId("onboarding-passphrase").getByRole("button", { name: "Use Face ID instead" }).click()
    await expect(choice.getByRole("radio", { name: /Face ID/ })).toBeChecked()

    // A reload here (iOS discarding the app in the background, say) asks for the kit's key once, then comes back.
    await page.reload()
    const confirm = page.getByTestId("onboarding-confirm-key")
    await confirm.getByLabel("Recovery key").fill(recoveryKey!)
    await confirm.getByRole("button", { name: "Continue" }).click()
    await expect(choice.getByRole("radio", { name: /Face ID/ })).toBeChecked()

    await choice.getByRole("button", { name: "Turn on Face ID" }).click()
    const income = page.getByTestId("onboarding-income")
    await expect(income).toBeVisible({ timeout: 20000 })
    // A reload while the Vault is still open comes back to the income step.
    await page.reload()
    await expect(income).toBeVisible({ timeout: 20000 })
    // The full income form and the split are there when asked for.
    await income.getByRole("button", { name: "Paid by the hour?" }).click()
    await expect(income.getByLabel("Hourly rate")).toBeVisible()
    await income.getByRole("button", { name: "Change the split" }).click()
    await expect(income.getByRole("region", { name: "Your starting plan" }).getByRole("button", { name: "Change the split" })).toHaveCount(0)
    await income.getByRole("button", { name: "Skip for now" }).click()
    await expect(page).toHaveURL(/\/$/, { timeout: 20000 })
    await expect(page.getByTestId("encrypted-vault-locked-boundary")).toHaveCount(0)
    expect(enrolled).toMatchObject({ challenge_id: "challenge-1", wrapped_vault_key: expect.any(String), prf_input: expect.any(String) })
  })
})

test("a reload partway asks for the recovery key once, then setup finishes, and the lock screen takes over once locked", async ({ page }) => {
  const { unlockGrace } = await setupEncryptedFixture(page, false, { skipSetup: true, unlockGrace: true })
  await page.goto("/onboarding")
  await page.getByRole("button", { name: "Get started" }).click()
  const kit = page.getByTestId("onboarding-kit")
  await expect(kit.getByLabel("Recovery key", { exact: true })).toBeVisible({ timeout: 20000 })
  const recoveryKey = await kit.locator("[data-recovery-key]").getAttribute("data-recovery-key")
  const downloading = page.waitForEvent("download")
  await kit.getByRole("button", { name: "Download kit" }).click()
  await downloading
  const graceStarted = page.waitForResponse((response) => response.url().endsWith("/api/v1/me/vault/unlock-grace") && response.request().method() === "POST")
  await kit.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("heading", { name: "Create a passphrase" })).toBeVisible({ timeout: 20000 })
  const { grace_id: graceId } = await (await graceStarted).json()

  // The Vault reopens from unlock grace, which can't change how it unlocks: the kit's key confirms it once.
  await reloadFromUnlockGrace(page, graceId)
  await expect(page).toHaveURL(/\/onboarding$/)
  const confirm = page.getByTestId("onboarding-confirm-key")
  await expect(confirm.getByRole("heading", { name: "Enter your recovery key" })).toBeVisible({ timeout: 20000 })
  await confirm.getByLabel("Recovery key").fill("0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000")
  await confirm.getByRole("button", { name: "Continue" }).click()
  await expect(confirm.getByRole("alert")).toHaveText("That key didn't match. Check it against your recovery kit.")
  await expect(confirm.getByRole("button", { name: "Continue" })).toBeEnabled()
  await confirm.getByLabel("Recovery key").fill(recoveryKey!.toLowerCase().replace(/-/g, " "))
  await confirm.getByRole("button", { name: "Continue" }).click()

  const create = page.getByTestId("onboarding-passphrase")
  await create.getByLabel("Passphrase", { exact: true }).fill(PASSPHRASE)
  await create.getByRole("button", { name: "Save passphrase" }).click()
  await expect(page.getByTestId("onboarding-income")).toBeVisible({ timeout: 20000 })

  unlockGrace.expire()
  await page.reload()
  await expect(page).toHaveURL(/\/$/, { timeout: 20000 })
  await expect(page.getByTestId("encrypted-vault-locked-boundary")).toContainText("Your Vault is locked")
  expect(await page.evaluate(() => Object.keys(localStorage).filter((name) => name.startsWith("budget.onboarding")))).toEqual([])
})

test("after saving a passphrase in setup, a reload comes back to the income step", async ({ page }) => {
  await setupEncryptedFixture(page, false, { skipSetup: true, unlockGrace: true })
  await page.goto("/onboarding")
  await page.getByRole("button", { name: "Get started" }).click()
  const kit = page.getByTestId("onboarding-kit")
  await expect(kit.getByLabel("Recovery key", { exact: true })).toBeVisible({ timeout: 20000 })
  const downloading = page.waitForEvent("download")
  await kit.getByRole("button", { name: "Download kit" }).click()
  await downloading
  const graceCreated = () => page.waitForResponse((response) => response.url().endsWith("/api/v1/me/vault/unlock-grace") && response.request().method() === "POST")
  const setupGrace = graceCreated()
  await kit.getByRole("button", { name: "Continue" }).click()
  const create = page.getByTestId("onboarding-passphrase")
  await create.getByLabel("Passphrase", { exact: true }).fill(PASSPHRASE)
  await setupGrace
  // Saving the passphrase ends the setup grace and starts a new one.
  const graceRestarted = graceCreated()
  await create.getByRole("button", { name: "Save passphrase" }).click()
  const income = page.getByTestId("onboarding-income")
  await expect(income).toBeVisible({ timeout: 20000 })
  const { grace_id: graceId } = await (await graceRestarted).json()
  await reloadFromUnlockGrace(page, graceId)
  await expect(page).toHaveURL(/\/onboarding$/)
  await expect(income).toBeVisible({ timeout: 20000 })
})

test("Settings and Privacy & Vault send an account without a Vault to setup", async ({ page }) => {
  await setupEncryptedFixture(page, false, { skipSetup: true })
  await page.goto("/settings")
  await page.getByRole("region", { name: "Vault setup" }).getByRole("link", { name: "Set up" }).click()
  await expect(page).toHaveURL(/\/onboarding$/)
  await page.goto("/settings/vault")
  await expect(page).toHaveURL(/\/onboarding$/)
  await expect(page.getByRole("heading", { name: "Only you can see your budget" })).toBeVisible()
})

test("an account that already has a Vault skips setup", async ({ page }) => {
  await setupEncryptedFixture(page, false)
  await page.goto("/onboarding")
  await expect(page).toHaveURL(/\/$/, { timeout: 20000 })
})
