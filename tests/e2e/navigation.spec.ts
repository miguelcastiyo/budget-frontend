import { expect, test, type Page } from "@playwright/test"
import { openInsights, openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

const nav = (page: Page) => page.getByRole("navigation", { name: "Primary", exact: true })
const lit = (page: Page) => nav(page).locator('[aria-current="page"]')

test("a sub-page belongs to the tab it was opened from: that tab stays lit and Back returns to it", async ({ page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 402, height: 874 })
  await setupEncryptedFixture(page, true)

  // Funds from Insights: Insights stays lit, and Back says Insights.
  await openInsights(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).first().click()
  await expect(page).toHaveURL(/\/funds\?from=insights$/)
  await expect(page.getByRole("heading", { name: "Funds", level: 1 })).toBeVisible()
  await expect(lit(page)).toHaveText("Insights")

  // A fund opened from there keeps the origin, and its Back goes to Funds, still under Insights.
  await page.getByRole("button", { name: "New fund" }).first().click()
  const create = page.getByRole("dialog", { name: "Create fund" })
  await create.getByLabel("Name").fill("Trip")
  await create.getByRole("button", { name: "Create fund" }).click()
  await expect(create).toHaveCount(0)
  await page.getByRole("link", { name: "Open Trip" }).click()
  await expect(page).toHaveURL(/\/funds\/[^?]+\?from=insights$/)
  await expect(page.getByRole("heading", { name: "Trip", level: 1 })).toBeVisible()
  await expect(lit(page)).toHaveText("Insights")
  await page.getByRole("link", { name: "Back to Funds" }).click()
  await expect(page).toHaveURL(/\/funds\?from=insights$/)
  await page.getByRole("link", { name: "Back to Insights" }).click()
  await expect(page).toHaveURL(/\/insights$/)

  // The same page from Overview belongs to Overview.
  await openOverview(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).first().click()
  await expect(page).toHaveURL(/\/funds\?from=overview$/)
  await expect(lit(page)).toHaveText("Overview")
  await expect(page.getByRole("link", { name: "Back to Overview" })).toBeVisible()

  // Recurring from Settings belongs to Settings.
  await openSettings(page)
  await page.getByRole("link", { name: /^Recurring/ }).first().click()
  await expect(page).toHaveURL(/\/recurring\?from=settings$/)
  await expect(page.getByRole("heading", { name: "Recurring", level: 1 })).toBeVisible()
  await expect(lit(page)).toHaveText("Settings")
  await page.getByRole("link", { name: "Back to Settings" }).click()
  await expect(page).toHaveURL(/\/settings$/)

  // Review from Activity belongs to Activity, and its finish button goes back there.
  await nav(page).getByRole("link", { name: "Activity", exact: true }).click()
  await page.getByRole("link", { name: "Open Review" }).click()
  await expect(page).toHaveURL(/\/review\?from=activity$/)
  await expect(lit(page)).toHaveText("Activity")
  await expect(page.getByRole("link", { name: "Back to Activity" }).first()).toBeVisible()
  await expect(page.getByRole("region", { name: "Review finished" }).getByRole("link", { name: "Back to Activity" })).toBeVisible()
})

test("every sub-page header is the same: a labelled Back, then a large title", async ({ page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 402, height: 874 })
  await setupEncryptedFixture(page, true)
  await openSettings(page)

  const headers: { back: string; title: string; size: string; left: number }[] = []
  const measure = async () => {
    const header = page.locator('[data-subpage-header="true"]').first()
    await expect(header).toBeVisible()
    headers.push(await header.evaluate((element) => {
      const back = element.querySelector("a")!
      const title = element.querySelector("h1")!
      return { back: back.getAttribute("aria-label")!, title: title.textContent!, size: getComputedStyle(title).fontSize, left: Math.round(title.getBoundingClientRect().left) }
    }))
  }
  for (const name of [/^Budget/, /^Tags/, /^Privacy & Vault/, /^Import & export/]) {
    await page.getByRole("main").getByRole("link", { name }).first().click()
    await measure()
    await page.getByRole("link", { name: "Back to Settings" }).click()
  }
  await page.getByRole("main").getByRole("link", { name: /^Recurring/ }).first().click()
  await measure()
  await openInsights(page)
  await page.getByRole("link", { name: /Commitments/ }).first().click()
  await measure()

  expect(headers.map((header) => header.back)).toEqual(["Back to Settings", "Back to Settings", "Back to Settings", "Back to Settings", "Back to Settings", "Back to Insights"])
  expect(new Set(headers.map((header) => header.size))).toEqual(new Set(["28px"]))
  // Titles line up on the same left edge on every page.
  expect(new Set(headers.map((header) => header.left)).size).toBe(1)
})
