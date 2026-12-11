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
  await expect(page).toHaveURL(/\/insights\/funds$/)
}

/** Amounts are typed as dollars with cents, e.g. "6000.00". */
async function createFund(page: Page, name: string, options: { goal?: string; starting?: string } = {}) {
  await page.getByRole("button", { name: "New fund" }).filter({ visible: true }).first().click()
  const dialog = page.getByRole("dialog", { name: "Create fund" })
  await dialog.getByLabel("Name").fill(name)
  if (options.goal) await dialog.getByLabel("Goal amount").fill(options.goal)
  if (options.starting) await dialog.getByLabel("Starting balance").fill(options.starting)
  await dialog.getByRole("button", { name: "Create fund" }).click()
  await expect(dialog).toHaveCount(0)
}

async function addSavingsTransaction(page: Page, description: string, amount: string, tag: string) {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New Transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Savings" }).click()
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill(tag)
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: "Add Transaction", exact: true }).click()
  await expect(editor).toHaveCount(0)
}

test("Funds list groups goal and open-ended funds, and archives and restores", async ({ page }) => {
  test.setTimeout(120000)
  await start(page)
  await openFunds(page)

  await expect(page.getByText("No active funds yet")).toBeVisible()

  await createFund(page, "Emergency fund", { goal: "6000.00", starting: "1500.00" })
  await createFund(page, "Car repairs", { starting: "300.00" })

  const emergency = page.getByRole("link", { name: "Open Emergency fund" })
  await expect(emergency).toContainText("$1,500.00")
  await expect(emergency).toContainText("of $6,000.00 goal")
  await expect(emergency).toContainText("25%")
  await expect(emergency).toContainText("$4,500.00 remaining")
  await expect(page.getByRole("link", { name: "Open Car repairs" })).toContainText("$300.00")
  await expect(page.getByText("In progress", { exact: true })).toBeVisible()
  await expect(page.getByText("Open-ended", { exact: true })).toBeVisible()
  await expect(page.getByText("1 in progress · 1 ongoing")).toBeVisible()

  await page.getByRole("button", { name: "Fund actions for Car repairs" }).click()
  await page.getByRole("menuitem", { name: "Archive fund" }).click()
  await expect(page.getByRole("link", { name: "Open Car repairs" })).toHaveCount(0)
  await expect(page.getByText("1 in progress", { exact: true })).toBeVisible()

  await page.getByRole("button", { name: "Archived", exact: true }).click()
  await expect(page.getByText("Archived funds")).toBeVisible()
  await page.getByRole("button", { name: "Fund actions for Car repairs" }).click()
  await page.getByRole("menuitem", { name: "Restore fund" }).click()
  await expect(page.getByText("No archived funds")).toBeVisible()
  await page.getByRole("button", { name: "Active", exact: true }).click()
  await expect(page.getByRole("link", { name: "Open Car repairs" })).toBeVisible()

  // Edit turns the open-ended fund into a goal fund.
  await page.getByRole("button", { name: "Fund actions for Car repairs" }).click()
  await page.getByRole("menuitem", { name: "Edit fund" }).click()
  const edit = page.getByRole("dialog", { name: "Edit fund" })
  await edit.getByLabel("Goal amount").fill("1000.00")
  await edit.getByRole("button", { name: "Save changes" }).click()
  await expect(edit).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Open Car repairs" })).toContainText("of $1,000.00 goal")
  await expect(page.getByText("2 in progress", { exact: true })).toBeVisible()
})

test("Fund detail adds money three ways, uses money, and edits and deletes entries", async ({ page }) => {
  test.setTimeout(150000)
  await start(page)
  await addSavingsTransaction(page, "Paycheck savings", "120.00", "Rainy day")
  await openFunds(page)
  await createFund(page, "Emergency fund", { goal: "1000.00", starting: "100.00" })
  await page.getByRole("link", { name: "Open Emergency fund" }).click()
  await expect(page).toHaveURL(/\/insights\/funds\/[^/]+$/)
  await expect(page.getByRole("heading", { level: 1, name: "Emergency fund" })).toBeVisible()

  const ledger = page.locator("section").filter({ has: page.getByText("Ledger", { exact: true }) })
  // The starting balance is listed as "Added money" today (phase 2 relabels it).
  await expect(ledger).toContainText("+$100.00")

  // Fund only.
  await page.getByRole("button", { name: "Add money" }).click()
  let dialog = page.getByRole("dialog", { name: "Add money" })
  await dialog.getByLabel("Amount to add").fill("50.00")
  await dialog.getByRole("button", { name: /^Fund only/ }).click()
  await dialog.getByLabel("Fund note").fill("Birthday money")
  await dialog.getByRole("button", { name: "Save entry" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(ledger.getByText("Birthday money")).toBeVisible()
  await expect(ledger).toContainText("+$50.00")

  // With a new Savings transaction.
  await page.getByRole("button", { name: "Add money" }).click()
  dialog = page.getByRole("dialog", { name: "Add money" })
  await dialog.getByLabel("Amount to add").fill("75.00")
  await dialog.getByRole("button", { name: /^Create savings transaction/ }).click()
  await dialog.getByLabel("Savings transaction label").fill("Emergency transfer")
  await dialog.getByLabel("Tag").click()
  await page.getByRole("option", { name: "Rainy day" }).click()
  await dialog.getByRole("button", { name: "Save entry" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(ledger).toContainText("+$75.00")

  // Linking the Savings transaction logged earlier.
  await page.getByRole("button", { name: "Add money" }).click()
  dialog = page.getByRole("dialog", { name: "Add money" })
  await dialog.getByRole("button", { name: /^Link existing savings transaction/ }).click()
  await dialog.getByLabel("Savings transaction", { exact: true }).click()
  await page.getByRole("option", { name: /Paycheck savings/ }).click()
  await dialog.getByRole("button", { name: "Save entry" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(ledger).toContainText("+$120.00")
  await expect(ledger.getByRole("button", { name: "Entry actions for Savings transaction" })).toHaveCount(0)

  // Use money.
  await page.getByRole("button", { name: "Use money" }).click()
  dialog = page.getByRole("dialog", { name: "Use money" })
  await dialog.getByLabel("Amount to use").fill("40.00")
  await dialog.getByRole("button", { name: "Save entry" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(ledger).toContainText("-$40.00")

  // 100 + 50 + 75 + 120 - 40
  const hero = page.getByRole("progressbar", { name: /percent funded/ })
  await expect(hero).toHaveAttribute("aria-valuenow", "31")
  await expect(page.getByText("$695.00 remaining")).toBeVisible()
  const breakdown = page.locator("div").filter({ has: page.getByText("Current balance") }).last()
  await expect(breakdown).toContainText("$305.00")

  // Edit, then delete, the Use money entry.
  await page.getByRole("button", { name: "Entry actions for Used money" }).click()
  await page.getByRole("menuitem", { name: "Edit entry" }).click()
  dialog = page.getByRole("dialog", { name: "Edit fund entry" })
  await dialog.getByLabel("Amount to use").fill("10.00")
  await dialog.getByRole("button", { name: "Save changes" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(ledger).toContainText("-$10.00")
  await expect(page.getByText("$665.00 remaining")).toBeVisible()

  await page.getByRole("button", { name: "Entry actions for Used money" }).click()
  await page.getByRole("menuitem", { name: "Delete entry" }).click()
  await page.getByRole("button", { name: "Delete entry" }).click()
  await expect(ledger).not.toContainText("-$10.00")
  await expect(page.getByText("$655.00 remaining")).toBeVisible()
})
