import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import path from "node:path"
import { expect, test, type Page } from "@playwright/test"

test.skip(process.env.BUDGET_SESSION_BROWSER_E2E !== "1", "Requires an isolated PHP backend and database")

async function api(page: Page, endpoint: string, options: { method?: string; csrf?: string; body?: object } = {}) {
  return page.evaluate(async ({ endpoint, options }) => {
    const headers = new Headers()
    if (options.csrf) headers.set("X-CSRF-Token", options.csrf)
    if (options.body) headers.set("Content-Type", "application/json")
    const response = await fetch(`/api/v1${endpoint}`, {
      method: options.method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
    return { status: response.status, data: await response.json(), cache: response.headers.get("Cache-Control") }
  }, { endpoint, options })
}

test("keeps a shared CSRF token and separate recent proof through the real proxy", async ({ page, context }) => {
  if (process.env.PRIVACY_PARITY_TEST !== "1" || !/dbname=[^;]+_privacy_parity_test(?:;|$)/.test(process.env.DB_DSN ?? "")
    || !process.env.BACKEND_ORIGIN?.startsWith("http://127.0.0.1:")) {
    throw new Error("Refusing to run against a non-isolated backend")
  }
  const account = JSON.parse(execFileSync("php", ["scripts/seed_encrypted_default_browser_account.php"], {
    cwd: path.resolve(process.cwd(), "../budget-backend"),
    env: { ...process.env, ENCRYPTED_DEFAULT_BROWSER_SUFFIX: randomBytes(8).toString("hex") },
    encoding: "utf8",
  })) as { email: string; password: string }

  await page.goto("/sign-in")
  const login = await api(page, "/auth/sessions/password", {
    method: "POST",
    body: { email: account.email, password: account.password, client_type: "web" },
  })
  expect(login.status).toBe(200)
  expect(login.cache).toBe("no-store")
  const initial = await context.cookies()
  const mainCookie = initial.find((cookie) => cookie.name === "sid")
  const proofCookie = initial.find((cookie) => cookie.name === "sid_recent")
  expect(mainCookie?.httpOnly).toBe(true)
  expect(proofCookie?.httpOnly).toBe(true)

  const secondTab = await context.newPage()
  await secondTab.goto("/sign-in")
  const readings = await Promise.all([page, secondTab].map((tab) => api(tab, "/auth/sessions/current")))
  const csrf = login.data.session.csrf_token as string
  for (const reading of readings) {
    expect(reading).toEqual({ status: 200, data: { csrf_token: csrf }, cache: "no-store" })
  }

  await context.clearCookies({ name: "sid_recent" })
  const setup = () => api(secondTab, "/me/passkeys/registration/options", { method: "POST", csrf, body: {} })
  expect((await setup()).data.error.code).toBe("RECENT_AUTH_REQUIRED")
  expect((await api(secondTab, "/me")).status).toBe(200)
  const reauth = await api(page, "/auth/sessions/reauth", { method: "POST", csrf, body: { method: "password", password: account.password } })
  expect(reauth.status).toBe(200)
  expect((await setup()).status).toBe(200)
  const after = await context.cookies()
  expect(after.find((cookie) => cookie.name === "sid")?.value).toBe(mainCookie?.value)
  expect(after.find((cookie) => cookie.name === "sid_recent")?.value).not.toBe(proofCookie?.value)
})
