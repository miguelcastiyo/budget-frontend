import { expect, test, type Page } from "@playwright/test"
import { openActivity, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

const NOV_20 = new Date("2026-11-20T09:00:00")
const DEC_1 = new Date("2026-12-01T09:00:00")
const DEC_11 = new Date("2026-12-11T09:00:00")

/** After moving the clock: Settings remounts the nav, so its Activity link names the new month. */
async function reopenActivity(page: Page) {
  await openSettings(page)
  await openActivity(page)
}

async function addTransaction(page: Page, description: string, amount: string, tag: string, category: "Needs" | "Wants" = "Needs") {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  // Leave Description first: matches from earlier purchases float over the tag row while it has focus.
  await editor.getByLabel("Description", { exact: true }).blur()
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill(tag)
  await editor.getByRole("button", { name: "Add tag" }).click()
  if (category !== "Needs") {
    await editor.getByRole("button", { name: "Change" }).click()
    await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: category }).click()
  }
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
}

test("the month view sums the month by day and part, and a part filters to itself", async ({ page }) => {
  test.setTimeout(90000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, false)
  await openActivity(page)
  await addTransaction(page, "Groceries", "62.10", "Food")
  await addTransaction(page, "Coffee", "6.50", "Dining out", "Wants")

  const main = page.getByRole("main")
  // The title is the month; the arrows step through months and their label is for screen readers.
  await expect(page.getByRole("heading", { level: 1, name: "December" })).toBeVisible()
  await expect(page.getByTestId("activity-month")).toHaveText("Dec 2026")
  await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled()
  await expect(page.getByRole("region", { name: "Spent in December" })).toBeVisible()
  await expect(page.getByTestId("activity-count")).toHaveText("2 transactions")
  // Filters sit inside search; no chips show until a filter is on.
  await expect(page.getByRole("toolbar", { name: "Filters on" })).toHaveCount(0)
  await expect(page.getByTestId("activity-month-total")).toHaveText("$68.60")
  await expect(page.getByTestId("activity-part-wants")).toContainText("$6.50")

  // Days carry their total, and amounts have no minus sign.
  const list = main.getByRole("region", { name: "Transactions" })
  await expect(list.getByRole("heading", { name: "Today · Fri, Dec 11" })).toBeVisible()
  await expect(list).toContainText("$68.60")
  await expect(list.getByRole("button", { name: /Coffee/ })).toContainText("$6.50")
  await expect(list).not.toContainText("-$")

  // Tapping a part filters to it and the summary becomes the total for what was picked.
  await page.getByRole("button", { name: "Show Wants only" }).click()
  const matching = page.getByTestId("activity-filtered-summary")
  await expect(matching).toContainText("Wants in December")
  await expect(matching).toContainText("$6.50")
  await expect(matching).toContainText("1 transaction · 100% of Wants this month")
  await expect(page.getByRole("button", { name: "Filters, 1 on" })).toBeVisible()
  await expect(page.getByRole("toolbar", { name: "Filters on" }).getByRole("button")).toHaveText(["Wants"])
  await expect(list.getByRole("button", { name: /Groceries/ })).toHaveCount(0)
  await page.getByRole("button", { name: "Remove Wants" }).click()
  await expect(list.getByRole("button", { name: /Groceries/ })).toBeVisible()

  // Last month is empty; the arrow comes back.
  await page.getByRole("button", { name: "Previous month" }).click()
  await expect(page.getByTestId("activity-month")).toHaveText("Nov 2026")
  await expect(page.getByRole("heading", { level: 1, name: "November" })).toBeVisible()
  await expect(main).toContainText("Nothing logged in November yet")
  await page.getByRole("button", { name: "Next month" }).click()
  await expect(list.getByRole("button", { name: /Coffee/ })).toBeVisible()
})

test("one filter sheet previews its result, and picked dates can list oldest first", async ({ page }) => {
  test.setTimeout(90000)
  await page.clock.setFixedTime(DEC_1)
  await setupEncryptedFixture(page, false)
  await addTransaction(page, "Groceries", "62.10", "Food")
  await page.clock.setFixedTime(DEC_11)
  await reopenActivity(page)
  await addTransaction(page, "Coffee", "6.50", "Dining out", "Wants")

  await page.getByRole("button", { name: "Filters", exact: true }).click()
  const sheet = page.getByRole("dialog", { name: "Filters" })
  const apply = sheet.getByTestId("activity-filters-apply")
  await expect(apply).toHaveText("Show 2 · $68.60")
  await sheet.getByRole("region", { name: "Tag" }).getByRole("button", { name: "Dining out" }).click()
  await expect(apply).toHaveText("Show 1 · $6.50")
  await sheet.getByRole("region", { name: "Marked" }).getByRole("button", { name: "Split" }).click()
  await expect(apply).toHaveText("No matches")
  await sheet.getByRole("region", { name: "Marked" }).getByRole("button", { name: "Split" }).click()
  await apply.click()
  await expect(sheet).toHaveCount(0)

  const list = page.getByRole("main").getByRole("region", { name: "Transactions" })
  await expect(page.getByTestId("activity-filtered-summary")).toContainText("Dining out in December")
  await expect(list.getByRole("button", { name: /Groceries/ })).toHaveCount(0)
  await page.getByTestId("activity-filtered-summary").getByRole("button", { name: "Clear" }).click()
  await expect(list.getByRole("button", { name: /Groceries/ })).toBeVisible()

  // Newest first by default; oldest first lives under Pick dates.
  const rows = list.locator("[data-transaction-row='true']")
  await expect(rows.first()).toContainText("Coffee")
  await page.getByRole("button", { name: "Filters", exact: true }).click()
  await sheet.getByRole("button", { name: "Pick dates…" }).click()
  await sheet.getByRole("radio", { name: "Oldest first" }).click()
  await apply.click()
  await expect(page.getByRole("button", { name: "Remove Dec 1 – Dec 31" })).toBeVisible()
  await expect(rows.first()).toContainText("Groceries")
})

test("search looks across all time by month, and the detail links to more like it", async ({ page }) => {
  test.setTimeout(120000)
  await page.clock.setFixedTime(NOV_20)
  await setupEncryptedFixture(page, false)
  await addTransaction(page, "Uber", "22.60", "Car")
  await page.clock.setFixedTime(DEC_11)
  await reopenActivity(page)
  await addTransaction(page, "Uber", "18.40", "Rides")
  await addTransaction(page, "Coffee", "6.50", "Dining out", "Wants")

  await page.getByPlaceholder("Search all activity").fill("uber")
  await expect(page.getByRole("heading", { name: "Search", exact: true })).toBeVisible()
  await expect(page.getByRole("group", { name: "Search in" }).getByRole("button", { name: "All time" })).toHaveAttribute("aria-pressed", "true")
  const line = page.getByTestId("activity-search-line")
  await expect(line).toContainText("2 matches · $41.00")
  await expect(line).toContainText("since November 2026 · about $21 a month")
  const results = page.getByRole("main").getByRole("region", { name: "Results" })
  await expect(results.getByRole("heading", { name: "December 2026" })).toBeVisible()
  await expect(results.getByRole("heading", { name: "November 2026" })).toBeVisible()
  await expect(results).toContainText("1 · $22.60")

  await page.getByRole("group", { name: "Search in" }).getByRole("button", { name: "December" }).click()
  await expect(line).toHaveText("1 match · $18.40")
  await page.getByRole("button", { name: "Done" }).click()
  await expect(page.getByPlaceholder("Search all activity")).toHaveValue("")
  await expect(page.getByRole("heading", { level: 1, name: "December" })).toBeVisible()

  // The detail: Tag links to its filter; More like this shows the tag for the month.
  const list = page.getByRole("main").getByRole("region", { name: "Transactions" })
  await list.getByRole("button", { name: /Coffee/ }).click()
  const detail = page.getByRole("dialog", { name: "Coffee" })
  await expect(detail).toContainText("$6.50")
  await expect(detail).toContainText("Friday, December 11, 2026")
  await expect(detail.getByRole("button", { name: /More like this/ })).toContainText("Dining out · 1 this month · $6.50")
  await detail.getByRole("button", { name: "Show Dining out transactions" }).click()
  await expect(detail).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Remove Dining out" })).toBeVisible()
  await expect(list.getByRole("button", { name: /Uber/ })).toHaveCount(0)
})

test("select several changes or deletes every pick, across the whole search", async ({ page }) => {
  test.setTimeout(120000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, false)
  await openActivity(page)
  await addTransaction(page, "Uber", "18.40", "Rides")
  await addTransaction(page, "Uber", "22.60", "Car")
  await addTransaction(page, "Coffee", "6.50", "Dining out", "Wants")

  // "uber" + Select all + Tag fixes every ride at once.
  await page.getByPlaceholder("Search all activity").fill("uber")
  await expect(page.getByTestId("activity-search-line")).toContainText("2 matches")
  await page.getByRole("button", { name: "Select transactions" }).click()
  const actions = page.getByRole("toolbar", { name: "Change selected" })
  await expect(page.getByRole("heading", { name: "Select transactions" })).toBeVisible()
  await expect(actions.getByRole("button", { name: "Tag" })).toBeDisabled()
  await page.getByRole("button", { name: "Select all" }).click()
  await expect(page.getByRole("heading", { name: "2 selected" })).toBeVisible()
  await expect(page.getByTestId("activity-selection-line")).toHaveText("2 transactions · $41.00")
  await expect(page.getByRole("checkbox", { name: /Uber/ })).toHaveCount(2)

  await actions.getByRole("button", { name: "Tag" }).click()
  const picker = page.getByRole("dialog", { name: "Change tag" })
  await expect(picker.getByRole("button", { name: "Apply to 2" })).toBeDisabled()
  await picker.getByRole("radio", { name: "Car", exact: true }).click()
  await picker.getByRole("button", { name: "Apply to 2" }).click()
  await expect(picker).toHaveCount(0)
  await expect(page.getByTestId("activity-bulk-message")).toHaveText(/Changed the tag on 2 transactions\./)
  const results = page.getByRole("main").getByRole("region", { name: "Results" })
  await expect(results.getByRole("button", { name: /Uber.*Car/ })).toHaveCount(2)
  await expect(actions).toHaveCount(0)

  // Pick one and delete it; Coffee, outside the search, is never touched.
  await page.getByRole("button", { name: "Select transactions" }).click()
  await page.getByRole("checkbox", { name: /18\.40/ }).click()
  await expect(page.getByRole("checkbox", { name: /18\.40/ })).toHaveAttribute("aria-checked", "true")
  await expect(page.getByTestId("activity-selection-line")).toHaveText("1 transaction · $18.40")
  await page.getByRole("toolbar", { name: "Change selected" }).getByRole("button", { name: "Delete" }).click()
  const confirm = page.getByRole("dialog", { name: "Delete 1 transaction?" })
  await confirm.getByRole("button", { name: "Delete 1" }).click()
  await expect(confirm).toHaveCount(0)
  await expect(page.getByTestId("activity-bulk-message")).toHaveText(/Deleted 1 transaction\./)
  await expect(results.getByRole("button", { name: /Uber/ })).toHaveCount(1)
  await page.getByRole("button", { name: "Done" }).click()
  await expect(page.getByRole("main").getByRole("region", { name: "Transactions" }).getByRole("button", { name: /Coffee/ })).toBeVisible()

  // Cancel leaves without changing anything.
  await page.getByRole("button", { name: "Select transactions" }).click()
  await page.getByRole("checkbox", { name: /Coffee/ }).click()
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByRole("checkbox")).toHaveCount(0)
  await expect(page.getByRole("heading", { level: 1, name: "December" })).toBeVisible()
})
