import { expect, test, type Page } from "@playwright/test"
import { openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

const NOW = new Date("2026-12-10T12:00:00")
const day = 24 * 60 * 60 * 1000
const at = (offsetDays: number) => new Date(NOW.getTime() + offsetDays * day).toISOString()

type Invite = Record<string, unknown> & { invite_id: string; status: string }

function invite(id: string, patch: Partial<Invite>): Invite {
  return { invite_id: id, invitee_name: id, email: `${id.toLowerCase().replace(/\s+/g, ".")}@example.com`, role: "member", status: "pending", expires_at: at(5), created_at: at(-2), accepted_at: null, accepted_user_id: null, accepted_user_name: null, accepted_user_role: null, accepted_user_active: null, ...patch }
}

function seed(): Invite[] {
  return [
    invite("Dana Lee", { status: "accepted", accepted_at: new Date("2026-10-02T15:00:00").toISOString(), accepted_user_id: "u1", accepted_user_name: "Dana Lee", accepted_user_role: "member", accepted_user_active: true }),
    invite("Sam Ortiz", { status: "accepted", accepted_at: at(-120), accepted_user_id: "u2", accepted_user_name: "Sam Ortiz", accepted_user_role: "admin", accepted_user_active: true }),
    invite("Removed Person", { status: "accepted", accepted_at: at(-30), accepted_user_id: "u3", accepted_user_name: "Removed Person", accepted_user_role: "member", accepted_user_active: false }),
    invite("Alex Morgan", { expires_at: at(5) }),
    invite("Jo Park", { status: "expired", role: "admin", expires_at: new Date("2026-11-30T12:00:00").toISOString(), created_at: at(-17) }),
    invite("Cancelled Person", { status: "revoked" }),
  ]
}

interface Server {
  invites: Invite[]
  created: Record<string, unknown>[]
  deleted: string[]
  rateLimitNext: boolean
}

async function open(page: Page, role: "owner" | "member" = "owner"): Promise<Server> {
  const server: Server = { invites: seed(), created: [], deleted: [], rateLimitNext: false }
  await page.clock.setFixedTime(NOW)
  await setupEncryptedFixture(page, false, { role })
  // Routes added later run first: anything not handled here falls through to the Vault fixture.
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request()
    const pathname = new URL(req.url()).pathname
    if (pathname === "/api/v1/auth/invitations" && req.method() === "GET") {
      if (role !== "owner") return route.fulfill({ status: 403, json: { error: { code: "FORBIDDEN", message: "Forbidden" } } })
      return route.fulfill({ json: { items: server.invites } })
    }
    if (pathname === "/api/v1/auth/invitations" && req.method() === "POST") {
      if (server.rateLimitNext) {
        server.rateLimitNext = false
        return route.fulfill({ status: 429, headers: { "Retry-After": "600" }, json: { error: { code: "RATE_LIMITED", message: "Too many attempts. Try again in 10 minutes.", details: [{ field: "retry_after_seconds", message: "600" }] } } })
      }
      const body = req.postDataJSON() as Record<string, string>
      server.created.push(body)
      const created = invite(`new-${server.created.length}`, { invitee_name: body.invitee_name, email: body.email, role: body.role, expires_at: body.expires_at, created_at: NOW.toISOString() })
      server.invites.unshift(created)
      return route.fulfill({ status: 201, json: created })
    }
    const account = pathname.match(/^\/api\/v1\/auth\/invitations\/([^/]+)\/account$/)
    if (account && req.method() === "DELETE") {
      server.deleted.push(`account:${decodeURIComponent(account[1])}`)
      return route.fulfill({ status: 204 })
    }
    const revoke = pathname.match(/^\/api\/v1\/auth\/invitations\/([^/]+)$/)
    if (revoke && req.method() === "DELETE") {
      server.deleted.push(`invite:${decodeURIComponent(revoke[1])}`)
      return route.fulfill({ status: 204 })
    }
    return route.fallback()
  })
  await openSettings(page)
  if (role !== "owner") return server
  await page.locator("main").getByRole("link", { name: /^People/ }).click()
  await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible({ timeout: 20000 })
  return server
}

const group = (page: Page, name: string) => page.getByRole("region", { name })

test("People: who has access and who is invited; cancelled and removed are hidden", async ({ page }) => {
  await open(page)
  await expect(page.getByText("Each person you invite gets their own account and their own private budget.")).toBeVisible()

  const access = group(page, "Have access")
  await expect(access.getByTestId("people-row")).toHaveText([/Tester \(you\)\s*Owner/, /Sam Ortiz\s*Admin · joined/, /Dana Lee\s*Member · joined Oct 2/])

  const invited = group(page, "Invited")
  await expect(invited.getByTestId("invited-row")).toHaveText([/Alex Morgan\s*Expires in 5 days · alex.morgan@example.com\s*Waiting/, /Jo Park\s*Expired Nov 30 · jo.park@example.com\s*Invite again/])
  await expect(page.getByText("Removed Person")).toHaveCount(0)
  await expect(page.getByText("Cancelled Person")).toHaveCount(0)
  await expect(page.getByText("Cancelled invites and people you removed aren't listed.")).toBeVisible()
})

test("People: send an invite with a 30-day link and your own message", async ({ page }) => {
  const server = await open(page)
  await page.getByRole("button", { name: "Invite someone" }).click()
  const sheet = page.getByRole("dialog", { name: "Invite someone" })
  const send = sheet.getByRole("button", { name: "Send invite" })
  await expect(send).toBeDisabled()

  await sheet.getByLabel("Name").fill("Riley Chen")
  await sheet.getByLabel("Email", { exact: true }).fill("riley@example.com")
  await expect(sheet.getByRole("radio", { name: /Member/ })).toHaveAttribute("aria-checked", "true")
  await sheet.getByRole("radio", { name: /Admin.*activity log/ }).click()
  await expect(sheet.getByRole("group", { name: "Link works for" }).getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true")
  await sheet.getByRole("button", { name: "30 days" }).click()
  await sheet.getByRole("button", { name: /Email message/ }).click()
  await sheet.getByLabel("Subject").fill("Try Budget")
  await send.click()

  await expect(page.getByTestId("people-notice")).toHaveText("Invite sent to riley@example.com.")
  await expect(sheet).toBeHidden()
  expect(server.created).toHaveLength(1)
  const body = server.created[0]
  expect(body).toMatchObject({ invitee_name: "Riley Chen", email: "riley@example.com", role: "admin", email_subject: "Try Budget" })
  const days = (Date.parse(String(body.expires_at)) - NOW.getTime()) / day
  expect(days).toBeGreaterThan(29.9)
  expect(days).toBeLessThan(30)
  await expect(group(page, "Invited").getByTestId("invited-row").filter({ hasText: "Riley Chen" })).toContainText("Waiting")
})

test("People: Invite again opens the sheet filled in, and the expired row goes away once sent", async ({ page }) => {
  const server = await open(page)
  await page.getByRole("button", { name: "Invite Jo Park again" }).click()
  const sheet = page.getByRole("dialog", { name: "Invite someone" })
  await expect(sheet.getByLabel("Name")).toHaveValue("Jo Park")
  await expect(sheet.getByLabel("Email", { exact: true })).toHaveValue("jo.park@example.com")
  await expect(sheet.getByRole("radio", { name: /Admin/ })).toHaveAttribute("aria-checked", "true")
  await sheet.getByRole("button", { name: "Send invite" }).click()
  await expect(page.getByTestId("people-notice")).toHaveText("Invite sent to jo.park@example.com.")
  expect(server.created[0]).toMatchObject({ invitee_name: "Jo Park", role: "admin" })
  const jo = group(page, "Invited").getByTestId("invited-row").filter({ hasText: "Jo Park" })
  await expect(jo).toHaveCount(1)
  await expect(jo).toContainText("Waiting")
})

test("People: too many invites says how long to wait", async ({ page }) => {
  const server = await open(page)
  server.rateLimitNext = true
  await page.getByRole("button", { name: "Invite someone" }).click()
  const sheet = page.getByRole("dialog", { name: "Invite someone" })
  await sheet.getByLabel("Name").fill("Riley Chen")
  await sheet.getByLabel("Email", { exact: true }).fill("riley@example.com")
  await sheet.getByRole("button", { name: "Send invite" }).click()
  await expect(sheet.getByRole("alert")).toHaveText("Too many invites in a short time. Try again in 10 minutes.")
  await expect(page.getByRole("dialog", { name: /Something went wrong/ })).toHaveCount(0)
})

test("People: cancel a waiting invite", async ({ page }) => {
  const server = await open(page)
  await group(page, "Invited").getByTestId("invited-row").filter({ hasText: "Alex Morgan" }).click()
  const sheet = page.getByRole("dialog", { name: "Invite" })
  await expect(sheet).toContainText("alex.morgan@example.com")
  await expect(sheet).toContainText("Expires in 5 days")
  await expect(sheet).toContainText("Alex hasn't made an account yet.")
  await sheet.getByRole("button", { name: "Cancel invite" }).click()
  await expect(page.getByTestId("people-notice")).toHaveText("Cancelled the invite for Alex Morgan.")
  expect(server.deleted).toEqual(["invite:Alex Morgan"])
  await expect(page.getByTestId("invited-row").filter({ hasText: "Alex Morgan" })).toHaveCount(0)
})

test("People: remove someone's access after a confirm", async ({ page }) => {
  const server = await open(page)
  await group(page, "Have access").getByTestId("people-row").filter({ hasText: "Dana Lee" }).click()
  const sheet = page.getByRole("dialog", { name: "Dana Lee" })
  await expect(sheet).toContainText("Joined")
  await expect(sheet).toContainText("Oct 2")
  await expect(sheet).toContainText("Invited by")
  await expect(sheet).toContainText("Dana's budget is encrypted on their own devices.")
  await sheet.getByRole("button", { name: "Remove access" }).click()

  const confirm = page.getByRole("dialog", { name: "Remove Dana's access?" })
  await expect(confirm).toContainText("Signs Dana out on every device and turns off the account. Their encrypted records are kept.")
  expect(server.deleted).toEqual([])
  await confirm.getByRole("button", { name: "Remove access" }).click()
  await expect(page.getByTestId("people-notice")).toHaveText("Removed Dana Lee's access.")
  expect(server.deleted).toEqual(["account:Dana Lee"])
  await expect(group(page, "Have access").getByText("Dana Lee")).toHaveCount(0)
})

test("People: only the owner sees People in Settings", async ({ page }) => {
  await open(page, "member")
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible()
  await expect(page.locator("main").getByRole("link", { name: /^People/ })).toHaveCount(0)
})
