import { expect, test, type Page } from "@playwright/test"
import { setupEncryptedFixture } from "./encrypted-fixture"
import { chooseCsv, importAll, importButton, openData, toCheck, undoDialog } from "./import-helpers"

const UNCERTAIN = /couldn’t confirm it was saved/
const UNRESOLVED = /may not have been saved/

async function readyToImport(page: Page) {
  await openData(page)
  const dialog = await chooseCsv(page, "recovery.csv", "date,expense,amount,category,tag\n2026-01-01,Recovery item,12.00,needs,Home\n")
  await toCheck(dialog)
  await expect(importButton(dialog, 1)).toBeEnabled()
  return dialog
}

async function imported(page: Page) {
  const dialog = await readyToImport(page)
  await importAll(page, dialog, 1, "recovery.csv")
  await page.getByRole("button", { name: "Undo recovery.csv" }).click()
  return undoDialog(page)
}

async function unlockAgain(page: Page) {
  await page.getByRole("button", { name: "Use Vault passphrase" }).click()
  await page.getByLabel("Vault passphrase", { exact: true }).fill("test v2 vault password 2026")
  await page.getByRole("button", { name: "Unlock Vault" }).click()
}

test("lost import response retries the exact prepared encrypted request", async ({ page }) => {
  test.setTimeout(120000)
  const fixture = await setupEncryptedFixture(page, true)
  const dialog = await readyToImport(page)
  fixture.failNext(1)
  await importButton(dialog, 1).click()
  await expect(dialog.getByText(UNCERTAIN)).toBeVisible()
  await expect(importButton(dialog, 1)).toBeDisabled()
  await dialog.getByRole("button", { name: "Try again" }).click()
  await expect(dialog).toHaveCount(0)
  expect(fixture.bodies.length).toBe(2)
  expect(fixture.bodies[1]).toBe(fixture.bodies[0])
  await expect(page.getByText("Your last import was saved.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Undo recovery.csv" })).toBeVisible()
})

test("navigation reconciles a lost response from encrypted run history", async ({ page }) => {
  test.setTimeout(120000)
  const fixture = await setupEncryptedFixture(page, true)
  const dialog = await readyToImport(page)
  fixture.failNext(1)
  await importButton(dialog, 1).click()
  await expect(dialog.getByText(UNCERTAIN)).toBeVisible()
  await page.goto("/settings")
  await page.locator('main a[href="/settings/data"]').click()
  await unlockAgain(page)
  await expect(page.getByText("Your last import was saved.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Choose a CSV file" })).toBeEnabled()
  expect(fixture.bodies.length).toBe(1)
})

test("unconfirmed import stays blocked when synchronization cannot establish its outcome", async ({ page }) => {
  test.setTimeout(120000)
  const fixture = await setupEncryptedFixture(page, true)
  const dialog = await readyToImport(page)
  fixture.failBeforeNext(1)
  await importButton(dialog, 1).click()
  await expect(dialog.getByText(UNCERTAIN)).toBeVisible()
  await dialog.getByRole("button", { name: "Check again" }).click()
  await expect(dialog.getByText(UNRESOLVED)).toBeVisible()
  await expect(importButton(dialog, 1)).toBeDisabled()
  await dialog.getByRole("button", { name: "Try again" }).click()
  await expect(dialog).toHaveCount(0)
  expect(fixture.bodies[1]).toBe(fixture.bodies[0])
})

test("undo response loss can be synchronized and shows the import as undone", async ({ page }) => {
  test.setTimeout(120000)
  const fixture = await setupEncryptedFixture(page, true)
  const confirmation = await imported(page)
  fixture.failNext(1)
  await confirmation.getByRole("button", { name: "Remove 1 transaction" }).click()
  await expect(confirmation.getByText(UNCERTAIN)).toBeVisible()
  await confirmation.getByRole("button", { name: "Check again" }).click()
  await expect(confirmation).toHaveCount(0)
  await expect(page.getByText("Your last undo was saved.")).toBeVisible()
  await expect(page.getByTestId("data-run").first()).toContainText("undone")
  await expect(page.getByText(/can’t be undone/)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Undo recovery.csv" })).toHaveCount(0)
})

test("definitive batch rejection permits correcting and retrying import", async ({ page }) => {
  test.setTimeout(120000)
  await setupEncryptedFixture(page, true)
  const dialog = await readyToImport(page)
  await page.route("**/api/v1/me/encrypted-records/batch", route => route.fulfill({ status: 409, json: { error: { code: "CONFLICT", message: "Import rejected" } } }))
  await importButton(dialog, 1).click()
  await expect(dialog.getByText("Import rejected")).toBeVisible()
  await expect(importButton(dialog, 1)).toBeEnabled()
  await page.unroute("**/api/v1/me/encrypted-records/batch")
  await importAll(page, dialog, 1, "recovery.csv")
})

test("an unconfirmed import remains blocked after reload and Vault unlock", async ({ page }) => {
  test.setTimeout(120000)
  const fixture = await setupEncryptedFixture(page, true)
  const dialog = await readyToImport(page)
  fixture.failBeforeNext(1)
  await importButton(dialog, 1).click()
  await expect(dialog.getByText(UNCERTAIN)).toBeVisible()
  await page.reload()
  await unlockAgain(page)
  await expect(page.getByText(UNRESOLVED)).toBeVisible()
  await expect(page.getByRole("button", { name: "Choose a CSV file" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0)
  expect(fixture.bodies.length).toBe(1)
})

test("lost undo response retries its exact prepared request", async ({ page }) => {
  test.setTimeout(120000)
  const fixture = await setupEncryptedFixture(page, true)
  const confirmation = await imported(page)
  fixture.failNext(1)
  await confirmation.getByRole("button", { name: "Remove 1 transaction" }).click()
  await expect(confirmation.getByText(UNCERTAIN)).toBeVisible()
  await confirmation.getByRole("button", { name: "Try again" }).click()
  await expect(confirmation).toHaveCount(0)
  expect(fixture.bodies[2]).toBe(fixture.bodies[1])
  await expect(page.getByTestId("data-run").first()).toContainText("undone")
})

test("definitive undo rejection leaves the import available to undo again", async ({ page }) => {
  test.setTimeout(120000)
  await setupEncryptedFixture(page, true)
  const confirmation = await imported(page)
  await page.route("**/api/v1/me/encrypted-records/batch", route => route.fulfill({ status: 409, json: { error: { code: "CONFLICT", message: "Rollback rejected" } } }))
  await confirmation.getByRole("button", { name: "Remove 1 transaction" }).click()
  await expect(confirmation.getByText("Rollback rejected")).toBeVisible()
  await expect(confirmation.getByRole("button", { name: "Remove 1 transaction" })).toBeEnabled()
  await page.unroute("**/api/v1/me/encrypted-records/batch")
  await confirmation.getByRole("button", { name: "Remove 1 transaction" }).click()
  await expect(confirmation).toHaveCount(0)
  await expect(page.getByTestId("data-run").first()).toContainText("undone")
})
