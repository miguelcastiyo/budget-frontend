import { randomBytes } from "node:crypto"
import { expect, type Locator, type Page } from "@playwright/test"

export async function enterQuickCaptureAmount(form: Locator, amount: string) {
  await form.getByLabel("Amount", { exact: true }).fill(amount)
}

export async function openInsights(page: Page) {
  await page.getByRole("link", { name: "Insights", exact: true }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/insights$/)
}

export async function openSettings(page: Page) {
  await page.getByRole("link", { name: "Settings", exact: true }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/settings$/)
}

export async function openActivity(page: Page) {
  await page.getByRole("link", { name: /^(Transactions|Activity)$/ }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/transactions/)
}

export async function openOverview(page: Page) {
  await page.getByRole("link", { name: "Overview", exact: true }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/$/)
}

export async function openReview(page: Page) {
  await page.getByRole("link", { name: /Review/ }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/review$/)
}

export type UnlockGraceServer = {
  /** Calls in order, e.g. "create", "redeem:<id>", "activity:<id>", "delete". */
  calls: string[]
  /** Server-side expiry (idle timeout, max age, session end): redeem and activity then answer 404. */
  expire: () => void
  /** The grace key the server issued last, to assert it never reaches device storage. */
  lastGraceKey: () => string | null
}

export const VAULT_PASSPHRASE = "test v2 vault password 2026"

/** The device half of the unlock grace this browser stores, or null. */
export function storedUnlockGrace(page: Page) {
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

/**
 * Reloads to reopen the Vault from unlock grace. The grace is stored in the background after an unlock,
 * so this waits until it is on the device; a reload before that lands on the lock screen. Pass `graceId`
 * when a new grace replaces one already stored, so the old one, cleared in the background, doesn't count.
 */
export async function reloadFromUnlockGrace(page: Page, graceId?: string) {
  await expect.poll(async () => {
    const stored = await storedUnlockGrace(page)
    return graceId === undefined ? stored !== null : stored?.grace_id === graceId
  }).toBe(true)
  await page.reload()
}
// Vault setup is slow (key derivation and the setup flow's screens), so each worker runs it once: the first
// test creates the Vault through the setup flow and later tests start from a copy of the
// metadata it stored. Setup writes no records, so nothing else carries over. Every test still
// unlocks with the passphrase.
let preparedVault: Record<string, unknown> | null = null

/**
 * `unlockGrace: true` mocks the unlock-grace endpoints. Without it they answer
 * 404 like a server with the feature disabled. `role` sets the signed-in account's role (member by default).
 * `accent` is the stored accent preset; without it the profile has none, like a backend that predates accents.
 * `freshVault: true` runs the setup screens even when this worker already has a Vault, and returns
 * the recovery code they showed as `recoveryCode`. `skipSetup: true` mocks the backend for an account
 * that still needs setup and returns at once, for a test that drives the setup flow itself.
 * `showGetStarted: true` reports Get started as not dismissed, so Overview can show it.
 */
export async function setupEncryptedFixture(page: Page, capture: boolean, options: { unlockGrace?: boolean; role?: "owner" | "admin" | "member"; accent?: string; freshVault?: boolean; skipSetup?: boolean; showGetStarted?: boolean } = {}) {
  const grace = { calls: [] as string[], current: null as { id: string; key: string } | null, lastKey: null as string | null, sequence: 0 }
  const graceUnavailable = { status: 404, json: { error: { code: "UNLOCK_GRACE_UNAVAILABLE", message: "Unlock grace is unavailable." } } }
  const graceBody = (current: { id: string; key: string }) => ({ grace_id: current.id, grace_key: current.key, idle_timeout_seconds: 600, expires_at: "2099-01-01T00:00:00Z" })
  let metadata: Record<string, unknown> | null = preparedVault && !options.freshVault && !options.skipSetup ? structuredClone(preparedVault) : null
  let recoveryCode: string | null = null
  let sequence = 0
  const records: Record<string, unknown>[] = []
  const bodies: string[] = []
  const batches = new Map<string, Record<string, unknown>[]>()
  let failRequests = 0
  let failBeforeCommit = 0
  await page.addInitScript(() => { localStorage.setItem("budget.csrf_token", "test-token") })
  await page.route("**/api/pending-capabilities", route => route.fulfill({ json: { capture, recovery: capture } }))
  await page.route("**/api/v1/**", async route => {
    const req = route.request()
    const pathname = new URL(req.url()).pathname
    if (pathname === "/api/v1/me") return route.fulfill({ json: { id: "test-v2", email: "test@example.test", display_name: "Tester", avatar_url: null, role: options.role ?? "member", onboarding_complete: true, email_verified: true, user_preferences: { appearance: { theme: "light", ...(options.accent ? { accent: options.accent } : {}) }, onboarding: { dismissed: true } } } })
    if (pathname === "/api/v1/me/auth-methods") return route.fulfill({ json: { methods: [] } })
    if (pathname === "/api/v1/me/setup-status") return route.fulfill({ json: { budget_profile_complete: false, onboarding_dismissed: !options.showGetStarted, setup_tasks: [] } })
    if (pathname === "/api/v1/me/privacy") return route.fulfill({ json: { financial_privacy_state: metadata ? "encrypted" : "vault_setup_required" } })
    if (pathname === "/api/v1/me/vault/quick-unlock") return route.fulfill({ json: { status: "not_enrolled" } })
    if (pathname.startsWith("/api/v1/me/vault/unlock-grace")) {
      if (!options.unlockGrace) return route.fulfill(graceUnavailable)
      const [, graceId, action] = pathname.slice("/api/v1/me/vault/unlock-grace".length).split("/")
      if (!graceId && req.method() === "POST") {
        grace.calls.push("create")
        grace.current = { id: `grace-${++grace.sequence}`, key: randomBytes(32).toString("base64url") }
        grace.lastKey = grace.current.key
        return route.fulfill({ status: 201, json: graceBody(grace.current) })
      }
      if (!graceId && req.method() === "DELETE") { grace.calls.push("delete"); grace.current = null; return route.fulfill({ status: 204 }) }
      grace.calls.push(`${action}:${graceId}`)
      if (!grace.current || grace.current.id !== graceId) return route.fulfill(graceUnavailable)
      if (action === "redeem") return route.fulfill({ json: graceBody(grace.current) })
      if (action === "activity") return route.fulfill({ status: 204 })
      return route.fulfill(graceUnavailable)
    }
    if (pathname === "/api/v1/me/vault" && req.method() === "POST") {
      const body = req.postDataJSON()
      metadata = { vault_id: "test-vault", crypto_profile_version: body.crypto_profile_version, passphrase: body.passphrase_wrap, recovery: body.recovery_wrap }
      return route.fulfill({ json: metadata })
    }
    if (pathname === "/api/v1/me/vault/passphrase" && req.method() === "PUT" && metadata) {
      metadata = { ...metadata, passphrase: req.postDataJSON().passphrase_wrap }
      return route.fulfill({ json: metadata })
    }
    if (pathname === "/api/v1/me/vault/recovery" && req.method() === "PUT" && metadata) {
      metadata = { ...metadata, recovery: req.postDataJSON().recovery_wrap }
      return route.fulfill({ json: metadata })
    }
    if (pathname === "/api/v1/me/vault" && metadata) return route.fulfill({ json: metadata })
    if (pathname === "/api/v1/me/encrypted-records/sync") return route.fulfill({ json: { changes: records, next_cursor: String(sequence), has_more: false } })
    if (pathname === "/api/v1/me/encrypted-records" && req.method() === "POST") {
      const body = req.postDataJSON() as { envelope: Record<string, unknown> }
      const record = { ...body.envelope, sync_sequence: String(++sequence), deleted: false }
      records.push(record)
      return route.fulfill({ json: record })
    }
    if (pathname.startsWith("/api/v1/me/encrypted-records/") && (req.method() === "PUT" || req.method() === "DELETE")) {
      const body = req.postDataJSON() as { envelope?: Record<string, unknown>; expected_revision: number }
      const id = decodeURIComponent(pathname.split("/").at(-1)!)
      const record = req.method() === "PUT" ? { ...body.envelope, sync_sequence: String(++sequence), deleted: false } : { vault_id: "test-vault", record_id: id, envelope_version: 1, record_revision: body.expected_revision + 1, sync_sequence: String(++sequence), deleted: true }
      records.push(record)
      return route.fulfill({ json: record })
    }
    if (pathname === "/api/v1/me/encrypted-records/batch") {
      const serialized = req.postData() ?? ""
      bodies.push(serialized)
      if (failBeforeCommit > 0) { failBeforeCommit--; return route.abort("failed") }
      const body = req.postDataJSON() as { idempotency_key: string; creates: { envelope: Record<string, unknown> }[]; updates: { envelope: Record<string, unknown>; expected_revision: number }[]; tombstones: { record_id: string; expected_revision: number }[] }
      let created = batches.get(body.idempotency_key)
      if (!created) {
        const latest = (id: unknown) => records.findLast((record) => record.record_id === id)
        const conflict = body.creates.some((item) => latest(item.envelope.record_id)) || body.updates.some((item) => { const current = latest(item.envelope.record_id); return !current || current.deleted || current.record_revision !== item.expected_revision }) || (body.tombstones ?? []).some((item) => { const current = latest(item.record_id); return !current || current.deleted || current.record_revision !== item.expected_revision })
        if (conflict) return route.fulfill({ status: 409, json: { error: { code: "ENCRYPTED_RECORD_REVISION_CONFLICT", message: "Encrypted record revision conflict" } } })
        created = [...body.creates, ...body.updates].map(item => ({ ...item.envelope, sync_sequence: String(++sequence), deleted: false })); for (const item of body.tombstones ?? []) created.push({ vault_id: "test-vault", record_id: item.record_id, envelope_version: 1, record_revision: item.expected_revision + 1, sync_sequence: String(++sequence), deleted: true }); batches.set(body.idempotency_key, created); records.push(...created)
      }
      if (failRequests > 0) { failRequests--; return route.abort("failed") }
      return route.fulfill({ json: { records: created, idempotent: false } })
    }
    return route.fulfill({ status: 404, json: {} })
  })
  const unlockGrace: UnlockGraceServer = { calls: grace.calls, expire: () => { grace.current = null }, lastGraceKey: () => grace.lastKey }
  const controls = { records, bodies, unlockGrace, failNext: (count: number) => { failRequests = count }, failBeforeNext: (count: number) => { failBeforeCommit = count } }
  if (options.skipSetup) return { ...controls, recoveryCode }
  if (!metadata) {
    await page.goto("/onboarding")
    const graceStarted = page.waitForResponse((response) => response.url().endsWith("/api/v1/me/vault/unlock-grace") && response.request().method() === "POST")
    recoveryCode = await completeOnboarding(page, VAULT_PASSPHRASE)
    await graceStarted
    // Each test starts from the lock screen, with no unlock grace left over from setup: the server forgets it.
    grace.calls.length = 0
    grace.current = null
    grace.lastKey = null
    grace.sequence = 0
    await page.goto("/settings", { waitUntil: "domcontentloaded" })
    await expect(page.getByText("Appearance", { exact: true })).toBeVisible({ timeout: 20000 })
    preparedVault ??= structuredClone(metadata)
  }
  await page.goto("/")
  await page.getByRole("button", { name: "Use Vault passphrase" }).click()
  await page.getByLabel("Vault passphrase", { exact: true }).fill(VAULT_PASSPHRASE)
  await page.getByRole("button", { name: "Unlock Vault" }).click()
  await expect(page.getByRole("link", { name: "Overview", exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 })
  return { ...controls, recoveryCode }
}

/**
 * From the setup flow's first screen to Overview on the passphrase path: Get started, download the kit,
 * Continue, then the passphrase (choosing it first where the device offers Quick Unlock), then Skip for now
 * on the income step.
 * Returns the recovery key the kit showed.
 */
export async function completeOnboarding(page: Page, passphrase: string): Promise<string> {
  await page.getByRole("button", { name: "Get started" }).click()
  const key = page.getByLabel("Recovery key", { exact: true })
  await expect(key).toBeVisible({ timeout: 20000 })
  const recoveryKey = (await key.getAttribute("data-recovery-key"))!
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download kit" }).click()
  await download
  await page.getByRole("button", { name: "Continue", exact: true }).click()
  const choice = page.getByTestId("onboarding-unlock")
  const create = page.getByTestId("onboarding-passphrase")
  await expect(choice.or(create)).toBeVisible({ timeout: 20000 })
  if (await choice.isVisible()) {
    await choice.getByText("A passphrase", { exact: true }).click()
    await page.getByRole("button", { name: "Continue", exact: true }).click()
  }
  await create.getByLabel("Passphrase", { exact: true }).fill(passphrase)
  await create.getByRole("button", { name: "Save passphrase" }).click()
  await page.getByTestId("onboarding-income").getByRole("button", { name: "Skip for now" }).click()
  await expect(page).toHaveURL(/\/$/, { timeout: 20000 })
  return recoveryKey
}
