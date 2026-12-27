import { expect, test } from "@playwright/test"
import { openSettings, setupEncryptedFixture } from "./encrypted-fixture"

const phone = { width: 390, height: 844 }
// isMobile gives a phone's overlay scrollbars; a desktop page on Linux loses 15px to its scrollbar.
test.use({ actionTimeout: 12000, viewport: phone, isMobile: true, hasTouch: true })

test("the mobile tab bar is docked flush to the bottom edge and never covers the page", async ({ page }) => {
  test.setTimeout(90000)
  await setupEncryptedFixture(page, false)

  const nav = page.getByRole("navigation", { name: "Primary", exact: true })
  await expect(nav).toBeVisible()
  const box = await nav.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBe(0)
  expect(box!.width).toBe(phone.width)
  expect(Math.round(box!.y + box!.height)).toBe(phone.height)

  // The page colour, a hairline on top, and nothing else: no glass, shadow or rounding.
  const style = await nav.evaluate((element) => {
    const computed = getComputedStyle(element)
    return { background: computed.backgroundColor, page: getComputedStyle(document.body).backgroundColor, blur: computed.backdropFilter, shadow: computed.boxShadow, radius: computed.borderTopLeftRadius, top: computed.borderTopWidth, side: computed.borderLeftWidth }
  })
  expect(style.background).toBe(style.page)
  expect(style).toMatchObject({ blur: "none", shadow: "none", radius: "0px", top: "1px", side: "0px" })

  // The active tab is marked for screen readers, without a chip.
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page")
  await openSettings(page)
  await expect(nav.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page")
  await expect(nav.getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current", "page")

  // Scrolled to the end, the page's last content sits above the bar.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const lastBottom = await page.locator("main").evaluate((main) => {
    const elements = [...main.querySelectorAll("*")].filter((element) => element.getBoundingClientRect().height > 0)
    return Math.max(...elements.map((element) => element.getBoundingClientRect().bottom))
  })
  const navTop = (await nav.boundingBox())!.y
  expect(lastBottom).toBeLessThanOrEqual(navTop)

  // Add stays in the middle and opens the transaction sheet.
  await nav.getByRole("button", { name: "Log transaction" }).click()
  await expect(page.getByRole("dialog", { name: "New transaction" })).toBeVisible()
})
