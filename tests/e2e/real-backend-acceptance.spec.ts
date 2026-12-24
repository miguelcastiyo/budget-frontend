import { expect, test, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import path from "node:path"
import { completeOnboarding, openActivity, openOverview } from "./encrypted-fixture"
import { chooseCsv, importAll, openData, toCheck, undoDialog } from "./import-helpers"

// The one browser run that goes through the real PHP backend and real encrypted records end to end:
// budget, add, capture and Review (with Undo), edit, delete, funds, import and its undo, then a reload
// that reopens through unlock grace and a locked one that needs the passphrase, both decrypting it all again. Everything else in tests/e2e mocks the backend.
//
// Start PHP against a disposable database whose name ends in `_privacy_parity_test`, allow
// http://127.0.0.1:3100 in SESSION_WEB_ALLOWED_ORIGINS, then run with the same database variables
// exported (docs: budget-backend/docs/testing.md, "local proxy acceptance"):
//
//   BUDGET_REAL_BACKEND_E2E=1 PRIVACY_PARITY_TEST=1 DB_DSN='mysql:host=127.0.0.1;…;dbname=…_privacy_parity_test' \
//   DB_USER=… DB_PASS=… BACKEND_ORIGIN=http://127.0.0.1:18080 npx playwright test --project=chromium tests/e2e/real-backend-acceptance.spec.ts

test.skip(process.env.BUDGET_REAL_BACKEND_E2E !== "1", "Requires an isolated PHP backend and database")
test.use({ actionTimeout: 15000 })
test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: "reduce" }) })

const PASSPHRASE = "isolated acceptance vault password"

async function unlock(page: Page) {
  await page.getByRole("button", { name: "Use Vault passphrase" }).click()
  await page.getByLabel("Vault passphrase", { exact: true }).fill(PASSPHRASE)
  await page.getByRole("button", { name: "Unlock Vault" }).click()
}

/** Sub-pages (Budget, a fund, Import & export) show a back link instead of the tab bar: climb out first. */
async function toTabs(page: Page) {
  const tab = page.getByRole("link", { name: "Overview", exact: true }).filter({ visible: true })
  // The back link can be replaced while the page settles, so click and check again until the tabs show.
  await expect(async () => {
    if ((await tab.count()) > 0) return
    await page.getByRole("link", { name: /^Back to / }).filter({ visible: true }).first().click({ timeout: 2000 })
    await expect(tab.first()).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 20000 })
}

async function toOverview(page: Page) {
  await toTabs(page)
  await openOverview(page)
}

async function toActivity(page: Page) {
  await toTabs(page)
  await openActivity(page)
}

async function openAdd(page: Page) {
  await page.getByRole("button", { name: /^(Add Transaction|Log transaction)$/ }).filter({ visible: true }).first().click()
  const editor = page.getByRole("dialog", { name: "New transaction" })
  await expect(editor).toBeVisible()
  return editor
}

/** A finalized transaction through Add, with a new tag; `savings` files it under Savings. */
async function addWithNewTag(page: Page, description: string, amount: string, tag: string, savings = false) {
  const editor = await openAdd(page)
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByLabel("Description", { exact: true }).blur() // matches float over the tags while it has focus
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill(tag)
  await editor.getByRole("button", { name: "Add tag" }).click()
  if (savings) {
    await editor.getByRole("button", { name: "Change" }).click()
    await editor.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Savings" }).click()
  }
  await editor.getByRole("button", { name: /^Add · / }).click()
  await expect(editor).toHaveCount(0)
}

/** With no tag picked, "Save to Review for later" saves what was typed as a capture. */
async function capture(page: Page, amount: string, description: string) {
  const editor = await openAdd(page)
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByRole("button", { name: "Save to Review for later" }).click()
  await expect(editor).toHaveCount(0)
}

function row(page: Page, description: string) {
  return page.getByRole("main").getByRole("button", { name: new RegExp(description) })
}

async function openFund(page: Page, name: string) {
  await toOverview(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await page.getByRole("link", { name: `Open ${name}` }).click()
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible()
}

async function fundBalance(page: Page, name: string) {
  await toOverview(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  return page.getByRole("link", { name: `Open ${name}` })
}

test("the real backend keeps budget, add, Review, edits, deletes, funds and import through a reload", async ({ page }) => {
  test.setTimeout(240000)
  if (process.env.PRIVACY_PARITY_TEST !== "1" || !/dbname=[^;]+_privacy_parity_test(?:;|$)/.test(process.env.DB_DSN ?? "")
    || !/host=127\.0\.0\.1[;:]/.test(process.env.DB_DSN ?? "") || !process.env.BACKEND_ORIGIN?.startsWith("http://127.0.0.1:")) {
    throw new Error("Refusing to run against a non-isolated backend")
  }

  // A fresh account straight in the database, signed in through its session cookies.
  const account = JSON.parse(execFileSync("php", ["scripts/seed_encrypted_default_browser_account.php"], {
    cwd: path.resolve(process.cwd(), "../budget-backend"),
    env: { ...process.env, ENCRYPTED_DEFAULT_BROWSER_SUFFIX: randomBytes(8).toString("hex") },
    encoding: "utf8",
  })) as { session_token: string; csrf_token: string; recent_auth_token: string }
  await page.context().addCookies([
    { name: "sid", value: account.session_token, domain: "127.0.0.1", path: "/", httpOnly: true },
    { name: "sid_recent", value: account.recent_auth_token, domain: "127.0.0.1", path: "/", httpOnly: true },
  ])
  await page.addInitScript((csrf) => { localStorage.setItem("budget.csrf_token", csrf) }, account.csrf_token)
  // Capturing to Review is a Next rollout switch with an account allow-list, not a backend feature; the
  // captures themselves still go to the backend as encrypted records.
  await page.route("**/api/pending-capabilities", (route) => route.fulfill({ json: { capture: true, recovery: true } }))

  await page.goto("/onboarding")
  await completeOnboarding(page, PASSPHRASE)
  // Lock, so everything below starts from a real unlock.
  await page.goto("/settings/vault")
  const status = page.getByTestId("vault-status")
  await expect(status).toContainText(/Unlocked on this device|Locked/)
  if (await status.getByRole("button", { name: "Lock now" }).isVisible()) await status.getByRole("button", { name: "Lock now" }).click()
  await page.goto("/")
  await unlock(page)

  // Budget: a first plan, then a change to it.
  await page.getByRole("button", { name: "Set budget" }).click()
  const budget = page.getByRole("dialog", { name: /Edit budget/i })
  await budget.getByLabel("Monthly take-home income").fill("1000")
  await budget.getByRole("button", { name: /^Save · starts/ }).click()
  await expect(budget).toHaveCount(0)
  await expect(page.getByTestId("budget-income")).toHaveText("$1,000")
  await page.getByRole("button", { name: "Edit", exact: true }).click()
  await budget.getByLabel("Monthly take-home income").fill("1200")
  await budget.getByRole("button", { name: /^Save · starts/ }).click()
  await expect(budget).toHaveCount(0)
  await expect(page.getByTestId("budget-income")).toHaveText("$1,200")
  await expect(page.getByTestId("budget-part-needs")).toContainText("$600")

  // Add a transaction with a new tag.
  await toOverview(page)
  await addWithNewTag(page, "Acceptance groceries", "12.50", "Acceptance tag")

  // Capture, file it in Review, Undo, file it again.
  await capture(page, "8.00", "Acceptance capture")
  await page.getByRole("region", { name: "To do" }).getByRole("link", { name: /Review 1 transaction/ }).click()
  const card = page.getByTestId("review-card")
  await expect(card).toHaveAttribute("aria-label", "Pending transaction: Acceptance capture, $8.00")
  await card.getByRole("radio", { name: "Needs" }).click()
  await card.getByRole("radio", { name: "Acceptance tag" }).click()
  await page.getByRole("button", { name: "Finalize", exact: true }).click()
  const filed = page.getByRole("status").filter({ hasText: "Filed" })
  await expect(filed).toContainText("Filed Acceptance capture · $8.00")
  await filed.getByRole("button", { name: "Undo" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Returned to Review." })).toBeVisible()
  await expect(card).toHaveAttribute("aria-label", "Pending transaction: Acceptance capture, $8.00")
  await page.getByRole("button", { name: "Finalize", exact: true }).click()
  await expect(page.getByRole("status").filter({ hasText: "Filed" })).toContainText("Filed Acceptance capture · $8.00")

  // Edit it in Activity, then delete it. Overview follows both.
  await toActivity(page)
  await row(page, "Acceptance capture").click()
  await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click()
  await page.getByRole("dialog").getByLabel("Amount", { exact: true }).fill("20.00")
  await page.getByRole("dialog").getByRole("button", { name: /Save changes/i }).click()
  await expect(row(page, "Acceptance capture")).toContainText("20.00")
  await toOverview(page)
  await expect(page.getByRole("link", { name: /View Needs transactions/ })).toContainText("$567.50 left")
  await toActivity(page)
  await row(page, "Acceptance capture").click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete transaction" }).click()
  await expect(row(page, "Acceptance capture")).toHaveCount(0)

  // Funds: money in with a transaction, fund only, and by linking a Savings transaction already logged.
  await toOverview(page)
  await addWithNewTag(page, "Paycheck savings", "5.00", "Acceptance savings", true)
  await toOverview(page)
  await page.getByRole("link", { name: /^(Open Funds|Funds, )/ }).filter({ visible: true }).first().click()
  await page.getByRole("button", { name: "New fund" }).filter({ visible: true }).first().click()
  const create = page.getByRole("dialog", { name: "Create fund" })
  await create.getByLabel("Name").fill("Acceptance fund")
  await create.getByRole("button", { name: "Create fund" }).click()
  await expect(create).toHaveCount(0)
  await page.getByRole("link", { name: "Open Acceptance fund" }).click()
  const history = page.getByRole("region", { name: "Activity" })
  const entry = (text: string) => history.getByRole("listitem").filter({ hasText: text })
  let money = page.getByRole("dialog", { name: "Add money" })
  await page.getByRole("button", { name: "Add money" }).click()
  await money.getByLabel("Amount to add").fill("20.00")
  await money.getByRole("button", { name: "Add $20" }).click()
  await expect(money).toHaveCount(0)
  await expect(entry("Acceptance fund transfer")).toContainText("+$20")
  await page.getByRole("button", { name: "Add money" }).click()
  money = page.getByRole("dialog", { name: "Add money" })
  await money.getByLabel("Amount to add").fill("10.00")
  await money.getByRole("switch").click()
  await money.getByRole("button", { name: "Add $10" }).click()
  await expect(money).toHaveCount(0)
  await expect(entry("fund only")).toContainText("+$10")
  await page.getByRole("button", { name: "Add money" }).click()
  await money.getByRole("button", { name: "Already logged it? Pick the transaction" }).click()
  await money.getByRole("radiogroup", { name: "Savings transaction" }).getByRole("radio", { name: /Paycheck savings/ }).click()
  await money.getByRole("button", { name: "Link transaction" }).click()
  await expect(money).toHaveCount(0)
  await expect(entry("Paycheck savings")).toContainText("+$5")
  await expect(await fundBalance(page, "Acceptance fund")).toContainText("$35")

  // Deleting a linked transaction takes its money out of the fund.
  await toActivity(page)
  await row(page, "Paycheck savings").click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete transaction" }).click()
  await expect(row(page, "Paycheck savings")).toHaveCount(0)
  await expect(await fundBalance(page, "Acceptance fund")).toContainText("$30")
  await openFund(page, "Acceptance fund")
  await expect(entry("Paycheck savings")).toHaveCount(0)

  // Import a file, then undo it.
  await openData(page)
  const importing = await chooseCsv(page, "acceptance.csv", "date,expense,amount,category,tag\n2026-12-01,Imported acceptance,15.00,wants,Acceptance tag\n")
  await toCheck(importing)
  await importAll(page, importing, 1, "acceptance.csv")
  await toActivity(page)
  await expect(row(page, "Imported acceptance")).toBeVisible()
  await openData(page)
  await page.getByRole("button", { name: "Undo acceptance.csv" }).click()
  await undoDialog(page).getByRole("button", { name: "Remove 1 transaction" }).click()
  await expect(page.getByTestId("data-run").first()).toContainText("undone")

  // A reload reopens the Vault through unlock grace (the backend hands back its half of the key) and
  // decrypts everything again from the backend.
  const persisted = async () => {
    await toActivity(page)
    await expect(row(page, "Acceptance groceries")).toContainText("12.50")
    await expect(row(page, "Acceptance fund transfer")).toContainText("20.00")
    await expect(row(page, "Acceptance capture")).toHaveCount(0)
    await expect(row(page, "Imported acceptance")).toHaveCount(0)
    await expect(await fundBalance(page, "Acceptance fund")).toContainText("$30")
  }
  await toActivity(page)
  await page.reload()
  await expect(page.getByRole("button", { name: "Use Vault passphrase" })).toHaveCount(0)
  await persisted()

  // Locked, a reload needs the passphrase, and the same records decrypt with it.
  await toTabs(page)
  await page.getByRole("link", { name: "Settings", exact: true }).filter({ visible: true }).first().click()
  await page.getByRole("link", { name: /^Privacy & Vault/ }).click()
  await status.getByRole("button", { name: "Lock now" }).click()
  await expect(status).toContainText("Locked")
  await page.goto("/")
  await unlock(page)
  await persisted()
})
