import { expect, test, type Page } from "@playwright/test"
import type { DeviceSession } from "../../lib/api/devices"

const setupStatus = {
  budget_profile_complete: true,
  has_transactions: false,
  has_recurring_expenses: false,
  has_imported_data: false,
  first_transaction_added: false,
  first_recurring_expense_added: false,
  first_import_completed: false,
  onboarding_dismissed: true,
  recommended_next_action: "none",
  setup_tasks: [],
}

async function mockDeviceApi(page: Page, extraDevices: DeviceSession[] = []) {
  let removalAttempts = 0
  let reauthenticationAttempts = 0

  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname

    if (path === "/api/v1/me" && request.method() === "GET") {
      await route.fulfill({
        json: {
          id: "user-1",
          email: "test@example.com",
          display_name: "Test User",
          avatar_url: null,
          role: "member",
          onboarding_complete: true,
          user_preferences: { appearance: { theme: "light" }, onboarding: { dismissed: true } },
          email_verified: true,
          created_at: "2026-01-01T00:00:00Z",
        },
      })
      return
    }

    if (path === "/api/v1/me/auth-methods" && request.method() === "GET") {
      await route.fulfill({ json: { methods: [{ type: "password", provider_email: null, connected_at: null, last_used_at: null, can_remove: false }] } })
      return
    }

    if (path === "/api/v1/me/setup-status" && request.method() === "GET") {
      await route.fulfill({ json: setupStatus })
      return
    }

    if (path === "/api/v1/me/privacy" && request.method() === "GET") {
      await route.fulfill({ json: { financial_privacy_state: "encrypted" } })
      return
    }

    if (path === "/api/v1/me/vault/quick-unlock" && request.method() === "GET") {
      await route.fulfill({ json: { status: "not_enrolled", quick_unlock_id: null, profile_version: 1 } })
      return
    }

    if (path === "/api/v1/me/passkeys" && request.method() === "GET") {
      await route.fulfill({ json: { passkeys: [] } })
      return
    }

    if (path === "/api/v1/me/devices" && request.method() === "GET") {
      await route.fulfill({
        json: {
          items: [{
            id: "dev-old",
            device_id: "dev-old",
            client_type: "web",
            label: "Old iPhone",
            created_at: "2026-01-01T00:00:00Z",
            last_seen_at: "2026-01-01T00:00:00Z",
            expires_at: "2026-01-08T00:00:00Z",
            revoked_at: null,
            is_current: false,
            status: "active",
            quick_unlock: { status: "not_enabled" },
          }, ...extraDevices],
        },
      })
      return
    }

    if (path === "/api/v1/me/devices/dev-old" && request.method() === "DELETE") {
      removalAttempts += 1
      if (removalAttempts === 1) {
        await route.fulfill({ status: 403, json: { error: { code: "RECENT_AUTH_REQUIRED", message: "Recent interactive authentication is required", details: [] } } })
      } else {
        await route.fulfill({ json: { status: "removed", device_id: "dev-old", current_device: false } })
      }
      return
    }

    if (path === "/api/v1/auth/sessions/reauth" && request.method() === "POST") {
      reauthenticationAttempts += 1
      if (request.postDataJSON()?.password === "incorrect-password") {
        await route.fulfill({ status: 401, json: { error: { code: "REAUTH_VERIFICATION_FAILED", message: "Account verification failed" } } })
      } else {
        await route.fulfill({ json: { status: "reauthenticated" } })
      }
      return
    }

    await route.continue()
  })

  return {
    get removalAttempts() { return removalAttempts },
    get reauthenticationAttempts() { return reauthenticationAttempts },
  }
}

test("device removal reauthenticates without signing out", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("budget.csrf_token", "csrf-1"))
  const calls = await mockDeviceApi(page)

  await page.goto("/settings/vault/devices")
  await expect(page.getByText("Old iPhone")).toBeVisible()
  await page.getByRole("button", { name: "Remove Old iPhone" }).click()
  const sheet = page.getByRole("dialog", { name: "Remove this device?" })
  await expect(sheet).toContainText("It's signed out and its Vault locks.")
  await sheet.getByRole("button", { name: "Remove Old iPhone" }).click()

  await expect(page.getByText("Confirm before removing")).toBeVisible()
  await page.getByLabel("Account password").fill("incorrect-password")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Account verification failed")).toBeVisible()
  await expect(page).toHaveURL(/settings\/vault\/devices/)
  await page.getByLabel("Account password").fill("correct-password")
  await page.getByRole("button", { name: "Continue" }).click()

  await expect(page.getByTestId("snackbar")).toHaveText("Removed Old iPhone")
  await expect(page.getByText("You're not signed in anywhere else.")).toBeVisible()
  expect(calls.removalAttempts).toBe(2)
  expect(calls.reauthenticationAttempts).toBe(2)
})

test("signed-out devices with Quick Unlock remain removable", async ({ page }) => {
  const expired: DeviceSession = {
    id: "dev-expired",
    device_id: "dev-expired",
    label: "Expired iPad",
    client_type: "web",
    created_at: "2026-01-01T00:00:00Z",
    last_seen_at: "2026-01-01T00:00:00Z",
    expires_at: "2026-01-08T00:00:00Z",
    revoked_at: null,
    is_current: false,
    status: "expired",
    quick_unlock: { status: "not_enabled" },
  }
  await page.addInitScript(() => window.localStorage.setItem("budget.csrf_token", "csrf-1"))
  await mockDeviceApi(page, [
    expired,
    { ...expired, id: "dev-quick", device_id: "dev-quick", label: "Expired MacBook", quick_unlock: { status: "enabled" } },
    {
      ...expired,
      id: "dev-pending",
      device_id: "dev-pending",
      label: "Device",
      client_type: null,
      last_seen_at: null,
      expires_at: null,
      quick_unlock: { status: "pending" },
    },
  ])
  await page.goto("/settings/vault/devices")
  await expect(page.getByText("Old iPhone")).toBeVisible()
  await expect(page.getByText("Expired MacBook")).toBeVisible()
  await expect(page.getByText("Session expired · Quick Unlock on")).toBeVisible()
  await expect(page.getByText("Expired iPad")).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(3)
  await expect(page.getByText("Signed out · Quick Unlock setup incomplete")).toBeVisible()
  await page.getByRole("button", { name: "Remove Device", exact: true }).click()
  const sheet = page.getByRole("dialog", { name: "Remove this device?" })
  await expect(sheet).toContainText("Quick Unlock setup on it is canceled.")
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
  await page.getByRole("link", { name: "Back to Privacy & Vault" }).click()
  await expect(page.getByRole("link", { name: /Devices/ })).toContainText("1")
})

test("devices: this device, other devices, and signed-out sessions on request", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00"))
  await page.addInitScript(() => window.localStorage.setItem("budget.csrf_token", "csrf-1"))
  const base: DeviceSession = { id: "", device_id: "", client_type: "web", label: "", created_at: "2026-11-01T10:00:00Z", last_seen_at: "2026-12-12T10:00:00Z", expires_at: "2027-01-12T10:00:00Z", revoked_at: null, is_current: false, status: "active", quick_unlock: { status: "not_enabled" } }
  await mockDeviceApi(page, [
    { ...base, id: "dev-here", device_id: "dev-here", label: "Safari on iPhone", is_current: true, quick_unlock: { status: "enabled" } },
    { ...base, id: "dev-chrome", device_id: "dev-chrome", label: "Chrome on desktop", quick_unlock: { status: "enabled" } },
    { ...base, id: "dev-gone", device_id: "dev-gone", label: "Web browser", status: "revoked", revoked_at: "2026-12-01T10:00:00Z" },
    { ...base, id: "dev-old-ipad", device_id: "dev-old-ipad", label: "Old iPad", status: "expired", expires_at: "2026-11-03T10:00:00Z", last_seen_at: "2026-10-20T10:00:00Z" },
  ])
  await page.goto("/settings/vault/devices")

  const here = page.getByRole("region", { name: "This device" })
  await expect(here.getByTestId("device-row")).toHaveText([/Safari on iPhone\s*This one\s*Active now · Quick Unlock on/])
  const others = page.getByRole("region", { name: "Other devices" })
  await expect(others.getByTestId("device-row")).toHaveText([/Chrome on desktop\s*Last used Dec 12 · Quick Unlock on/, /Old iPhone\s*Last used .* · passphrase only/])

  await expect(page.getByTestId("signed-out-row")).toHaveCount(0)
  await page.getByRole("button", { name: "Show 2 signed-out sessions" }).click()
  await expect(page.getByTestId("signed-out-row")).toHaveText([/Web browser\s*Signed out Dec 1/, /Old iPad\s*Expired Nov 3/])
  await expect(page.getByRole("region", { name: "Signed out" }).getByRole("button")).toHaveCount(0)

  await here.getByRole("button", { name: "Sign out of this device" }).click()
  const sheet = page.getByRole("dialog", { name: "Sign out of this device?" })
  await expect(sheet).toContainText("The device you're using now")
  await expect(sheet).toContainText("Signs you out here, and your Vault locks.")
  await expect(sheet).toContainText("Quick Unlock on this device stops working.")
  await expect(sheet.getByRole("button", { name: "Sign out of this device" })).toBeVisible()
})
