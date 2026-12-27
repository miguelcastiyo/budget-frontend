import { expect, test, type Locator, type Page } from "@playwright/test"
import { openActivity, openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

// Reduced motion (on for every spec, in playwright.config.ts) makes the card move without transitions, so gestures land on settled cards.
test.use({ actionTimeout: 12000 })

const DEC_11 = new Date("2026-12-11T09:00:00")
const JAN_5 = new Date("2027-01-05T12:00:00")

async function addTransaction(page: Page, description: string, amount: string, tag: string) {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill(tag)
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
}

/** Captures through Add: with no tag picked, "Save to Review for later" saves what was typed. */
async function capture(page: Page, amount: string, description: string, date?: string) {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await expect(editor).toBeVisible()
  if (amount) await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  if (date) {
    await editor.getByRole("button", { name: /^Date/ }).click()
    await editor.getByLabel("Pick a date").fill(date)
  }
  await expect(editor.getByLabel("Description", { exact: true })).toHaveValue(description)
  await editor.getByRole("button", { name: "Save to Review for later" }).click()
  await expect(editor).toHaveCount(0)
}

/** Drags the card sideways from its top line, where no field or chip starts the gesture. */
async function swipe(page: Page, card: Locator, dx: number) {
  const box = (await card.boundingBox())!
  const x = box.x + box.width / 2, y = box.y + 22
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (const step of [0.15, 0.4, 0.7, 1]) await page.mouse.move(x + dx * step, y + 2)
  await page.mouse.up()
}

test("Review files captures one card at a time, with suggestions, gestures, Undo and a summary", async ({ page }) => {
  test.setTimeout(150000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, true)
  await openSettings(page)
  await openOverview(page)
  await addTransaction(page, "Market", "40.00", "Groceries")

  // Activity offers Review while capturing is on, even with nothing waiting.
  await openActivity(page)
  await page.getByRole("link", { name: "Open Review" }).click()
  await expect(page).toHaveURL(/\/review\?from=(overview|activity|insights|settings)$/)
  await expect(page.getByRole("heading", { name: "Nothing to review yet." })).toBeVisible()
  // It points to where capturing lives now: Save to Review for later in the Add sheet.
  await expect(page.getByRole("region", { name: "Review finished" })).toContainText("Tap Add, type the amount and choose Save to Review for later.")
  await expect(page.getByText(/Quick Add/)).toHaveCount(0)

  await capture(page, "12.00", "Market")
  await page.clock.setFixedTime(new Date("2026-12-11T09:05:00"))
  await capture(page, "", "Farmers market")
  await page.clock.setFixedTime(new Date("2026-12-11T09:10:00"))
  await capture(page, "8.00", "Parking")

  // The first card is filled in from the past Market entry and ready to file.
  const card = page.getByTestId("review-card")
  await expect(card).toHaveAttribute("aria-label", "Pending transaction: Market, $12.00")
  await expect(card).toContainText("Filled in from a past entry")
  await expect(card.getByRole("radio", { name: "Needs" })).toHaveAttribute("aria-checked", "true")
  await expect(card.getByRole("radio", { name: "Groceries" })).toHaveAttribute("aria-checked", "true")
  await expect(page.getByText("1 of 3")).toBeVisible()
  await page.getByRole("button", { name: "Finalize", exact: true }).click()
  const toast = page.getByRole("status").filter({ hasText: "Filed" })
  await expect(toast).toContainText("Filed Market · $12.00")
  await expect(page.getByLabel("Review progress")).toHaveText("1 filed · 0 skipped")

  // Undo brings it back; a right swipe files it again.
  await toast.getByRole("button", { name: "Undo" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Returned to Review." })).toBeVisible()
  await expect(card).toHaveAttribute("aria-label", "Pending transaction: Market, $12.00")
  await expect(page.getByLabel("Review progress")).toHaveText("0 filed · 0 skipped")
  await swipe(page, card, 170)
  await expect(page.getByRole("status").filter({ hasText: "Filed" })).toContainText("Filed Market · $12.00")

  // A capture without an amount says what it needs; swiping does not file it.
  await expect(card).toHaveAttribute("aria-label", "Pending transaction: Farmers market, amount missing")
  await expect(card).toContainText("Needs amount")
  const fix = page.getByRole("button", { name: "Add an amount" })
  await swipe(page, card, 170)
  await expect(card).toHaveAttribute("aria-label", "Pending transaction: Farmers market, amount missing")
  await fix.click()
  await expect(card.getByLabel("Amount")).toBeFocused()
  await card.getByLabel("Amount").fill("20.00")
  await expect(page.getByRole("button", { name: "Pick a category" })).toBeVisible()
  // Left swipe skips it.
  await swipe(page, card, -170)
  await expect(card).toHaveAttribute("aria-label", "Pending transaction: Parking, $8.00")
  await expect(page.getByLabel("Review progress")).toHaveText("1 filed · 1 skipped")

  // The less common fields live in the Details tray.
  await card.getByRole("button", { name: /Details/ }).click()
  const details = page.getByRole("dialog", { name: "Details" })
  await details.getByRole("switch", { name: "Split it" }).click()
  await expect(details.getByTestId("split-summary")).toContainText("Your $4.00 share counts toward")
  await details.getByPlaceholder("Add a note").fill("Downtown")
  await details.getByRole("button", { name: "Done" }).click()
  await expect(details).toHaveCount(0)
  await expect(card.getByRole("button", { name: /Details/ })).toContainText("split · note")
  await card.getByRole("radio", { name: "Wants" }).click()
  await card.getByRole("radio", { name: "Groceries" }).click()
  await page.getByRole("button", { name: "Finalize", exact: true }).click()

  // The end of the pass sums up what was filed and keeps the skipped capture with its edits.
  await expect(page.getByRole("heading", { name: "All caught up" })).toBeVisible()
  // Parking was split: half of the $8.00 counts.
  await expect(page.getByText("You filed 2 transactions worth $16.00.")).toBeVisible()
  const filed = page.getByRole("region", { name: "Filed this session" })
  await expect(filed).toContainText("Needs1 item$12.00")
  await expect(filed).toContainText("Wants1 item$4.00")
  await page.getByRole("button", { name: "Review skipped items: 1 skipped · Farmers market" }).click()
  await expect(card).toHaveAttribute("aria-label", "Pending transaction: Farmers market, $20.00")

  // The list shows every capture; swiping a row left deletes it, with Undo.
  await page.getByRole("tab", { name: "List · 1" }).click()
  const row = page.getByRole("button", { name: /^Farmers market, \$20\.00, needs category$/ })
  await expect(row).toBeVisible()
  const box = (await row.boundingBox())!
  await page.mouse.move(box.x + box.width - 40, box.y + box.height / 2)
  await page.mouse.down()
  for (const dx of [-15, -50, -90, -110]) await page.mouse.move(box.x + box.width - 40 + dx, box.y + box.height / 2 + 1)
  await page.mouse.up()
  await page.getByRole("button", { name: "Delete", exact: true }).click()
  const deleted = page.getByRole("status").filter({ hasText: "Deleted" })
  await expect(deleted).toContainText("Deleted Farmers market")
  await expect(page.getByRole("heading", { name: "All caught up" })).toBeVisible()
  await deleted.getByRole("button", { name: "Undo" }).click()
  // It comes back with this visit's edits.
  await expect(row).toBeVisible()

  // Activity now points at what is waiting.
  await openActivity(page)
  await expect(page.getByRole("link", { name: "Review 1 pending transaction" })).toBeVisible()
  await expect(page.getByRole("main").getByText("Parking").first()).toBeVisible()
})

test("a capture backdated into a closed month can reopen it from its card", async ({ page }) => {
  test.setTimeout(150000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, true)
  await openSettings(page)
  await openOverview(page)
  await page.getByRole("button", { name: "Set budget" }).click()
  const budget = page.getByRole("dialog", { name: "Edit Budget" })
  await budget.getByLabel("Monthly take-home income").fill("1000")
  await budget.getByRole("button", { name: /^Save · starts/ }).click()
  await expect(budget).toHaveCount(0)
  await page.getByRole("link", { name: "Back to Settings" }).click()
  await openOverview(page)
  await addTransaction(page, "Market", "40.00", "Groceries")

  // A month with waiting captures cannot close, so the capture comes after closing, backdated.
  await page.clock.setFixedTime(JAN_5)
  await openSettings(page)
  await openOverview(page)
  await page.getByRole("region", { name: "To do" }).getByRole("button", { name: /Close December/ }).click()
  await page.getByRole("region", { name: "Month summary" }).getByRole("button", { name: "Close December" }).click()
  const tray = page.getByRole("dialog")
  await tray.getByRole("radio", { name: /Keep as buffer/ }).click()
  await tray.getByRole("button", { name: "Close with buffer" }).click()
  await expect(tray).toHaveCount(0)

  await openActivity(page)
  await page.getByRole("link", { name: "Open Review" }).click()
  await capture(page, "4.00", "Late receipt", "2026-12-20")
  const card = page.getByTestId("review-card")
  await expect(card).toContainText("This month is closed.")
  await expect(page.getByRole("button", { name: "Month is closed" })).toBeDisabled()
  await card.getByRole("button", { name: "Reopen month" }).click()
  await expect(card).not.toContainText("This month is closed.")
  await card.getByRole("radio", { name: "Needs" }).click()
  await card.getByRole("radio", { name: "Groceries" }).click()
  await page.getByRole("button", { name: "Finalize", exact: true }).click()
  await expect(page.getByRole("status").filter({ hasText: "Filed" })).toContainText("Filed Late receipt · $4.00")
})

test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  /** A real touch drag through the Chrome DevTools protocol, so touch-action and pointer types apply. */
  async function touchDrag(page: Page, target: Locator, dx: number) {
    const box = (await target.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
    for (const step of [0.1, 0.25, 0.5, 0.75, 1]) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx * step, y: y + 2 }] })
    // Hold still before letting go: after a flick, Chromium on Linux takes the next tap as "stop scrolling".
    await page.waitForTimeout(100)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx, y: y + 3 }] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await cdp.detach()
  }

  test("a thumb swipe works from the fields and chips that cover the card", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Touch is driven through the Chrome DevTools protocol")
    test.setTimeout(150000)
    await page.clock.setFixedTime(DEC_11)
    await setupEncryptedFixture(page, true)
    await openSettings(page)
    await openOverview(page)
    await addTransaction(page, "Market", "40.00", "Groceries")
    await openActivity(page)
    await page.getByRole("link", { name: "Open Review" }).click()
    await capture(page, "12.00", "Market")
    await page.clock.setFixedTime(new Date("2026-12-11T09:05:00"))
    await capture(page, "9.00", "Market")

    const card = page.getByTestId("review-card")
    await expect(card.getByRole("radio", { name: "Needs" })).toHaveAttribute("aria-checked", "true")
    // Left from the Wants chip skips, and the chip under the thumb is not pressed.
    await touchDrag(page, card.getByRole("radio", { name: "Wants" }), -180)
    await expect(page.getByLabel("Review progress")).toHaveText("0 filed · 1 skipped")
    // Right from the amount field finalizes without focusing it.
    await expect(card.getByRole("radio", { name: "Needs" })).toHaveAttribute("aria-checked", "true")
    await touchDrag(page, card.getByLabel("Amount"), 180)
    await expect(page.getByRole("status").filter({ hasText: "Filed" })).toContainText("Filed Market · $9.00")
    await page.getByRole("button", { name: /^Review skipped items/ }).click()
    await expect(card.getByRole("radio", { name: "Needs" })).toHaveAttribute("aria-checked", "true")
    await expect(card.getByRole("radio", { name: "Wants" })).toHaveAttribute("aria-checked", "false")
    // A plain tap still reaches the chip.
    await card.getByRole("radio", { name: "Wants" }).tap()
    await expect(card.getByRole("radio", { name: "Wants" })).toHaveAttribute("aria-checked", "true")
    // A list row swiped left offers Delete.
    await page.getByRole("tab", { name: "List · 1" }).click()
    await touchDrag(page, page.getByRole("button", { name: /^Market, \$12\.00/ }), -110)
    await page.getByRole("button", { name: "Delete", exact: true }).tap()
    await expect(page.getByRole("status").filter({ hasText: "Deleted" })).toContainText("Deleted Market")
  })
})

test("a Savings capture can go to a fund when filed, and Undo takes it out", async ({ page }) => {
  test.setTimeout(150000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, true)
  await openSettings(page)
  await openOverview(page)
  await addTransaction(page, "Market", "40.00", "Groceries")
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await page.getByRole("button", { name: "New fund" }).filter({ visible: true }).first().click()
  const create = page.getByRole("dialog", { name: "Create fund" })
  await create.getByLabel("Name").fill("Emergency fund")
  await create.getByRole("button", { name: "Create fund" }).click()
  await expect(create).toHaveCount(0)

  await openActivity(page)
  await page.getByRole("link", { name: "Open Review" }).click()
  await capture(page, "50.00", "Paycheck savings")
  const card = page.getByTestId("review-card")
  await card.getByRole("radio", { name: "Savings" }).click()
  await card.getByRole("radio", { name: "Groceries" }).click()

  // The Fund row is in Details, for Savings only.
  await card.getByRole("button", { name: /Details/ }).click()
  const details = page.getByRole("dialog", { name: "Details" })
  const fundRow = details.getByRole("radiogroup", { name: "Fund" })
  await expect(fundRow.getByRole("radio", { name: "No fund" })).toHaveAttribute("aria-checked", "true")
  await fundRow.getByRole("radio", { name: "Emergency fund" }).click()
  await expect(details).toContainText("Adds $50 to Emergency fund ($0 → $50).")
  await details.getByRole("button", { name: "Done" }).click()
  await expect(card.getByRole("button", { name: /Details/ })).toContainText("Emergency fund")

  await page.getByRole("button", { name: "Finalize", exact: true }).click()
  const toast = page.getByRole("status").filter({ hasText: "Filed" })
  await expect(toast).toContainText("Filed Paycheck savings · $50.00")

  // Undo brings the capture back; it remembers the fund, and filing again puts the money in.
  await toast.getByRole("button", { name: "Undo" }).click()
  await expect(card.getByRole("button", { name: /Details/ })).toContainText("Emergency fund")
  await page.getByRole("button", { name: "Finalize", exact: true }).click()
  await expect(page.getByRole("status").filter({ hasText: "Filed" })).toContainText("Filed Paycheck savings · $50.00")

  await openOverview(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await expect(page.getByRole("region", { name: "Total in funds" })).toContainText("$50")
  await page.getByRole("link", { name: "Open Emergency fund" }).click()
  const activity = page.getByRole("region", { name: "Activity" })
  await expect(activity.getByRole("listitem")).toHaveCount(1)
  await expect(activity).toContainText("Paycheck savings")
  await expect(activity).toContainText("+$50")
})
