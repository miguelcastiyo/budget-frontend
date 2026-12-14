import { expect, test } from "@playwright/test"

test("required update is announced on foreground without discarding a draft", async ({ page }) => {
  // Answer as a signed-out visitor. Without this, the auth provider's startup calls hit a missing
  // backend, the proxy returns 500, and the global error dialog covers the sign-in form.
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED", message: "Not signed in" } } }))
  let minimum = 1
  await page.route("**/api/client-readiness", (route) => route.fulfill({ json: { minVersion: minimum }, headers: { "Cache-Control": "no-store" } }))
  await page.goto("/sign-in")
  await page.getByText("Sign in with email and password").click()
  await page.locator("#email").fill("draft@example.test")
  minimum = 4 // above this client's CLIENT_VERSION (3)
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
  await expect(page.getByText(/An update is required/)).toBeVisible()
  await expect(page.locator("#email")).toHaveValue("draft@example.test")
  await page.unroute("**/api/client-readiness")
  await page.route("**/api/client-readiness", (route) => route.abort())
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
  await expect(page.getByText(/An update is required/)).toBeVisible()
  await expect(page.locator("#email")).toHaveValue("draft@example.test")
})
