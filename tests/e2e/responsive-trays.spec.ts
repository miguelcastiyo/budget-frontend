import { expect, test, type Locator, type Page } from "@playwright/test"
import { openActivity, setupEncryptedFixture } from "./encrypted-fixture"

// Trays on a phone-sized screen: all of them share ResponsiveDialogFrame, so every drag handle works.
test.use({ actionTimeout: 12000 })

const phone = { width: 390, height: 844 }
const primaryNav = (page: Page) => page.getByRole("navigation", { name: "Primary", exact: true })
const handleOf = (tray: Locator) => tray.locator("[data-swipe-handle='true']").first()

async function openNewTransaction(page: Page) {
  await primaryNav(page).getByRole("button", { name: "Log transaction" }).click()
  const editor = page.getByRole("dialog", { name: "New Transaction" })
  await expect(editor).toBeVisible()
  return editor
}

async function createTransaction(page: Page, description: string, amount: string) {
  const editor = await openNewTransaction(page)
  await editor.getByLabel("Amount", { exact: true }).fill(amount)
  await editor.getByLabel("Description", { exact: true }).fill(description)
  await editor.getByRole("button", { name: "New tag" }).click()
  await editor.getByPlaceholder("Tag name").fill("Groceries")
  await editor.getByRole("button", { name: "Add tag" }).click()
  await editor.getByRole("button", { name: "Add Transaction", exact: true }).click()
  await expect(editor).toHaveCount(0)
}

test("deleting a transaction asks for confirmation inside the detail tray", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  await page.setViewportSize(phone)
  await openActivity(page)
  await createTransaction(page, "Bakery", "4.20")

  const ledger = page.getByRole("main")
  await ledger.getByRole("button", { name: /Bakery/ }).click()
  const detail = page.getByRole("dialog", { name: "Bakery" })
  await expect(detail).toBeVisible()

  await detail.getByRole("button", { name: "Delete", exact: true }).click()
  const confirm = detail.getByRole("group", { name: "Confirm delete" })
  await expect(confirm).toBeVisible()
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  await expect(page.getByRole("dialog")).toHaveCount(1)

  await confirm.getByRole("button", { name: "Cancel" }).click()
  await expect(confirm).toHaveCount(0)
  await expect(detail.getByRole("button", { name: "Edit" })).toBeVisible()

  await detail.getByRole("button", { name: "Delete", exact: true }).click()
  await detail.getByRole("button", { name: "Delete transaction" }).click()
  await expect(detail).toHaveCount(0)
  await expect(ledger.getByRole("button", { name: /Bakery/ })).toHaveCount(0)
})

test("tapping the handle dismisses the context picker and the filters tray", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)
  await page.setViewportSize(phone)
  await openActivity(page)

  const editor = await openNewTransaction(page)
  await editor.getByRole("button", { name: "More details" }).click()
  await editor.getByRole("button", { name: "Choose a context for this transaction" }).click()
  const picker = page.getByRole("dialog", { name: "Context" })
  await expect(picker).toBeVisible()
  await handleOf(picker).click()
  await expect(picker).toHaveCount(0)
  await expect(editor).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(editor).toHaveCount(0)

  await page.getByRole("button", { name: /^Filters/ }).filter({ visible: true }).first().click()
  const filters = page.getByRole("dialog", { name: "Filters" })
  await expect(filters).toBeVisible()
  await expect(filters.getByRole("button", { name: "Done" })).toBeVisible()
  await handleOf(filters).click()
  await expect(filters).toHaveCount(0)
})

test.describe("touch drag", () => {
  test.use({ hasTouch: true })

  // Measure only after the tray's slide-in finishes, or the touch lands where the handle was mid-animation.
  async function waitForTraySettled(tray: Locator) {
    await tray.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)))
  }

  async function touchDrag(page: Page, target: Locator, distance: number, { steps, stepDelayMs }: { steps: number; stepDelayMs: number }) {
    const box = await target.boundingBox()
    if (!box) throw new Error("drag target is not visible")
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
    for (let step = 1; step <= steps; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (distance * step) / steps }] })
      if (stepDelayMs) await page.waitForTimeout(stepDelayMs)
    }
    return { release: () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }) }
  }

  test("the transaction editor follows a drag on its handle and closes after a long drag", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Touch input is sent through the Chromium DevTools protocol")
    test.setTimeout(90000)
    await setupEncryptedFixture(page, false)
    await page.setViewportSize(phone)
    await openActivity(page)

    const editor = await openNewTransaction(page)
    await waitForTraySettled(editor)
    const translate = () => editor.evaluate((element) => (element as HTMLElement).style.translate)

    // A short, slow drag moves the tray with the finger, then it snaps back.
    const shortDrag = await touchDrag(page, handleOf(editor), 60, { steps: 6, stepDelayMs: 60 })
    await expect.poll(translate).toMatch(/^0(px)? [1-9]\d*(\.\d+)?px$/)
    await shortDrag.release()
    await expect.poll(translate).toBe("")
    await expect(editor).toBeVisible()
    await waitForTraySettled(editor)

    // A long drag dismisses it.
    const longDrag = await touchDrag(page, handleOf(editor), 240, { steps: 8, stepDelayMs: 0 })
    await longDrag.release()
    await expect(editor).toHaveCount(0)
  })
})
