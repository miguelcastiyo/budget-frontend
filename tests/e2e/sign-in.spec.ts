import { expect, test, type Page } from "@playwright/test"

const user = { id: "signin-1", email: "tester@example.test", display_name: "Tester", avatar_url: null, role: "member", onboarding_complete: true, email_verified: true, user_preferences: { appearance: { theme: "light" }, onboarding: { dismissed: true } } }
const methods = [{ type: "password", provider_email: null, connected_at: null, last_used_at: null, can_remove: false }]

/** A backend where nobody is signed in until the password sign-in succeeds. */
async function mockBackend(page: Page, options: { failSetupStatusAfterSignIn?: boolean } = {}) {
  let signedIn = false
  const calls: string[] = []
  await page.route("**/api/pending-capabilities", (route) => route.fulfill({ json: { capture: false, recovery: false } }))
  await page.route("**/api/v1/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname
    calls.push(pathname)
    if (pathname === "/api/v1/auth/sessions/password") {
      signedIn = true
      return route.fulfill({ json: { user, session: { session_id: "s1", expires_at: "2099-01-01T00:00:00Z", csrf_token: "csrf" } } })
    }
    if (!signedIn) return route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED", message: "Not signed in" } } })
    if (pathname === "/api/v1/me") return route.fulfill({ json: { ...user, created_at: "2026-01-01T00:00:00Z" } })
    if (pathname === "/api/v1/me/auth-methods") return route.fulfill({ json: { methods } })
    if (pathname === "/api/v1/me/setup-status") {
      if (options.failSetupStatusAfterSignIn) return route.abort("failed")
      return route.fulfill({ json: { budget_profile_complete: false, onboarding_dismissed: true, setup_tasks: [] } })
    }
    if (pathname === "/api/v1/me/privacy") return route.fulfill({ json: { financial_privacy_state: "vault_setup_required" } })
    if (pathname === "/api/v1/me/vault/quick-unlock") return route.fulfill({ json: { status: "not_enrolled" } })
    if (pathname.startsWith("/api/v1/me/vault/unlock-grace")) return route.fulfill({ status: 404, json: { error: { code: "UNLOCK_GRACE_UNAVAILABLE", message: "Unavailable" } } })
    return route.fulfill({ status: 404, json: {} })
  })
  return calls
}

async function signIn(page: Page, returnTo?: string) {
  await page.goto(returnTo ? `/sign-in?returnTo=${encodeURIComponent(returnTo)}` : "/sign-in")
  await page.getByText("Sign in with email and password").click()
  await page.locator("#email").fill("tester@example.test")
  await page.locator("#password").fill("correct horse battery")
  await page.locator("#password").press("Enter")
}

test("after signing in, the account's sign-in methods are known without a reload", async ({ page }) => {
  test.setTimeout(60000)
  await mockBackend(page)
  await page.setViewportSize({ width: 375, height: 667 })
  // Client-side navigation only, straight to Settings after signing in: a reload would load the methods anyway.
  await signIn(page, "/settings")
  await expect(page).toHaveURL(/\/settings$/, { timeout: 20000 })
  await page.getByRole("button", { name: /Tester/ }).filter({ visible: true }).first().click()
  const profile = page.getByRole("dialog", { name: "Edit profile" })
  await expect(profile.getByText("Sign-in methods")).toBeVisible()
  await expect(profile.getByText("Password", { exact: true })).toBeVisible()
  await expect(profile.getByRole("button", { name: "Add password" })).toHaveCount(0)
})

test("a sign-in that worked is not reported as failed when a follow-up request does", async ({ page }) => {
  test.setTimeout(60000)
  await mockBackend(page, { failSetupStatusAfterSignIn: true })
  // The page leaves /sign-in either way, so watch for the error appearing even briefly.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.body?.innerText.includes("Unable to sign in")) (window as unknown as { sawSignInError: boolean }).sawSignInError = true
    }).observe(document, { childList: true, subtree: true, characterData: true })
  })
  await signIn(page)
  // A new account goes on to setting up its Vault.
  await expect(page.getByRole("heading", { name: "Only you can see your budget" })).toBeVisible({ timeout: 20000 })
  await expect(page).toHaveURL(/\/onboarding$/)
  expect(await page.evaluate(() => (window as unknown as { sawSignInError?: boolean }).sawSignInError ?? false)).toBe(false)
})

/** A signed-out backend that answers the two password-reset calls and records what they were sent. */
async function mockPasswordReset(page: Page, reply: { request?: { status: number; json: unknown }; confirm?: { status: number; json: unknown } }) {
  const sent: Record<string, unknown> = {}
  await page.route("**/api/pending-capabilities", (route) => route.fulfill({ json: { capture: false, recovery: false } }))
  await page.route("**/api/v1/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname === "/api/v1/auth/password-reset/request" && reply.request) { sent.request = route.request().postDataJSON(); return route.fulfill(reply.request) }
    if (pathname === "/api/v1/auth/password-reset/confirm" && reply.confirm) { sent.confirm = route.request().postDataJSON(); return route.fulfill(reply.confirm) }
    return route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED", message: "Not signed in" } } })
  })
  return sent
}

test("Password reset: asking for a link shows the answer, or the error, under the form", async ({ page }) => {
  const sent = await mockPasswordReset(page, { request: { status: 200, json: { message: "If that email can sign in with a password, a link is on its way." } } })
  await page.goto("/password-reset")
  await expect(page.getByRole("heading", { name: "Reset Password" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in")
  const send = page.getByRole("button", { name: "Send Reset Link" })
  await expect(send).toBeDisabled()
  await page.getByLabel("Email").fill("tester@example.test")
  await send.click()
  await expect(page.getByRole("main").getByRole("status")).toHaveText("If that email can sign in with a password, a link is on its way.")
  expect(sent.request).toEqual({ email: "tester@example.test" })

  await page.unrouteAll({ behavior: "wait" })
  await mockPasswordReset(page, { request: { status: 429, json: { error: { code: "RATE_LIMITED", message: "Too many requests. Try again later." } } } })
  await send.click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Too many requests. Try again later.")
  await expect(page.getByRole("main").getByRole("status")).toHaveCount(0)
})

test("Password reset: a new password has to match and be long enough, then the link's token sets it", async ({ page }) => {
  const sent = await mockPasswordReset(page, { confirm: { status: 200, json: { message: "Your password was reset." } } })
  await page.goto("/password-reset/reset-token-1")
  await expect(page.getByRole("heading", { name: "Choose New Password" })).toBeVisible()
  await page.getByLabel("New password").fill("correct horse battery")
  await page.getByLabel("Confirm password").fill("correct horse battery!")
  await page.getByRole("button", { name: "Reset Password" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Passwords do not match")
  expect(sent.confirm).toBeUndefined()

  await page.getByLabel("Confirm password").fill("correct horse battery")
  await page.getByRole("button", { name: "Reset Password" }).click()
  await expect(page.getByRole("main").getByRole("status")).toHaveText("Your password was reset.")
  expect(sent.confirm).toEqual({ reset_token: "reset-token-1", password: "correct horse battery" })
  await expect(page).toHaveURL(/\/sign-in/)
})
