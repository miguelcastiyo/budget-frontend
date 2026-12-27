import { expect, test, type Page } from "@playwright/test"
import { openSettings, setupEncryptedFixture, storedUnlockGrace } from "./encrypted-fixture"

// app/error.tsx and app/global-error.tsx. The app has no crash switch, so these tests break money and date
// formatting, which pages and the transaction sheet call while they render. A reload brings it back.

test.use({ actionTimeout: 10000 })

const SECRET = "Rent 1234.56"
const breakFormatting = (page: Page) => page.evaluate((message) => {
  const fail = function () { throw new Error(message) }
  Object.defineProperty(Intl, "NumberFormat", { configurable: true, value: fail })
  Date.prototype.toLocaleDateString = fail
}, SECRET)
const screen = (page: Page) => page.getByTestId("crash-screen")

test("a crashed page explains itself, and a reload brings it back with the Vault open", async ({ page }) => {
  await setupEncryptedFixture(page, false, { unlockGrace: true })
  await openSettings(page)
  await expect.poll(() => storedUnlockGrace(page)).not.toBeNull()
  await breakFormatting(page)
  await page.getByRole("link", { name: "Overview", exact: true }).filter({ visible: true }).first().click()

  await expect(page.getByRole("alert").filter({ hasText: "This page stopped working" })).toBeVisible()
  await expect(screen(page)).not.toContainText("1234")
  // Overview is what crashed, so the way out is Settings, without a page load: the Vault stays open.
  await page.getByRole("link", { name: "Go to Settings" }).click()
  await expect(page).toHaveURL(/\/settings$/)
  await expect(page.getByText("Appearance", { exact: true })).toBeVisible()
  await expect(screen(page)).toHaveCount(0)

  await page.getByRole("link", { name: "Overview", exact: true }).filter({ visible: true }).first().click()
  await screen(page).getByRole("button", { name: "Reload" }).click()
  await expect(page.getByRole("link", { name: "Overview", exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 })
  await expect(screen(page)).toHaveCount(0)
  await expect(page.getByTestId("encrypted-vault-locked-boundary")).toHaveCount(0)
})

test("a page other than Overview offers the way back to Overview", async ({ page }) => {
  await setupEncryptedFixture(page, false)
  await openSettings(page)
  await breakFormatting(page)
  await page.locator('a[href="/settings/budget"]').filter({ visible: true }).first().click()
  await page.getByRole("button", { name: "Set up your plan" }).click()
  await expect(screen(page)).toBeVisible()
  await expect(page.getByRole("link", { name: "Go to Overview" })).toHaveAttribute("href", "/")
})

for (const theme of ["dark", "light"] as const) {
  test(`when the whole app crashes, the screen keeps the ${theme} colour theme and Reload brings it back`, async ({ page }) => {
    await page.setViewportSize({ width: 402, height: 874 })
    await setupEncryptedFixture(page, false, { unlockGrace: true, accent: "ocean" })
    await openSettings(page)
    await expect.poll(() => storedUnlockGrace(page)).not.toBeNull()
    await expect(page.locator("html")).toHaveAttribute("data-accent", "ocean")
    await page.evaluate((value) => localStorage.setItem("theme", value), theme)
    await breakFormatting(page)
    // The transaction sheet sits in the layout, outside every page.
    await page.getByRole("button", { name: "Log transaction" }).click()
    await page.getByRole("button", { name: "Date Today" }).click()
    await page.locator('input[type="date"]').fill("2026-01-05")

    await expect(page.getByRole("alert").filter({ hasText: "Budget stopped working" })).toBeVisible()
    await expect(screen(page)).not.toContainText("1234")
    await expect(screen(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(10, 19, 29)" : "rgb(235, 241, 246)")
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", theme === "dark" ? "#0A131D" : "#EBF1F6")
    await screen(page).getByRole("button", { name: "Reload" }).click()
    await expect(page.getByText("Appearance", { exact: true })).toBeVisible({ timeout: 20000 })
    await expect(screen(page)).toHaveCount(0)
    await expect(page.locator("html")).toHaveAttribute("data-accent", "ocean")
  })
}
