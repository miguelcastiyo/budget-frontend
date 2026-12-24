import { expect, test, type Page } from "@playwright/test"
import { openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

async function start(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00"))
  await setupEncryptedFixture(page, false)
  await openSettings(page)
  await openOverview(page)
}

async function openFunds(page: Page) {
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/funds\?from=(overview|activity|insights|settings)$/)
}

/** Amounts are typed as dollars with cents, e.g. "6000.00". */
async function createFund(page: Page, name: string, options: { goal?: string; starting?: string } = {}) {
  await page.getByRole("button", { name: "New fund" }).filter({ visible: true }).first().click()
  await fillCreateDialog(page, name, options)
}

async function fillCreateDialog(page: Page, name: string, options: { goal?: string; starting?: string }) {
  const dialog = page.getByRole("dialog", { name: "Create fund" })
  await dialog.getByLabel("Name").fill(name)
  if (options.goal) await dialog.getByLabel("Goal amount").fill(options.goal)
  if (options.starting) await dialog.getByLabel("Starting balance").fill(options.starting)
  await dialog.getByRole("button", { name: "Create fund" }).click()
  await expect(dialog).toHaveCount(0)
}

async function setBudget(page: Page, income: string) {
  await page.getByRole("button", { name: "Set budget" }).click()
  const dialog = page.getByRole("dialog", { name: "Edit Budget" })
  await dialog.getByLabel("Monthly take-home income").fill(income)
  await dialog.getByRole("button", { name: /^Save · starts/ }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole("link", { name: "Back to Settings" }).click()
  await openOverview(page)
}

async function addSavingsTransaction(page: Page, description: string, amount: string, tag: string) {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill(tag)
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: "Change" }).click()
  await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Savings" }).click()
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
}

test("Old Funds addresses forward to /funds", async ({ request }) => {
  const list = await request.get("/insights/funds?create=1", { maxRedirects: 0 })
  expect(list.status()).toBe(307)
  expect(list.headers().location).toBe("/funds?create=1")
  const detail = await request.get("/insights/funds/abc", { maxRedirects: 0 })
  expect(detail.headers().location).toBe("/funds/abc")
  const plan = await request.get("/funds/savings-plan?month=2026-12", { maxRedirects: 0 })
  expect(plan.status()).toBe(307)
  expect(plan.headers().location).toBe("/funds?month=2026-12")
})

test("Funds list: empty state, goals and open-ended funds, archive and restore", async ({ page }) => {
  test.setTimeout(120000)
  await start(page)
  await openFunds(page)
  await expect(page.getByRole("link", { name: "Overview", exact: true }).filter({ visible: true }).first()).toHaveAttribute("aria-current", "page")

  const empty = page.getByRole("region", { name: "No funds yet" })
  await expect(empty).toContainText("Give your savings a job")
  await empty.getByRole("button", { name: "Start a fund named Emergency fund" }).click()
  await expect(page.getByRole("dialog", { name: "Create fund" }).getByLabel("Name")).toHaveValue("Emergency fund")
  await fillCreateDialog(page, "Emergency fund", { goal: "6000.00", starting: "1500.00" })
  await createFund(page, "Car repairs", { starting: "300.00" })

  await expect(page.getByRole("region", { name: "Total in funds" })).toContainText("$1,800")
  await expect(page.getByRole("region", { name: "Total in funds" })).toContainText("No Savings budget for December")
  const goals = page.getByRole("region", { name: "Goals" })
  await expect(goals.getByRole("link", { name: "Open Emergency fund" })).toContainText("$1,500 of $6,000")
  await expect(goals.getByRole("link", { name: "Open Emergency fund" })).toContainText("No target month")
  await expect(goals.getByRole("progressbar", { name: "Emergency fund: 25 percent funded" })).toBeVisible()
  await expect(page.getByRole("region", { name: "Open-ended" }).getByRole("link", { name: "Open Car repairs" })).toContainText("$300")

  // ?create=1 (the closeout tray's "Create new fund") opens the create dialog.
  await page.evaluate(() => window.history.pushState(null, "", "/funds?create=1"))
  await expect(page.getByRole("dialog", { name: "Create fund" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page).toHaveURL(/\/funds\?from=(overview|activity|insights|settings)$/)

  // Archive and restore from the fund page.
  await page.getByRole("link", { name: "Open Car repairs" }).click()
  await page.getByRole("button", { name: "Fund options for Car repairs" }).click()
  await page.getByRole("menuitem", { name: "Archive fund" }).click()
  // Money is left in it, so archiving asks what happens to it.
  const question = page.getByRole("dialog", { name: "Archive Car repairs?" })
  await question.getByRole("radio", { name: /^Archive with \$300 in it/ }).check()
  await question.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Archived", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Add money" })).toBeDisabled()
  await page.getByRole("link", { name: "Back to Funds" }).click()
  await expect(page.getByRole("link", { name: "Open Car repairs" })).toHaveCount(0)
  await page.getByRole("link", { name: "Archived · 1" }).click()
  await page.getByRole("link", { name: "Open Car repairs" }).click()
  await page.getByRole("button", { name: "Fund options for Car repairs" }).click()
  await page.getByRole("menuitem", { name: "Restore fund" }).click()
  await expect(page.getByRole("button", { name: "Add money" })).toBeEnabled()

  // Edit turns the open-ended fund into a goal fund.
  await page.getByRole("button", { name: "Fund options for Car repairs" }).click()
  await page.getByRole("menuitem", { name: "Edit fund" }).click()
  const edit = page.getByRole("dialog", { name: "Edit fund" })
  await edit.getByLabel("Goal amount").fill("1000.00")
  await edit.getByRole("button", { name: "Save changes" }).click()
  await expect(edit).toHaveCount(0)
  await expect(page.getByRole("region", { name: "Car repairs balance" })).toContainText("of $1,000 goal · 30%")
  await page.getByRole("link", { name: "Back to Funds" }).click()
  await expect(page.getByRole("region", { name: "Goals" })).toContainText("Car repairs")
  await expect(page.getByRole("link", { name: /^Archived/ })).toHaveCount(0)
})

test("Fund page: add and use money, logged in the budget or fund only, and edit and delete entries", async ({ page }) => {
  test.setTimeout(150000)
  await start(page)
  await addSavingsTransaction(page, "Paycheck savings", "120.00", "Rainy day")
  await openFunds(page)
  await createFund(page, "Emergency fund", { goal: "1000.00", starting: "100.00" })
  await page.getByRole("link", { name: "Open Emergency fund" }).click()
  await expect(page).toHaveURL(/\/funds\/[^/]+$/)
  await expect(page.getByRole("heading", { level: 1, name: "Emergency fund" })).toBeVisible()

  const activity = page.getByRole("region", { name: "Activity" })
  const row = (text: string) => activity.getByRole("listitem").filter({ hasText: text })
  await expect(row("Starting balance")).toContainText("+$100")

  // Add money, counted in December's budget (the default): logs a Savings transaction with the last Savings tag.
  await page.getByRole("button", { name: "Add money" }).click()
  let dialog = page.getByRole("dialog", { name: "Add money" })
  await expect(dialog.getByRole("switch")).toBeChecked()
  await expect(dialog.getByRole("radiogroup", { name: "Tag" }).getByRole("radio", { name: "Rainy day" })).toHaveAttribute("aria-checked", "true")
  await dialog.getByLabel("Amount to add").fill("75.00")
  await expect(dialog).toContainText("Also logs $75 as a Savings transaction")
  await dialog.getByRole("button", { name: "Add $75" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row("Emergency fund transfer")).toContainText("+$75")
  await expect(row("Emergency fund transfer").getByLabel("Linked to a transaction")).toBeVisible()
  await expect(activity.getByRole("button", { name: "Entry actions for Emergency fund transfer" })).toHaveCount(0)

  // Add money, fund only.
  await page.getByRole("button", { name: "Add money" }).click()
  dialog = page.getByRole("dialog", { name: "Add money" })
  await dialog.getByLabel("Amount to add").fill("50.00")
  await dialog.getByRole("switch").click()
  await expect(dialog).toContainText("Only the fund changes")
  await dialog.getByLabel("Note").fill("Birthday money")
  await dialog.getByRole("button", { name: "Add $50" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row("Birthday money")).toContainText("fund only")

  // Link the Savings transaction logged earlier.
  await page.getByRole("button", { name: "Add money" }).click()
  dialog = page.getByRole("dialog", { name: "Add money" })
  await dialog.getByRole("button", { name: "Already logged it? Pick the transaction" }).click()
  await dialog.getByRole("radiogroup", { name: "Savings transaction" }).getByRole("radio", { name: /Paycheck savings/ }).click()
  await dialog.getByRole("button", { name: "Link transaction" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row("Paycheck savings")).toContainText("+$120")

  // Use money, logged as a purchase (the default): it stays out of the month's budget.
  await page.getByRole("button", { name: "Use money" }).click()
  dialog = page.getByRole("dialog", { name: "Use money" })
  await dialog.getByLabel("Amount to use").fill("40.00")
  await dialog.getByLabel("What was it for?").fill("Vet bill")
  await dialog.getByRole("radiogroup", { name: "Tag" }).getByRole("radio", { name: "Rainy day" }).click()
  await expect(dialog).toContainText("Logs $40 as a Needs purchase, marked “paid from Emergency fund”. It shows in Activity and Insights, not in December’s budget.")
  await dialog.getByRole("button", { name: "Use $40" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row("Vet bill")).toContainText("−$40")
  await expect(row("Vet bill")).toContainText("not in the budget")

  // Use money, fund only.
  await page.getByRole("button", { name: "Use money" }).click()
  dialog = page.getByRole("dialog", { name: "Use money" })
  await dialog.getByLabel("Amount to use").fill("10.00")
  await dialog.getByRole("switch").click()
  await dialog.getByRole("button", { name: "Use $10" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row("Used money")).toContainText("−$10")

  // 100 + 75 + 50 + 120 − 40 − 10
  const hero = page.getByRole("region", { name: "Emergency fund balance" })
  await expect(hero).toContainText("$295")
  await expect(hero).toContainText("of $1,000 goal · 30%")
  await expect(hero).toContainText("$705 to go.")
  await expect(page.getByRole("region", { name: "December" })).toContainText("$245 added · nothing planned")

  // Edit, then delete, the fund-only use.
  await page.getByRole("button", { name: "Entry actions for Used money" }).click()
  await page.getByRole("menuitem", { name: "Edit entry" }).click()
  dialog = page.getByRole("dialog", { name: "Edit fund entry" })
  await dialog.getByLabel("Amount to use").fill("25.00")
  await dialog.getByRole("button", { name: "Save changes" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row("Used money")).toContainText("−$25")
  await expect(hero).toContainText("$720 to go.")
  await page.getByRole("button", { name: "Entry actions for Used money" }).click()
  await page.getByRole("menuitem", { name: "Delete entry" }).click()
  await page.getByRole("button", { name: "Delete entry" }).click()
  await expect(row("Used money")).toHaveCount(0)
  await expect(hero).toContainText("$695 to go.")

  // The two counted entries are real transactions.
  await page.getByRole("link", { name: /^(Transactions|Activity)$/ }).filter({ visible: true }).first().click()
  await expect(page.getByText("Vet bill").first()).toBeVisible()
  await expect(page.getByText("Emergency fund transfer").first()).toBeVisible()
})

test("Logging Savings can put the money in a fund, and editing can take it out", async ({ page }) => {
  test.setTimeout(150000)
  await start(page)
  await openFunds(page)
  await createFund(page, "Emergency fund", { goal: "1000.00" })
  await createFund(page, "Japan trip", { goal: "4000.00" })

  // The Fund row appears for Savings only.
  await openOverview(page)
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  let editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill("200.00")
  await editor.getByLabel("Description", { exact: true }).fill("Paycheck savings")
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Rainy day")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await expect(editor.getByRole("radiogroup", { name: "Fund" })).toHaveCount(0)
  await editor.getByRole("button", { name: "Change" }).click()
  await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Savings" }).click()
  const fundRow = editor.getByRole("radiogroup", { name: "Fund" })
  await expect(fundRow.getByRole("radio", { name: "No fund" })).toHaveAttribute("aria-checked", "true")
  await fundRow.getByRole("radio", { name: "Emergency fund" }).click()
  await expect(editor).toContainText("Adds $200 to Emergency fund ($0 → $200).")
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)

  await openFunds(page)
  const goals = page.getByRole("region", { name: "Goals" })
  await expect(goals.getByRole("link", { name: "Open Emergency fund" })).toContainText("$200 of $1,000")

  // The sheet remembers the last fund picked for Savings.
  await openOverview(page)
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  editor = page.getByRole("dialog", { name: "New transaction" })
  // Rainy day was filed under Savings, so picking it again brings Savings, and the fund last picked.
  await editor.getByRole("radiogroup", { name: "Choose a tag" }).getByRole("radio", { name: "Rainy day" }).click()
  await expect(editor.getByText("Counts as Savings")).toBeVisible()
  await expect(editor.getByRole("radiogroup", { name: "Fund" }).getByRole("radio", { name: "Emergency fund" })).toHaveAttribute("aria-checked", "true")
  await page.keyboard.press("Escape")
  await expect(editor).toHaveCount(0)

  // Editing moves the money to another fund, then out of any fund.
  await page.getByRole("link", { name: /^(Transactions|Activity)$/ }).filter({ visible: true }).first().click()
  const ledger = page.getByRole("main")
  await ledger.getByRole("button", { name: /Paycheck savings/ }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click()
  editor = page.getByRole("dialog")
  await expect(editor.getByRole("radiogroup", { name: "Fund" }).getByRole("radio", { name: "Emergency fund" })).toHaveAttribute("aria-checked", "true")
  await editor.getByRole("radiogroup", { name: "Fund" }).getByRole("radio", { name: "Japan trip" }).click()
  await editor.getByRole("button", { name: /Save changes/i }).click()
  await expect(editor).toHaveCount(0)
  await openOverview(page)
  await openFunds(page)
  await expect(goals.getByRole("link", { name: "Open Japan trip" })).toContainText("$200 of $4,000")
  await expect(goals.getByRole("link", { name: "Open Emergency fund" })).toContainText("$0 of $1,000")

  await page.getByRole("link", { name: /^(Transactions|Activity)$/ }).filter({ visible: true }).first().click()
  await ledger.getByRole("button", { name: /Paycheck savings/ }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click()
  editor = page.getByRole("dialog")
  await editor.getByRole("radiogroup", { name: "Fund" }).getByRole("radio", { name: "No fund" }).click()
  await editor.getByRole("button", { name: /Save changes/i }).click()
  await expect(editor).toHaveCount(0)
  await openOverview(page)
  await openFunds(page)
  await expect(goals.getByRole("link", { name: "Open Japan trip" })).toContainText("$0 of $4,000")
})

test("Plan sheet splits the Savings budget across funds, from the list and from a fund", async ({ page }) => {
  test.setTimeout(150000)
  await start(page)
  await setBudget(page, "1000")
  await openFunds(page)
  await createFund(page, "Emergency fund", { goal: "1000.00" })
  await createFund(page, "Japan trip")

  await page.getByRole("region", { name: "Total in funds" }).getByRole("button", { name: "Plan December" }).click()
  let sheet = page.getByRole("dialog", { name: "Plan December" })
  const budget = sheet.getByRole("region", { name: "Savings budget" })
  await expect(budget).toContainText("$0 of $200 assigned")
  await expect(sheet.getByRole("list", { name: "Funds" })).toContainText("No target month")
  await expect(sheet.getByRole("list", { name: "Funds" })).toContainText("No goal")

  // Neither fund has a monthly need, so the split is even.
  await sheet.getByRole("button", { name: "Split it for me" }).click()
  await expect(budget).toContainText("$200 of $200 assigned")
  await expect(sheet.getByLabel("Planned for Emergency fund")).toHaveValue("100")
  await expect(sheet.getByLabel("Planned for Japan trip")).toHaveValue("100")

  // Over the budget, the plan can't be saved.
  await sheet.getByRole("button", { name: "More for Japan trip" }).click()
  await expect(sheet.getByRole("alert")).toContainText("$25 over your December Savings budget")
  await expect(sheet.getByRole("button", { name: "Save plan" })).toBeDisabled()
  await sheet.getByRole("button", { name: "Less for Emergency fund" }).click()
  await expect(budget).toContainText("$200 of $200 assigned")
  await sheet.getByRole("button", { name: "Save plan" }).click()
  await expect(sheet).toHaveCount(0)

  // On the fund page, the month shows the plan, and Change opens the same sheet.
  await page.getByRole("link", { name: "Open Emergency fund" }).click()
  const month = page.getByRole("region", { name: "December" })
  await expect(month).toContainText("$0 of $75 planned")
  await month.getByRole("button", { name: "Change December plan" }).click()
  sheet = page.getByRole("dialog", { name: "Plan December" })
  const planned = sheet.getByLabel("Planned for Emergency fund")
  await expect(planned).toHaveValue("75")
  // Three decimals don't parse: the field shows red and the plan keeps $75 until a real amount arrives.
  await planned.fill("50.125")
  await expect(planned).toHaveAttribute("aria-invalid", "true")
  await expect(sheet.getByRole("region", { name: "Savings budget" })).toContainText("$200 of $200 assigned")
  await planned.fill("50")
  await expect(planned).toHaveAttribute("aria-invalid", "false")
  await expect(sheet.getByRole("region", { name: "Savings budget" })).toContainText("$175 of $200 assigned")
  await sheet.getByRole("button", { name: "Save plan" }).click()
  await expect(sheet).toHaveCount(0)
  await expect(month).toContainText("$0 of $50 planned")
})
