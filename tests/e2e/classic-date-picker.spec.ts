import { expect, test } from "@playwright/test"
import { format, subDays } from "date-fns"
import { setupEncryptedFixture } from "./encrypted-fixture"

test("the Date row opens in place: Today, Yesterday or the phone's own picker, without touching the draft", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  await page.getByRole("link", { name: "Settings", exact: true }).filter({ visible: true }).first().click()
  await page.setViewportSize({ width: 375, height: 667 })
  await page.getByRole("navigation", { name: "Primary", exact: true }).getByRole("button", { name: "Log transaction" }).click()

  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill("18.25")
  await editor.getByLabel("Description", { exact: true }).fill("Groceries")
  const dateRow = editor.getByRole("button", { name: /^Date/ })
  await expect(dateRow).toContainText("Today")
  await expect(dateRow).toHaveAttribute("aria-expanded", "false")

  await dateRow.click()
  await expect(dateRow).toHaveAttribute("aria-expanded", "true")
  const choices = editor.getByRole("radiogroup", { name: "Date" })
  await expect(choices.getByRole("radio", { name: "Today" })).toHaveAttribute("aria-checked", "true")
  await choices.getByRole("radio", { name: "Yesterday" }).click()
  await expect(dateRow).toContainText("Yesterday")

  // Another day comes from the native date picker; the row names it.
  const day = subDays(new Date(), 9)
  await editor.getByLabel("Pick a date").fill(format(day, "yyyy-MM-dd"))
  await expect(dateRow).toContainText(format(day, "MMM d"))
  await expect(choices.getByRole("radio", { name: "Yesterday" })).toHaveAttribute("aria-checked", "false")
  await expect(editor.getByLabel("Amount", { exact: true })).toHaveValue("18.25")
  await expect(editor.getByLabel("Description", { exact: true })).toHaveValue("Groceries")

  await dateRow.click()
  await expect(choices).toHaveCount(0)
  await expect(dateRow).toContainText(format(day, "MMM d"))
})
