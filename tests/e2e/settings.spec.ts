import { expect, test, type Page } from "@playwright/test"
import { openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

const row = (page: Page, name: RegExp) => page.locator("main").getByRole("link", { name })

const appearanceRow = (page: Page) => page.locator("main").getByRole("button", { name: /^Appearance/ })
const appearanceTray = (page: Page) => page.getByRole("dialog", { name: "Appearance" })

async function openAppearance(page: Page) {
  await appearanceRow(page).click()
  await expect(appearanceTray(page)).toBeVisible()
}

async function start(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00"))
  await setupEncryptedFixture(page, false)
  await openSettings(page)
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible()
}

test("Settings: the retired API keys page forwards to Settings", async ({ request }) => {
  const retired = await request.get("/settings/api-keys", { maxRedirects: 0 })
  expect(retired.status()).toBe(307)
  expect(retired.headers().location).toBe("/settings")
})

test("Settings: rows keep their links and show values from the unlocked Vault", async ({ page }) => {
  await start(page)

  for (const [name, href] of [
    [/^Budget/, "/settings/budget"],
    [/^Recurring/, "/recurring?from=settings"],
    [/^Tags/, "/settings/tags"],
    [/^Contexts/, "/settings/contexts"],
    [/^Cards/, "/settings/cards"],
    [/^Privacy & Vault/, "/settings/vault"],
    [/^Import & export/, "/settings/data"],
  ] as const) {
    await expect(row(page, name)).toHaveAttribute("href", href)
  }

  await expect(page.getByRole("region", { name: "Vault locked" })).toHaveCount(0)
  await expect(row(page, /^Privacy & Vault/)).toContainText("Unlocked")
  // A new Vault has no budget and nothing recurring yet.
  await expect(row(page, /^Budget/)).toContainText("Not set")
  await expect(row(page, /^Recurring/)).toContainText("None")

  // A card added elsewhere is counted when Settings opens again.
  await row(page, /^Cards/).click()
  await expect(page).toHaveURL(/\/settings\/cards$/)
  await page.getByRole("button", { name: /^(New card|Create card)$/ }).filter({ visible: true }).first().click()
  await page.getByPlaceholder("Card name (e.g., Chase Sapphire)").fill("Everyday debit")
  await page.getByPlaceholder("Card name (e.g., Chase Sapphire)").press("Enter")
  await expect(page.getByText("Everyday debit")).toBeVisible()
  await page.getByRole("link", { name: "Back to Settings" }).click()
  await expect(page).toHaveURL(/\/settings$/)
  await expect(row(page, /^Cards/).getByTestId("settings-row-value")).toHaveText("1")
})

test("Settings: while the Vault is locked, values are hidden and Unlock opens the passphrase", async ({ page }) => {
  await start(page)
  await expect(row(page, /^Budget/)).toContainText("Not set")

  await row(page, /^Privacy & Vault/).click()
  await page.getByRole("button", { name: /Lock now/ }).click()
  await page.getByRole("link", { name: "Back to Settings" }).click()
  await expect(page).toHaveURL(/\/settings$/)

  const banner = page.getByRole("region", { name: "Vault locked" })
  await expect(banner).toContainText("Your Vault is locked")
  // Only Appearance keeps its value: it comes from the profile, not the Vault.
  await expect(page.getByTestId("settings-row-value")).toHaveText(["Sage · Light"])
  await expect(row(page, /^Budget/).getByLabel("Locked")).toBeVisible()
  await expect(row(page, /^Privacy & Vault/)).toContainText("Locked")

  await banner.getByRole("button", { name: "Unlock" }).click()
  const dialog = page.getByRole("dialog", { name: "Unlock your Vault" })
  await dialog.getByLabel("Vault passphrase", { exact: true }).fill("test v2 vault password 2026")
  await dialog.getByRole("button", { name: "Unlock Vault" }).click()

  await expect(banner).toHaveCount(0, { timeout: 20000 })
  await expect(row(page, /^Budget/)).toContainText("Not set")
  await expect(row(page, /^Privacy & Vault/)).toContainText("Unlocked")
})

test("Settings: Appearance saves System, Light or Dark and rolls back when the save fails", async ({ page }) => {
  await start(page)
  const themes: string[] = []
  let fail = false
  await page.route("**/api/v1/me/preferences", async (route) => {
    const body = route.request().postDataJSON() as { appearance: { theme: string } }
    themes.push(body.appearance.theme)
    if (fail) return route.fulfill({ status: 422, json: { error: { code: "VALIDATION_ERROR", message: "Could not save appearance" } } })
    return route.fulfill({ json: { appearance: { theme: body.appearance.theme, accent: "sage" }, onboarding: { dismissed: true } } })
  })

  // One row on the page says what is on; the choices are in its tray.
  await expect(appearanceRow(page)).toContainText("Sage · Light")
  await expect(page.getByRole("group", { name: "Light or dark" })).toHaveCount(0)
  await openAppearance(page)
  const appearance = page.getByRole("group", { name: "Light or dark" })
  await expect(appearance.getByRole("button", { name: "Light", pressed: true })).toBeVisible()
  // The browser toolbar follows the app's setting, not only the device's.
  const toolbar = page.locator('meta[name="theme-color"]').first()
  await expect(toolbar).toHaveAttribute("content", "#F6F2EA")

  await appearance.getByRole("button", { name: "Dark" }).click()
  await expect(appearance.getByRole("button", { name: "Dark", pressed: true })).toBeVisible()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  await expect(toolbar).toHaveAttribute("content", "#0F1113")
  // One tag after a navigation too: React must not have taken it over or added its own.
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1)

  await appearance.getByRole("button", { name: "System" }).click()
  await expect(appearance.getByRole("button", { name: "System", pressed: true })).toBeVisible()
  expect(themes).toEqual(["dark", "system"])

  fail = true
  await appearance.getByRole("button", { name: "Light" }).click()
  await expect(appearanceTray(page).getByRole("alert")).toHaveText("Could not save appearance")
  await expect(appearance.getByRole("button", { name: "System", pressed: true })).toBeVisible()

  // The message goes with the tray, and the row shows what is really saved.
  await appearanceTray(page).getByRole("button", { name: "Close" }).click()
  await expect(appearanceTray(page)).toHaveCount(0)
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0)
  await expect(appearanceRow(page)).toContainText("Sage · System")
})

test("Settings: closing the Appearance tray goes back to its row", async ({ page }) => {
  await start(page)
  await appearanceRow(page).focus()
  await page.keyboard.press("Enter")
  await expect(appearanceTray(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(appearanceTray(page)).toHaveCount(0)
  await expect(appearanceRow(page)).toBeFocused()
})

test("Settings: an appearance save that fails after the tray closed says so on the page", async ({ page }) => {
  await start(page)
  let answer = () => {}
  const held = new Promise<void>((resolve) => { answer = resolve })
  await page.route("**/api/v1/me/preferences", async (route) => {
    await held
    return route.fulfill({ status: 422, json: { error: { code: "VALIDATION_ERROR", message: "Could not save appearance" } } })
  })
  await openAppearance(page)
  await page.getByRole("group", { name: "Light or dark" }).getByRole("button", { name: "Dark" }).click()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  await page.keyboard.press("Escape")
  await expect(appearanceTray(page)).toHaveCount(0)
  await expect(appearanceRow(page)).toContainText("Sage · Dark")
  answer()
  await expect(page.locator("main").getByRole("alert")).toHaveText("Could not save appearance")
  await expect(appearanceRow(page)).toContainText("Sage · Light")
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)
  // Opening the tray again starts clean.
  await openAppearance(page)
  await expect(page.getByText("Could not save appearance")).toHaveCount(0)
})

test("Settings: an account on System follows the device into dark mode and back", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" })
  await setupEncryptedFixture(page, false)
  // The fixture's account is on Light; this one stays on the default, System.
  await page.route("**/api/v1/me", (route) => route.fulfill({ json: { id: "test-v2", email: "test@example.test", display_name: "Tester", avatar_url: null, role: "member", onboarding_complete: true, email_verified: true, user_preferences: { appearance: { theme: "system" }, onboarding: { dismissed: true } } } }))
  await page.evaluate(() => localStorage.setItem("theme", "system"))
  await page.goto("/settings")
  await expect(appearanceRow(page)).toContainText("Sage · System")
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  await page.emulateMedia({ colorScheme: "light" })
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)
})

test("Settings: People shows for the owner only", async ({ page }) => {
  await start(page)
  await expect(row(page, /^People/)).toHaveCount(0)
  // The profile card shows the email only; People is where roles show.
  await expect(page.getByRole("button", { name: /Tester/ })).toContainText("test@example.test")
  await expect(page.getByRole("button", { name: /Tester/ })).not.toContainText("Member")

  await page.route("**/api/v1/me", (route) => route.fulfill({ json: { id: "test-v2", email: "test@example.test", display_name: "Tester", avatar_url: null, role: "owner", onboarding_complete: true, email_verified: true, user_preferences: { appearance: { theme: "light" }, onboarding: { dismissed: true } } } }))
  await page.reload()
  await expect(row(page, /^People/)).toHaveAttribute("href", "/settings/invites")
  await expect(page.getByRole("button", { name: /Tester/ })).not.toContainText("Owner")
})

test("Settings: Color theme saves a theme, restores it on reload, rolls back when the save fails and clears on sign-out", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00"))
  await setupEncryptedFixture(page, false, { accent: "plum" })
  const html = page.locator("html")
  // The stored accent is applied as soon as the profile loads.
  await expect(html).toHaveAttribute("data-accent", "plum")
  await openSettings(page)

  const saved: unknown[] = []
  let answer: "ok" | "fail" | "drop" = "ok"
  await page.route("**/api/v1/me/preferences", async (route) => {
    const body = route.request().postDataJSON() as { appearance: { accent?: string } }
    saved.push(body)
    if (answer === "fail") return route.fulfill({ status: 422, json: { error: { code: "VALIDATION_ERROR", message: "Could not save accent" } } })
    // "drop" answers like a backend that predates accents: 200, with the accent left out.
    const accent = answer === "drop" ? {} : { accent: body.appearance.accent }
    return route.fulfill({ json: { appearance: { theme: "light", ...accent }, onboarding: { dismissed: true } } })
  })

  await expect(appearanceRow(page)).toContainText("Plum · Light")
  await openAppearance(page)
  const group = page.getByRole("group", { name: "Color theme" })
  await expect(group.getByRole("button", { name: "Plum", pressed: true })).toBeVisible()

  await expect(group.getByRole("button")).toHaveText(["Sage", "Ocean", "Plum", "Midnight"])
  await group.getByRole("button", { name: "Ocean" }).click()
  await expect(group.getByRole("button", { name: "Ocean", pressed: true })).toBeVisible()
  await expect(html).toHaveAttribute("data-accent", "ocean")
  expect(saved).toEqual([{ appearance: { accent: "ocean" } }])
  // The browser toolbar takes the theme's page colour.
  const toolbar = page.locator('meta[name="theme-color"]').first()
  await expect(toolbar).toHaveAttribute("content", "#EBF1F6")
  // The theme sets the page colour, the accent, and the Needs, Wants and Savings colours the bars use.
  const token = (name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toUpperCase(), name)
  expect([await token("--background"), await token("--primary"), await token("--needs"), await token("--wants"), await token("--savings")]).toEqual(["#EBF1F6", "#2C5F8C", "#5A55B0", "#C47A2E", "#23866A"])
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(235, 241, 246)")
  // The tray's sample bar shows the new theme's Needs, Wants and Savings colours.
  expect(await page.getByTestId("theme-categories").locator("span.h-2").evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor))).toEqual(["rgb(90, 85, 176)", "rgb(196, 122, 46)", "rgb(35, 134, 106)"])
  // Aliases declared once in :root follow the theme: input borders, focus rings and card text.
  expect([await token("--input"), await token("--ring"), await token("--card-foreground")]).toEqual(["#D2DDE7", "#2C5F8C", "#16212C"])
  expect(await page.evaluate(() => localStorage.getItem("budget.accent"))).toBe("ocean")

  // A reload paints the cached accent before the profile arrives.
  await page.route("**/api/v1/me", async (route) => { await new Promise((resolve) => setTimeout(resolve, 1500)); await route.fallback() })
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(html).toHaveAttribute("data-accent", "ocean")
  await page.unroute("**/api/v1/me")
  // The stored profile still says Plum, so the account wins once it loads. The color theme needs no unlocked Vault.
  await expect(html).toHaveAttribute("data-accent", "plum")
  await openAppearance(page)
  await expect(group.getByRole("button", { name: "Plum", pressed: true })).toBeVisible()

  answer = "fail"
  await group.getByRole("button", { name: "Sage" }).click()
  await expect(appearanceTray(page).getByRole("alert")).toHaveText("Could not save accent")
  await expect(group.getByRole("button", { name: "Plum", pressed: true })).toBeVisible()
  await expect(html).toHaveAttribute("data-accent", "plum")

  answer = "drop"
  await group.getByRole("button", { name: "Midnight" }).click()
  await expect(appearanceTray(page).getByRole("alert")).toHaveText("Couldn’t save your color theme")
  await expect(group.getByRole("button", { name: "Plum", pressed: true })).toBeVisible()
  await expect(html).toHaveAttribute("data-accent", "plum")

  await appearanceTray(page).getByRole("button", { name: "Close" }).click()
  await page.route("**/api/v1/auth/sessions/current", (route) => route.fulfill({ status: 204 }))
  // Signed out from here on: the sign-in page must not find the old profile again.
  await page.route("**/api/v1/me", (route) => route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED", message: "Sign in" } } }))
  await page.getByRole("button", { name: "Log out" }).click()
  await expect(page).toHaveURL(/\/sign-in/)
  await expect(html).not.toHaveAttribute("data-accent", /.+/)
  expect(await page.evaluate(() => localStorage.getItem("budget.accent"))).toBeNull()
  await expect(toolbar).toHaveAttribute("content", "#F6F2EA")
})

test("Settings: a retired color theme on the profile shows Sage, and choosing Sage saves it", async ({ page }) => {
  await setupEncryptedFixture(page, false, { accent: "teal" })
  const saved: unknown[] = []
  await page.route("**/api/v1/me/preferences", (route) => {
    saved.push(route.request().postDataJSON())
    return route.fulfill({ json: { appearance: { theme: "light", accent: "sage" }, onboarding: { dismissed: true } } })
  })
  await openSettings(page)
  await expect(appearanceRow(page)).toContainText("Sage · Light")
  await openAppearance(page)
  const sage = page.getByRole("group", { name: "Color theme" }).getByRole("button", { name: "Sage", pressed: true })
  await expect(sage).toBeVisible()
  await expect(page.locator("html")).not.toHaveAttribute("data-accent", /.+/)

  // The profile still says teal, so Sage is a real change: it is saved, not skipped.
  await sage.click()
  await expect.poll(() => saved).toEqual([{ appearance: { accent: "sage" } }])
  await expect(appearanceTray(page).getByRole("alert")).toHaveCount(0)
})

test("Settings: the color theme picker fits a narrow phone in one row", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await setupEncryptedFixture(page, false, { accent: "ink" })
  await openSettings(page)
  await openAppearance(page)
  const buttons = page.getByRole("group", { name: "Color theme" }).getByRole("button")
  await expect(buttons).toHaveCount(4)
  const tops = await buttons.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1)
  // No theme name is cut off.
  expect(await buttons.locator(".truncate").evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent))).toEqual([])
})

