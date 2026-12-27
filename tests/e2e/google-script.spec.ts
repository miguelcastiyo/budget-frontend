import { expect, test, type Page } from "@playwright/test"
import { openSettings, setupEncryptedFixture } from "./encrypted-fixture"

// Google's sign-in script can read the whole page, so it loads only where a Google button shows, and is out of
// memory before the Vault opens. `npm run e2e:serve` sets a placeholder client id so the buttons exist.

const user = { id: "google-1", email: "tester@example.test", display_name: "Tester", avatar_url: null, role: "member", onboarding_complete: true, email_verified: true, user_preferences: { appearance: { theme: "light" }, onboarding: { dismissed: true } } }

/** A stand-in for Google's script: its button answers with a token. Returns how often it was requested. */
async function stubGoogle(page: Page) {
  const loads = { count: 0 }
  await page.route("https://accounts.google.com/**", (route) => {
    loads.count += 1
    return route.fulfill({ contentType: "text/javascript", body: `
      let options
      window.google = { accounts: { id: {
        initialize: (value) => { options = value },
        renderButton: (parent) => { const button = document.createElement("button"); button.type = "button"; button.textContent = "Google stub"; button.onclick = () => options.callback({ credential: "id-token" }); parent.replaceChildren(button) },
      } } }` })
  })
  return loads
}
const googleInMemory = (page: Page) => page.evaluate(() => "google" in window)

async function mockAccount(page: Page, signedIn: boolean) {
  const state = { signedIn }
  await page.route("**/api/pending-capabilities", (route) => route.fulfill({ json: { capture: false, recovery: false } }))
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "")
    if (path === "/auth/sessions/google/options") return route.fulfill({ json: { challenge_id: "c1", nonce: "n1", expires_at: "2099-01-01T00:00:00Z" } })
    if (path === "/auth/sessions/google" || path === "/auth/sessions/password") {
      state.signedIn = true
      return route.fulfill({ json: { user, session: { session_id: "s1", expires_at: "2099-01-01T00:00:00Z", csrf_token: "csrf" } } })
    }
    if (!state.signedIn) return route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED", message: "Not signed in" } } })
    if (path === "/auth/sessions/current") return route.fulfill({ json: { csrf_token: "csrf", user, session: { session_id: "s1", expires_at: "2099-01-01T00:00:00Z", csrf_token: "csrf" } } })
    if (path === "/me") return route.fulfill({ json: { ...user, created_at: "2026-01-01T00:00:00Z" } })
    if (path === "/me/auth-methods") return route.fulfill({ json: { methods: [] } })
    if (path === "/me/setup-status") return route.fulfill({ json: { budget_profile_complete: false, onboarding_dismissed: true, setup_tasks: [] } })
    if (path === "/me/privacy") return route.fulfill({ json: { financial_privacy_state: "vault_setup_required" } })
    if (path === "/me/vault/quick-unlock") return route.fulfill({ json: { status: "not_enrolled" } })
    return route.fulfill({ status: 404, json: {} })
  })
}

for (const method of ["Google", "a password"]) {
  test(`signing in with ${method} leaves Google's script behind`, async ({ page }) => {
    const loads = await stubGoogle(page)
    await mockAccount(page, false)
    await page.goto("/sign-in?returnTo=%2Fsettings")
    const google = page.getByRole("button", { name: "Google stub" })
    await expect(google).toBeVisible()
    expect(await googleInMemory(page)).toBe(true)
    if (method === "Google") await google.click()
    else {
      await page.getByText("Sign in with email and password").click()
      await page.locator("#email").fill("tester@example.test")
      await page.locator("#password").fill("correct horse battery")
      await page.locator("#password").press("Enter")
    }
    await expect(page).toHaveURL(/\/settings$/, { timeout: 20000 })
    await expect(page.getByText("Appearance", { exact: true })).toBeVisible()
    expect(await googleInMemory(page)).toBe(false)
    expect(loads.count).toBe(1)
  })
}

test("opening the sign-in page while signed in leaves Google's script behind too", async ({ page }) => {
  await stubGoogle(page)
  await mockAccount(page, true)
  await page.goto("/sign-in?returnTo=%2Fsettings")
  await expect(page).toHaveURL(/\/settings$/, { timeout: 20000 })
  await expect(page.getByText("Appearance", { exact: true })).toBeVisible()
  expect(await googleInMemory(page)).toBe(false)
})

test("with the Vault open, the script loads only once Google is chosen", async ({ page }) => {
  test.setTimeout(90000)
  const loads = await stubGoogle(page)
  await setupEncryptedFixture(page, false)
  const method = (type: "password" | "google") => ({ type, provider_email: null, connected_at: null, last_used_at: null, can_remove: false })
  let methods = [method("password")]
  await page.route("**/api/v1/me/auth-methods", (route) => route.fulfill({ json: { methods } }))
  await page.route("**/api/v1/me/passkeys", (route) => route.fulfill({ json: { passkeys: [] } }))
  await page.route("**/api/v1/auth/sessions/reauth/google/options", (route) => route.fulfill({ json: { challenge_id: "c1", nonce: "n1", expires_at: "2099-01-01T00:00:00Z" } }))
  await page.route("**/api/v1/me/email-change/request", (route) => route.fulfill({ status: 403, json: { error: { code: "RECENT_AUTH_REQUIRED", message: "Recent sign-in required" } } }))
  const stubButton = page.getByRole("button", { name: "Google stub" })
  const openProfile = async () => {
    await page.reload()
    await expect(page.getByText("Appearance", { exact: true })).toBeVisible({ timeout: 20000 })
    await page.getByRole("button", { name: /Tester/ }).filter({ visible: true }).first().click()
    return page.getByRole("dialog", { name: "Edit profile" })
  }
  await openSettings(page)

  // Edit profile: nothing until Connect Google is chosen.
  let profile = await openProfile()
  await expect(profile.getByText("Connect Google sign-in")).toBeVisible()
  expect(loads.count).toBe(0)
  await profile.getByRole("button", { name: "Continue with Google" }).click()
  await expect(stubButton).toBeVisible()
  expect(loads.count).toBe(1)

  // Confirm your sign-in: with a password to use instead, nothing until Use Google is chosen.
  methods = [method("password"), method("google")]
  profile = await openProfile()
  await profile.getByRole("button", { name: "Change", exact: true }).first().click()
  await profile.getByPlaceholder("you@example.com").fill("new@example.test")
  await profile.getByRole("button", { name: "Send code" }).click()
  const confirm = page.getByRole("dialog", { name: "Confirm your sign-in" })
  await expect(confirm.getByLabel("Account password")).toBeVisible()
  await expect(confirm.getByRole("button", { name: "Use Google" })).toBeVisible()
  expect(await googleInMemory(page)).toBe(false)
  await confirm.getByRole("button", { name: "Use Google" }).click()
  await expect(stubButton).toBeVisible()
  expect(loads.count).toBe(2)
})

test("an account with only Google gets Google's button at once when confirming", async ({ page }) => {
  test.setTimeout(60000)
  await stubGoogle(page)
  await setupEncryptedFixture(page, false)
  await page.route("**/api/v1/me/auth-methods", (route) => route.fulfill({ json: { methods: [{ type: "google", provider_email: "tester@example.test", connected_at: null, last_used_at: null, can_remove: false }] } }))
  await page.route("**/api/v1/me/passkeys", (route) => route.fulfill({ json: { passkeys: [] } }))
  await page.route("**/api/v1/auth/sessions/reauth/google/options", (route) => route.fulfill({ json: { challenge_id: "c1", nonce: "n1", expires_at: "2099-01-01T00:00:00Z" } }))
  const device = { id: "dev-old", device_id: "dev-old", client_type: "web", label: "Old iPhone", created_at: "2026-01-01T00:00:00Z", last_seen_at: "2026-01-01T00:00:00Z", expires_at: "2026-01-08T00:00:00Z", revoked_at: null, is_current: false, status: "active", quick_unlock: { status: "not_enabled" } }
  let removals = 0
  await page.route("**/api/v1/me/devices**", (route) => {
    if (route.request().method() !== "DELETE") return route.fulfill({ json: { items: [device] } })
    removals += 1
    return removals === 1
      ? route.fulfill({ status: 403, json: { error: { code: "RECENT_AUTH_REQUIRED", message: "Recent sign-in required", details: [] } } })
      : route.fulfill({ json: { status: "removed", device_id: "dev-old", current_device: false } })
  })
  const proofs: unknown[] = []
  await page.route("**/api/v1/auth/sessions/reauth", (route) => { proofs.push(route.request().postDataJSON()); return route.fulfill({ json: { status: "reauthenticated" } }) })

  await page.goto("/settings/vault/devices")
  await page.getByRole("button", { name: "Remove Old iPhone" }).click()
  await page.getByRole("dialog", { name: "Remove this device?" }).getByRole("button", { name: "Remove Old iPhone" }).click()
  await expect(page.getByRole("button", { name: "Use Google" })).toHaveCount(0)
  await page.getByRole("button", { name: "Google stub" }).click()
  await expect.poll(() => removals).toBe(2)
  expect(proofs).toEqual([{ method: "google", google_id_token: "id-token", challenge_id: "c1" }])
})
