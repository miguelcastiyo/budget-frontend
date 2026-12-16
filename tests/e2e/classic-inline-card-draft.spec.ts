import { expect, test } from "@playwright/test"
import { setupEncryptedFixture } from "./encrypted-fixture"

test("Classic keeps a transaction draft when an inline card is created", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  await page.getByRole("link", { name: "Settings", exact: true }).filter({ visible: true }).first().click()
  await page.setViewportSize({ width: 375, height: 667 })
  await page.getByRole("navigation", { name: "Primary", exact: true }).getByRole("button", { name: "Log transaction" }).click()

  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill("42.75")
  await editor.getByLabel("Description", { exact: true }).fill("Train pass")
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Travel")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: "Change" }).click()
  await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Wants" }).click()
  await expect(editor.getByText("Counts as Wants")).toBeVisible()
  // The detail rows open in place and say what they hold.
  await editor.getByRole("button", { name: /^Date/ }).click()
  await editor.getByRole("radiogroup", { name: "Date" }).getByRole("radio", { name: "Yesterday" }).click()
  await expect(editor.getByRole("button", { name: /^Date/ })).toContainText("Yesterday")
  await editor.getByRole("button", { name: /^Note/ }).click()
  await editor.getByLabel("Note", { exact: true }).fill("Weekend trip")
  await editor.getByRole("button", { name: /^Card/ }).click()
  await editor.getByRole("button", { name: "New card" }).click()
  await editor.getByPlaceholder("Card name").fill("Travel card")
  await editor.getByRole("button", { name: "Add card" }).click()

  await expect(editor.getByRole("radiogroup", { name: "Choose a card" }).getByRole("radio", { name: "Travel card" })).toHaveAttribute("aria-checked", "true")
  await expect(editor.getByRole("button", { name: /^Card/ })).toContainText("Travel card")
  await expect(editor.getByLabel("Amount", { exact: true })).toHaveValue("42.75")
  await expect(editor.getByLabel("Description", { exact: true })).toHaveValue("Train pass")
  await expect(editor.getByText("Counts as Wants")).toBeVisible()
  await expect(editor.getByLabel("Note", { exact: true })).toHaveValue("Weekend trip")
  await expect(editor.getByRole("button", { name: /^Note/ })).toHaveAttribute("aria-expanded", "true")
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
})

test("an unsaved transaction draft survives dismissing the editor and clears after saving", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  const openEditor = async () => {
    await page.getByRole("button", { name: "Add Transaction" }).filter({ visible: true }).first().click()
    return page.getByRole("dialog", { name: "New transaction" })
  }

  let editor = await openEditor()
  await editor.getByLabel("Amount", { exact: true }).fill("18.40")
  await editor.getByLabel("Description", { exact: true }).fill("Bakery")
  await page.keyboard.press("Escape")
  await expect(editor).toHaveCount(0)

  editor = await openEditor()
  await expect(editor.getByLabel("Amount", { exact: true })).toHaveValue("18.40")
  await expect(editor.getByLabel("Description", { exact: true })).toHaveValue("Bakery")
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Food")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)

  editor = await openEditor()
  await expect(editor.getByLabel("Amount", { exact: true })).toHaveValue("")
  await expect(editor.getByLabel("Description", { exact: true })).toHaveValue("")
})
