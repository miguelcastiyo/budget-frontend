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
