import { expect, test, type Page } from "@playwright/test"
import { openActivity, openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

const DEC_11 = new Date("2026-12-11T09:00:00")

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

/** Adds a Wants purchase split in half, the rest owed to you. */
async function addSplit(page: Page, description: string, paid: string, tag: string, context: string | null, check?: (editor: ReturnType<Page["getByRole"]>) => Promise<void>) {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(paid)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill(tag)
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: "Change" }).click()
  await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Wants" }).click()
  if (context) {
    await editor.getByRole("button", { name: /^Context/ }).click()
    await page.getByRole("dialog", { name: "Context" }).getByRole("button", { name: new RegExp(context) }).click()
  }
  await editor.getByRole("switch", { name: "Split it" }).click()
  await expect(editor.getByRole("radio", { name: /^Half/ })).toHaveAttribute("aria-checked", "true")
  await expect(editor.getByRole("radio", { name: "They’ll pay me back" })).toHaveAttribute("aria-checked", "true")
  if (check) await check(editor)
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
}

test("a split purchase counts your share, tracks what's owed, and paying back can refill the fund that paid", async ({ page }) => {
  test.setTimeout(180000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, false)

  // A context and a fund.
  await toSettings(page)
  await page.getByRole("link", { name: /^Contexts/ }).click()
  await page.getByRole("button", { name: "New context" }).click()
  const created = page.getByRole("dialog", { name: "New context" })
  await created.getByPlaceholder("Context name").fill("Japan 2026")
  await created.getByRole("button", { name: "Add context" }).click()
  await expect(created).toHaveCount(0)
  await toSettings(page)
  await openOverview(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await page.getByRole("button", { name: "New fund" }).filter({ visible: true }).first().click()
  const fundDialog = page.getByRole("dialog", { name: "Create fund" })
  await fundDialog.getByLabel("Name").fill("Emergency Fund")
  await fundDialog.getByLabel("Starting balance").fill("1000.00")
  await fundDialog.getByRole("button", { name: "Create fund" }).click()
  await expect(fundDialog).toHaveCount(0)

  // The hotel, split in half: the sheet says what counts and what's owed.
  await toSettings(page)
  await openActivity(page)
  await addSplit(page, "Hotel", "912.40", "Lodging", "Japan 2026", async (editor) => {
    await expect(editor.getByLabel("Amount you paid", { exact: true })).toBeVisible()
    await expect(editor.getByTestId("split-summary")).toHaveText("Your $456.20 share counts toward December. $456.20 is owed to you.")
  })
  await expect(page.getByTestId("activity-month-total")).toHaveText("$456.20")
  const list = page.getByRole("main").getByRole("region", { name: "Transactions" })
  const hotelRow = list.getByRole("button", { name: /Hotel/ })
  await expect(hotelRow).toContainText("Owed $456.20")
  await expect(hotelRow).toContainText("of $912.40")
  await expect(page.getByTestId("activity-owed")).toContainText("Owed to you")
  await expect(page.getByTestId("activity-owed")).toContainText("1 split waiting")
  await expect(page.getByTestId("activity-owed")).toContainText("$456.20")

  // Overview lists it to do.
  await openOverview(page)
  await expect(page.getByRole("region", { name: "To do" })).toContainText("Owed to you · $456.20")
  await openActivity(page)

  // The fund pays the whole charge while half is owed.
  await page.getByRole("button", { name: "Filters", exact: true }).click()
  const filters = page.getByRole("dialog", { name: "Filters" })
  await filters.getByRole("region", { name: "Context" }).getByRole("button", { name: "Japan 2026" }).click()
  await filters.getByTestId("activity-filters-apply").click()
  await page.getByTestId("activity-filtered-summary").getByRole("button", { name: "Pay from a fund" }).click()
  let sheet = page.getByRole("dialog", { name: "Pay from a fund" })
  await sheet.getByRole("radio", { name: /Emergency Fund/ }).check()
  await sheet.getByRole("button", { name: "Pick the purchases" }).click()
  sheet = page.getByRole("dialog", { name: "Pick the purchases" })
  await sheet.getByRole("checkbox", { name: /^Hotel/ }).check()
  await sheet.getByRole("button", { name: "Pay $912.40 from Emergency Fund" }).click()
  await expect(sheet).toHaveCount(0)

  // The detail: what you paid, your share, what's owed. $200 comes back into the fund.
  await hotelRow.click()
  const detail = page.getByRole("dialog")
  const splitCard = detail.getByTestId("transaction-split")
  await expect(splitCard).toContainText("You paid$912.40")
  await expect(splitCard).toContainText("Your share$456.20")
  await expect(splitCard).toContainText("Owed to you$456.20")
  await splitCard.getByRole("button", { name: "Mark paid back" }).click()
  let paidBack = page.getByRole("dialog", { name: "Mark paid back" })
  await expect(paidBack.getByLabel("How much came back", { exact: true })).toHaveValue("456.20")
  await expect(paidBack.getByRole("radio", { name: /^Back into Emergency Fund/ })).toBeChecked()
  await paidBack.getByLabel("How much came back", { exact: true }).fill("200.00")
  await expect(paidBack).toContainText("$256.20 will still be owed.")
  await paidBack.getByRole("button", { name: "Mark $200.00 paid back" }).click()
  await expect(paidBack).toHaveCount(0)
  await expect(hotelRow).toContainText("Owed $256.20")

  // Owed to you: the rest comes back too.
  await page.getByRole("button", { name: /Clear/ }).first().click()
  await page.getByTestId("activity-owed").click()
  await expect(page).toHaveURL(/\/transactions\/owed\?from=(overview|activity|insights|settings)$/)
  await expect(page.getByTestId("owed-summary")).toContainText("$256.20")
  await page.getByRole("button", { name: "Mark Hotel paid back" }).click()
  paidBack = page.getByRole("dialog", { name: "Mark paid back" })
  await expect(paidBack.getByLabel("How much came back", { exact: true })).toHaveValue("256.20")
  await paidBack.getByRole("button", { name: "Mark $256.20 paid back" }).click()
  await expect(paidBack).toHaveCount(0)
  await expect(page.getByTestId("owed-summary")).toContainText("Nothing is waiting")
  await expect(page.getByRole("region", { name: "Paid back recently" })).toContainText("Paid back Dec 11")

  // The fund paid $912.40 and got $456.20 back.
  await openOverview(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await page.getByRole("link", { name: "Open Emergency Fund" }).click()
  await expect(page.getByRole("region", { name: "Emergency Fund balance" })).toContainText("$543.80")

  // Several at once, in full, in one go.
  await toSettings(page)
  await openActivity(page)
  await addSplit(page, "Taxi", "30.00", "Transit", null)
  await addSplit(page, "Sushi", "120.00", "Dining", null)
  await expect(page.getByTestId("activity-owed")).toContainText("2 splits waiting")
  await page.getByTestId("activity-owed").click()
  await page.getByRole("button", { name: "Select several" }).click()
  await page.getByRole("checkbox", { name: /Taxi/ }).click()
  await page.getByRole("checkbox", { name: /Sushi/ }).click()
  await page.getByRole("button", { name: "Mark paid back today" }).click()
  await expect(page.getByTestId("owed-message")).toHaveText("2 splits marked paid back · $75.00")
  await expect(page.getByTestId("owed-summary")).toContainText("Nothing is waiting")
})
