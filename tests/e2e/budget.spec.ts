import { expect, test, type Locator, type Page } from "@playwright/test"
import { openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

async function openBudget(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00"))
  await setupEncryptedFixture(page, false)
  await openSettings(page)
  await page.locator("main").getByRole("link", { name: /^Budget/ }).click()
  await expect(page).toHaveURL(/\/settings\/budget\?month=2026-12$/)
}

const sheet = (page: Page) => page.getByRole("dialog", { name: "Edit budget" })
const changes = (page: Page) => page.getByRole("region", { name: "Changes" })
const saveButton = (dialog: Locator) => dialog.getByRole("button", { name: /^Save · starts/ })

async function setUpPlan(page: Page, income: string) {
  await page.getByRole("button", { name: "Set up your plan" }).click()
  const dialog = sheet(page)
  await dialog.getByLabel("Monthly take-home income").fill(income)
  await saveButton(dialog).click()
  await expect(dialog).toHaveCount(0)
}

test("Budget: set up a first plan, schedule a change for next month, and open it", async ({ page }) => {
  test.setTimeout(90000)
  await openBudget(page)

  await expect(page.getByRole("heading", { name: "No plan for December 2026 yet" })).toBeVisible()
  await page.getByRole("button", { name: "Set up your plan" }).click()
  const dialog = sheet(page)
  await expect(dialog.getByTestId("budget-save-reason")).toHaveText("Enter your income to save")
  await expect(saveButton(dialog)).toBeDisabled()
  await expect(dialog.getByRole("radio", { name: /^December 2026/ })).toBeChecked()
  await expect(dialog.getByRole("radio", { name: /^December 2026/ })).toHaveAccessibleName(/Your first plan\./)
  await dialog.getByLabel("Monthly take-home income").fill("9100")
  await expect(saveButton(dialog)).toHaveText("Save · starts December 2026")
  await saveButton(dialog).click()
  await expect(dialog).toHaveCount(0)

  await expect(page.getByRole("status").filter({ hasText: "Budget saved" })).toBeVisible()
  await expect(page.getByTestId("budget-income")).toHaveText("$9,100")
  await expect(page.getByTestId("budget-part-needs")).toContainText("Needs 50%")
  await expect(page.getByTestId("budget-part-needs")).toContainText("$4,550")
  await expect(page.getByTestId("budget-part-savings")).toContainText("$1,820")
  await expect(page.getByRole("region", { name: "Monthly income" })).toContainText("Since December 2026")
  await expect(changes(page).getByRole("link")).toHaveCount(1)
  await expect(changes(page).getByRole("link").first()).toContainText("Since December 2026")
  await expect(changes(page).getByRole("link").first()).toContainText("$9,100 · 50/30/20")
  await expect(changes(page).getByRole("link").first()).toContainText("This month")

  // Saving the same plan over December changes nothing; starting in January is a new plan.
  await page.getByRole("button", { name: "Edit", exact: true }).click()
  await expect(dialog.getByTestId("budget-save-reason")).toHaveText("No changes to save")
  await dialog.getByRole("radio", { name: /^January 2027/ }).check()
  await expect(dialog.getByRole("radio", { name: /^January 2027/ })).toHaveAccessibleName(/December 2026 keeps its current plan\./)
  await dialog.getByLabel("Monthly take-home income").fill("9400")
  await expect(saveButton(dialog)).toHaveText("Save · starts January 2027")
  await saveButton(dialog).click()
  await expect(dialog).toHaveCount(0)

  await expect(page.getByRole("status").filter({ hasText: "Budget saved · starts January 2027" })).toBeVisible()
  await expect(page.getByTestId("budget-income")).toHaveText("$9,100", { timeout: 10000 })
  await expect(page.getByTestId("budget-next-change")).toHaveText("Goes up to $9,400 in January 2027")
  const rows = changes(page).getByRole("link")
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText("From January 2027")
  await expect(rows.nth(0)).toContainText("Scheduled")
  await expect(rows.nth(1)).toContainText("December 2026")
  await expect(rows.nth(1)).toContainText("This month")

  // The scheduled change opens; the arrows stop one month ahead.
  await rows.nth(0).click()
  await expect(page).toHaveURL(/month=2027-01$/)
  await expect(page.getByTestId("budget-income")).toHaveText("$9,400")
  await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled()
  await page.getByRole("button", { name: "Edit", exact: true }).click()
  await expect(dialog.getByRole("radio")).toHaveCount(1)
  await expect(dialog.getByRole("radio", { name: /^January 2027/ })).toHaveAccessibleName(/Replaces the change you scheduled for January\./)
})

test("Budget: a dollar split must add up to income before it saves", async ({ page }) => {
  test.setTimeout(90000)
  await openBudget(page)
  await setUpPlan(page, "9100")

  await page.getByRole("button", { name: "Edit", exact: true }).click()
  const dialog = sheet(page)
  await dialog.getByRole("tab", { name: "By amount" }).click()
  await dialog.getByRole("spinbutton", { name: "Needs" }).fill("4430")
  await expect(dialog.getByText("$120.00 left to assign")).toBeVisible()
  await expect(dialog.getByTestId("budget-save-reason")).toHaveText("The split must add up to your income to save")
  await expect(saveButton(dialog)).toBeDisabled()

  await dialog.getByRole("spinbutton", { name: "Needs" }).fill("4550")
  await expect(saveButton(dialog)).toBeEnabled()
  await saveButton(dialog).click()
  await expect(dialog).toHaveCount(0)
  await expect(changes(page).getByRole("link").first()).toContainText("$9,100 · $4,550 / $2,730 / $1,820")
})

test("Budget: the plan card says what recurring items take from each part", async ({ page }) => {
  test.setTimeout(120000)
  await openBudget(page)
  await setUpPlan(page, "9100")

  await page.getByRole("link", { name: "Back to Settings" }).click()
  await page.locator("main").getByRole("link", { name: /^Recurring/ }).click()
  await expect(page).toHaveURL(/\/recurring\?from=(overview|activity|insights|settings)$/)
  await page.getByRole("button", { name: "New recurring", exact: true }).filter({ visible: true }).first().click()
  const recurring = page.getByRole("dialog", { name: "New recurring" })
  await recurring.getByLabel("Amount", { exact: true }).fill("1725.00")
  await recurring.getByLabel("Name").fill("Rent")
  await recurring.getByRole("radiogroup", { name: "Day of the month" }).getByRole("radio", { name: "Day 27", exact: true }).click()
  await recurring.getByRole("button", { name: /^Tag/ }).click()
  await recurring.getByRole("button", { name: "New tag" }).click()
  await recurring.getByPlaceholder("Tag name").fill("Housing")
  await recurring.getByRole("button", { name: "Add tag" }).click()
  await recurring.getByRole("button", { name: /^Add · / }).click()
  await expect(recurring).toHaveCount(0)

  await openSettings(page)
  await page.locator("main").getByRole("link", { name: /^Budget/ }).click()
  await expect(page.getByTestId("budget-part-needs")).toContainText("$1,725 of it is recurring bills")
  await expect(page.getByTestId("budget-part-wants")).not.toContainText("recurring")
})
