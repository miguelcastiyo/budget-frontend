import { expect, type Locator, type Page } from "@playwright/test"
import { openSettings } from "./encrypted-fixture"

/** Settings > Import & export. */
export async function openData(page: Page) {
  await openSettings(page)
  await page.locator('main a[href="/settings/data"]').click()
  await expect(page.getByRole("heading", { name: "Import & export", level: 1 })).toBeVisible()
}

/** Choose a CSV on the page; the import opens at Columns. */
export async function chooseCsv(page: Page, name: string, text: string): Promise<Locator> {
  await page.getByLabel("CSV file").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) })
  const dialog = page.getByRole("dialog", { name: "Import", exact: true })
  await expect(dialog.getByRole("heading", { name: "Match the columns" })).toBeVisible()
  return dialog
}

/** Columns > Questions > Check, taking the answers filled in. */
export async function toCheck(dialog: Locator) {
  await dialog.getByRole("button", { name: "Continue", exact: true }).click()
  await expect(dialog.getByRole("heading", { name: "A few questions" })).toBeVisible()
  await dialog.getByRole("button", { name: "Check the file" }).click()
  await expect(dialog.getByTestId("import-check")).toBeVisible()
}

export function importButton(dialog: Locator, count: number) {
  return dialog.getByRole("button", { name: `Import ${count} ${count === 1 ? "transaction" : "transactions"}`, exact: true })
}

export async function importAll(page: Page, dialog: Locator, count: number, fileName: string) {
  await importButton(dialog, count).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId("data-notice")).toHaveText(`Imported ${count} ${count === 1 ? "transaction" : "transactions"} from ${fileName}.`)
}

/** Export > a range > Download, returning the file's text. */
export async function exportCsv(page: Page, range: "All time" | "This year" = "All time"): Promise<string> {
  await page.getByRole("button", { name: /^Export/ }).click()
  const sheet = page.getByRole("dialog", { name: "Export" })
  await sheet.getByRole("button", { name: range, exact: true }).click()
  const download = page.waitForEvent("download")
  await sheet.getByRole("button", { name: /^Download CSV/ }).click()
  let csv = ""
  for await (const chunk of await (await download).createReadStream()) csv += chunk.toString()
  await expect(sheet).toHaveCount(0)
  return csv
}

export function undoDialog(page: Page) {
  return page.getByRole("dialog", { name: "Undo this import?" })
}
