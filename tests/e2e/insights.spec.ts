import { expect, test, type Page } from "@playwright/test"
import { openInsights, openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

async function addTransaction(page: Page, description: string, amount: string, tag: string, category?: "Savings") {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  const existing = editor.getByRole("radio", { name: tag, exact: true }).or(editor.getByRole("button", { name: tag, exact: true }))
  if (await existing.first().isVisible().catch(() => false)) {
    await existing.first().click()
  } else {
    await editor.getByRole("button", { name: "New tag" }).click()
    await editor.getByPlaceholder("Tag name").fill(tag)
    await editor.getByRole("button", { name: "Add tag" }).click()
  }
  if (category) {
    await editor.getByRole("button", { name: "Change" }).click()
    await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: category }).click()
  }
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
}

/** Moves the clock and adds one transaction dated that day. */
async function addOn(page: Page, when: string, description: string, amount: string, tag: string, category?: "Savings") {
  await page.clock.setFixedTime(new Date(`${when}T12:00:00`))
  await openSettings(page)
  await openOverview(page)
  await addTransaction(page, description, amount, tag, category)
}

test("Insights compares this month with your usual and keeps savings out of spending", async ({ page }) => {
  test.setTimeout(180000)
  await page.clock.setFixedTime(new Date("2026-09-20T12:00:00"))
  await setupEncryptedFixture(page, false)
  await openSettings(page)
  await openOverview(page)

  // September is the first month, so it never counts toward usual.
  await addTransaction(page, "First lunch", "500.00", "Food")
  await addOn(page, "2026-10-05", "Lunch", "30.00", "Food")
  await addOn(page, "2026-11-05", "Lunch", "30.00", "Food")
  await addOn(page, "2026-12-08", "Dinner", "95.00", "Food")
  await addOn(page, "2026-12-11", "Emergency fund", "400.00", "Rainy day", "Savings")

  await openInsights(page)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Insights, December 2026")
  await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled()

  const summary = page.getByRole("region", { name: "Spending summary" })
  await expect(summary).toContainText("Spent so far, Dec 1–11")
  await expect(summary).toContainText("$95")
  await expect(summary).toContainText("$65 more than your usual by this point in the month.")
  await expect(summary).toContainText("You also put $400 toward savings.")
  await expect(summary).toContainText("Usual is your average for the same days (1–11) of the last 2 months.")

  const changed = page.getByRole("region", { name: "What changed" })
  await expect(changed).toContainText("Food")
  await expect(changed).toContainText("1 transaction · usually 1")
  await expect(changed).toContainText("+$65")

  const tags = page.getByRole("region", { name: "Where the money went" })
  await expect(tags).toContainText("Food")
  await expect(tags).not.toContainText("Rainy day")
  await expect(page.getByRole("region", { name: "Stood out" })).toContainText("Dinner")
  await expect(page.getByRole("region", { name: "Budget check-in" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Open Funds" })).toBeVisible()

  // November is finished: it compares with October only.
  await page.getByRole("button", { name: "Previous month" }).click()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Insights, November 2026")
  await expect(summary).toContainText("Spent in November")
  await expect(summary).toContainText("$30")
  await expect(summary).toContainText("About your usual for a month.")
  await expect(summary).not.toContainText("toward savings")
  await expect(page.getByRole("region", { name: "What changed" })).toHaveCount(0)

  // Six months: a total and a monthly average, no comparison.
  await page.getByRole("tab", { name: "6M" }).click()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Insights, Jun – Nov 2026")
  await expect(summary).toContainText("Spent, Jun 1 – Nov 30")
  await expect(summary).toContainText("$560")
  await expect(page.getByRole("region", { name: "Spending by month" })).toBeVisible()
  await page.getByRole("tab", { name: "Month" }).click()
  await page.getByRole("button", { name: "Next month" }).click()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Insights, December 2026")
})

async function setBudget(page: Page, income: string) {
  await page.getByRole("button", { name: "Set budget" }).click()
  const dialog = page.getByRole("dialog", { name: "Edit Budget" })
  await dialog.getByLabel("Monthly take-home income").fill(income)
  await dialog.getByRole("button", { name: /^Save · starts/ }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole("link", { name: "Back to Settings" }).click()
  await openOverview(page)
}

test("Insights shows months, money kept, a tag over time, and turns a subscription into a recurring bill", async ({ page }) => {
  test.setTimeout(180000)
  await page.clock.setFixedTime(new Date("2026-09-14T12:00:00"))
  await setupEncryptedFixture(page, false)
  await openSettings(page)
  await openOverview(page)
  await setBudget(page, "1000")
  await addTransaction(page, "Netflix", "15.49", "Streaming")
  await addOn(page, "2026-10-14", "Netflix", "15.49", "Streaming")
  await addOn(page, "2026-11-14", "Netflix", "15.49", "Streaming")
  await addOn(page, "2026-11-20", "Dinner", "60.00", "Food")
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00"))
  await openSettings(page)
  await openInsights(page)

  // The Month view leads into six months, where finished months show what was kept.
  await expect(page.getByRole("region", { name: "Last 6 months" })).toBeVisible()
  await page.getByRole("button", { name: "See 6 months and money kept" }).click()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Insights, Jul – Dec 2026")
  await expect(page.getByRole("region", { name: "Spending by month" })).toBeVisible()
  const kept = page.getByRole("region", { name: "Money kept" })
  await expect(kept).toContainText("November 2026")
  await expect(kept).toContainText("+$924.51")
  await expect(kept).toContainText("$1,000 in · $75.49 out")
  await expect(kept).toContainText("Month not closed yet")
  await expect(kept).toContainText("Over 3 finished months")

  // A tag opens to show it month by month with its transactions.
  await page.getByRole("region", { name: "Where the money went" }).getByRole("button", { name: /Food/ }).click()
  const sheet = page.getByRole("dialog", { name: "Food" })
  await expect(sheet.getByRole("region", { name: "Month by month" })).toBeVisible()
  await expect(sheet.getByRole("region", { name: "Transactions" })).toContainText("Dinner")
  await page.keyboard.press("Escape")
  await expect(sheet).toHaveCount(0)

  // Three months at the same price looks like a subscription; Set up fills in a recurring bill.
  await page.getByRole("link", { name: /Commitments/ }).click()
  await expect(page).toHaveURL(/\/insights\/commitments$/)
  const subscriptions = page.getByRole("region", { name: "Looks like a subscription" })
  await expect(subscriptions).toContainText("Netflix")
  await expect(subscriptions).toContainText("3 months in a row · on the 14th")
  await expect(page.getByRole("region", { name: "Committed every month" })).toContainText("$15.49")
  await subscriptions.getByRole("link", { name: "Set up Netflix as a recurring bill" }).click()
  await expect(page).toHaveURL(/\/recurring\?from=(overview|activity|insights|settings)$/)
  const form = page.getByRole("dialog", { name: "New recurring" })
  await expect(form.getByLabel("Name")).toHaveValue("Netflix")
  await expect(form.getByLabel("Amount", { exact: true })).toHaveValue(/15\.49/)
})
