import { expect, test } from "@playwright/test"
import { setupEncryptedFixture } from "./encrypted-fixture"

test("one form: with no tag picked, Save to Review for later captures what was typed", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, true)
  await page.getByRole("link", { name: "Settings", exact: true }).filter({ visible: true }).first().click()
  await page.setViewportSize({ width: 375, height: 667 })
  const nav = page.getByRole("navigation", { name: "Primary", exact: true })
  await nav.getByRole("link", { name: "Overview" }).click()
  await nav.getByRole("button", { name: "Log transaction" }).click()
  const dialog = page.getByRole("dialog", { name: "New Transaction" })
  await expect(dialog).toBeVisible()
  // No mode switch any more.
  await expect(dialog.getByRole("button", { name: "Quick Add" })).toHaveCount(0)
  await expect(dialog.getByRole("button", { name: "Full Entry" })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  const later = dialog.getByRole("button", { name: "Save to Review for later" })
  // Nothing typed yet: nothing to save.
  await expect(later).toHaveCount(0)
  await dialog.getByLabel("Amount", { exact: true }).fill("12.50")
  await dialog.getByLabel("Description", { exact: true }).fill("Coffee")
  await expect(later).toBeVisible()
  await later.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId("transaction-snackbar")).toContainText("Saved to Review")
  await expect(page.getByRole("region", { name: "To do" }).getByRole("link", { name: /Review 1 transaction/ })).toBeVisible()
  await expect(page.getByText("No finalized transactions this month")).toBeVisible()

  // Opening again starts clean, and picking a tag takes Save for later away: it is a full transaction then.
  await nav.getByRole("button", { name: "Log transaction" }).click()
  await expect(dialog.getByLabel("Amount", { exact: true })).toHaveValue("")
  await expect(dialog.getByText("Saved to Review.")).toHaveCount(0)
  await dialog.getByLabel("Amount", { exact: true }).fill("4.00")
  await expect(later).toBeVisible()
  await dialog.getByRole("button", { name: "New tag" }).click()
  await dialog.getByPlaceholder("Tag name").fill("Food")
  await dialog.getByRole("button", { name: "Add tag" }).click()
  await expect(later).toHaveCount(0)
})

test("Save to Review for later is not offered while capturing is off", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  await page.getByRole("link", { name: "Settings", exact: true }).filter({ visible: true }).first().click()
  await page.setViewportSize({ width: 375, height: 667 })
  await page.getByRole("navigation", { name: "Primary", exact: true }).getByRole("link", { name: "Overview" }).click()
  await page.getByRole("navigation", { name: "Primary", exact: true }).getByRole("button", { name: "Log transaction" }).click()
  const dialog = page.getByRole("dialog", { name: "New Transaction" })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel("Amount", { exact: true }).fill("12.50")
  await expect(dialog.getByRole("button", { name: "Enter amount" }).or(dialog.getByRole("button", { name: "Add description" }))).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Save to Review for later" })).toHaveCount(0)
})
