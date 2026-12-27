import { expect, test } from "@playwright/test"
import { setupEncryptedFixture } from "./encrypted-fixture"
import { chooseCsv, exportCsv, importAll, openData } from "./import-helpers"

// A bank export: its own column names, dates without a year, a Category column of labels, a Memo.
const BANK = "Posting Date,Description,Amount,Category,Memo\n1/2,Trader Joe's,64.18,Groceries,\n1/3,Shell,40.00,Gas,fill up\n1/3,Venmo Kato,,Dining,\n"

test("a bank file goes through Columns, Questions and Check, then exports and undoes", async ({ page }) => {
  test.setTimeout(120000)
  await setupEncryptedFixture(page, true)
  await openData(page)
  await expect(page.getByText("No imports yet")).toBeVisible()

  const dialog = await chooseCsv(page, "bank.csv", BANK)
  await expect(dialog.getByRole("list", { name: "Step 2 of 4" })).toBeVisible()
  await expect(dialog).toContainText("bank.csv · 3 rows")
  await expect(dialog.getByLabel("Column for Date")).toContainText("Posting Date")
  await expect(dialog.getByLabel("Column for Description")).toContainText("Description")
  await expect(dialog.getByLabel("Column for Tag")).toContainText("Category")
  await expect(dialog.getByLabel("Column for Notes")).toContainText("Memo")
  const year = new Date().getFullYear()
  await expect(dialog.getByTestId("import-first-row")).toContainText("Trader Joe's")
  await expect(dialog.getByTestId("import-first-row")).toContainText("Jan 2 · Groceries")
  await expect(dialog.getByTestId("import-first-row")).toContainText("$64.18")

  // Questions: the year, one group for every row (the file has none), and the new tags.
  await dialog.getByRole("button", { name: "Continue", exact: true }).click()
  const dates = dialog.getByRole("region", { name: "Dates without a year" })
  await expect(dates).toContainText("3 dates like “1/2” have no year")
  await expect(dates.getByRole("button", { name: String(year) })).toHaveAttribute("aria-pressed", "true")
  const groups = dialog.getByRole("region", { name: "Needs, Wants or Savings" })
  await groups.getByRole("button", { name: "Needs" }).click()
  await expect(dialog.getByRole("region", { name: "Tags in your file" })).toContainText("All 3 will be new tags.")

  // Check: plain totals, and the blank amount left out.
  await dialog.getByRole("button", { name: "Check the file" }).click()
  const check = dialog.getByTestId("import-check")
  await expect(check).toContainText("transactions will be added · $104.18 · Jan 2 to Jan 3")
  await expect(dialog.getByLabel("Needs: 2 transactions, $104.18")).toBeVisible()
  await expect(check).toContainText("Also adds 2 new tags: Groceries, Gas")
  await expect(dialog.getByText("Blank amount")).toBeVisible()

  // Back changes an answer; the check runs again.
  await dialog.getByRole("button", { name: "Back", exact: true }).click()
  await groups.getByRole("button", { name: "Wants" }).click()
  await dialog.getByRole("button", { name: "Check the file" }).click()
  await expect(dialog.getByLabel("Wants: 2 transactions, $104.18")).toBeVisible()
  await importAll(page, dialog, 2, "bank.csv")
  const run = page.getByTestId("data-run").first()
  await expect(run).toContainText("bank.csv")
  await expect(run).toContainText("2 added · 1 left out")

  // Export: this year holds both, with the count before downloading.
  await page.getByRole("button", { name: /^Export/ }).click()
  const sheet = page.getByRole("dialog", { name: "Export" })
  await expect(sheet).toContainText("The file isn’t encrypted.")
  await sheet.getByRole("button", { name: "This year" }).click()
  await expect(sheet.getByRole("button", { name: "Download CSV · 2 transactions" })).toBeVisible()
  await sheet.getByRole("button", { name: "Pick dates" }).click()
  await sheet.getByLabel("From").fill(`${year}-01-03`)
  await sheet.getByLabel("To").fill(`${year}-01-02`)
  await expect(sheet.getByRole("alert")).toHaveText("The first date needs to be on or before the second.")
  await sheet.getByLabel("To").fill(`${year}-01-03`)
  await expect(sheet.getByRole("button", { name: "Download CSV · 1 transaction" })).toBeVisible()
  await page.keyboard.press("Escape")
  const csv = await exportCsv(page, "This year")
  expect(csv).toContain(`${year}-01-03,"Shell",40.00,wants,false,Gas`)
  expect(csv).toContain("fill up")

  // Undo
  await page.getByRole("button", { name: "Undo bank.csv" }).click()
  const confirmation = page.getByRole("dialog", { name: "Undo this import?" })
  await expect(confirmation).toContainText("This removes the 2 transactions that bank.csv added.")
  await confirmation.getByRole("button", { name: "Remove 2 transactions" }).click()
  await expect(confirmation).toHaveCount(0)
  await expect(page.getByTestId("snackbar")).toHaveText("Undid bank.csv")
  await expect(run).toContainText("undone")
})

test("a file that isn't a CSV, or has no rows, is turned away on the page", async ({ page }) => {
  test.setTimeout(60000)
  await setupEncryptedFixture(page, true)
  await openData(page)
  await page.getByLabel("CSV file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") })
  await expect(page.getByTestId("data-file-error")).toContainText("That isn’t a CSV file.")
  await page.getByLabel("CSV file").setInputFiles({ name: "empty.csv", mimeType: "text/csv", buffer: Buffer.from("date,expense,amount\n") })
  await expect(page.getByTestId("data-file-error")).toHaveText("This file has column names but no rows.")
  // Misplaced quotes are refused with the line to fix; the same file, fixed, then opens.
  await page.getByLabel("CSV file").setInputFiles({ name: "quotes.csv", mimeType: "text/csv", buffer: Buffer.from('date,expense,amount\n2026-01-01,"Shell,40\n2026-01-02,Rent,10\n') })
  await expect(page.getByTestId("data-file-error")).toHaveText("Line 2 has a quotation mark that’s missing or out of place. Fix it in the file, then choose it again.")
  await expect(page.getByLabel("CSV file")).toHaveValue("")
  await expect(page.getByRole("dialog", { name: "Import", exact: true })).toHaveCount(0)
  const dialog = await chooseCsv(page, "quotes.csv", 'date,expense,amount\n2026-01-01,12" PIZZA,40\n2026-01-02,Rent,10\n')
  await expect(dialog).toContainText("quotes.csv · 2 rows")
  await expect(dialog.getByTestId("import-first-row")).toContainText('12" PIZZA')
})
