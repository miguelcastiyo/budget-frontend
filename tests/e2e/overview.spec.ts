import { expect, test, type Page } from "@playwright/test"
import { openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

// A fixed clock keeps the pace and daily figures exact: Dec 11 is day 11 of 31, 21 days left counting today.
const DEC_11 = new Date("2026-12-11T12:00:00")
const JAN_5 = new Date("2027-01-05T12:00:00")

async function setBudget(page: Page, income: string) {
  await page.getByRole("button", { name: "Set budget" }).click()
  const dialog = page.getByRole("dialog", { name: "Edit Budget" })
  await dialog.getByLabel("Monthly take-home income").fill(income)
  await dialog.getByRole("button", { name: /^Save · starts/ }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole("link", { name: "Back to Settings" }).click()
  await openOverview(page)
}

async function addNeedsTransaction(page: Page, description: string, amount: string) {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Groceries")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
}

test("the current month shows what is left, the daily amount, pace and the To do card", async ({ page }) => {
  test.setTimeout(120000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, true)
  await openSettings(page)
  await openOverview(page)
  await expect(page.getByRole("heading", { name: "December budget" })).toBeVisible()
  await setBudget(page, "1000")

  const summary = page.getByRole("region", { name: "Month summary" })
  await expect(summary).toContainText("Left this month")
  await expect(summary).toContainText("$1,000")
  await expect(summary).toContainText("21 days to go")
  await expect(summary).toContainText("About $47.61 a day")
  await expect(summary).toContainText("$354.84 under today's pace")
  await expect(page.getByRole("region", { name: "To do" })).toHaveCount(0)
  await expect(page.getByText("Tags", { exact: true })).toHaveCount(0)

  await addNeedsTransaction(page, "Market", "100.00")
  await expect(summary).toContainText("$900")
  await expect(summary).toContainText("About $42.85 a day")
  const needs = page.getByRole("link", { name: /View Needs transactions/ })
  await expect(needs).toContainText("$400 left")
  await expect(needs).toContainText("$100 of $500")
  await expect(needs).toContainText("$77.42 under pace")
  await expect(page.getByRole("link", { name: /View Savings transactions/ })).toContainText("$70.97 behind plan")
  await expect(page.getByRole("main").getByText("Market").first()).toBeVisible()

  await page.getByRole("link", { name: /Review/ }).filter({ visible: true }).first().click()
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const capture = page.getByRole("dialog", { name: "New transaction" })
  await capture.getByLabel("Amount", { exact: true }).fill("5.00")
  await capture.getByRole("button", { name: "Save to Review for later" }).click()
  await expect(capture).toHaveCount(0)
  await openOverview(page)
  const todo = page.getByRole("region", { name: "To do" })
  await todo.getByRole("link", { name: /Review 1 transaction/ }).click()
  await expect(page).toHaveURL(/\/review\?from=(overview|activity|insights|settings)$/)

  await openOverview(page)
  await needs.click()
  await expect(page).toHaveURL(/\/transactions\?.*category=needs/)
  await expect(page).toHaveURL(/month=2026-12/)
})

async function createFund(page: Page, name: string) {
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/funds\?from=(overview|activity|insights|settings)$/)
  await page.getByRole("button", { name: "New fund" }).filter({ visible: true }).first().click()
  const dialog = page.getByRole("dialog", { name: "Create fund" })
  await dialog.getByLabel("Name").fill(name)
  await dialog.getByRole("button", { name: "Create fund" }).click()
  await expect(dialog).toHaveCount(0)
  await openOverview(page)
}

test("a finished month is closed from Overview and then shows how it closed", async ({ page }) => {
  test.setTimeout(150000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, true)
  await openSettings(page)
  await openOverview(page)
  await setBudget(page, "1000")
  await addNeedsTransaction(page, "Market", "100.00")
  await createFund(page, "Emergency")

  // Move to January: December is over and ready to close.
  await page.clock.setFixedTime(JAN_5)
  await openSettings(page)
  await openOverview(page)
  await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible()
  const todo = page.getByRole("region", { name: "To do" })
  const closeDecember = todo.getByRole("button", { name: /Close December/ })
  await expect(closeDecember).toContainText("Ready to close")
  await closeDecember.click()

  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible()
  const summary = page.getByRole("region", { name: "Month summary" })
  await expect(summary).toContainText("Month ended")
  await expect(summary).toContainText("Spent $100 of $1,000")
  await expect(page.getByRole("link", { name: /View Needs transactions/ })).toContainText("Under budget")
  await summary.getByRole("button", { name: "Close December" }).click()

  const tray = page.getByRole("dialog")
  await expect(tray.getByRole("heading", { name: "Month closeout" })).toBeVisible()
  await tray.getByRole("radio", { name: /Add to savings/ }).click()
  // "Add to savings" puts the whole amount in a fund, starting on the only one there is.
  await expect(tray.getByRole("combobox", { name: /Fund/ }).locator("option:checked")).toHaveText("Emergency")
  await expect(tray).toContainText("Adds this to the fund's balance.")
  await tray.getByRole("button", { name: "Close December" }).click()
  await expect(tray).toHaveCount(0)

  await expect(summary).toContainText("Closed Jan 5")
  await expect(summary).toContainText("Where the $900 went")
  await expect(summary).toContainText("Emergency$900")
  await expect(summary.getByRole("button", { name: "Close December" })).toHaveCount(0)
  await summary.getByRole("button", { name: "View closeout" }).click()
  await expect(page.getByRole("dialog").getByRole("heading", { name: /^December( 2026)? is closed$/ }).first()).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Next month" }).click()
  await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible()
  await expect(page.getByRole("region", { name: "To do" })).toHaveCount(0)
})

test.describe("on a phone", () => {
  // isMobile gives a phone's overlay scrollbars. It also lets a page that is too wide widen the viewport, so
  // the check compares with the screen's own width.
  test.use({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true })

  test("a long transaction description does not widen the page", async ({ page }) => {
    test.setTimeout(120000)
    await page.clock.setFixedTime(DEC_11)
    await setupEncryptedFixture(page, true)
    await openSettings(page)
    await openOverview(page)
    await setBudget(page, "1000")
    // Recent truncates this; it must not stretch the single mobile column (and every card in it).
    await addNeedsTransaction(page, "Costco wholesale membership renewal and household restock", "100.00")
    await openOverview(page)
    await expect(page.getByRole("main").getByText(/Costco wholesale/).first()).toBeVisible()

    const layout = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      return { scrollWidth: document.documentElement.scrollWidth, summary: box('[aria-label="Month summary"]') }
    })
    expect(layout.scrollWidth).toBe(402)
    expect(Math.round(layout.summary.left)).toBe(16)
    expect(Math.round(402 - layout.summary.right)).toBe(16)
  })
})

test("a closed month that changes afterwards asks for a review, and keeping it clears the warning", async ({ page }) => {
  test.setTimeout(150000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, true)
  await openSettings(page)
  await openOverview(page)
  await setBudget(page, "1000")
  await addNeedsTransaction(page, "Market", "100.00")

  await page.clock.setFixedTime(JAN_5)
  await openSettings(page)
  await openOverview(page)
  await page.getByRole("region", { name: "To do" }).getByRole("button", { name: /Close December/ }).click()
  const summary = page.getByRole("region", { name: "Month summary" })
  await summary.getByRole("button", { name: "Close December" }).click()
  const tray = page.getByRole("dialog")
  await tray.getByRole("radio", { name: /Keep as buffer/ }).click()
  await tray.getByRole("button", { name: "Close with buffer" }).click()
  await expect(tray).toHaveCount(0)
  await expect(summary).toContainText("Closed Jan 5")

  // The December charge turns out to be $40 more, corrected in January after the month was closed.
  await page.getByRole("main").getByRole("button", { name: /Market/ }).first().click()
  await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click()
  const editor = page.getByRole("dialog", { name: "Edit transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill("140.00")
  await editor.getByRole("button", { name: /Save changes/i }).click()
  await expect(editor).toHaveCount(0)

  // Overview stays on the month it was showing, December.
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible()
  await expect(summary).toContainText("Changed since closing")
  await summary.getByRole("button", { name: "Review closeout" }).click()
  const review = page.getByRole("dialog")
  await expect(review.getByRole("heading", { name: "Closeout review" })).toBeVisible()
  await expect(review).toContainText("Needs spending: was $100.00, now $140.00")
  await review.getByRole("button", { name: "Keep current closeout" }).click()
  await expect(review).toHaveCount(0)

  await expect(summary).not.toContainText("Changed since closing")
  await expect(summary).toContainText("Closed Jan 5")
  await expect(summary.getByRole("button", { name: "View closeout" })).toBeVisible()
})

test("money rolled over at closeout adds to next month's budget until the month is reopened", async ({ page }) => {
  test.setTimeout(150000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, true)
  await openSettings(page)
  await openOverview(page)
  await setBudget(page, "1000")
  await addNeedsTransaction(page, "Market", "100.00")

  await page.clock.setFixedTime(JAN_5)
  await openSettings(page)
  await openOverview(page)
  await page.getByRole("region", { name: "To do" }).getByRole("button", { name: /Close December/ }).click()
  const summary = page.getByRole("region", { name: "Month summary" })
  await summary.getByRole("button", { name: "Close December" }).click()
  const tray = page.getByRole("dialog")
  await tray.getByRole("radio", { name: /Split it up/ }).click()
  await tray.getByLabel("Send to").selectOption("rollover")
  await expect(tray.getByLabel("Add to January's budget")).toHaveValue("wants")
  await expect(tray).toContainText("Adds this to January's Wants budget.")
  await tray.getByLabel("Amount").fill("300.00")
  await tray.getByRole("button", { name: "Close December" }).click()
  await expect(tray).toHaveCount(0)
  await expect(summary).toContainText("January Wants$300")

  await page.getByRole("button", { name: "Next month" }).click()
  await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible()
  const wants = page.getByRole("link", { name: /View Wants transactions/ })
  await expect(wants).toContainText("$600 left")
  await expect(wants).toContainText("Includes $300 from December")
  await expect(summary).toContainText("$1,300")
  await page.getByRole("region", { name: "Budgets" }).getByRole("link", { name: "Edit" }).click()
  // Edit opens the budget editor; the rollover shows on the page behind it.
  await page.getByRole("dialog", { name: "Edit budget" }).getByRole("button", { name: "Close" }).click()
  const rolled = page.getByRole("note", { name: "Rolled over" })
  await expect(rolled).toContainText("Rolled over from December 2026")
  await expect(rolled).toContainText("+$300.00")
  await expect(rolled).toContainText("$300.00 to Wants")
  await page.getByRole("link", { name: "Back to Settings" }).click()
  await openOverview(page)

  // Reopening December takes the rollover back out of January.
  await page.getByRole("button", { name: "Previous month" }).click()
  await summary.getByRole("button", { name: "View closeout" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Reopen month" }).click()
  await page.getByRole("dialog", { name: "Reopen this month?" }).getByRole("button", { name: "Reopen month" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.getByRole("button", { name: "Next month" }).click()
  await expect(wants).toContainText("$300 left")
  await expect(wants).not.toContainText("Includes")
})

test("a transaction in Recent opens the same detail tray as Activity: edit, more like this and delete", async ({ page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 402, height: 874 })
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, true)
  await openSettings(page)
  await openOverview(page)
  await addNeedsTransaction(page, "Market", "100.00")

  // The row matches Activity's: the amount has no minus sign.
  const recent = page.getByRole("region", { name: "Recent" })
  const row = recent.getByRole("button", { name: /Market/ })
  await expect(row).toContainText("$100.00")
  await expect(recent).not.toContainText("-$")

  // A tap opens the detail tray, not the editor.
  await row.click()
  let tray = page.getByRole("dialog", { name: "Market" })
  await expect(tray).toContainText("Groceries")
  await expect(page.getByRole("dialog", { name: "Edit transaction" })).toHaveCount(0)
  await expect(tray.getByRole("button", { name: /More like this/ })).toContainText("Groceries · 1 this month · $100.00")

  // Edit goes on to the shared editor, and Overview shows the change.
  await tray.getByRole("button", { name: "Edit" }).click()
  const editor = page.getByRole("dialog", { name: "Edit transaction" })
  await editor.getByLabel("Description", { exact: true }).fill("Farmers market")
  await editor.getByRole("button", { name: /Save changes/i }).click()
  await expect(editor).toHaveCount(0)
  await expect(recent.getByRole("button", { name: /Farmers market/ })).toBeVisible()

  // More like this goes to Activity, filtered to the tag for the month.
  await recent.getByRole("button", { name: /Farmers market/ }).click()
  tray = page.getByRole("dialog", { name: "Farmers market" })
  await tray.getByRole("button", { name: /More like this/ }).click()
  await expect(page).toHaveURL(/\/transactions\?.*tag_id=/)
  await expect(page).toHaveURL(/month=2026-12/)
  await expect(page.getByRole("main").getByRole("button", { name: /Farmers market/ })).toBeVisible()

  // Delete from Overview asks first, then the month no longer counts it.
  await openOverview(page)
  await recent.getByRole("button", { name: /Farmers market/ }).click()
  tray = page.getByRole("dialog", { name: "Farmers market" })
  await tray.getByRole("button", { name: "Delete" }).click()
  await tray.getByRole("button", { name: "Delete transaction" }).click()
  await expect(tray).toHaveCount(0)
  await expect(page.getByRole("main").getByText("No transactions this month")).toBeVisible()
})
