// Overview screen: month pace, the daily amount, and the view models the cards read.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const { monthPace, dailyAllowanceCents, paceToleranceCents } = require("../lib/domain/financial/pace.ts")
const view = require("../app/_lib/overview-view.ts")

// Pace: an even spread of the budget by the end of today.
assert.deepEqual(monthPace({ budgetCents: 250000, actualCents: 95000, elapsedDays: 11, daysInMonth: 31 }), { expectedCents: 88710, deltaCents: 6290, status: "over" })
assert.equal(monthPace({ budgetCents: 140000, actualCents: 47000, elapsedDays: 11, daysInMonth: 31 }).status, "on", "within 2% of the budget is on pace")
assert.equal(monthPace({ budgetCents: 60000, actualCents: 10000, elapsedDays: 11, daysInMonth: 31 }).status, "under")
assert.equal(paceToleranceCents(1000), 100, "tolerance is at least $1")
assert.equal(monthPace({ budgetCents: 0, actualCents: 500, elapsedDays: 5, daysInMonth: 30 }), null, "no budget, no pace")
assert.equal(monthPace({ budgetCents: 1000, actualCents: 0, elapsedDays: 0, daysInMonth: 30 }), null, "a month that has not started has no pace")
assert.equal(monthPace({ budgetCents: 1000, actualCents: 0, elapsedDays: 30, daysInMonth: 30 }), null, "a finished month has no pace")

// Daily amount: what is left over the days remaining, rounded down to the cent.
assert.equal(dailyAllowanceCents(157500, 21), 7500)
assert.equal(dailyAllowanceCents(100, 3), 33)
assert.equal(dailyAllowanceCents(0, 10), null)
assert.equal(dailyAllowanceCents(-500, 10), null, "over budget leaves nothing to spread")
assert.equal(dailyAllowanceCents(500, 0), null)

const category = (name, budget, spent) => ({ category: name, budget_amount: budget, actual_spend: spent, remaining_amount: "0.00", percent_used: "0.00", status: "under" })
const overview = (progress, extra = {}) => ({
  month: "2026-12",
  budget: { has_budget: true, monthly_income: "2500.00", resolved_effective_month: "2026-12", is_exact_match: true },
  summary: { total_spent: "925.00", total_budget: "2500.00", left_this_month: "1575.00", percent_spent: "37.00" },
  month_progress: progress,
  categories: [category("needs", "1400.00", "470.00"), category("wants", "600.00", "255.00"), category("savings", "500.00", "200.00")],
  tags: [], recurring: {}, savings_plan: {}, recent_transactions: [], status_cards: [],
  ...extra,
})
const current = { status: "current", days_in_month: 31, day_of_month: 11, days_elapsed: 11, days_remaining: 21, percent_elapsed: "35.48", daily_available_remaining: "75.00", projected_month_end_spend: null }
const past = { ...current, status: "past", day_of_month: 0, days_elapsed: 31, days_remaining: 0, percent_elapsed: "100.00", daily_available_remaining: null }
const future = { ...current, status: "future", day_of_month: 0, days_elapsed: 0, days_remaining: 31, percent_elapsed: "0.00", daily_available_remaining: null }
const fmt = (cents) => `$${(cents / 100).toFixed(2)}`

// Summary card states.
assert.deepEqual(view.summaryView(overview(current, { budget: { has_budget: false } }), null), { kind: "no_budget" })
assert.deepEqual(view.summaryView(overview(future), null), { kind: "future", budgetCents: 250000 })
const open = view.summaryView(overview(current), null)
assert.equal(open.kind, "current")
assert.equal(open.leftCents, 157500)
assert.equal(open.dailyCents, 7500)
assert.equal(open.daysRemaining, 21)
assert.equal(open.spentPercent, 37)
assert.equal(open.elapsedPercent, 35.48)
assert.equal(open.pace.status, "on", "$37.90 over a $2,500 budget is within the 2% band")

const computed = { result_type: "surplus", surplus_amount: "180.40", deficit_amount: "0.00" }
const ready = view.summaryView(overview(past), { month: "2026-12", status: "ready_to_close", is_closeable: true, computed, closeout: null })
assert.equal(ready.kind, "ended")
assert.equal(ready.closeAction, "close")
assert.deepEqual(ready.result, { type: "surplus", amountCents: 18040 })
assert.equal(ready.closed, null)
assert.equal(view.summaryView(overview(past), { month: "2026-12", status: "reopened", is_closeable: true, computed, closeout: null }).closeAction, "reclose")

const allocations = [
  { id: "a1", allocation_type: "fund", fund_id: "f1", fund_name: "Emergency fund", label: null, amount: "120.40", target_month: null, notes: null },
  { id: "a2", allocation_type: "buffer", fund_id: null, fund_name: null, label: null, amount: "60.00", target_month: null, notes: null },
  { id: "a3", allocation_type: "other", fund_id: null, fund_name: null, label: null, amount: "0.00", target_month: null, notes: null },
]
const saved = { id: "c1", status: "closed", result_type: "surplus", surplus_amount: "180.40", deficit_amount: "0.00", allocated_amount: "180.40", unallocated_amount: "0.00", is_stale: false, stale_reasons: [], closed_at: "2027-01-02T10:00:00Z", reopened_at: null, notes: null, allocations }
const closed = view.summaryView(overview(past), { month: "2026-12", status: "closed", is_closeable: false, computed: { ...computed, surplus_amount: "999.00" }, closeout: saved })
assert.equal(closed.closeAction, null)
assert.deepEqual(closed.result, { type: "surplus", amountCents: 18040 }, "a closed month shows the saved result, not the current computation")
assert.deepEqual(closed.closed.allocations.map((item) => item.id), ["a1", "a2"], "zero allocations are hidden")
assert.equal(closed.closed.stale, false)
const stale = view.summaryView(overview(past), { month: "2026-12", status: "closed", is_closeable: false, computed, closeout: { ...saved, is_stale: true } })
assert.equal(stale.closed.stale, true)
const fallback = view.summaryView(overview(past), null)
assert.deepEqual(fallback.result, { type: "surplus", amountCents: 157500 }, "without a closeout, the result comes from the overview totals")

// Budget rows: pace notes on the current month, results on a past one; savings reads the other way.
const [needs, wants, savings] = view.budgetRows(overview(current), fmt)
assert.deepEqual(needs.headline, { amountCents: 93000, label: "left" })
assert.deepEqual(needs.note, { text: "On pace", tone: "good" })
assert.deepEqual(wants.note, { text: "$42.10 over pace", tone: "warning" })
assert.deepEqual(savings.headline, { amountCents: 30000, label: "to go" })
assert.deepEqual(savings.note, { text: "Ahead of plan", tone: "good" }, "saving faster than the even spread is good")
const behind = view.budgetRows(overview(current, { categories: [category("savings", "500.00", "50.00")] }), fmt)[0]
assert.deepEqual(behind.note, { text: "$127.42 behind plan", tone: "warning" })
const ended = view.budgetRows(overview(past, { categories: [category("wants", "600.00", "657.50"), category("savings", "500.00", "300.00")] }), fmt)
assert.equal(ended[0].isOver, true)
assert.equal(ended[0].fillPercent, 100)
assert.deepEqual(ended[0].headline, { amountCents: 5750, label: "over" })
assert.deepEqual(ended[0].note, { text: "Over budget", tone: "danger" })
assert.deepEqual(ended[1].headline, { amountCents: 20000, label: "short" })
assert.equal(ended[1].isOver, false, "savings is never shown as over budget")
assert.equal(view.budgetRows(overview(future), fmt)[0].note, null, "a future month has no notes")
assert.deepEqual(view.budgetRows(overview(current, { categories: [category("wants", "0.00", "0.00")] }), fmt)[0].headline, { text: "No budget" })
assert.equal(wants.rollover, null, "a row without a rollover has none")
const rolledIn = view.budgetRows(overview(current, { categories: [{ ...category("wants", "1800.00", "100.00"), rollover_amount: "300.00", rollover_from_month: "2026-11" }] }), fmt)[0]
assert.deepEqual(rolledIn.rollover, { amountCents: 30000, fromMonth: "2026-11" }, "a row carries the amount rolled in and where it came from")
assert.equal(rolledIn.budgetCents, 180000, "the rollover is part of the row's budget")

// To do: most urgent first, at most four, empty when there is nothing to do.
const setupStatus = { budget_profile_complete: true, onboarding_dismissed: false, setup_tasks: [
  { key: "add_first_transaction", label: "Add your first transaction", status: "available", completed: false },
  { key: "add_recurring_expenses", label: "Add recurring bills", status: "available", completed: false },
  { key: "import_transactions", label: "Import a CSV", status: "completed", completed: true },
] }
const none = { pendingCount: 0, reviewEnabled: true, previousCloseout: null, recurringFailed: false, setupStatus: null, setupDismissed: false }
assert.deepEqual(view.todoItems(none), [])
const all = view.todoItems({ ...none, pendingCount: 3, previousCloseout: { month: "2026-11", status: "ready_to_close", is_closeable: true, computed, closeout: null }, recurringFailed: true, setupStatus })
assert.deepEqual(all.map((item) => item.kind), ["review", "close_previous", "recurring_failed", "setup"])
assert.equal(all.length, view.TODO_LIMIT)
assert.deepEqual(view.todoItems({ ...none, setupStatus }).map((item) => item.task.key), ["add_first_transaction", "add_recurring_expenses"], "completed setup steps drop out")
assert.deepEqual(view.todoItems({ ...none, setupStatus, setupDismissed: true }), [], "the old progress-card dismissal still hides setup")
assert.deepEqual(view.todoItems({ ...none, setupStatus: { ...setupStatus, onboarding_dismissed: true } }), [])
assert.deepEqual(view.todoItems({ ...none, pendingCount: 3, reviewEnabled: false }), [], "review needs pending capture")
assert.deepEqual(view.todoItems({ ...none, owed: { totalCents: 45620, count: 2, oldestDays: 14 } }), [{ kind: "owed", totalCents: 45620, count: 2 }], "money owed on splits is a to-do")
assert.deepEqual(view.todoItems({ ...none, owed: { totalCents: 0, count: 0, oldestDays: 0 } }), [], "nothing owed, no to-do")
assert.deepEqual(view.todoItems({ ...none, previousCloseout: { month: "2026-11", status: "closed", is_closeable: false, computed, closeout: saved } }), [])

// Funds: active funds only.
assert.deepEqual(view.fundsSummary([{ status: "active", current_balance: "4000.00" }, { status: "active", current_balance: "200.50" }, { status: "archived", current_balance: "999.00" }]), { activeCount: 2, totalCents: 420050 })

console.log("Overview tests passed")
