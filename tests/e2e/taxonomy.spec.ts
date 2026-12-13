import { expect, test, type Page } from "@playwright/test"
import { openActivity, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

const DEC_11 = new Date("2026-12-11T09:00:00")

async function openEditor(page: Page, description: string, amount: string) {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New Transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  return editor
}

async function newTag(editor: ReturnType<Page["getByRole"]>, tag: string) {
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill(tag)
  await editor.getByRole("button", { name: "Add tag" }).click()
}

async function save(editor: ReturnType<Page["getByRole"]>) {
  await editor.getByRole("button", { name: "Add Transaction", exact: true }).click()
  await expect(editor).toHaveCount(0)
}

/** Settings from anywhere: the management pages have a back link in place of the desktop nav. */
async function toSettings(page: Page) {
  const back = page.getByRole("button", { name: "Back to settings" })
  const nav = page.getByRole("link", { name: "Settings", exact: true }).filter({ visible: true }).first()
  // Wait for the page to settle (a closing sheet hides the page from the accessibility tree for a moment).
  await expect(back.or(nav).first()).toBeVisible()
  if (await back.isVisible()) {
    await back.click()
    await expect(page).toHaveURL(/\/settings$/)
  } else {
    await openSettings(page)
  }
}

async function openManagement(page: Page, name: "Tags" | "Contexts" | "Cards") {
  await toSettings(page)
  await page.getByRole("link", { name: new RegExp(`^${name}`) }).click()
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible()
}

const list = (page: Page, name: string) => page.getByRole("region", { name })
const item = (page: Page, region: string, name: string) => list(page, region).getByRole("button", { name: new RegExp(`^${name}`) })

test("tags: each row says what it is used for, one sheet renames it, and a tag in use is moved before it goes", async ({ page }) => {
  test.setTimeout(120000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, false)
  await openActivity(page)
  let editor = await openEditor(page, "Groceries", "62.10")
  await newTag(editor, "Food")
  await save(editor)
  editor = await openEditor(page, "Coffee", "6.50")
  await newTag(editor, "Dining")
  await save(editor)

  await openManagement(page, "Tags")
  // A new tag from the page, with nothing on it yet.
  await page.getByRole("button", { name: "New tag" }).click()
  let sheet = page.getByRole("dialog", { name: "New tag" })
  await sheet.getByPlaceholder("Tag name").fill("Travel")
  await sheet.getByRole("button", { name: "Add tag" }).click()
  await expect(sheet).toHaveCount(0)

  // A to Z, each with what it is used for.
  await expect(list(page, "Tags").getByRole("button")).toHaveText([/^Dining/, /^Food/, /^Travel/])
  await expect(item(page, "Tags", "Dining")).toContainText("1 transaction · last Dec 11")
  await expect(item(page, "Tags", "Travel")).toContainText("Not used yet")
  await expect(page.getByText("3 tags · A to Z.")).toBeVisible()

  // Rename and change the icon; Save wakes up only on a change.
  await item(page, "Tags", "Dining").click()
  sheet = page.getByRole("dialog", { name: "Dining" })
  const usage = sheet.getByRole("definition")
  await expect(sheet.getByLabel("Usage")).toContainText("This month")
  await expect(usage.first()).toHaveText("$6.50 · 1 transaction")
  await expect(sheet.getByRole("button", { name: "Save" })).toBeDisabled()
  await sheet.getByLabel("Tag name").fill("Dining out")
  await sheet.getByRole("radio", { name: "Use Coffee icon" }).click()
  await sheet.getByRole("button", { name: "Save" }).click()
  await expect(sheet).toHaveCount(0)
  await expect(item(page, "Tags", "Dining out")).toBeVisible()
  await item(page, "Tags", "Dining out").click()
  sheet = page.getByRole("dialog", { name: "Dining out" })
  await expect(sheet.getByRole("radio", { name: "Use Coffee icon" })).toHaveAttribute("aria-checked", "true")

  // See in Activity opens every date, filtered to the tag.
  await sheet.getByRole("link", { name: "See in Activity" }).click()
  await expect(page).toHaveURL(/\/transactions\?tag_id=[^&]+&when=all/)
  const activity = page.getByRole("main").getByRole("region", { name: "Transactions" })
  await expect(activity.getByRole("button", { name: /Coffee/ })).toBeVisible()
  await expect(activity.getByRole("button", { name: /Groceries/ })).toHaveCount(0)

  // An unused tag just asks to confirm.
  await openManagement(page, "Tags")
  await item(page, "Tags", "Travel").click()
  await page.getByRole("dialog", { name: "Travel" }).getByRole("button", { name: "Remove" }).click()
  sheet = page.getByRole("dialog", { name: "Remove Travel" })
  await expect(sheet).toContainText("Nothing uses Travel.")
  await sheet.getByRole("button", { name: "Remove tag" }).click()
  await expect(sheet).toHaveCount(0)
  await expect(item(page, "Tags", "Travel")).toHaveCount(0)

  // A tag in use has to go somewhere first.
  await item(page, "Tags", "Food").click()
  await page.getByRole("dialog", { name: "Food" }).getByRole("button", { name: "Remove" }).click()
  sheet = page.getByRole("dialog", { name: "Remove Food" })
  await expect(sheet).toContainText("1 transaction uses Food.")
  await expect(sheet.getByRole("radio", { name: "No tag" })).toHaveCount(0)
  await expect(sheet.getByRole("button", { name: "Pick a tag" })).toBeDisabled()
  await sheet.getByRole("radio").first().check()
  await sheet.getByRole("button", { name: "Move 1 to Dining out and remove" }).click()
  await expect(sheet).toHaveCount(0)
  await expect(list(page, "Tags").getByRole("button")).toHaveText([/^Dining out/])
  await expect(item(page, "Tags", "Dining out")).toContainText("2 transactions")

  // Activity shows the groceries under the tag they moved to.
  await toSettings(page)
  await openActivity(page)
  await expect(page.getByRole("main").getByRole("region", { name: "Transactions" }).getByRole("button", { name: /Groceries/ })).toContainText("Dining out")
})

test("contexts and cards: totals and dates, removal can clear, and the default is set from the sheet", async ({ page }) => {
  test.setTimeout(120000)
  await page.clock.setFixedTime(DEC_11)
  await setupEncryptedFixture(page, false)

  await openManagement(page, "Contexts")
  await page.getByRole("button", { name: "New context" }).click()
  const created = page.getByRole("dialog", { name: "New context" })
  await created.getByPlaceholder("Context name").fill("Japan trip")
  await created.getByRole("button", { name: "Add context" }).click()
  await expect(created).toHaveCount(0)
  await expect(item(page, "Contexts", "Japan trip")).toContainText("Not used yet")

  await toSettings(page)
  await openActivity(page)
  const editor = await openEditor(page, "Ramen", "18.40")
  await newTag(editor, "Dining")
  await editor.getByRole("button", { name: /More details/ }).click()
  await editor.getByRole("button", { name: "Choose a context for this transaction" }).click()
  await page.getByRole("dialog", { name: "Context" }).getByRole("button", { name: /Japan trip/ }).click()
  await editor.getByRole("button", { name: "New card" }).click()
  await editor.getByPlaceholder("Card name").fill("Amex")
  await editor.getByRole("button", { name: "Add card" }).click()
  await save(editor)

  await openManagement(page, "Contexts")
  await expect(item(page, "Contexts", "Japan trip")).toContainText("$18.40 · 1 transaction · Dec 11")
  await item(page, "Contexts", "Japan trip").click()
  await page.getByRole("dialog", { name: "Japan trip" }).getByRole("button", { name: "Remove" }).click()
  const remove = page.getByRole("dialog", { name: "Remove Japan trip" })
  await remove.getByRole("radio", { name: /No context/ }).check()
  await remove.getByRole("button", { name: "Clear 1 and remove" }).click()
  await expect(remove).toHaveCount(0)
  await expect(page.getByText("No contexts yet")).toBeVisible()

  // Cards: this month's spend, and the default chosen in the sheet.
  await openManagement(page, "Cards")
  await expect(item(page, "Cards", "Amex")).toContainText("$18.40 this month")
  await page.getByRole("button", { name: "New card" }).click()
  const newCard = page.getByRole("dialog", { name: "New card" })
  await newCard.getByPlaceholder("Card name (e.g., Chase Sapphire)").fill("Debit")
  await newCard.getByPlaceholder("Card name (e.g., Chase Sapphire)").press("Enter")
  await expect(newCard).toHaveCount(0)
  await expect(item(page, "Cards", "Debit")).toContainText("Not used yet")

  await item(page, "Cards", "Debit").click()
  const card = page.getByRole("dialog", { name: "Debit" })
  await card.getByRole("button", { name: "Use as default" }).click()
  await expect(card).toContainText("Default. It comes first when you pick a card.")
  await page.keyboard.press("Escape")
  await expect(list(page, "Cards").getByRole("button")).toHaveText([/^Debit\s*Default · Not used yet/, /^Amex/])

  // And it can stop being the default.
  await item(page, "Cards", "Debit").click()
  await card.getByRole("button", { name: "Stop using as default" }).click()
  await expect(card.getByRole("button", { name: "Use as default" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(list(page, "Cards").getByRole("button")).toHaveText([/^Amex/, /^Debit\s*Not used yet/])
})
