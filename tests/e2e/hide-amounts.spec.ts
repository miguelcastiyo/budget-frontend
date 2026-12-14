import { expect, test, type Locator, type Page } from "@playwright/test"
import { openOverview, openSettings, setupEncryptedFixture } from "./encrypted-fixture"
import { chooseCsv, exportCsv, importAll, openData, toCheck } from "./import-helpers"

test.use({ actionTimeout: 12000 })

const CSV = [
  "date,expense,amount,category,is_split,tag,card,context,created_at,updated_at,notes,split_total,split_settle,split_paid_back,split_paid_back_on",
  "2026-10-03,Rent,1600.00,needs,false,Home,,,,,,,,,",
  "2026-10-12,Dinner out,64.00,wants,false,Dining,,,,,,,,,",
  "2026-11-03,Rent,1600.00,needs,false,Home,,,,,,,,,",
  "2026-11-15,Groceries,120.50,needs,false,Food,,,,,,,,,",
  "2026-12-03,Rent,1600.00,needs,false,Home,,,,,,,,,",
  "2026-12-05,Groceries,88.15,needs,false,Food,,,,,,,,,",
  "2026-12-08,Hotel,456.20,wants,true,Travel,,,,,,912.40,owed,,",
  "2026-12-10,Coffee,6.50,wants,false,Dining,,,,,,,,,",
  "2026-12-12,Savings transfer,400.00,savings,false,Rainy day,,,,,,,,,",
].join("\n") + "\n"

/** Text, labels and titles on the page that still show an amount. Fields and a deliberate peek are left out. */
async function leaks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const amount = /\$\d/
    const found: string[] = []
    const skip = (el: Element | null) => !el || Boolean(el.closest("input, textarea, select, script, style, [data-amount-peek], [data-amount-visible]"))
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      if (amount.test(node.textContent ?? "") && !skip(node.parentElement)) found.push(`text: ${(node.parentElement?.textContent ?? "").trim().slice(0, 80)}`)
    }
    for (const el of Array.from(document.body.querySelectorAll("[aria-label], [title], [aria-valuetext], [aria-description]"))) {
      if (skip(el)) continue
      for (const name of ["aria-label", "title", "aria-valuetext", "aria-description"]) {
        const value = el.getAttribute(name)
        if (value && amount.test(value)) found.push(`${name}: ${value.slice(0, 80)}`)
      }
    }
    return found
  })
}

async function settle(page: Page) {
  await expect(page.locator("main").first()).toBeVisible({ timeout: 20000 })
  await page.waitForTimeout(1200)
}

/** Back to the Settings hub, by the nav link or a page's own back button. */
async function toSettings(page: Page) {
  const back = page.getByRole("button", { name: "Back to settings" })
  if (await back.isVisible().catch(() => false)) await back.click()
  else await openSettings(page)
  await expect(page).toHaveURL(/\/settings$/)
}

async function seed(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00"))
  await setupEncryptedFixture(page, false, { unlockGrace: true })

  await openData(page)
  const dialog = await chooseCsv(page, "seed.csv", CSV)
  await toCheck(dialog)
  await importAll(page, dialog, 9, "seed.csv")

  await toSettings(page)
  await page.locator("main").getByRole("link", { name: /^Budget/ }).click()
  await page.getByRole("button", { name: "Set up your plan" }).click()
  const plan = page.getByRole("dialog", { name: "Edit budget" })
  await plan.getByLabel("Monthly take-home income").fill("6000")
  await plan.getByRole("button", { name: /^Save · starts/ }).click()
  await expect(plan).toHaveCount(0)

  await toSettings(page)
  await openOverview(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await page.getByRole("button", { name: "New fund" }).filter({ visible: true }).first().click()
  const fund = page.getByRole("dialog", { name: "Create fund" })
  await fund.getByLabel("Name").fill("Emergency fund")
  await fund.getByLabel("Goal amount").fill("5000.00")
  await fund.getByLabel("Starting balance").fill("2500.00")
  await fund.getByRole("button", { name: "Create fund" }).click()
  await expect(fund).toHaveCount(0)

  await openSettings(page)
  await page.getByRole("link", { name: /^Recurring/ }).filter({ visible: true }).first().click()
  await page.getByRole("button", { name: "New recurring", exact: true }).filter({ visible: true }).first().click()
  const recurring = page.getByRole("dialog", { name: "New recurring" })
  await recurring.getByLabel("Amount", { exact: true }).fill("45.00")
  await recurring.getByLabel("Name").fill("Phone")
  await recurring.getByRole("radiogroup", { name: "Day of the month" }).getByRole("radio", { name: "Day 20", exact: true }).click()
  await recurring.getByRole("button", { name: /^Tag/ }).click()
  await recurring.getByRole("button", { name: "New tag" }).click()
  await recurring.getByPlaceholder("Tag name").fill("Phone")
  await recurring.getByRole("button", { name: "Add tag" }).click()
  await recurring.getByRole("button", { name: /^Add · / }).click()
  await expect(recurring).toHaveCount(0)
}

async function scan(page: Page, where: string, found: Record<string, string[]>) {
  const list = await leaks(page)
  if (list.length) found[where] = list
}

async function visit(page: Page, path: string, where: string, found: Record<string, string[]>, then?: (page: Page) => Promise<void>) {
  await page.goto(path)
  await settle(page)
  await scan(page, where, found)
  if (then) await then(page)
}

async function openSheet(page: Page, trigger: Locator, where: string, found: Record<string, string[]>) {
  if (!(await trigger.first().isVisible().catch(() => false))) { found[where] = ["could not open"]; return }
  await trigger.first().click()
  await page.waitForTimeout(800)
  await scan(page, where, found)
  await page.keyboard.press("Escape")
  await page.waitForTimeout(400)
}

test("Hide amounts: no screen shows an amount while they're hidden", async ({ page }) => {
  test.setTimeout(240000)
  await seed(page)
  await page.evaluate(() => window.localStorage.setItem("budget.hide-amounts", JSON.stringify({ hide: true, startHidden: false, hideOnLeave: false })))

  const found: Record<string, string[]> = {}
  await visit(page, "/", "Overview", found)
  expect(await page.locator("main [data-hidden-amount]").count()).toBeGreaterThan(5)
  await visit(page, "/transactions", "Activity", found, async (p) => {
    await openSheet(p, p.locator("main").getByRole("button", { name: /Groceries/ }), "Transaction detail", found)
  })
  await visit(page, "/transactions/owed", "Owed to you", found)
  await visit(page, "/insights", "Insights", found, async (p) => {
    for (const range of ["3M", "6M", "YTD"]) {
      const button = p.getByRole("tab", { name: range, exact: true }).or(p.getByRole("button", { name: range, exact: true }))
      if (await button.first().isVisible().catch(() => false)) {
        await button.first().click()
        await p.waitForTimeout(800)
        await scan(p, `Insights ${range}`, found)
      }
    }
  })
  await visit(page, "/insights/commitments", "Commitments", found)
  await visit(page, "/funds", "Funds", found, async (p) => {
    await p.locator("main").getByRole("link", { name: /Emergency fund/ }).first().click()
    await settle(p)
    await scan(p, "Fund detail", found)
  })
  await visit(page, "/recurring", "Recurring", found, async (p) => {
    await openSheet(p, p.getByRole("button", { name: "Open Phone", exact: true }), "Recurring detail", found)
  })
  await visit(page, "/review", "Review", found)
  await visit(page, "/settings", "Settings", found)
  await visit(page, "/settings/budget", "Budget", found)
  await visit(page, "/settings/data", "Import & export", found)
  await visit(page, "/settings/tags", "Tags", found)
  await visit(page, "/settings/contexts", "Contexts", found)
  await visit(page, "/settings/cards", "Cards", found)
  await visit(page, "/", "Overview, add sheet", found, async (p) => {
    await openSheet(p, p.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }), "Add sheet", found)
  })

  expect(found).toEqual({})
})

const SMALL_CSV = [
  "date,expense,amount,category,is_split,tag,card,context,created_at,updated_at,notes",
  "2026-12-03,Rent,1600.00,needs,false,Home,,,,,",
  "2026-12-05,Groceries,88.15,needs,false,Food,,,,,",
].join("\n") + "\n"

async function seedSmall(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00"))
  await setupEncryptedFixture(page, false, { unlockGrace: true })
  await openData(page)
  const dialog = await chooseCsv(page, "small.csv", SMALL_CSV)
  await toCheck(dialog)
  await importAll(page, dialog, 2, "small.csv")
}

const eye = (page: Page) => page.getByRole("button", { name: "Hide amounts" }).filter({ visible: true }).first()
const groceries = (page: Page) => page.locator("main").getByRole("button", { name: /Groceries/ }).first()

test("Hide amounts: the eye hides every amount, and it stays hidden after a reload", async ({ page }) => {
  await seedSmall(page)
  await page.goto("/transactions")
  await expect(groceries(page)).toContainText("$88.15")
  await expect(eye(page)).toHaveAttribute("aria-pressed", "false")

  await eye(page).click()
  await expect(eye(page)).toHaveAttribute("aria-pressed", "true")
  await expect(groceries(page)).not.toContainText("$88.15")
  await expect(groceries(page)).toContainText("••••")
  await expect(groceries(page)).toContainText("amount hidden")
  expect(await leaks(page)).toEqual([])

  // The same on Overview, and after a reload.
  await openOverview(page)
  await expect(eye(page)).toHaveAttribute("aria-pressed", "true")
  expect(await leaks(page)).toEqual([])
  await page.goto("/transactions")
  await expect(groceries(page)).toContainText("••••")
  expect(await leaks(page)).toEqual([])

  await eye(page).click()
  await expect(groceries(page)).toContainText("$88.15")
})

test("Hide amounts: press and hold shows one amount without opening its row", async ({ page }) => {
  await seedSmall(page)
  await page.goto("/transactions")
  await eye(page).click()
  const hidden = groceries(page).locator("[data-hidden-amount]").first()
  const box = await hidden.boundingBox()
  if (!box) throw new Error("no hidden amount")

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(groceries(page).locator("[data-amount-peek]")).toHaveText("$88.15")
  await page.mouse.up()
  await expect(groceries(page).locator("[data-amount-peek]")).toHaveCount(0)
  await expect(groceries(page)).toContainText("••••")
  await page.waitForTimeout(300)
  await expect(page.getByRole("dialog")).toHaveCount(0)

  // A quick tap is still a tap: the row opens.
  await hidden.click()
  await expect(page.getByRole("dialog")).toBeVisible()
})

test("Hide amounts: fields and the CSV export keep real numbers", async ({ page }) => {
  await seedSmall(page)
  await page.goto("/transactions")
  await eye(page).click()
  await groceries(page).click()
  const detail = page.getByRole("dialog")
  await expect(detail).not.toContainText("$88.15")
  await detail.getByRole("button", { name: "Edit" }).click()
  await expect(page.getByRole("dialog").getByLabel("Amount", { exact: true })).toHaveValue("88.15")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  await openSettings(page)
  await openData(page)
  const csv = await exportCsv(page)
  expect(csv).toContain("88.15")
  expect(csv).toContain("1600.00")
  expect(csv).not.toContain("••••")
})

test("Hide amounts: Settings can start Budget hidden and hide it when you leave", async ({ page }) => {
  await seedSmall(page)
  await page.goto("/settings/vault")
  const group = page.getByRole("region", { name: "On this device" })
  await expect(group.getByRole("switch", { name: "Hide amounts" })).not.toBeChecked()
  await group.getByRole("switch", { name: "Start with amounts hidden" }).click()
  await expect(group.getByRole("switch", { name: "Start with amounts hidden" })).toBeChecked()

  // Opening Budget again starts hidden, even though amounts were showing when it closed.
  await page.goto("/transactions")
  await expect(eye(page)).toHaveAttribute("aria-pressed", "true")
  await expect(groceries(page)).toContainText("••••")

  // Shown again, then leaving Budget hides them.
  await page.goto("/settings/vault")
  await group.getByRole("switch", { name: "Start with amounts hidden" }).click()
  await group.getByRole("switch", { name: "Hide amounts" }).click()
  await expect(group.getByRole("switch", { name: "Hide amounts" })).not.toBeChecked()
  await group.getByRole("switch", { name: "Hide when you leave Budget" }).click()
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" })
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await expect(group.getByRole("switch", { name: "Hide amounts" })).toBeChecked()
  await expect(page.getByText("Lock now is what protects your data.", { exact: false })).toBeVisible()
})
