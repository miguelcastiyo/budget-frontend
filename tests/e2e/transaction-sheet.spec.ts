import { expect, test, type Page } from "@playwright/test"
import { openActivity, openInsights, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

const primaryNav = (page: Page) => page.getByRole("navigation", { name: "Primary", exact: true })

test("Add opens in place on any screen, keeps the draft across screens, and refreshes the screen after saving", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  await page.setViewportSize({ width: 375, height: 667 })

  await openSettings(page)
  await primaryNav(page).getByRole("button", { name: "Log transaction" }).click()
  let editor = page.getByRole("dialog", { name: "New transaction" })
  await expect(editor).toBeVisible()
  await expect(page).toHaveURL(/\/settings$/)
  await editor.getByLabel("Amount", { exact: true }).fill("23.10")
  await editor.getByLabel("Description", { exact: true }).fill("Lunch")
  await page.keyboard.press("Escape")
  await expect(editor).toHaveCount(0)

  await openInsights(page)
  await expect(page.getByText("No spending found for this range.")).toBeVisible()
  await primaryNav(page).getByRole("button", { name: "Log transaction" }).click()
  editor = page.getByRole("dialog", { name: "New transaction" })
  await expect(page).toHaveURL(/\/insights$/)
  await expect(editor.getByLabel("Amount", { exact: true })).toHaveValue("23.10")
  await expect(editor.getByLabel("Description", { exact: true })).toHaveValue("Lunch")

  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Food")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
  await expect(page).toHaveURL(/\/insights$/)
  await expect(page.getByText("No spending found for this range.")).toHaveCount(0)
})

test("on a phone the add sheet moves you along: Amount first, Enter on Description, and the button leads to what's missing", async ({ page }) => {
  test.setTimeout(120000)
  await setupEncryptedFixture(page, false)
  await page.setViewportSize({ width: 393, height: 852 })
  await openSettings(page)

  const open = async () => {
    await primaryNav(page).getByRole("button", { name: "Log transaction" }).click()
    const sheet = page.getByRole("dialog", { name: "New transaction" })
    await expect(sheet).toBeVisible()
    return sheet
  }
  let editor = await open()
  const amount = editor.getByLabel("Amount", { exact: true })
  const description = editor.getByLabel("Description", { exact: true })
  const tagSection = editor.locator("[data-highlight]")
  await expect(amount).toBeFocused()

  // The button names the first empty field and takes you to it.
  await description.focus()
  await editor.getByRole("button", { name: "Enter amount" }).click()
  await expect(amount).toBeFocused()
  await amount.fill("18.50")
  await editor.getByRole("button", { name: "Add description" }).click()
  await expect(description).toBeFocused()

  // Enter on Description goes on to the tag: the keyboard closes and the tag row is highlighted.
  await description.fill("Lunch")
  await description.press("Enter")
  await expect(description).not.toBeFocused()
  await expect(tagSection).toHaveCount(1)
  await expect(tagSection).toHaveCount(0, { timeout: 5000 })
  await editor.getByRole("button", { name: "Choose tag" }).click()
  await expect(tagSection).toHaveCount(1)
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Food")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)

  // Next time, Enter takes the grey completion with its previous setup, and nothing below moves while typing.
  editor = await open()
  await amount.fill("12.00")
  await description.click()
  // Log again offers Lunch while Description is empty, and goes at the first letter.
  await expect(editor.getByRole("button", { name: /^Log Lunch again/ })).toBeVisible()
  await description.pressSequentially("L")
  await expect(editor.getByTestId("log-again")).toHaveCount(0)
  // The matches float over the form: nothing below moves when they appear.
  const tagLabel = editor.getByText("Tag", { exact: true })
  const before = (await tagLabel.boundingBox())?.y
  await description.pressSequentially("u")
  await expect(editor.getByRole("button", { name: /^Use Lunch: Food/ })).toBeVisible()
  expect((await tagLabel.boundingBox())?.y).toBe(before)
  // The grey completion shows only while Description has focus: after moving on, the field shows what it holds.
  const completion = editor.getByTestId("description-completion")
  await expect(completion).toHaveText("Lunch")
  await amount.focus()
  await expect(completion).toHaveCount(0)
  await expect(description).toHaveValue("Lu")
  await description.focus()
  await expect(completion).toHaveText("Lunch")
  await description.press("Enter")
  await expect(description).toHaveValue("Lunch")
  await expect(editor.getByRole("radiogroup", { name: "Choose a tag" }).getByRole("radio", { name: "Food" })).toHaveAttribute("aria-checked", "true")
  await expect(editor.getByRole("button", { name: "Add · $12.00" })).toBeVisible()

  // With everything filled in, Enter on Description saves.
  await description.focus()
  await description.press("Enter")
  await expect(editor).toHaveCount(0)
})

test("logging again: one tap fills the setup, the category follows the tag, More finds every tag, and Undo takes it back", async ({ page }) => {
  test.setTimeout(120000)
  await setupEncryptedFixture(page, false)
  await page.setViewportSize({ width: 393, height: 852 })
  await openActivity(page)
  const open = async () => {
    await primaryNav(page).getByRole("button", { name: "Log transaction" }).click()
    const sheet = page.getByRole("dialog", { name: "New transaction" })
    await expect(sheet).toBeVisible()
    return sheet
  }
  const snackbar = page.getByTestId("snackbar")

  // The first time: nothing to log again yet. Coffee, filed under Wants, on Visa.
  let editor = await open()
  await expect(editor.getByTestId("log-again")).toHaveCount(0)
  await editor.getByLabel("Amount", { exact: true }).fill("4.50")
  await editor.getByLabel("Description", { exact: true }).fill("Blue Bottle")
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Coffee")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await expect(editor.getByText("Counts as Needs")).toBeVisible()
  await editor.getByRole("button", { name: "Change" }).click()
  await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Wants" }).click()
  await editor.getByRole("button", { name: /^Card/ }).click()
  await editor.getByRole("button", { name: "New card" }).click()
  await editor.getByPlaceholder("Card name").fill("Visa")
  await editor.getByRole("button", { name: "Add card" }).click()
  await editor.getByRole("button", { name: "Add · $4.50" }).click()
  await expect(editor).toHaveCount(0)
  await expect(snackbar).toContainText("Added Blue Bottle · $4.50")
  await expect(snackbar.getByRole("button", { name: "Undo" })).toBeVisible()

  // Log again: one tap fills description, tag, category and card; the amount is next.
  editor = await open()
  await editor.getByRole("button", { name: /^Log Blue Bottle again: Coffee · Wants · Visa/ }).click()
  await expect(editor.getByLabel("Description", { exact: true })).toHaveValue("Blue Bottle")
  await expect(editor.getByRole("radiogroup", { name: "Choose a tag" }).getByRole("radio", { name: "Coffee" })).toHaveAttribute("aria-checked", "true")
  await expect(editor.getByText("Counts as Wants")).toBeVisible()
  await expect(editor.getByRole("button", { name: /^Card/ })).toContainText("Visa")
  await expect(editor.getByLabel("Amount", { exact: true })).toBeFocused()
  await editor.getByLabel("Amount", { exact: true }).fill("5.25")
  await editor.getByRole("button", { name: "Add · $5.25" }).click()
  await expect(editor).toHaveCount(0)

  // Picking Coffee by hand brings its usual category too; More finds a tag by name.
  editor = await open()
  await editor.getByLabel("Amount", { exact: true }).fill("3.00")
  await editor.getByLabel("Description", { exact: true }).fill("Beans")
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Groceries")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: "All tags" }).click()
  const picker = page.getByRole("dialog", { name: "Choose tag" })
  await expect(picker.getByRole("list", { name: "Tags" }).getByRole("button")).toHaveCount(2)
  await picker.getByLabel("Search tags").fill("cof")
  await expect(picker.getByRole("list", { name: "Tags" }).getByRole("button")).toHaveCount(1)
  await expect(picker.getByRole("button", { name: /Coffee/ })).toContainText("Wants")
  await picker.getByRole("button", { name: /Coffee/ }).click()
  await expect(picker).toHaveCount(0)
  await expect(editor.getByRole("radiogroup", { name: "Choose a tag" }).getByRole("radio", { name: "Coffee" })).toHaveAttribute("aria-checked", "true")
  await expect(editor.getByText("Counts as Wants")).toBeVisible()
  await editor.getByRole("button", { name: "Add · $3.00" }).click()
  await expect(editor).toHaveCount(0)

  // The new row is tinted where it landed; Undo removes it.
  const list = page.getByRole("main")
  await expect(list.locator("[data-just-added]")).toContainText("Beans")
  await expect(snackbar).toContainText("Added Beans · $3.00")
  await snackbar.getByRole("button", { name: "Undo" }).click()
  await expect(snackbar).toContainText("Removed Beans")
  await expect(list.getByRole("button", { name: /Beans/ })).toHaveCount(0)
  await expect(list.getByRole("button", { name: /Blue Bottle/ })).toHaveCount(2)
})

test("on a narrow phone, Log again and Tag each stay on one scrolling row inside the sheet", async ({ page }) => {
  test.setTimeout(120000)
  await setupEncryptedFixture(page, false)
  await page.setViewportSize({ width: 320, height: 640 })
  await openActivity(page)
  const open = async () => {
    await primaryNav(page).getByRole("button", { name: "Log transaction" }).click()
    const sheet = page.getByRole("dialog", { name: "New transaction" })
    await expect(sheet).toBeVisible()
    return sheet
  }

  // Three places, each with its own long tag, so Log again has three chips and the tags wrap.
  for (const [expense, tag] of [["Blue Bottle Coffee", "Coffee shops"], ["Trader Joe's", "Groceries and household"], ["Corner Laundromat", "Laundry"]]) {
    const editor = await open()
    await editor.getByLabel("Amount", { exact: true }).fill("4.50")
    await editor.getByLabel("Description", { exact: true }).fill(expense)
    await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
    await editor.getByRole("button", { name: "New tag" }).click()
    await editor.getByPlaceholder("Tag name").fill(tag)
    await editor.getByRole("button", { name: "Add tag" }).click()
    await editor.getByRole("button", { name: "Add · $4.50" }).click()
    await expect(editor).toHaveCount(0)
  }

  const editor = await open()
  const logAgain = editor.getByTestId("log-again").getByRole("listitem")
  await expect(logAgain).toHaveCount(3)
  // The row scrolls inside the sheet instead of widening it.
  const logAgainBox = await editor.getByTestId("log-again").boundingBox()
  expect(logAgainBox!.x).toBeGreaterThanOrEqual(0)
  expect(logAgainBox!.x + logAgainBox!.width).toBeLessThanOrEqual(320)
  const tops = await logAgain.evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1)

  // Tags work the same way: one row of chips that scrolls, with More pinned inside the screen.
  const tagRow = editor.getByRole("radiogroup", { name: "Choose a tag" })
  // Measured in one read, so the sheet's slide-in can't move things between measurements.
  const tagLayout = await editor.getByTestId("tag-chips").evaluate((wrap) => {
    const row = wrap.querySelector<HTMLElement>('[role="radiogroup"]')!
    const more = wrap.querySelector<HTMLElement>('button[aria-label="All tags"]')!.getBoundingClientRect()
    return {
      tops: [...row.querySelectorAll('[role="radio"]'), wrap.querySelector('button[aria-label="All tags"]')!].map((chip) => Math.round(chip.getBoundingClientRect().top)),
      scrolls: row.scrollWidth > row.clientWidth,
      moreRight: more.right,
    }
  })
  expect(tagLayout.tops).toHaveLength(4)
  expect(new Set(tagLayout.tops).size).toBe(1)
  expect(tagLayout.scrolls).toBe(true)
  expect(tagLayout.moreRight).toBeLessThanOrEqual(320)

  // A tag past the edge scrolls into view when it is picked.
  await editor.getByRole("button", { name: "All tags" }).click()
  await page.getByRole("dialog", { name: "Choose tag" }).getByRole("button", { name: /Laundry/ }).click()
  const laundry = tagRow.getByRole("radio", { name: "Laundry" })
  await expect(laundry).toHaveAttribute("aria-checked", "true")
  await expect.poll(async () => {
    const [chip, row] = await Promise.all([laundry.boundingBox(), tagRow.boundingBox()])
    return chip!.x >= row!.x - 1 && chip!.x + chip!.width <= row!.x + row!.width + 1
  }).toBe(true)
})

test("the Insights empty state opens the sheet without leaving Insights", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  await openInsights(page)
  await page.getByRole("button", { name: "Add transaction", exact: true }).click()
  await expect(page.getByRole("dialog", { name: "New transaction" })).toBeVisible()
  await expect(page).toHaveURL(/\/insights$/)
})

test("Add with a locked Vault asks to unlock, then opens the sheet", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  await page.setViewportSize({ width: 375, height: 667 })
  // A reload locks the Vault; Settings stays reachable while locked.
  await page.goto("/settings")
  await expect(page.getByText("Appearance", { exact: true })).toBeVisible({ timeout: 20000 })

  await primaryNav(page).getByRole("button", { name: "Log transaction" }).click()
  await page.getByRole("button", { name: "Use Vault passphrase" }).click()
  await page.getByLabel("Vault passphrase", { exact: true }).fill("test v2 vault password 2026")
  await page.getByRole("button", { name: "Unlock Vault" }).click()

  await expect(page.getByRole("dialog", { name: "New transaction" })).toBeVisible({ timeout: 20000 })
  await expect(page).toHaveURL(/\/transactions(\?(?!.*add=1).*)?$/)
})

test("removing a sign-in method asks for confirmation inside the profile dialog", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  let methods = [
    { type: "password", provider_email: null, connected_at: null, last_used_at: null, can_remove: true },
    { type: "google", provider_email: "tester@example.test", connected_at: null, last_used_at: null, can_remove: true },
  ]
  const removals: string[] = []
  // Registered after the fixture, so these handlers take precedence.
  await page.route("**/api/v1/me/auth-methods**", async (route) => {
    const request = route.request()
    if (request.method() === "DELETE") {
      const type = new URL(request.url()).pathname.split("/").at(-1)!
      removals.push(type)
      methods = methods.filter((method) => method.type !== type).map((method) => ({ ...method, can_remove: false }))
    }
    await route.fulfill({ json: { methods } })
  })
  let nativeDialogs = 0
  page.on("dialog", (dialog) => { nativeDialogs++; void dialog.dismiss() })

  await openSettings(page)
  await page.reload()
  await expect(page.getByText("Appearance", { exact: true })).toBeVisible({ timeout: 20000 })
  await page.getByRole("button", { name: /Tester/ }).filter({ visible: true }).first().click()
  const profile = page.getByRole("dialog", { name: "Edit profile" })
  await expect(profile.getByText("tester@example.test")).toBeVisible()

  await profile.getByRole("button", { name: "Remove" }).nth(1).click()
  const confirm = profile.getByRole("group", { name: "Remove Google sign-in" })
  await expect(confirm.getByText("Your Budget account and data will not be deleted.")).toBeVisible()
  await confirm.getByRole("button", { name: "Cancel" }).click()
  await expect(confirm).toHaveCount(0)
  expect(removals).toEqual([])

  await profile.getByRole("button", { name: "Remove" }).nth(1).click()
  await profile.getByRole("group", { name: "Remove Google sign-in" }).getByRole("button", { name: "Remove" }).click()
  // Done: the tray closes and the snackbar says what changed.
  await expect(profile).toHaveCount(0)
  await expect(page.getByTestId("snackbar")).toHaveText("Google sign-in removed")
  expect(removals).toEqual(["google"])
  expect(nativeDialogs).toBe(0)
})

test("Enter twice while saving saves once, and Enter on an unchanged edit saves nothing", async ({ page }) => {
  test.setTimeout(90000)
  const fixture = await setupEncryptedFixture(page, false)
  await page.setViewportSize({ width: 375, height: 667 })
  // A slow save leaves time for a second Enter.
  await page.route("**/api/v1/me/encrypted-records/batch", async (route) => { await new Promise((resolve) => setTimeout(resolve, 800)); await route.fallback() })

  await primaryNav(page).getByRole("button", { name: "Log transaction" }).click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill("9.00")
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Food")
  await editor.getByRole("button", { name: "Add tag" }).click()
  const description = editor.getByLabel("Description", { exact: true })
  await description.fill("Bagel")
  await expect(editor.getByRole("radiogroup", { name: "Choose a tag" }).getByRole("radio", { name: "Food" })).toHaveAttribute("aria-checked", "true")
  await expect(editor.getByRole("button", { name: /^Add · / })).toBeEnabled()
  const before = fixture.bodies.length
  await description.press("Enter")
  await expect(editor.getByRole("button", { name: /Saving|Adding/ })).toBeVisible()
  await description.press("Enter")
  await expect(editor).toHaveCount(0)
  expect(fixture.bodies.length - before).toBe(1)

  await page.getByRole("link", { name: /^(Transactions|Activity)$/ }).filter({ visible: true }).first().click()
  await page.getByRole("main").getByRole("button", { name: /Bagel/ }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click()
  const edit = page.getByRole("dialog", { name: "Edit transaction" })
  await expect(edit.getByRole("button", { name: /Save changes/i })).toBeDisabled()
  const saved = fixture.bodies.length
  await edit.getByLabel("Description", { exact: true }).press("Enter")
  await page.waitForTimeout(500)
  await expect(edit).toBeVisible()
  expect(fixture.bodies.length).toBe(saved)
})
