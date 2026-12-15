// The mobile tab bar is docked: edge to edge in the page colour with a hairline on top. No glass, shadow,
// rounded pill or active chip, and pages clear it with the shared pb-mobile-nav utility.
const fs = require("node:fs")
const path = require("node:path")
const root = path.join(__dirname, "..")
const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8")
const nav = fs.readFileSync(path.join(root, "components/layout/bottom-nav.tsx"), "utf8")

const rule = (selector) => {
  const match = css.match(new RegExp(`\\n\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`))
  return match ? match[1] : ""
}
const bar = rule(".mobile-bottom-nav")
const navRules = [...css.matchAll(/\.mobile-[a-z-]+[^{]*\{([^}]*)\}/g)].map((match) => match[1]).join("\n")

const checks = [
  ["the bar is docked to the bottom edge", /bottom:\s*0;/.test(bar) && /left:\s*0;/.test(bar) && /right:\s*0;/.test(bar)],
  ["the bar is the page colour with a hairline on top", /background:\s*var\(--background\)/.test(bar) && /border-top:\s*1px solid var\(--mobile-nav-hairline\)/.test(bar)],
  ["the bar's height includes the home-indicator area", /height:\s*calc\(var\(--mobile-nav-height\) \+ env\(safe-area-inset-bottom/.test(bar) && /env\(safe-area-inset-bottom, 0px\)\);/.test(bar)],
  ["no glass, shadow or rounded pill on any nav rule", !/backdrop-filter|box-shadow/.test(navRules) && !/border-radius/.test(bar)],
  ["no glass tokens are left", !/--mobile-nav-(surface|blur|saturation|shadow|solid-fallback|edge-gap)/.test(css)],
  ["no chip behind the active tab", !css.includes(".mobile-nav-icon-active") && !nav.includes("mobile-nav-icon-active")],
  ["content clears the bar and the home indicator", /padding-bottom:\s*calc\(var\(--mobile-nav-height\) \+ env\(safe-area-inset-bottom, 0px\) \+ var\(--mobile-nav-content-gap\)\)/.test(rule(".pb-mobile-nav"))],
  ["tab hover is only for pointers that hover, so iOS never leaves a tapped tab looking active", /@media \(hover: hover\)\s*\{\s*\.mobile-nav-item:hover/.test(css) && !/\n  \.mobile-nav-item:hover/.test(css)],
  ["Add stays in the middle of five", /\{ type: "route", tab: "activity", href: "\/transactions"[^\n]*\n\s*\{ type: "action", action: "log-transaction"/.test(nav) && nav.includes("grid-cols-5")],
]

const failed = checks.filter(([, passed]) => !passed)
for (const [label] of failed) console.error(`Mobile nav contract failed: ${label}`)
if (failed.length) process.exit(1)
console.log(`Mobile nav contract passed: ${checks.length}/${checks.length} checks`)
