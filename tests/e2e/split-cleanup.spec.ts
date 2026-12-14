import { expect, test, type Page } from "@playwright/test"
import { openActivity, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

async function toSettings(page: Page) {
  const back = page.getByRole("button", { name: "Back to settings" })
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
  await page.getByRole("button", { name: "Import CSV", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Import CSV" })
  await dialog.locator('input[type="file"]').setInputFiles({ name: "splits.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) })
  await expect(dialog.getByRole("heading", { name: "Map columns" })).toBeVisible()
  await dialog.getByRole("button", { name: "Continue" }).click()
  await dialog.getByRole("button", { name: "Continue" }).click()
  await dialog.getByRole("button", { name: "Validate" }).click()
  await dialog.getByRole("button", { name: "Import 4 rows" }).click()
  await expect(dialog.getByText("Import complete", { exact: false }).first()).toBeVisible()
  await dialog.getByRole("button", { name: "Done" }).click()

  // Activity: the old splits banner, and what's owed on the one with a share.
  await toSettings(page)
  await openActivity(page)
  await expect(page.getByTestId("activity-old-splits")).toContainText("3 old splits need a share")
  await expect(page.getByTestId("activity-owed")).toContainText("$40.00")
  const list = page.getByRole("main").getByRole("region", { name: "Transactions" })
  await expect(list.getByRole("button", { name: /Sushi/ })).toContainText("Owed $40.00")
  await expect(list.getByRole("button", { name: /Sushi/ })).toContainText("of $120.00")

  // Finish: the two with no note at once, then the hotel as half owed, its note removed.
  await page.getByTestId("activity-old-splits").getByRole("link").click()
  await expect(page).toHaveURL(/\/transactions\/splits$/)
  await expect(page.getByTestId("old-splits-summary")).toContainText("3 old splits need a share")
  const hotel = page.getByTestId("old-split-row").filter({ hasText: "Hotel" })
  await expect(hotel).toContainText("“not paid back yet”")
  await page.getByRole("button", { name: "Mark the 2 with no note as already my share" }).click()
  await expect(page.getByTestId("old-splits-message")).toHaveText("2 marked already your share")
  await expect(page.getByTestId("old-split-row")).toHaveCount(1)
  await hotel.getByRole("button", { name: "Hotel: half is mine, $456.20 owed" }).click()
  await expect(page.getByTestId("old-splits-message")).toHaveText("Hotel: half is owed to you")
  await expect(page.getByTestId("old-splits-summary")).toContainText("All done")

  // Back on Activity: no banner; the hotel is your share with half owed.
  await page.getByRole("link", { name: "Activity" }).first().click()
  await expect(page.getByTestId("activity-owed")).toContainText("2 splits waiting")
  await expect(page.getByTestId("activity-owed")).toContainText("$496.20")
  await expect(page.getByTestId("activity-old-splits")).toHaveCount(0)
  const hotelRow = list.getByRole("button", { name: /Hotel/ })
  await expect(hotelRow).toContainText("$456.21")
  await expect(hotelRow).toContainText("of $912.41")
  await expect(hotelRow.getByLabel("Has a note")).toHaveCount(0)

  // Export carries the split columns.
  await toSettings(page)
  await page.locator('main a[href="/settings/data"]').click()
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Export CSV", exact: true }).click()
  let csv = ""
  for await (const chunk of await (await download).createReadStream()) csv += chunk.toString()
  expect(csv.split("\n")[0]).toContain(",notes,split_total,split_settle,split_paid_back,split_paid_back_on")
  expect(csv).toContain(",912.41,owed,,")
  expect(csv).toContain(",120.00,owed,20.00,2026-12-06")
})
