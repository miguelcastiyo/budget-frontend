import { expect, test } from "@playwright/test"
import { setupEncryptedFixture } from "./encrypted-fixture"
import { chooseCsv, importAll, openData, toCheck } from "./import-helpers"

// Two purchases this month, one of them on a trip.
function thisMonthCsv(): string {
  const now = new Date()
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`
  return `date,expense,amount,category,tag,card,context\n${day},Ramen,18.50,wants,Dining,,\n${day},Hotel,600.00,wants,Travel,,Japan\n`
}

test("Copy for AI copies a snapshot, and downloads one for a context", async ({ page, context, browserName }) => {
  test.setTimeout(120000)
  await setupEncryptedFixture(page, true)
  await openData(page)
  const dialog = await chooseCsv(page, "month.csv", thisMonthCsv())
  await toCheck(dialog)
  await importAll(page, dialog, 2, "month.csv")

  await page.getByRole("button", { name: /^Copy for AI/ }).click()
  const sheet = page.getByRole("dialog", { name: "Copy for AI" })
  await expect(sheet).toContainText("It’s plain text.")
  await expect(sheet.getByRole("button", { name: "6M" })).toHaveAttribute("aria-pressed", "true")
  await expect(sheet.getByTestId("snapshot-dates")).toHaveText(/^[A-Z][a-z]{2} 1(, \d{4})? – [A-Z][a-z]{2} \d{2}, \d{4}$/)
  await expect(sheet.getByTestId("snapshot-size")).toContainText("2 transactions")
  await expect(sheet.getByRole("switch", { name: "Notes" })).not.toBeChecked()

  await sheet.getByRole("switch", { name: "Transactions" }).click()
  await expect(sheet.getByTestId("snapshot-size")).not.toContainText("transaction")
  await sheet.getByRole("switch", { name: "Transactions" }).click()

  // Clipboard permissions can only be granted in Chromium.
  if (browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    await sheet.getByRole("button", { name: "Copy snapshot" }).click()
    await expect(sheet).toHaveCount(0)
    await expect(page.getByTestId("snackbar")).toHaveText("Copied. Paste it into your assistant")
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied.startsWith("# Budget snapshot")).toBe(true)
    expect(copied).toContain("All spending")
    expect(copied).toContain("Ramen")
    expect(copied).not.toContain("rec_")
    await page.getByRole("button", { name: /^Copy for AI/ }).click()
  }

  // Each opening starts from the defaults, notes off.
  await sheet.getByRole("switch", { name: "Notes" }).click()
  await expect(sheet.getByRole("switch", { name: "Notes" })).toBeChecked()
  await page.keyboard.press("Escape")
  await expect(sheet).toHaveCount(0)
  await page.getByRole("button", { name: /^Copy for AI/ }).click()
  await expect(sheet.getByRole("switch", { name: "Notes" })).not.toBeChecked()

  // Context: only the trip, as a file.
  await sheet.getByRole("button", { name: "Context", exact: true }).click()
  await sheet.getByRole("combobox", { name: "Context" }).click()
  await page.getByRole("option", { name: /^Japan/ }).click()
  await expect(sheet.getByTestId("snapshot-dates")).toContainText("· 1 transaction")
  await expect(sheet.getByTestId("snapshot-size")).toContainText("1 transaction")
  const download = page.waitForEvent("download")
  await sheet.getByRole("button", { name: "Download" }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^budget-snapshot-\d{4}-\d{2}-\d{2}\.md$/)
  let markdown = ""
  for await (const chunk of await file.createReadStream()) markdown += chunk.toString()
  expect(markdown).toContain("Context “Japan”")
  expect(markdown).toContain("Hotel")
  expect(markdown).not.toContain("Ramen")
  await expect(sheet).toHaveCount(0)
  await expect(page.getByTestId("snackbar")).toHaveText("Downloaded snapshot")
})
