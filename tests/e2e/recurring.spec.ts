import { expect, test, type Locator, type Page } from "@playwright/test"
import { openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"

test.use({ actionTimeout: 12000 })

async function start(page: Page, date = "2026-12-11") {
  await page.clock.setFixedTime(new Date(`${date}T12:00:00`))
  await setupEncryptedFixture(page, false)
  await openSettings(page)
  await openOverview(page)
}

async function openRecurring(page: Page) {
  await openSettings(page)
  await page.getByRole("link", { name: /^Recurring/ }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/recurring\?from=(overview|activity|insights|settings)$/)
  await expect(page.getByRole("heading", { name: "Recurring", exact: true })).toBeVisible()
}

async function pickTag(dialog: Locator, tag: string) {
  await dialog.getByRole("button", { name: /^Tag/ }).click()
  const existing = dialog.getByRole("radio", { name: tag, exact: true }).or(dialog.getByRole("button", { name: tag, exact: true }))
  if (await existing.first().isVisible().catch(() => false)) {
    await existing.first().click()
  } else {
    await dialog.getByRole("button", { name: "New tag" }).click()
    await dialog.getByPlaceholder("Tag name").fill(tag)
    await dialog.getByRole("button", { name: "Add tag" }).click()
  }
}

/** Amounts are typed as dollars with cents, e.g. "1725.00". `first` picks the first charge when given. */
async function addRecurring(page: Page, values: { name: string; amount: string; day: number | "last"; tag: string; first?: RegExp; category?: "Needs" | "Wants" | "Savings" }) {
  await page.getByRole("button", { name: "New recurring", exact: true }).filter({ visible: true }).first().click()
  const dialog = page.getByRole("dialog", { name: "New recurring" })
  await dialog.getByLabel("Amount", { exact: true }).fill(values.amount)
  await dialog.getByLabel("Name").fill(values.name)
  const days = dialog.getByRole("radiogroup", { name: "Day of the month" })
  await (values.day === "last" ? days.getByRole("radio", { name: "Last day" }) : days.getByRole("radio", { name: `Day ${values.day}`, exact: true })).click()
  if (values.first) await dialog.getByRole("radiogroup", { name: "First charge" }).getByRole("radio", { name: values.first }).click()
  if (values.category) await dialog.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: values.category }).click()
  await pickTag(dialog, values.tag)
  await dialog.getByRole("button", { name: /^Add · / }).click()
  await expect(dialog).toHaveCount(0)
}

const row = (page: Page, name: string) => page.getByRole("button", { name: `Open ${name}`, exact: true })
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true })

test("Recurring: add with the day grid, the month at a glance, detail, edit this month, pause, resume and end", async ({ page }) => {
  test.setTimeout(180000)
  await start(page)
  // Overview's row opens Recurring; with nothing set up it is the empty state.
  await page.getByRole("link", { name: "Open Recurring" }).click()
  await expect(page).toHaveURL(/\/recurring\?from=(overview|activity|insights|settings)$/)
  await expect(page.getByRole("heading", { name: "Bills that repeat, in one place" })).toBeVisible()

  await addRecurring(page, { name: "Rent", amount: "1725.00", day: 27, tag: "Housing" })

  // A day already past starts next month, so a bill paid this month isn't counted twice.
  await page.getByRole("button", { name: "New recurring", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "New recurring" })
  await dialog.getByRole("radiogroup", { name: "Day of the month" }).getByRole("radio", { name: "Day 1", exact: true }).click()
  await expect(dialog.getByRole("radiogroup", { name: "First charge" }).getByRole("radio", { name: /^Jan 1/ })).toHaveAttribute("aria-checked", "true")
  await expect(dialog).toContainText("Every month on the 1st")
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)

  // Starting it this month logs it straight away.
  await addRecurring(page, { name: "Gym", amount: "45.00", day: 1, tag: "Fitness", first: /^Dec 1/, category: "Wants" })

  const hero = section(page, "Every month")
  await expect(hero).toContainText("$1,770")
  await expect(hero).toContainText("2 bills and transfers")
  await expect(hero.getByRole("list", { name: "By category" })).toContainText("Needs$1,725")
  await expect(hero.getByRole("list", { name: "By category" })).toContainText("Wants$45")
  await expect(hero).toContainText("$45 paid · $1,725 to come")
  await expect(section(page, "Coming up")).toContainText("1 · $1,725")
  await expect(row(page, "Rent")).toContainText("Housing")
  const logged = section(page, "Logged this month")
  await expect(logged).toContainText("Gym")
  await expect(row(page, "Gym")).toHaveCount(0)
  await logged.getByRole("button", { name: /Logged this month/ }).click()
  await expect(row(page, "Gym")).toBeVisible()

  // Detail.
  await row(page, "Rent").click()
  let detail = page.getByRole("dialog", { name: "Rent" })
  await expect(detail).toContainText("$1,725 every month on the 27th")
  await expect(detail).toContainText("Next: Sunday, in 16 days")
  await expect(detail).toContainText("December 2026")

  // Edit from this month: the change applies now.
  await detail.getByRole("button", { name: "Edit" }).click()
  const edit = page.getByRole("dialog", { name: "Edit Rent" })
  await expect(edit.getByRole("button", { name: "Save · from December" })).toBeDisabled()
  await edit.getByRole("button", { name: /^Name/ }).click()
  await edit.getByLabel("Name", { exact: true }).fill("Apartment rent")
  await edit.getByRole("button", { name: "Save · from December" }).click()
  await expect(edit).toHaveCount(0)
  detail = page.getByRole("dialog", { name: "Apartment rent" })
  await expect(detail).toBeVisible()

  // Pause, then resume: the 27th is still ahead, so it resumes this month.
  await detail.getByRole("button", { name: "Pause" }).click()
  await expect(detail).toContainText("Nothing logs while it’s paused.")
  await page.keyboard.press("Escape")
  await expect(row(page, "Apartment rent")).toHaveCount(0)
  await expect(hero).toContainText("1 bill or transfer")
  await page.getByRole("link", { name: /^Paused · Apartment rent/ }).click()
  await expect(page).toHaveURL(/\/recurring\?view=paused&from=overview$/)
  await expect(section(page, "Paused")).toContainText("Apartment rent")
  await row(page, "Apartment rent").click()
  detail = page.getByRole("dialog", { name: "Apartment rent" })
  await detail.getByRole("button", { name: "Resume" }).click()
  await expect(detail).toContainText("Next: Sunday, in 16 days")
  await page.keyboard.press("Escape")
  await page.getByRole("link", { name: "Back to Recurring" }).click()
  await expect(row(page, "Apartment rent")).toBeVisible()

  // End after this month: this month's charge still logs, then it moves to Ended.
  await row(page, "Apartment rent").click()
  await page.getByRole("dialog", { name: "Apartment rent" }).getByRole("button", { name: "More for Apartment rent" }).click()
  const stop = page.getByRole("dialog", { name: "Stop Apartment rent?" })
  await expect(stop).toContainText("The Dec 27 charge still logs. Nothing after that.")
  await stop.getByRole("button", { name: /^End after December/ }).click()
  await expect(stop).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(row(page, "Apartment rent")).toContainText("Ends after December")
})

test("Recurring: edit from a later month schedules a change, and delete waits until it is undone", async ({ page }) => {
  test.setTimeout(150000)
  await start(page)
  await openRecurring(page)
  await addRecurring(page, { name: "Rent", amount: "1725.00", day: 27, tag: "Housing" })

  await row(page, "Rent").click()
  let detail = page.getByRole("dialog", { name: "Rent" })
  await detail.getByRole("button", { name: "Edit" }).click()
  const edit = page.getByRole("dialog", { name: "Edit Rent" })
  await edit.getByLabel("Amount", { exact: true }).fill("1800.00")
  await expect(edit).toContainText("Was $1,725")

  // Later opens a month picker; its year arrows work.
  const starting = edit.getByRole("radiogroup", { name: "Starting" })
  await starting.getByRole("radio", { name: /^Later/ }).click()
  await edit.getByRole("button", { name: /^Select month\. Current selection: February 2027/ }).click()
  const picker = page.getByRole("dialog", { name: "Select month" })
  await expect(picker).toContainText("2027")
  await picker.getByRole("button", { name: "Next year" }).click()
  await expect(picker).toContainText("2028")
  await picker.getByRole("button", { name: "Previous year" }).click()
  await expect(picker).toContainText("2027")
  await picker.getByRole("button", { name: "Mar", exact: true }).click()
  await expect(edit.getByRole("list", { name: "What changes" })).toContainText("Dec 27 – Feb 27$1,725")
  await expect(edit.getByRole("button", { name: "Save · from March 2027" })).toBeEnabled()

  await starting.getByRole("radio", { name: /^January/ }).click()
  await expect(edit.getByRole("list", { name: "What changes" })).toContainText("Jan 27 onward$1,800")
  await edit.getByRole("button", { name: "Save · from January" }).click()
  await expect(edit).toHaveCount(0)

  detail = page.getByRole("dialog", { name: "Rent" })
  const change = detail.getByRole("region", { name: "Scheduled change" })
  await expect(change).toContainText("Goes up to $1,800 in January")
  await expect(change).toContainText("December stays $1,725.")
  await expect(detail.getByRole("region", { name: "Price history" })).toContainText("From January 2027$1,800+4%")

  // Stop offers to undo the change first.
  await detail.getByRole("button", { name: "More for Rent" }).click()
  const stop = page.getByRole("dialog", { name: "Stop Rent?" })
  await expect(stop.getByRole("button", { name: /^Delete/ })).toBeDisabled()
  await expect(stop.getByRole("button", { name: /^End after December/ })).toBeDisabled()
  await stop.getByRole("button", { name: "Undo it" }).click()
  await expect(stop.getByRole("button", { name: /^End after December/ })).toBeEnabled()
  await expect(stop.getByRole("button", { name: /^Delete/ })).toBeEnabled()
  await stop.getByRole("button", { name: /^Delete/ }).click()
  const confirm = page.getByRole("dialog", { name: "Delete Rent?" })
  await confirm.getByRole("button", { name: "Delete" }).click()
  await expect(confirm).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "Bills that repeat, in one place" })).toBeVisible()
})

test("Recurring: the row shows a scheduled change, and Undo in the detail removes it", async ({ page }) => {
  test.setTimeout(120000)
  await start(page)
  await openRecurring(page)
  await addRecurring(page, { name: "Phone", amount: "65.00", day: 20, tag: "Phone" })
  await row(page, "Phone").click()
  await page.getByRole("dialog", { name: "Phone" }).getByRole("button", { name: "Edit" }).click()
  const edit = page.getByRole("dialog", { name: "Edit Phone" })
  await edit.getByRole("button", { name: /^Repeats/ }).click()
  await edit.getByRole("radiogroup", { name: "Day of the month" }).getByRole("radio", { name: "Last day" }).click()
  await edit.getByRole("radiogroup", { name: "Starting" }).getByRole("radio", { name: /^January/ }).click()
  await edit.getByRole("button", { name: "Save · from January" }).click()
  await expect(edit).toHaveCount(0)
  const detail = page.getByRole("dialog", { name: "Phone" })
  await expect(detail.getByRole("region", { name: "Scheduled change" })).toContainText("Moves to the last day in January")
  await page.keyboard.press("Escape")
  await expect(row(page, "Phone")).toContainText("Moves to the last day in January")
  await row(page, "Phone").click()
  await detail.getByRole("region", { name: "Scheduled change" }).getByRole("button", { name: "Undo" }).click()
  await expect(detail.getByRole("region", { name: "Scheduled change" })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(row(page, "Phone")).not.toContainText("January")
})

test("Recurring: /settings/recurring redirects, and ?start=1 opens New filled in", async ({ page }) => {
  test.setTimeout(120000)
  await start(page)
  const redirect = await page.request.get("/settings/recurring?start=1&expense=Music", { maxRedirects: 0 })
  expect(redirect.status()).toBe(307)
  expect(redirect.headers().location).toMatch(/\/recurring\?start=1&expense=Music&from=settings$/)

  await openRecurring(page)
  await page.evaluate(() => window.history.pushState(null, "", "/recurring?start=1&expense=Music&amount=11.99&category=wants&billing_day=9&starts_month=2027-01"))
  const dialog = page.getByRole("dialog", { name: "New recurring" })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel("Name")).toHaveValue("Music")
  await expect(dialog.getByLabel("Amount", { exact: true })).toHaveValue("11.99")
  await expect(dialog.getByRole("radiogroup", { name: "Day of the month" }).getByRole("radio", { name: "Day 9", exact: true })).toHaveAttribute("aria-checked", "true")
  await expect(dialog.getByRole("radiogroup", { name: "First charge" }).getByRole("radio", { name: /^Jan 9/ })).toHaveAttribute("aria-checked", "true")
  await expect(dialog.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Wants" })).toHaveAttribute("aria-checked", "true")
  await expect(page).toHaveURL(/\/recurring\?from=(overview|activity|insights|settings)$/)
})

async function addTransactionOn(page: Page, when: string, description: string, amount: string, tag: string) {
  await page.clock.setFixedTime(new Date(`${when}T12:00:00`))
  await openSettings(page)
  await openOverview(page)
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  const existing = editor.getByRole("radio", { name: tag, exact: true }).or(editor.getByRole("button", { name: tag, exact: true }))
  if (await existing.first().isVisible().catch(() => false)) {
    await existing.first().click()
  } else {
    await editor.getByRole("button", { name: "New tag" }).click()
    await editor.getByPlaceholder("Tag name").fill(tag)
    await editor.getByRole("button", { name: "Add tag" }).click()
  }
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
}

test("Recurring: charges that look recurring are suggested, and Not recurring hides one on this device", async ({ page }) => {
  test.setTimeout(240000)
  await start(page, "2026-09-03")
  for (const month of ["09", "10", "11"]) {
    await addTransactionOn(page, `2026-${month}-03`, "Water bill", "38.00", "Utilities")
    await addTransactionOn(page, `2026-${month}-14`, "Netflix", "15.49", "Streaming")
  }
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00"))
  await openRecurring(page)

  const found = section(page, "Found in your activity")
  await expect(found).toContainText("Netflix")
  await expect(found).toContainText("$15.49 on the 14th · 3 months in a row")
  await expect(found).toContainText("Water bill")

  await found.getByRole("button", { name: "Add Netflix" }).click()
  const dialog = page.getByRole("dialog", { name: "New recurring" })
  await expect(dialog.getByLabel("Name")).toHaveValue("Netflix")
  await expect(dialog.getByRole("radiogroup", { name: "Day of the month" }).getByRole("radio", { name: "Day 14", exact: true })).toHaveAttribute("aria-checked", "true")
  await dialog.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Wants" }).click()
  await dialog.getByRole("button", { name: "Add · $15.49 every month" }).click()
  await expect(dialog).toHaveCount(0)

  await expect(row(page, "Netflix")).toBeVisible()
  const suggestion = section(page, "Looks recurring")
  await expect(suggestion).toContainText("Water bill")
  await suggestion.getByRole("button", { name: "Not recurring" }).click()
  await expect(suggestion).toHaveCount(0)

  // Still hidden after leaving and coming back.
  await openOverview(page)
  await openRecurring(page)
  await expect(row(page, "Netflix")).toBeVisible()
  await expect(section(page, "Looks recurring")).toHaveCount(0)
})
