import { expect, test, type Page } from "@playwright/test"

const preview = { invite_id: "invite-1", invitee_name: "Ana Reyes", email: "ana@example.com", preferred_auth_provider: "password" }
const user = { id: "invitee-1", email: "ana@example.com", display_name: "Ana Reyes", avatar_url: null, role: "member", onboarding_complete: true, email_verified: true, user_preferences: { appearance: { theme: "light" } } }

/** A backend with an open invite, where nobody is signed in until the invite is accepted. */
async function mockInviteBackend(page: Page, options: { acceptError?: { status: number; code: string; message: string }; previewError?: { status: number; code: string; message: string } } = {}) {
  let signedIn = false
  const accepted: Record<string, unknown>[] = []
  await page.route("**/api/pending-capabilities", (route) => route.fulfill({ json: { capture: false, recovery: false } }))
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === "/api/v1/auth/invitations/preview") {
      if (options.previewError) return route.fulfill({ status: options.previewError.status, json: { error: options.previewError } })
      expect(url.searchParams.get("invite_token")).toBe("token-1")
      return route.fulfill({ json: preview })
    }
    if (url.pathname === "/api/v1/auth/invitations/accept-password") {
      accepted.push(request.postDataJSON())
      if (options.acceptError) return route.fulfill({ status: options.acceptError.status, json: { error: options.acceptError } })
      signedIn = true
      return route.fulfill({ json: { user, session: { session_id: "s1", expires_at: "2099-01-01T00:00:00Z", csrf_token: "csrf" } } })
    }
    if (!signedIn) return route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED", message: "Not signed in" } } })
    if (url.pathname === "/api/v1/me") return route.fulfill({ json: { ...user, created_at: "2026-12-23T00:00:00Z" } })
    if (url.pathname === "/api/v1/me/auth-methods") return route.fulfill({ json: { methods: [] } })
    if (url.pathname === "/api/v1/me/setup-status") return route.fulfill({ json: { budget_profile_complete: false, onboarding_dismissed: false, setup_tasks: [] } })
    if (url.pathname === "/api/v1/me/privacy") return route.fulfill({ json: { financial_privacy_state: "vault_setup_required" } })
    if (url.pathname === "/api/v1/me/vault/quick-unlock") return route.fulfill({ json: { status: "not_enrolled" } })
    return route.fulfill({ status: 404, json: {} })
  })
  return accepted
}

test("an invite link opens the welcome screen, and creating the account goes straight to setup", async ({ page }) => {
  const accepted = await mockInviteBackend(page)
  await page.goto("/invite/token-1")
  await expect(page).toHaveURL(/\/sign-in\?invite_token=token-1$/)
  await expect(page.getByRole("heading", { name: "Welcome, Ana" })).toBeVisible()
  const card = page.getByRole("region", { name: "Create your account" })
  await expect(card.getByLabel("Email")).toHaveValue("ana@example.com")
  await expect(card.getByLabel("Email")).toHaveAttribute("readonly", "")
  await expect(card.getByLabel("Your name")).toHaveValue("Ana Reyes")
  await expect(page.getByText("Alternate option")).toHaveCount(0)
  await expect(page.getByText("Invited email")).toHaveCount(0)
  await expect(page.getByText("Your amounts, notes and tags are encrypted on your device. We can’t see them.")).toBeVisible()

  const create = card.getByRole("button", { name: "Create account" })
  await expect(create).toBeDisabled()
  const password = card.getByLabel("Create a password")
  await password.fill("sunlit-harbor-42")
  await expect(password).toHaveAttribute("type", "password")
  await card.getByRole("button", { name: "Show password" }).click()
  await expect(password).toHaveAttribute("type", "text")
  await card.getByRole("button", { name: "Hide password" }).click()
  await expect(password).toHaveAttribute("type", "password")
  await card.getByLabel("Your name").fill("")
  await expect(create).toBeDisabled()
  await card.getByLabel("Your name").fill("Ana R.")
  await create.click()

  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 20000 })
  await expect(page.getByRole("heading", { name: "Only you can see your budget" })).toBeVisible()
  expect(accepted).toEqual([{ invite_token: "token-1", display_name: "Ana R.", password: "sunlit-harbor-42", client_type: "web" }])
})

test("a refused invite says why on the welcome screen", async ({ page }) => {
  await mockInviteBackend(page, { acceptError: { status: 410, code: "INVITE_EXPIRED", message: "This invite has expired" } })
  await page.goto("/sign-in?invite_token=token-1")
  const card = page.getByRole("region", { name: "Create your account" })
  await card.getByLabel("Create a password").fill("sunlit-harbor-42")
  await card.getByRole("button", { name: "Create account" }).click()
  await expect(card.getByRole("alert")).toContainText("This invite has expired")
  await expect(card.getByRole("alert")).toContainText("Ask the person who invited you to send a new invitation link.")
  await expect(page).toHaveURL(/invite_token=token-1/)
})

test("an invite that can't be loaded offers the way back to sign in", async ({ page }) => {
  await mockInviteBackend(page, { previewError: { status: 404, code: "INVITE_NOT_FOUND", message: "Invite not found" } })
  await page.goto("/sign-in?invite_token=token-1")
  await expect(page.getByRole("heading", { name: "We couldn't load this invitation" })).toBeVisible()
  await page.getByRole("link", { name: "Back to sign in" }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
})
