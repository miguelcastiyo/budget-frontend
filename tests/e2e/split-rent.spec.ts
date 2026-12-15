import { expect, test, type Page } from "@playwright/test"
import { openActivity, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

/** December's rent has logged: its row sits in "Logged this month", which opens first. */
async function openRent(page: Page) {
  const open = page.getByRole("button", { name: "Open Rent", exact: true })
  if (!(await open.isVisible())) await page.getByRole("button", { name: /Rent \$1,500$/ }).click()
  await open.click()
}

test("rent as a repeating split: your share counts each month and the rest is owed to you", async ({ page }) => {
  test.setTimeout(120000)
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00"))
  await setupEncryptedFixture(page, false)
  await openSettings(page)
  await page.getByRole("link", { name: /^Recurring/ }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/recurring\?from=(overview|activity|insights|settings)$/)

  // New recurring: $3,000 rent on the 1st, half is mine, tracked each month.
  await page.getByRole("button", { name: "New recurring", exact: true }).filter({ visible: true }).first().click()
  const dialog = page.getByRole("dialog", { name: "New recurring" })
  await dialog.getByLabel("Amount", { exact: true }).fill("3000.00")
  await dialog.getByRole("switch", { name: "Split it" }).click()
  await expect(dialog.getByLabel("Amount you pay", { exact: true })).toHaveValue("3000.00")
  await expect(dialog.getByRole("radio", { name: "Track it each month" })).toHaveAttribute("aria-checked", "true")
  await expect(dialog.getByTestId("split-summary")).toHaveText("Your $1,500.00 share counts each month. $1,500.00 is owed to you each month.")
  await dialog.getByRole("radio", { name: "Count it as paid back each month" }).click()
  await expect(dialog.getByTestId("split-summary")).toHaveText("Your $1,500.00 share counts each month. The other $1,500.00 is marked paid back on each charge.")
  await dialog.getByRole("radio", { name: "Track it each month" }).click()
  await dialog.getByLabel("Name").fill("Rent")
  await dialog.getByRole("radiogroup", { name: "Day of the month" }).getByRole("radio", { name: "Day 1", exact: true }).click()
  await dialog.getByRole("radiogroup", { name: "First charge" }).getByRole("radio", { name: /^Dec 1/ }).click()
  await dialog.getByRole("button", { name: /^Tag/ }).click()
  await dialog.getByRole("button", { name: "New tag" }).click()
  await dialog.getByPlaceholder("Tag name").fill("Housing")
  await dialog.getByRole("button", { name: "Add tag" }).click()
  await dialog.getByRole("button", { name: "Add · $1,500 every month" }).click()
  await expect(dialog).toHaveCount(0)

  // The detail says what it is.
  await openRent(page)
  await expect(page.getByTestId("recurring-split")).toHaveText("Your share of $3,000 · the rest is owed to you each month")
  await page.keyboard.press("Escape")

  // December's rent logs as a split: the share counts, the rest is owed.
  await openSettings(page)
  await openActivity(page)
  await expect(page.getByTestId("activity-month-total")).toHaveText("$1,500.00")
  const rent = page.getByRole("main").getByRole("region", { name: "Transactions" }).getByRole("button", { name: /Rent/ })
  await expect(rent).toContainText("Owed $1,500.00")
  await expect(rent).toContainText("of $3,000.00")
  await expect(page.getByTestId("activity-owed")).toContainText("$1,500.00")

  // Changing the rule to count it as paid back each month.
  await openSettings(page)
  await page.getByRole("link", { name: /^Recurring/ }).filter({ visible: true }).first().click()
  await openRent(page)
  const detail = page.getByRole("dialog", { name: "Rent" })
  await detail.getByRole("button", { name: "Edit" }).click()
  const edit = page.getByRole("dialog", { name: "Edit Rent" })
  await expect(edit.getByLabel("Amount you pay", { exact: true })).toHaveValue("3000.00")
  // December has logged, so the change starts in January; turning Split off would be a change too.
  await expect(edit.getByRole("button", { name: "Save · from January" })).toBeDisabled()
  await edit.getByRole("radio", { name: "Count it as paid back each month" }).click()
  await edit.getByRole("button", { name: "Save · from January" }).click()
  await expect(edit).toHaveCount(0)
})
