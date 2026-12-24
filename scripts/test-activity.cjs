// Activity page: the Marked filters, totals by day, month and part, Coming up kept out of the list,
// the words on the page (summary, filtered title, search line, chips), the saved view, and Select several.
const fs = require("node:fs")
const path = require("node:path")
const assert = require("node:assert/strict")
const root = path.resolve(__dirname, "..")
require("./ts-loader.cjs")
const transactions = require("../lib/domain/financial/transactions.ts")
const viewModels = require("../lib/domain/financial/view-models.ts")
const activity = require("../lib/domain/financial/activity.ts")
const { activityInbox } = require("../app/transactions/_lib/activity-inbox.ts")

const record = (id, date, expense, amount, category, extra = {}) => transactions.createTransaction({ id, userId: "user_1", date, expense, amount, category, ...extra })
const coffee = record("t1", "2026-12-11", "Coffee", "6.50", "wants", { tagId: "dining", cardId: "amex" })
const groceries = record("t2", "2026-12-11", "Groceries", "62.10", "needs", { notes: "Weekly shop", tagId: "food" })
const dinner = record("t3", "2026-12-09", "Birthday dinner", "72.80", "wants", { isSplit: true, tagId: "dining", cardId: "amex" })
const uber = record("t4", "2026-11-28", "Uber", "22.60", "needs", { source: "import", tagId: "car" })
const music = record("t5", "2026-12-10", "Music subscription", "11.99", "wants", { source: "recurring", recurringExpenseId: "rule_music", tagId: "subs" })
const all = [coffee, groceries, dinner, uber, music]
const ids = (records) => records.map((item) => item.id)

// --- Marked filters -------------------------------------------------------------------
{
  assert.deepEqual(ids(transactions.filterTransactions(all, { marks: ["split"] })), ["t3"])
  assert.deepEqual(ids(transactions.filterTransactions(all, { marks: ["note"] })), ["t2"])
  assert.deepEqual(ids(transactions.filterTransactions(all, { marks: ["recurring"] })), ["t5"])
  assert.deepEqual(ids(transactions.filterTransactions(all, { marks: ["imported"] })), ["t4"])
  assert.deepEqual(ids(transactions.filterTransactions(all, { marks: ["split", "imported"] })), ["t3", "t4"], "several marks keep a transaction with any of them")
  assert.deepEqual(ids(transactions.filterTransactions(all, { marks: ["split"], categories: ["needs"] })), [], "marks narrow together with other filters")
  assert.equal(transactions.filterTransactions(all, { marks: [] }).length, all.length, "no marks means no mark filter")
  assert.equal(transactions.hasMark(record("t6", "2026-12-01", "Blank note", "1.00", "needs", { notes: "   " }), "note"), false, "a blank note is not a note")
}

// --- Totals by day, month and part, over every match ----------------------------------
{
  const summary = transactions.transactionSummary(all, { from: "2026-12-01", to: "2026-12-31" })
  assert.equal(summary.totalSpent, "153.39")
  assert.equal(summary.firstDate, "2026-12-09")
  assert.deepEqual(summary.byDay.find((item) => item.key === "2026-12-11"), { key: "2026-12-11", count: 2, total: "68.60" })
  assert.deepEqual(summary.byCategory.find((item) => item.key === "wants"), { key: "wants", count: 3, total: "91.29" })
  const allTime = transactions.transactionSummary(all, { search: "uber" })
  assert.deepEqual(allTime.byMonth, [{ key: "2026-11", count: 1, total: "22.60" }])
  // Paging does not cut a day's total: the summary reads every match.
  const page = viewModels.transactionsPageFromState(state([coffee, groceries]), { from: "2026-12-01", to: "2026-12-31", pageSize: 1 }, "2026-12-11")
  assert.equal(page.items.length, 1)
  assert.deepEqual(page.summary.by_day, [{ key: "2026-12-11", count: 2, total: "68.60" }])
}

// --- Coming up stays out of the list ---------------------------------------------------
function state(records, recurringRules = []) {
  return { transactions: records, tags: [], contexts: [], cards: [], budgets: [], recurringRules, recurringOccurrences: [], funds: [], fundLedgerEntries: [], savingsPlans: [], closeouts: [], closeoutAllocations: [], importRuns: [] }
}
{
  const rent = { id: "rule_rent", expense: "Rent", amount_cents: 120000, category: "needs", billing_type: "day_of_month", billing_day: 27, starts_month: "2026-01-01", is_active: true }
  const december = { from: "2026-12-01", to: "2026-12-31", page: 1, pageSize: 50, sort: "date_desc" }
  const listed = viewModels.transactionsPageFromState(state([coffee], [rent]), december, "2026-12-11", true)
  assert.deepEqual(listed.items.map((item) => item.expense), ["Rent", "Coffee"], "by default projected bills join the list, as before")
  const without = viewModels.transactionsPageFromState(state([coffee], [rent]), december, "2026-12-11", false)
  assert.deepEqual(without.items.map((item) => item.expense), ["Coffee"])
  assert.equal(without.summary.total_spent, "6.50", "what was spent leaves out bills not logged yet")
  const only = viewModels.transactionsPageFromState(state([coffee], [rent]), { ...december, sort: "date_asc" }, "2026-12-11", "only")
  assert.deepEqual(only.items.map((item) => [item.expense, item.date, item.is_projected]), [["Rent", "2026-12-27", true]])
  assert.equal(only.summary.total_spent, "1200.00")
  const provider = fs.readFileSync(path.join(root, "components/privacy/financial-authority-provider.tsx"), "utf8")
  assert.ok(provider.includes('filters.projected === "only" ? "only" : filters.projected !== "exclude"'), "the provider passes the projected choice through")
  assert.ok(provider.includes('marks: filters.marks?.split(",")'), "the provider passes marks through")
}

// --- The inbox: only what Activity no longer shows -----------------------------------------
{
  const inbox = (input) => activityInbox({ unlocked: true, captureEnabled: true, pendingCount: 0, oldSplits: 0, ...input })
  assert.deepEqual(inbox({ pendingCount: 3 }), { kind: "review", label: "Review 3 pending transactions", dot: true }, "captures alone open Review")
  assert.equal(inbox({ pendingCount: 1 }).label, "Review 1 pending transaction")
  assert.deepEqual(inbox({ pendingCount: 2, captureEnabled: false }).kind, "review", "captures still waiting after capturing is turned off open Review")
  assert.deepEqual(inbox({ oldSplits: 12 }), { kind: "old_splits", label: "12 old splits need a share", dot: true }, "old splits alone open Finish old splits")
  assert.equal(inbox({ oldSplits: 1 }).label, "1 old split needs a share")
  assert.deepEqual(inbox({ pendingCount: 3, oldSplits: 12 }), { kind: "tray", label: "To do, 2 items", dot: true }, "both open the To do tray")
  assert.deepEqual(inbox({}), { kind: "review", label: "Open Review", dot: false }, "nothing waiting with capturing on opens Review, with no dot")
  assert.deepEqual(inbox({ captureEnabled: false }), { kind: "hidden" }, "nothing waiting with capturing off hides it")
  assert.deepEqual(inbox({ unlocked: false, pendingCount: 3, oldSplits: 12 }), { kind: "hidden" }, "hidden while the Vault is locked")
}

// --- Ranges and the list's filters ------------------------------------------------------
const TODAY = "2026-12-11"
const F = activity.EMPTY_ACTIVITY_FILTERS
{
  assert.deepEqual(activity.activityRange("month", "2026-11", null, TODAY), { from: "2026-11-01", to: "2026-11-30" })
  assert.deepEqual(activity.activityRange("last_30_days", "2026-12", null, TODAY), { from: "2026-11-12", to: TODAY })
  assert.deepEqual(activity.activityRange("this_year", "2026-12", null, TODAY), { from: "2026-01-01", to: TODAY })
  assert.deepEqual(activity.activityRange("all", "2026-12", null, TODAY), {})
  assert.deepEqual(activity.activityRange("custom", "2026-12", { from: "2026-12-09", to: "2026-12-01" }, TODAY), { from: "2026-12-01", to: "2026-12-09" }, "picked dates in either order")

  const plain = activity.activityTransactionFilters({ month: "2026-12", filters: F, query: "", scope: "all", today: TODAY })
  assert.deepEqual(plain, { sort: "date_desc", page_size: 50, projected: "exclude", date_from: "2026-12-01", date_to: "2026-12-31" })
  const picked = activity.activityTransactionFilters({ month: "2026-12", filters: { ...F, categories: ["wants"], tagIds: ["dining"], marks: ["split", "note"] }, query: " uber ", scope: "month", today: TODAY })
  assert.equal(picked.categories, "wants"); assert.equal(picked.tag_ids, "dining"); assert.equal(picked.marks, "split,note"); assert.equal(picked.q, "uber")
  assert.equal(picked.date_from, "2026-12-01", "searching the month keeps the month")
  const searchAll = activity.activityTransactionFilters({ month: "2026-12", filters: F, query: "uber", scope: "all", today: TODAY })
  assert.equal(searchAll.date_from, undefined, "searching all time drops the month")
  const lastThirty = activity.activityTransactionFilters({ month: "2026-12", filters: { ...F, when: "last_30_days" }, query: "uber", scope: "all", today: TODAY })
  assert.equal(lastThirty.date_from, "2026-11-12", "a When other than the month keeps its range while searching")
  assert.equal(activity.activityTransactionFilters({ month: "2026-12", filters: { ...F, sort: "date_asc" }, query: "", scope: "all", today: TODAY }).sort, "date_desc", "oldest first only with picked dates")
  assert.equal(activity.activityTransactionFilters({ month: "2026-12", filters: { ...F, when: "custom", custom: { from: "2026-12-01", to: "2026-12-05" }, sort: "date_asc" }, query: "", scope: "all", today: TODAY }).sort, "date_asc")
  assert.deepEqual(activity.monthFilters("2026-12", "only"), { date_from: "2026-12-01", date_to: "2026-12-31", projected: "only", sort: "date_asc", page_size: 100 })
}

// --- Chips and counts -------------------------------------------------------------------
const references = { tags: [{ id: "dining", name: "Dining out" }, { id: "food", name: "Food" }], cards: [{ id: "amex", name: "Amex Gold" }], contexts: [{ id: "japan", name: "Japan trip" }] }
{
  const filters = { ...F, categories: ["wants"], tagIds: ["dining"] }
  assert.equal(activity.activeFilterCount(filters), 2)
  assert.equal(activity.activeFilterCount({ ...F, when: "all" }), 1, "a When other than the month counts")
  assert.deepEqual(activity.filterChips(filters, references, "2026-12", TODAY).map((chip) => chip.label), ["Wants", "Dining out"])
  assert.deepEqual(activity.filterChips({ ...F, when: "last_30_days", marks: ["imported"] }, references, "2026-12", TODAY).map((chip) => chip.label), ["Last 30 days", "Imported"])
  assert.deepEqual(activity.removeFilterChip(filters, "tag:dining").tagIds, [])
  assert.deepEqual(activity.removeFilterChip({ ...F, when: "custom", custom: { from: "2026-12-01", to: "2026-12-05" }, sort: "date_asc" }, "when"), F)
  assert.equal(activity.whenLabel("month", "2026-12", null, TODAY), "This month")
  assert.equal(activity.whenLabel("month", "2026-11", null, TODAY), "November 2026")
  assert.equal(activity.whenLabel("custom", "2026-12", { from: "2026-12-01", to: "2026-12-09" }, TODAY), "Dec 1 – Dec 9")
}

// --- Summary words ----------------------------------------------------------------------
{
  const rows = activity.partRows([{ key: "needs", count: 1, total: "75.00" }, { key: "wants", count: 2, total: "25.00" }], { needs: "1400.00", wants: "600.00", savings: "500.00" })
  assert.deepEqual(rows.map((row) => [row.label, row.spent, row.budget, row.share]), [["Needs", "75.00", "1400.00", 75], ["Wants", "25.00", "600.00", 25], ["Savings", "0.00", "500.00", 0]])
  assert.equal(activity.partRows(undefined, null)[0].budget, null, "no budgets without a plan")
  assert.equal(activity.budgetTotal(rows), "2500.00", "the month's budget is the parts added up")
  assert.equal(activity.budgetTotal(activity.partRows(undefined, null)), null, "no total without a plan")
  assert.equal(activity.budgetTotal(activity.partRows(undefined, { needs: "1400.00", wants: "600.00" })), null, "no total while a part has no budget")
  assert.equal(activity.activityTitle("month", "2026-12", null, "2026-12-11"), "December", "the title is the month")
  assert.equal(activity.activityTitle("month", "2025-12", null, "2026-12-11"), "December 2025", "with the year in another year")
  assert.equal(activity.activityTitle("last_30_days", "2026-12", null, "2026-12-11"), "Last 30 days", "or the range")
  assert.equal(activity.activityTitle("all", "2026-12", null, "2026-12-11"), "All time")
  const { formatWholeDollars } = require("../lib/formatters.ts")
  assert.deepEqual(["536.03", "1491.00", "577.50", "0.40"].map(formatWholeDollars), ["$536", "$1,491", "$578", "$0"], "the parts' line shows whole dollars")

  assert.equal(activity.filteredTitle({ ...F, categories: ["wants"], tagIds: ["dining"] }, references, "2026-12", TODAY), "Dining out in December", "the narrowest filter names the result")
  assert.equal(activity.filteredTitle({ ...F, categories: ["wants"] }, references, "2026-12", TODAY), "Wants in December")
  assert.equal(activity.filteredTitle({ ...F, tagIds: ["dining", "food"] }, references, "2025-12", TODAY), "What you picked in December 2025")
  assert.equal(activity.filteredTitle({ ...F, when: "this_year" }, references, "2026-12", TODAY), "Spent this year")

  const monthByCategory = [{ key: "wants", count: 9, total: "680.00" }]
  assert.equal(activity.filteredLine({ count: 6, total_spent: "265.30", by_category: [{ key: "wants", count: 6, total: "265.30" }] }, monthByCategory, "month"), "6 transactions · 39% of Wants this month")
  assert.equal(activity.filteredLine({ count: 2, total_spent: "10.00", by_category: [{ key: "wants", count: 1, total: "5.00" }, { key: "needs", count: 1, total: "5.00" }] }, monthByCategory, "month"), "2 transactions", "no share across parts")
  assert.equal(activity.filteredLine({ count: 1, total_spent: "5.00", by_category: [{ key: "wants", count: 1, total: "5.00" }] }, monthByCategory, "all"), "1 transaction", "no share outside the month")

  assert.deepEqual(activity.searchLine({ count: 23, total_spent: "412.60", first_date: "2025-03-14" }, true, TODAY), { lead: "23 matches · $412.60", detail: "since March 2025 · about $19 a month" })
  assert.deepEqual(activity.searchLine({ count: 0, total_spent: "0.00", first_date: null }, true, TODAY), { lead: "0 matches", detail: null })
  assert.deepEqual(activity.searchLine({ count: 3, total_spent: "41.30", first_date: "2026-12-01" }, true, TODAY), { lead: "3 matches · $41.30", detail: null }, "one month has no monthly average")
  assert.equal(activity.searchLine({ count: 3, total_spent: "41.30", first_date: "2025-12-01" }, false, TODAY).detail, null, "the month's search has no since line")

  assert.equal(activity.comingUpLine(["Electric", "Car payment", "Rent", "Phone", "Internet", "Gym"]), "Electric, Car payment, Rent and 3 more")
  assert.equal(activity.comingUpLine(["Rent", "Rent"]), "Rent")
  assert.equal(activity.comingUpLine(["Rent", "Phone"]), "Rent and Phone")
  assert.equal(activity.dayLabel(TODAY, TODAY), "Today · Fri, Dec 11")
  assert.equal(activity.dayLabel("2026-12-10", TODAY), "Yesterday · Thu, Dec 10")
  assert.equal(activity.dayLabel("2026-12-09", TODAY), "Wed, Dec 9")
  assert.equal(activity.showButtonLabel(6, "265.30"), "Show 6 · $265.30")
  assert.equal(activity.showButtonLabel(0, "0.00"), "No matches")
  assert.equal(activity.showButtonLabel(null, null), "Show results")
  assert.equal(activity.recurringScheduleLine({ billing_type: "day_of_month", billing_day: 27 }), "Logs on the 27th")
  assert.equal(activity.recurringScheduleLine({ billing_type: "day_of_month", billing_day: 1 }), "Logs on the 1st")
  assert.equal(activity.recurringScheduleLine({ billing_type: "day_of_month", billing_day: 12 }), "Logs on the 12th")
  assert.equal(activity.recurringScheduleLine({ billing_type: "last_day", billing_day: null }), "Logs on the last day")
  assert.equal(activity.recurringScheduleLine(null), "Recurring bill")
  assert.equal(activity.moreLikeThisLine("Dining out", { count: 6, total_spent: "265.30" }, "2026-12", TODAY), "Dining out · 6 this month · $265.30")
  assert.equal(activity.moreLikeThisLine("Dining out", { count: 2, total_spent: "20.00" }, "2026-10", TODAY), "Dining out · 2 in October · $20.00")
  assert.equal(activity.loadMoreLabel(14, "2026-12", TODAY), "Earlier in December · 14 more")
  assert.equal(activity.loadMoreLabel(14, null, TODAY), "14 more")
}

// --- Saved view ---------------------------------------------------------------------------
{
  const store = new Map()
  global.window = { sessionStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key), key: (index) => [...store.keys()][index] ?? null, get length() { return store.size } } }
  const viewState = require("../lib/transaction-view-state.ts")
  const saved = { month: "2026-11", filters: { ...F, tagIds: ["dining"], marks: ["note"] }, searchQuery: "uber", searchScope: "month" }
  viewState.writeTransactionViewState("user_1", saved)
  assert.deepEqual(viewState.readTransactionViewState("user_1"), saved)
  store.set("budget:transactions:view:v2:user_1", JSON.stringify({ ...saved, filters: { ...saved.filters, marks: ["bogus"] } }))
  assert.equal(viewState.readTransactionViewState("user_1"), null, "an unknown mark is dropped")
  assert.equal(store.size, 0, "and the bad state is removed")
  delete global.window
}

// --- Select several ----------------------------------------------------------------------
const bulk = require("../lib/domain/financial/bulk-edit.ts")
const ui = (id, amount, extra = {}) => ({ id, date: "2026-12-10", expense: id, amount, category: "needs", is_split: false, notes: null, source: "manual", recurring_expense_id: null, tag: { id: "uncat", name: "Uncategorized" }, context: null, card: { id: "amex", name: "Amex Gold" }, created_at: "", updated_at: "", ...extra })
;(async () => {
  const rides = [ui("r1", "18.40"), ui("r2", "22.60"), ui("r3", "19.10", { tag: { id: "car", name: "Car" } }), ui("r4", "26.10")]
  assert.equal(bulk.selectionLine(rides), "4 transactions · $86.20")
  assert.equal(bulk.selectionLine([rides[0]]), "1 transaction · $18.40")

  assert.deepEqual(bulk.bulkUpdateInput({ kind: "tag", tagId: "car" }), { tag_id: "car" })
  assert.deepEqual(bulk.bulkUpdateInput({ kind: "category", category: "wants" }), { category: "wants" })
  assert.deepEqual(bulk.bulkUpdateInput({ kind: "card", cardId: null }), { card_id: null }, "No card clears it")
  assert.deepEqual(bulk.bulkUpdateInput({ kind: "context", contextId: "japan" }), { context_id: "japan" })
  assert.equal(bulk.bulkUpdateInput({ kind: "delete" }), null)
  assert.equal(bulk.changesTransaction(rides[2], { kind: "tag", tagId: "car" }), false, "already tagged Car")
  assert.equal(bulk.changesTransaction(rides[0], { kind: "context", contextId: null }), false, "already has no context")
  assert.equal(bulk.changesTransaction(rides[0], { kind: "card", cardId: null }), true)

  // All succeed: one at a time, in order, skipping the one already as asked.
  const applied = []; const progress = []
  const ok = await bulk.runBulk(rides, { kind: "tag", tagId: "car" }, async (item) => { applied.push(item.id) }, (finished) => progress.push(finished))
  assert.deepEqual(applied, ["r1", "r2", "r4"])
  assert.deepEqual(progress, [1, 2, 3, 4])
  assert.deepEqual(ok, { done: ["r1", "r2", "r3", "r4"], failed: null, notReached: [] })
  assert.equal(bulk.bulkResultMessage("tag", ok, 4), "Changed the tag on 4 transactions.")

  // A failure stops the run: earlier ones stay changed, later ones are not touched.
  const tried = []
  const stopped = await bulk.runBulk(rides, { kind: "delete" }, async (item) => { tried.push(item.id); if (item.id === "r3") throw new Error("The Vault is locked") })
  assert.deepEqual(tried, ["r1", "r2", "r3"], "nothing after the failure is tried")
  assert.deepEqual(stopped, { done: ["r1", "r2"], failed: { id: "r3", reason: "The Vault is locked" }, notReached: ["r4"] })
  assert.equal(bulk.bulkResultMessage("delete", stopped, 4), "Deleted 2 of 4, then stopped: The Vault is locked. The other 2 are still selected and were not deleted.")
  const one = await bulk.runBulk(rides.slice(0, 2), { kind: "category", category: "wants" }, async (item) => { if (item.id === "r2") throw new Error("") }, undefined, () => "It could not be saved.")
  assert.equal(bulk.bulkResultMessage("category", one, 2), "Changed 1 of 2, then stopped: It could not be saved. The other 1 is still selected and was not changed.")

  assert.equal(bulk.bulkTitle("card", 4), "Change card")
  assert.equal(bulk.bulkTitle("delete", 1), "Delete 1 transaction?")
  assert.equal(bulk.bulkButtonLabel("tag", 4), "Apply to 4")
  assert.equal(bulk.bulkButtonLabel("delete", 4), "Delete 4")
  assert.equal(bulk.bulkProgressLabel("tag", 1, 4), "Changing 2 of 4…")
  assert.equal(bulk.bulkProgressLabel("delete", 4, 4), "Deleting 4 of 4…")

  console.log("Activity checks passed")
})().catch((error) => { console.error(error); process.exit(1) })
