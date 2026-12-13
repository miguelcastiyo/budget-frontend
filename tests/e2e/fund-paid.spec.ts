import { expect, test, type Page } from "@playwright/test"
import { openActivity, openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

const DEC_11 = new Date("2026-12-11T09:00:00")

/** Settings from anywhere: the management pages have a back link in place of the desktop nav. */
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

async function addPurchase(page: Page, description: string, amount: string, tag: string, context: string | null, category: "Needs" | "Wants" = "Wants") {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New Transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  if (category !== "Needs") await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: category }).click()
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill(tag)
  await editor.getByRole("button", { name: "Add tag" }).click()
  if (context) {
    await editor.getByRole("button", { name: /More details/ }).click()
    await editor.getByRole("button", { name: "Choose a context for this transaction" }).click()
    await page.getByRole("dialog", { name: "Context" }).getByRole("button", { name: new RegExp(context) }).click()
  }
  await editor.getByRole("button", { name: "Add Transaction", exact: true }).click()
  await expect(editor).toHaveCount(0)
}

async function openFund(page: Page, name: string) {
  await toSettings(page)
  await openOverview(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/funds$/)
  await page.getByRole("link", { name: `Open ${name}` }).click()
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible()
}

test("purchases in a context paid from a fund leave the month's budget, and edits and deletes ask where the money went", async ({ page }) => {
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

  // Three trip purchases and one at home.
  await toSettings(page)
  await openActivity(page)
  await addPurchase(page, "Hotel", "300.00", "Lodging", "Japan 2026")
  await addPurchase(page, "Train", "80.00", "Transit", "Japan 2026")
  await addPurchase(page, "Ramen", "20.00", "Dining", "Japan 2026")
  await addPurchase(page, "Groceries", "50.00", "Food", null, "Needs")
  await expect(page.getByTestId("activity-month-total")).toHaveText("$450.00")
  await expect(page.getByTestId("activity-fund-paid")).toHaveCount(0)

  // Filtered to the context, the summary offers to pay from a fund.
  await page.getByRole("button", { name: "Filters", exact: true }).click()
  const filters = page.getByRole("dialog", { name: "Filters" })
  await filters.getByRole("region", { name: "Context" }).getByRole("button", { name: "Japan 2026" }).click()
  await filters.getByTestId("activity-filters-apply").click()
  const summary = page.getByTestId("activity-filtered-summary")
  await expect(summary).toContainText("All of it counts toward your budget")
  await summary.getByRole("button", { name: "Pay from a fund" }).click()

  // Step 1: the fund and the statement amount. Step 2: the purchases.
  let sheet = page.getByRole("dialog", { name: "Pay from a fund" })
  await sheet.getByRole("radio", { name: /Emergency Fund/ }).check()
  await sheet.getByLabel("Amount from your statement").fill("380.00")
  await sheet.getByRole("button", { name: "Pick the purchases" }).click()
  sheet = page.getByRole("dialog", { name: "Pick the purchases" })
  const total = sheet.getByTestId("pay-from-fund-total")
  await expect(total).toContainText("0 of 3 picked")
  await sheet.getByRole("checkbox", { name: "Hotel, $300.00" }).check()
  await expect(total).toContainText("$80.00 short of your statement")
  await sheet.getByRole("checkbox", { name: "Train, $80.00" }).check()
  await expect(total).toContainText("Matches your statement")
  await expect(sheet).toContainText("These 2 leave December’s budget.")
  await sheet.getByRole("button", { name: "Pay $380.00 from Emergency Fund" }).click()
  await expect(sheet).toHaveCount(0)

  const split = page.getByTestId("activity-context-fund")
  await expect(split).toContainText("Paid from Emergency Fund$380.00")
  await expect(split).toContainText("In your budget$20.00")
  await expect(split).toContainText("2 paid from Emergency Fund · Change")
  const list = page.getByRole("main").getByRole("region", { name: "Transactions" })
  await expect(list.getByRole("button", { name: /Hotel/ }).getByLabel("Paid from a fund")).toBeVisible()
  await expect(list.getByRole("button", { name: /Ramen/ }).getByLabel("Paid from a fund")).toHaveCount(0)

  // Change opens on the fund already paying, with its purchases picked.
  await split.getByRole("button", { name: /Change/ }).click()
  sheet = page.getByRole("dialog", { name: "Pay from a fund" })
  await expect(sheet.getByRole("radio", { name: /Emergency Fund/ })).toBeChecked()
  await sheet.getByRole("button", { name: "Pick the purchases" }).click()
  sheet = page.getByRole("dialog", { name: "Pick the purchases" })
  await expect(sheet.getByRole("checkbox", { name: "Hotel, $300.00" })).toBeChecked()
  await expect(sheet.getByRole("checkbox", { name: "Ramen, $20.00" })).not.toBeChecked()
  await page.keyboard.press("Escape")
  await expect(sheet).toHaveCount(0)

  // The month counts only what no fund paid; the rest has its own row.
  await summary.getByRole("button", { name: "Clear" }).click()
  await expect(page.getByTestId("activity-month-total")).toHaveText("$70.00")
  const paidRow = page.getByTestId("activity-fund-paid")
  await expect(paidRow).toContainText("2 purchases · not in December’s budget")
  await expect(paidRow).toContainText("$380.00")
  await paidRow.click()
  await expect(list.getByRole("button", { name: /Ramen/ })).toHaveCount(0)
  await expect(list.getByRole("button", { name: /Train/ })).toBeVisible()
  await page.getByTestId("activity-filtered-summary").getByRole("button", { name: "Clear" }).click()

  // The fund page folds the trip into one row that opens it in Activity.
  await openFund(page, "Emergency Fund")
  await expect(page.getByRole("region", { name: "Emergency Fund balance" })).toContainText("$620")
  const tripRow = page.getByTestId("fund-context-row")
  await expect(tripRow).toContainText("Japan 2026")
  await expect(tripRow).toContainText("2 purchases · not in the budget")
  await tripRow.click()
  await expect(page).toHaveURL(/\/transactions\?context_id=.+&when=all/)
  await expect(page.getByTestId("activity-context-fund")).toContainText("Paid from Emergency Fund$380.00")

  // Paid back for half the train: "I kept it" leaves the fund as it was.
  await list.getByRole("button", { name: /Train/ }).click()
  let detail = page.getByRole("dialog")
  await expect(detail.getByTestId("transaction-fund-paid")).toContainText("$80.00")
  await detail.getByRole("button", { name: "Edit" }).click()
  const editor = page.getByRole("dialog")
  await editor.getByLabel("Amount", { exact: true }).fill("40.00")
  await editor.getByRole("button", { name: /Save changes/i }).click()
  const question = page.getByRole("dialog", { name: "Where did $40.00 go?" })
  await expect(question.getByRole("radio", { name: /^I kept it/ })).toBeChecked()
  await expect(question).toContainText("Emergency Fund stays at $620.00")
  await question.getByRole("button", { name: "Save" }).click()
  await expect(question).toHaveCount(0)
  await expect(list.getByRole("button", { name: /Train/ })).toContainText("$40.00")
  await list.getByRole("button", { name: /Train/ }).click()
  detail = page.getByRole("dialog")
  await expect(detail.getByTestId("transaction-fund-paid")).toContainText("Paid back to you")
  await page.keyboard.press("Escape")

  // Deleting the hotel: the money is gone, so the fund keeps the withdrawal.
  await list.getByRole("button", { name: /Hotel/ }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click()
  const confirm = page.getByRole("dialog")
  await confirm.getByRole("radio", { name: /No, the money is gone/ }).check()
  await confirm.getByRole("button", { name: "Delete transaction" }).click()
  await expect(list.getByRole("button", { name: /Hotel/ })).toHaveCount(0)

  await openFund(page, "Emergency Fund")
  await expect(page.getByRole("region", { name: "Emergency Fund balance" })).toContainText("$620")
  const activity = page.getByRole("region", { name: "Activity" })
  await expect(activity.getByRole("listitem").filter({ hasText: "Hotel" })).toContainText("fund only")
})
