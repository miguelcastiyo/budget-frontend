// Sub-pages belong to the tab they were opened from: links carry ?from=<tab>, that tab stays lit, and the
// shared SubpageHeader's "‹ Tab" goes back to it. Every sub-page uses that one header.
const fs = require("node:fs")
const path = require("node:path")
const assert = require("node:assert/strict")
const root = path.resolve(__dirname, "..")
require("./ts-loader.cjs")
const origin = require("../lib/navigation/origin.ts")
const read = (file) => fs.readFileSync(path.join(root, file), "utf8")

// The rules
assert.equal(origin.parseNavTab("insights"), "insights")
assert.equal(origin.parseNavTab("funds"), null, "only the four tabs count")
assert.equal(origin.parseNavTab(null), null)
assert.equal(origin.tabForPath("/"), "overview")
assert.equal(origin.tabForPath("/transactions"), "activity")
assert.equal(origin.tabForPath("/insights/commitments"), "insights")
assert.equal(origin.tabForPath("/settings/vault/devices"), "settings")
for (const subpage of ["/funds", "/funds/abc", "/recurring", "/review", "/transactions/owed", "/transactions/splits"]) {
  assert.equal(origin.tabForPath(subpage), null, `${subpage} belongs to where it was opened from`)
}
assert.equal(origin.withFrom("/funds", "insights"), "/funds?from=insights")
assert.equal(origin.withFrom("/recurring?start=1&expense=Gym", "insights"), "/recurring?start=1&expense=Gym&from=insights", "other parameters stay")
assert.equal(origin.withFrom("/funds?from=overview", "settings"), "/funds?from=settings", "a new origin replaces the old one")
assert.deepEqual(origin.tabBack("activity"), { label: "Activity", href: "/transactions?resume=1" }, "back to Activity keeps its view")
assert.deepEqual(origin.tabBack("overview"), { label: "Overview", href: "/" })

// The wiring
const files = {
  fundsList: read("app/funds/_components/funds-list-page.tsx"),
  fundDetail: read("app/funds/_components/fund-detail-page.tsx"),
  fundShell: read("app/funds/_components/fund-shell.tsx"),
  recurring: read("app/recurring/_components/recurring-page.tsx"),
  review: read("app/review/page.tsx"),
  owed: read("app/transactions/owed/page.tsx"),
  splits: read("app/transactions/splits/page.tsx"),
}
const subpageHeaderFiles = [
  "app/funds/_components/funds-list-page.tsx", "app/funds/_components/fund-detail-page.tsx", "app/recurring/_components/recurring-page.tsx",
  "app/review/_components/review-header.tsx", "app/transactions/owed/page.tsx", "app/transactions/splits/page.tsx", "app/insights/commitments/page.tsx",
  "app/settings/budget/page.tsx", "app/settings/_components/taxonomy-page.tsx", "app/settings/vault/page.tsx", "app/settings/vault/devices/page.tsx",
  "app/settings/invites/page.tsx", "app/settings/data/page.tsx",
]
const checks = [
  ["every sub-page uses the shared SubpageHeader", subpageHeaderFiles.every((file) => read(file).includes("<SubpageHeader"))],
  ["no sub-page builds its own back link any more", subpageHeaderFiles.every((file) => !/aria-label="Back to|>\s*<ChevronLeft[^>]*\/>\s*(Settings|Activity|Funds)\b/.test(read(file)))],
  ["Funds, Recurring, Review, Owed and Splits light the tab they came from", [files.fundShell, files.recurring, files.review, files.owed, files.splits].every((source) => source.includes("<BottomNav activeTab={") && source.includes("<Header activeTab={"))],
  ["Funds and a fund keep their origin on every link inside them", files.fundsList.includes('withFrom(`/funds/${fund.id}`, from)') && files.fundsList.includes('withFrom("/funds?view=archived", origin)') && files.fundDetail.includes('withFrom("/funds", origin)')],
  ["links into sub-pages name the tab they sit on", [
    ["app/_components/funds-row.tsx", 'withFrom("/funds", from)'],
    ["app/insights/page.tsx", '<FundsRow summary={null} from="insights" />'],
    ["app/page.tsx", 'from="overview" />'],
    ["app/_components/recurring-row.tsx", 'withFrom("/recurring", "overview")'],
    ["app/settings/page.tsx", 'withFrom("/recurring", "settings")'],
    ["app/insights/commitments/page.tsx", 'withFrom("/recurring", "insights")'],
    ["components/budget/todo-rows.tsx", 'withFrom("/review", from)'],
    ["components/budget/todo-rows.tsx", 'withFrom("/transactions/splits", from)'],
    ["app/_components/todo-card.tsx", '<ReviewTodoRow count={item.count} from="overview" />'],
    ["app/_components/todo-card.tsx", '<OldSplitsTodoRow count={item.count} from="overview"'],
    ["app/transactions/_components/activity-todo-tray.tsx", '<ReviewTodoRow count={pendingCount} from="activity" />'],
    ["app/transactions/_components/activity-todo-tray.tsx", '<OldSplitsTodoRow count={oldSplits} from="activity"'],
    ["app/transactions/_components/activity-inbox-button.tsx", 'withFrom("/review", "activity")'],
    ["app/transactions/_components/activity-inbox-button.tsx", 'withFrom("/transactions/splits", "activity")'],
  ].every(([file, text]) => read(file).includes(text))],
  ["the old /settings/recurring link belongs to Settings", read("next.config.mjs").includes('destination: "/recurring?from=settings"')],
]
const failed = checks.filter(([, passed]) => !passed)
for (const [label] of failed) console.error(`Navigation contract failed: ${label}`)
if (failed.length) process.exit(1)
console.log(`Navigation passed: origin rules and ${checks.length}/${checks.length} checks`)
