import { expect, test } from "@playwright/test"
import { setupEncryptedFixture } from "./encrypted-fixture"
import { chooseCsv, exportCsv, importAll, importButton, openData, toCheck, undoDialog } from "./import-helpers"

test("labels sorted into Needs, Wants and Savings match the export, and Undo removes them", async ({ page }) => {
  test.setTimeout(120000)
  await setupEncryptedFixture(page, true)
  await openData(page)
  const dialog = await chooseCsv(page, "mapped.csv", "date,expense,amount,category,tag\n2026-01-01,Rent,10,Home,Shared\n2026-01-02,Groceries,20,Food,Shared\n2026-01-03,Movie,30,Fun,Shared\n2026-01-04,Deposit,40,Reserve,Shared\n")
  await dialog.getByRole("button", { name: "Continue", exact: true }).click()
  const groups = dialog.getByRole("region", { name: "Needs, Wants or Savings" })
  await expect(groups).toContainText("Sort the labels in the category column")
  for (const [label, category] of [["Home", "Needs"], ["Food", "Needs"], ["Fun", "Wants"], ["Reserve", "Savings"]]) {
    await groups.getByRole("group", { name: label, exact: true }).getByRole("button", { name: category }).click()
  }
  await dialog.getByRole("button", { name: "Check the file" }).click()
  await expect(dialog.getByLabel("Needs: 2 transactions, $30.00")).toBeVisible()
  await expect(dialog.getByLabel("Wants: 1 transaction, $30.00")).toBeVisible()
  await expect(dialog.getByLabel("Savings: 1 transaction, $40.00")).toBeVisible()
  await expect(dialog.getByTestId("import-check")).toContainText("Also adds 1 new tag: Shared")
  await importAll(page, dialog, 4, "mapped.csv")
  await expect(page.getByTestId("data-run").first()).toContainText("mapped.csv")
  await expect(page.getByTestId("data-run").first()).toContainText("4 added")

  const csv = await exportCsv(page)
  expect(csv).toContain('"Rent",10.00,needs')
  expect(csv).toContain('"Groceries",20.00,needs')
  expect(csv).toContain('"Movie",30.00,wants')
  expect(csv).toContain('"Deposit",40.00,savings')

  await page.getByRole("button", { name: "Undo mapped.csv" }).click()
  const confirmation = undoDialog(page)
  await expect(confirmation).toContainText("Tags and cards")
  await confirmation.getByRole("button", { name: "Remove 4 transactions" }).click()
  await expect(confirmation).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Undo mapped.csv" })).toHaveCount(0)
  await expect(page.getByTestId("data-run").first()).toContainText("undone")
  await page.getByRole("button", { name: /^Export/ }).click()
  const sheet = page.getByRole("dialog", { name: "Export" })
  await expect(sheet).toContainText("There are no transactions to export yet.")
  await expect(sheet.getByRole("button", { name: "Download CSV · 0 transactions" })).toBeDisabled()
})

test("a column of Needs, Wants and Savings is taken as-is, and a bad row is explained", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, true)
  await openData(page)
  const dialog = await chooseCsv(page, "groups.csv", "date,expense,amount,category,tag\n2026-01-01,Valid,10,needs,Shared\n2026-01-02,Treat,20,wants,Shared\n2026-01-03,Venmo Kato,TBD,wants,Shared\n2026-01-04,Cafe,\"12,50\",wants,Shared\n")
  await expect(dialog.getByTestId("import-first-row")).toContainText("Valid")
  await expect(dialog.getByTestId("import-first-row")).toContainText("$10.00")
  await dialog.getByRole("button", { name: "Continue", exact: true }).click()
  await expect(dialog.getByRole("region", { name: "Needs, Wants or Savings" })).toContainText("Taken from the category column")
  await dialog.getByRole("button", { name: "Check the file" }).click()
  await expect(dialog.getByLabel("Needs: 1 transaction, $10.00")).toBeVisible()
  await expect(dialog.getByLabel("Wants: 1 transaction, $20.00")).toBeVisible()
  await expect(dialog.getByText("2 rows can’t come in")).toBeVisible()
  await expect(dialog.getByText("Row 4, “Venmo Kato”: the amount “TBD” isn’t a number.")).toBeVisible()
  await expect(dialog.getByText("Row 5, “Cafe”: the amount “12,50” needs a period for cents, like 12.50.")).toBeVisible()
  await expect(importButton(dialog, 2)).toBeEnabled()
})

test("exported multiline notes remain one CSV record, and importing the export again adds nothing", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, true)
  await openData(page)
  const note = "- toothpaste\n- mouth wash\n- scrub daddy"
  const source = `date,expense,amount,category,tag,notes\n2026-08-23,"Target - Personal Care Items",26.48,needs,Personal,"${note}"\n`
  const dialog = await chooseCsv(page, "personal-care.csv", source)
  await toCheck(dialog)
  await importAll(page, dialog, 1, "personal-care.csv")

  const exported = await exportCsv(page)
  expect(exported).toContain(`"'- toothpaste\n- mouth wash\n- scrub daddy"`)

  const again = await chooseCsv(page, "transactions.csv", exported)
  await expect(again).toContainText("transactions.csv · 1 row")
  await expect(again.getByTestId("import-first-row")).toContainText("Target - Personal Care Items")
  await toCheck(again)
  await expect(again.getByRole("heading", { name: "Nothing to import" })).toBeVisible()
  await expect(again.getByText("Already here")).toBeVisible()
  await expect(again.getByRole("button", { name: "Import", exact: true })).toBeDisabled()
})
