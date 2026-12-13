import { expect, test, type Page } from "@playwright/test"
import { openSettings } from "./encrypted-fixture"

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

async function signIn(page: Page) {
  await page.goto("/sign-in")
  await page.getByText("Sign in with email and password").click()
  await page.locator("#email").fill("tester@example.test")
  await page.locator("#password").fill("correct horse battery")
  await page.locator("#password").press("Enter")
}

test("after signing in, the account's sign-in methods are known without a reload", async ({ page }) => {
  test.setTimeout(60000)
  await mockBackend(page)
  await signIn(page)
  await expect(page.getByTestId("encrypted-vault-locked-boundary")).toBeVisible({ timeout: 20000 })
  await page.setViewportSize({ width: 375, height: 667 })
  // Client-side navigation only: a reload would load the methods anyway.
  await page.getByRole("link", { name: "Set up your Vault" }).click()
  await expect(page).toHaveURL(/\/settings\/vault$/)
  await openSettings(page)
  await page.getByRole("button", { name: /Tester/ }).filter({ visible: true }).first().click()
  const profile = page.getByRole("dialog", { name: "Edit Profile" })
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
  await expect(page.getByTestId("encrypted-vault-locked-boundary")).toBeVisible({ timeout: 20000 })
  await expect(page).toHaveURL(/\/$/)
  expect(await page.evaluate(() => (window as unknown as { sawSignInError?: boolean }).sawSignInError ?? false)).toBe(false)
})
