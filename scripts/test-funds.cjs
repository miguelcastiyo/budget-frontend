// Funds screens: money parsing, presentation state and grouping, entry labels,
// the balance breakdown, and the payloads the entry dialog sends.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const view = require("../app/funds/_lib/fund-view.ts")

const fund = (id, balance, goal = null, extra = {}) => ({ id, name: id, status: "active", goal_amount: goal, target_month: null, notes: null, current_balance: balance, percent_funded: goal ? String((Number(balance) / Number(goal)) * 100) : null, entries_count: 0, ...extra })
const entry = (amount, extra = {}) => ({ id: `e${amount}`, fund_id: "f", entry_date: "2026-12-01", entry_type: "contribution", direction: "in", amount, source_type: "manual", source_month: null, source_transaction_id: null, source_closeout_id: null, note: null, created_at: "", updated_at: "", ...extra })

// --- Money parsing ------------------------------------------------------------
{
  assert.equal(view.moneyToCents("12.5"), 1250)
  assert.equal(view.moneyToCents("$1,200.999"), 120099, "extra decimals are cut, not rounded")
  assert.equal(view.moneyToCents("-3"), -300)
  assert.equal(view.moneyToCents("abc"), 0)
  assert.equal(view.moneyToCents(null), 0)
  assert.equal(view.parseAmount("7.25"), 7.25)
  assert.equal(view.parseAmount(""), 0)
  assert.equal(view.hasPositiveAmount("0.00"), false)
  assert.equal(view.hasPositiveAmount(4), true)
  assert.equal(view.fundProgressWidth("140"), "100%")
  assert.equal(view.fundProgressWidth(null), "0%")
  assert.equal(view.numberLabel(1, "entry", "entries"), "1 entry")
  assert.equal(view.numberLabel(2, "entry", "entries"), "2 entries")
}

// --- Presentation state and grouping -----------------------------------------
{
  assert.equal(view.getFundPresentationState(fund("a", "50")), "open_ended")
  assert.equal(view.getFundPresentationState(fund("a", "0", "100")), "not_started")
  assert.equal(view.getFundPresentationState(fund("a", "40", "100")), "in_progress")
  assert.equal(view.getFundPresentationState(fund("a", "100.00", "100")), "goal_reached")

  const funds = [
    fund("trip", "10", "400", { target_month: "2027-09" }),
    fund("car", "30"),
    fund("done", "500", "500"),
    fund("emergency", "0", "6000", { target_month: "2027-06" }),
    fund("laptop", "5", "900"),
  ]
  const groups = view.groupActiveFunds(funds)
  assert.deepEqual(groups.map((group) => group.key), ["in_progress", "open_ended", "goal_reached"])
  assert.deepEqual(groups[0].funds.map((item) => item.id), ["emergency", "trip", "laptop"], "in progress: earliest target month first, no target last")
  assert.deepEqual(groups[1].funds.map((item) => item.id), ["car"])
  assert.equal(view.activeFundStateSummary(funds), "3 in progress · 1 ongoing · 1 goal reached")
  assert.equal(view.activeFundStateSummary([]), "0 active")
  assert.deepEqual(view.groupActiveFunds([fund("car", "1")]).map((group) => group.key), ["open_ended"], "empty groups are left out")
}

// --- Entry labels and editability ---------------------------------------------
{
  assert.equal(view.entryTypeLabel(entry("5", { source_type: "month_closeout" })), "Month closeout")
  assert.equal(view.entryTypeLabel(entry("5", { source_type: "transaction" })), "Savings transaction")
  assert.equal(view.entryTypeLabel(entry("5", { source_type: "transaction", direction: "out" })), "Transaction-linked use")
  assert.equal(view.entryTypeLabel(entry("5", { source_type: "starting_balance", entry_type: "starting_balance" })), "Starting balance")
  assert.equal(view.entryTypeLabel(entry("5", { entry_type: "adjustment", source_type: "correction" })), "Adjustment")
  assert.equal(view.entryTypeLabel(entry("5")), "Added money")
  assert.equal(view.entryTypeLabel(entry("5", { direction: "out", entry_type: "withdrawal" })), "Used money")
  assert.equal(view.canEditEntry(entry("5")), true)
  assert.equal(view.canEditEntry(entry("5", { source_type: "starting_balance" })), true)
  assert.equal(view.canEditEntry(entry("5", { source_type: "transaction" })), false, "linked entries change from their transaction")
  assert.equal(view.canEditEntry(entry("5", { source_type: "month_closeout" })), false)
}

// --- Balance breakdown ----------------------------------------------------------
{
  const detail = { ...fund("f", "735", "1000"), source_breakdown: { starting_balance: "500", transaction: "200", manual: "75", month_closeout: "0", correction: "0" }, recent_entries: [] }
  const rows = view.buildBalanceBreakdownRows(detail, [entry("75"), entry("40", { direction: "out", entry_type: "withdrawal" }), entry("200", { source_type: "transaction" })])
  assert.deepEqual(rows, [
    { label: "Starting balance", amount: 500 },
    { label: "Contributions", amount: 275 },
    { label: "Withdrawals", amount: -40 },
  ], "manual + linked contributions combine; zero rows are hidden")
}

// --- Entry payloads -------------------------------------------------------------
{
  const base = { ...view.getEntryFormState(null, "add"), entry_date: "2026-12-11", amount: "200", note: "  Bonus  " }
  assert.equal(base.budget_tracking, "fund_only")
  assert.equal(base.entry_type, "contribution")
  assert.deepEqual(view.buildEntryPayload(base, "add"), { entry_date: "2026-12-11", entry_type: "contribution", direction: "in", amount: "200", source_type: "manual", note: "Bonus", budget_tracking: "fund_only", transaction_id: null, transaction: null })

  const created = view.buildEntryPayload({ ...base, budget_tracking: "create_transaction", transaction_expense: " Transfer ", transaction_tag_id: "tag", transaction_card_id: "", transaction_notes: "", transaction_id: "ignored" }, "add")
  assert.deepEqual(created.transaction, { expense: "Transfer", tag_id: "tag", card_id: null, notes: null })
  assert.equal(created.transaction_id, null)

  const linked = view.buildEntryPayload({ ...base, budget_tracking: "link_existing_transaction", transaction_id: "tx1" }, "add")
  assert.equal(linked.transaction_id, "tx1")
  assert.equal(linked.transaction, null)

  const used = view.buildEntryPayload({ ...view.getEntryFormState(null, "use"), amount: "40", budget_tracking: "create_transaction" }, "use")
  assert.equal(used.direction, "out")
  assert.equal(used.entry_type, "withdrawal")
  assert.equal(used.budget_tracking, "fund_only", "Use money is always fund-only today")

  const editing = view.getEntryFormState(entry("90", { source_type: "month_closeout", note: "Nov" }), "add")
  assert.equal(editing.amount, "90")
  assert.equal(editing.source_type, "manual")
  assert.equal(editing.note, "Nov")
}

// --- Fund form state ------------------------------------------------------------
{
  assert.deepEqual(view.getFundFormState(null), { name: "", goal_amount: "", target_month: "", notes: "", starting_balance: "" })
  assert.deepEqual(view.getFundFormState(fund("Trip", "10", "400", { target_month: "2027-09", notes: "Tokyo" })), { name: "Trip", goal_amount: "400", target_month: "2027-09", notes: "Tokyo", starting_balance: "" })
}

console.log("Funds checks passed")
