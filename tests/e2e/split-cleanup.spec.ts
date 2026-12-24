import { expect, test, type Page } from "@playwright/test"
import { openActivity, openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"
import { chooseCsv, exportCsv, importAll, toCheck } from "./import-helpers"

test.use({ actionTimeout: 12000 })

async function toSettings(page: Page) {
  const back = page.getByRole("link", { name: "Back to Settings" })
  const nav = page.getByRole("link", { name: "Settings", exact: true }).filter({ visible: true }).first()
  await expect(back.or(nav).first()).toBeVisible()
  if (await back.isVisible()) {
    await back.click()
    await expect(page).toHaveURL(/\/settings$/)
  } else {
    await openSettings(page)
  }
}

const CSV = [
  "date,expense,amount,category,tag,is_split,notes,split_total,split_settle,split_paid_back,split_paid_back_on",
  "2026-12-02,Hotel,912.41,wants,Travel,true,not paid back yet,,,,",
  "2026-12-03,Dinner,40.00,wants,Dining,true,,,,,",
  "2026-12-04,Taxi,30.00,wants,Travel,true,,,,,",
  "2026-12-05,Sushi,60.00,wants,Dining,true,,120.00,owed,20.00,2026-12-06",
].join("\n") + "\n"

/** Captures through Add: with no tag picked, "Save to Review for later" saves what was typed. */
async function capture(page: Page, amount: string, description: string) {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await expect(editor.getByLabel("Description", { exact: true })).toHaveValue(description)
  await editor.getByRole("button", { name: "Save to Review for later" }).click()
  await expect(editor).toHaveCount(0)
}

test("old splits from an import are finished in Finish old splits, and the split columns round-trip", async ({ page }) => {
  test.setTimeout(150000)
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00"))
  await setupEncryptedFixture(page, false)

  // Import: three old splits and one with what you paid.
  await toSettings(page)
  await page.locator('main a[href="/settings/data"]').click()
  const dialog = await chooseCsv(page, "splits.csv", CSV)
  await toCheck(dialog)
  await importAll(page, dialog, 4, "splits.csv")

  // Activity: what's owed on the one with a share.
  await toSettings(page)
  await openActivity(page)
  await expect(page.getByTestId("activity-owed")).toContainText("$40.00")
  const list = page.getByRole("main").getByRole("region", { name: "Transactions" })
  await expect(list.getByRole("button", { name: /Sushi/ })).toContainText("Owed $40.00")
  await expect(list.getByRole("button", { name: /Sushi/ })).toContainText("of $120.00")

  // Overview's To do lists the old splits until dismissed, and stays dismissed on the next visit.
  await openOverview(page)
  const todo = page.getByRole("region", { name: "To do" })
  await expect(todo.getByRole("link", { name: /3 old splits need a share/ })).toHaveAttribute("href", "/transactions/splits?from=overview")
  await todo.getByRole("button", { name: "Dismiss old splits" }).click()
  await expect(page.getByText("3 old splits need a share")).toHaveCount(0)
  await openActivity(page)
  await openOverview(page)
  await expect(page.getByRole("region", { name: "To do" })).toBeVisible()
  await expect(page.getByText("3 old splits need a share")).toHaveCount(0)

  // Owed to you still links there.
  await openActivity(page)
  await page.getByTestId("activity-owed").click()
  await page.getByTestId("owed-old-splits").click()

  // Finish: the two with no note at once, then the hotel as half owed, its note removed.
  await expect(page).toHaveURL(/\/transactions\/splits\?from=activity$/)
  await expect(page.getByTestId("old-splits-summary")).toContainText("3 old splits need a share")
  const hotel = page.getByTestId("old-split-row").filter({ hasText: "Hotel" })
  await expect(hotel).toContainText("“not paid back yet”")
  await page.getByRole("button", { name: "Mark the 2 with no note as already my share" }).click()
  await expect(page.getByTestId("old-splits-message")).toHaveText("2 marked already your share")
  await expect(page.getByTestId("old-split-row")).toHaveCount(1)
  await hotel.getByRole("button", { name: "Hotel: half is mine, $456.20 owed" }).click()
  await expect(page.getByTestId("old-splits-message")).toHaveText("Hotel: half is owed to you")
  await expect(page.getByTestId("old-splits-summary")).toContainText("All done")

  // Back on Activity: the hotel is your share with half owed, and To do no longer lists old splits.
  await page.getByRole("link", { name: "Activity" }).first().click()
  await expect(page.getByTestId("activity-owed")).toContainText("2 splits waiting")
  await expect(page.getByTestId("activity-owed")).toContainText("$496.20")
  const hotelRow = list.getByRole("button", { name: /Hotel/ })
  await expect(hotelRow).toContainText("$456.21")
  await expect(hotelRow).toContainText("of $912.41")
  await expect(hotelRow.getByLabel("Has a note")).toHaveCount(0)

  // Export carries the split columns.
  await toSettings(page)
  await page.locator('main a[href="/settings/data"]').click()
  const csv = await exportCsv(page)
  expect(csv.split("\n")[0]).toContain(",notes,split_total,split_settle,split_paid_back,split_paid_back_on")
  expect(csv).toContain(",912.41,owed,,")
  expect(csv).toContain(",120.00,owed,20.00,2026-12-06")
})

test("Activity's inbox opens old splits or Review, and the To do tray when both wait", async ({ page }) => {
  test.setTimeout(150000)
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00"))
  await setupEncryptedFixture(page, true)

  // Capturing on and nothing waiting: the inbox opens Review, as before.
  await openActivity(page)
  const inbox = page.getByTestId("activity-inbox")
  await expect(inbox).toHaveAccessibleName("Open Review")

  // Old splits alone: it opens Finish old splits, which belongs to Activity.
  await toSettings(page)
  await page.locator('main a[href="/settings/data"]').click()
  const dialog = await chooseCsv(page, "splits.csv", CSV)
  await toCheck(dialog)
  await importAll(page, dialog, 4, "splits.csv")
  await toSettings(page)
  await openActivity(page)
  await expect(inbox).toHaveAccessibleName("3 old splits need a share")
  await inbox.click()
  await expect(page).toHaveURL(/\/transactions\/splits\?from=activity$/)
  await page.getByRole("link", { name: "Back to Activity" }).first().click()
  await expect(page).toHaveURL(/\/transactions/)

  // A capture as well: both wait, so it opens the To do tray with Overview's rows.
  await capture(page, "12.00", "Market")
  await expect(inbox).toHaveAccessibleName("To do, 2 items")
  await inbox.click()
  const tray = page.getByRole("dialog", { name: "To do" })
  await expect(tray.getByRole("link", { name: /Review 1 transaction/ })).toHaveAttribute("href", "/review?from=activity")
  await expect(tray.getByRole("link", { name: /3 old splits need a share/ })).toHaveAttribute("href", "/transactions/splits?from=activity")

  // Dismissing old splits closes the tray; the inbox goes back to opening Review.
  await tray.getByRole("button", { name: "Dismiss old splits" }).click()
  await expect(tray).toHaveCount(0)
  await expect(inbox).toHaveAccessibleName("Review 1 pending transaction")
  await expect(inbox).toHaveAttribute("href", "/review?from=activity")

  // Overview's To do shares the dismissal.
  await openOverview(page)
  const todo = page.getByRole("region", { name: "To do" })
  await expect(todo.getByRole("link", { name: /Review 1 transaction/ })).toBeVisible()
  await expect(page.getByText("3 old splits need a share")).toHaveCount(0)
})
