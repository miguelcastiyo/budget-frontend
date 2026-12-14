// Split purchases: your share is the amount; what you paid, what's owed and what came back sit beside it.
// The states, the odd cent, paybacks, validation, the fund-paid interplay and the words the screens show.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const split = require("../lib/domain/financial/split.ts")
const paid = require("../lib/domain/financial/fund-paid.ts")
const { createTransaction, updateTransaction } = require("../lib/domain/financial/transactions.ts")
const { monthOverview } = require("../lib/domain/financial/overview.ts")

const detail = (pattern) => (error) => pattern.test(error.details?.[0]?.message ?? "")
const hotel = (extra = {}) => ({ amountCents: 45620, isSplit: true, splitTotalCents: 91240, splitSettle: "owed", splitPaidBackCents: null, splitPaidBackOn: null, ...extra })

// States
assert.equal(split.splitState({ amountCents: 500, isSplit: false }), "none")
assert.equal(split.splitState({ amountCents: 500, isSplit: true }), "legacy", "Split from before shares")
assert.equal(split.splitState(hotel()), "owed")
assert.equal(split.splitState(hotel({ splitSettle: "settled" })), "settled")
assert.equal(split.splitState(hotel({ splitPaidBackCents: 45620 })), "settled", "all paid back")
assert.equal(split.splitState(hotel({ amountCents: 91240 })), "settled", "a share of all of it owes nothing")

// What's owed
assert.equal(split.owedCents(hotel()), 45620)
assert.equal(split.owedCents(hotel({ splitPaidBackCents: 20000 })), 25620, "partial payback")
assert.equal(split.owedCents(hotel({ splitSettle: "settled" })), 0)
assert.equal(split.owedCents({ amountCents: 500, isSplit: true }), 0, "legacy owes nothing")

// The odd cent goes to your share
assert.equal(split.halfShareCents(91240), 45620)
assert.equal(split.halfShareCents(91241), 45621)
assert.equal(split.halfShareCents(1), 1)

// Cash: what you paid when split
assert.equal(split.cashCents(hotel()), 91240)
assert.equal(split.cashCents({ amountCents: 500 }), 500)

// Paybacks add up, keep the last date and never exceed what's owed
const part = split.markPaidBack(hotel(), 20000, "2026-10-20")
assert.equal(part.splitPaidBackCents, 20000)
assert.equal(part.splitPaidBackOn, "2026-10-20")
const rest = split.markPaidBack(part, 25620, "2026-10-28")
assert.equal(rest.splitPaidBackCents, 45620)
assert.equal(split.splitState(rest), "settled")
assert.throws(() => split.markPaidBack(hotel(), 45621, "2026-10-20"), detail(/can't be more than the \$456\.20 owed/))
assert.throws(() => split.markPaidBack(hotel(), 0, "2026-10-20"), detail(/greater than 0/))
assert.throws(() => split.markPaidBack(hotel({ splitSettle: "settled" }), 100, "2026-10-20"), detail(/nothing is owed/))

// Creating and updating through the domain commands
const base = { id: "t1", userId: "u", date: "2026-10-14", expense: "Hotel", category: "wants" }
const created = createTransaction({ ...base, amount: "456.20", split: { totalCents: 91240, settle: "owed" } })
assert.equal(created.amountCents, 45620, "amount is the share")
assert.equal(created.splitTotalCents, 91240)
assert.equal(created.isSplit, true, "a split is marked Split")
assert.throws(() => createTransaction({ ...base, amount: "1000.00", split: { totalCents: 91240, settle: "owed" } }), (error) => error.details?.[0]?.message === "your share can't be more than what you paid")
assert.throws(() => createTransaction({ ...base, amount: "1.00", split: { totalCents: 0, settle: "owed" } }), (error) => error.details?.[0]?.field === "split.total")
const renamed = updateTransaction({ ...created, splitPaidBackCents: 10000, splitPaidBackOn: "2026-10-20" }, { expense: "Hotel Gracery" })
assert.equal(renamed.splitTotalCents, 91240, "an edit without a split keeps it")
assert.equal(renamed.splitPaidBackCents, 10000, "and keeps what came back")
assert.throws(() => updateTransaction(created, { amount: "1000.00" }), (error) => error.details?.[0]?.field === "amount", "a share above what you paid is refused")
const cleared = updateTransaction(created, { isSplit: false, amount: "912.40" })
assert.equal(cleared.splitTotalCents, null, "Split off clears it")
assert.equal(cleared.isSplit, false)
assert.throws(() => updateTransaction({ ...created, splitPaidBackCents: 40000 }, { split: { totalCents: 80000, settle: "owed" } }), detail(/less than what was already paid back/), "what you paid can't drop below your share plus what came back")
const legacy = updateTransaction(createTransaction({ ...base, amount: "50.00", isSplit: true }), { expense: "Dinner" })
assert.equal(legacy.isSplit, true, "a legacy split stays marked")
assert.equal(legacy.splitTotalCents, null)

// Your share is what the month counts
const records = [
  { id: "a", userId: "u", date: "2026-10-14", expense: "Hotel", category: "wants", isSplit: true, notes: null, source: "manual", recurringExpenseId: null, importFingerprint: null, tagId: "t", contextId: null, cardId: null, isDeleted: false, createdSequence: 1, amountCents: 45620, splitTotalCents: 91240, splitSettle: "owed" },
]
const overview = monthOverview({ transactions: records, budgets: [], occurrences: [], month: "2026-10", currentDate: "2026-10-20" })
assert.equal(overview.summary.totalSpent, "456.20", "the month counts the share, not what you paid")

// With a fund that paid the whole charge
assert.equal(paid.budgetCents({ ...hotel(), fundPaidCents: 91240 }), 0, "nothing reaches the budget")
assert.equal(paid.paidBackCents({ ...hotel(), fundPaidCents: 91240 }), 0, "still owed is not paid back")
assert.equal(paid.paidBackCents({ ...hotel({ splitPaidBackCents: 45620 }), fundPaidCents: 91240 }), 45620, "kept after it came back")
assert.equal(paid.paidBackCents({ ...hotel({ splitPaidBackCents: 45620 }), fundPaidCents: 45620 }), 0, "went back into the fund")
assert.equal(paid.payPickCents({ ...hotel() }, "fund_1"), 91240, "an owed split can be paid in full from a fund")
assert.equal(paid.payPickCents({ ...hotel({ splitSettle: "settled" }) }, "fund_1"), 45620, "a settled split pays your share")

// Words
assert.deepEqual(split.splitChip(hotel()), { tone: "owed", text: "Owed $456.20" })
assert.deepEqual(split.splitChip(rest), { tone: "done", text: "Paid back Oct 28" })
assert.equal(split.splitChip(hotel({ splitSettle: "settled" })), null, "settled from the start has no chip")
assert.equal(split.splitOfLine(hotel()), "of $912.40")
assert.equal(split.waitingText("2026-10-14", "2026-10-28"), "Waiting · 14 days")
assert.equal(split.waitingText("2026-10-27", "2026-10-28"), "Waiting · 1 day")
assert.equal(split.waitingText("2026-10-28", "2026-10-28"), "Waiting · today")
const summary = split.owedSummary([{ ...hotel(), date: "2026-10-14" }, { ...hotel({ amountCents: 160000, splitTotalCents: 320000 }), date: "2026-10-01" }, { ...hotel(), date: "2026-10-02", isDeleted: true }], "2026-10-28")
assert.deepEqual(summary, { totalCents: 205620, count: 2, oldestDays: 27 })
assert.equal(split.owedSummaryLine(summary), "2 splits waiting · oldest 27 days")
assert.equal(split.owedSummaryLine({ totalCents: 100, count: 1, oldestDays: 3 }), "1 split waiting")
assert.equal(split.splitSummaryLine(45620, 91240, "owed", "October"), "Your $456.20 share counts toward October. $456.20 is owed to you.")
assert.equal(split.splitSummaryLine(45620, 91240, "settled", "October"), "Your $456.20 share counts toward October.")
assert.deepEqual(split.splitView(hotel()), { status: "owed", total: "912.40", owed: "456.20", paid_back: "0.00", paid_back_on: null, settle: "owed" })
assert.equal(split.splitView({ amountCents: 500, isSplit: false }), null)
assert.equal(split.splitView({ amountCents: 500, isSplit: true }).status, "legacy")

// CSV: an export re-imports as the same split; a file with only is_split stays an old split.
{
  const csv = require("../lib/domain/financial/csv.ts")
  const exported = csv.exportTransactions([{ ...records[0], splitPaidBackCents: 20000, splitPaidBackOn: "2026-10-20", notes: null }], { tagName: () => "Lodging", createdAt: "", updatedAt: "" })
  const [header, line] = exported.trimEnd().split("\n")
  assert.ok(header.endsWith(",notes,split_total,split_settle,split_paid_back,split_paid_back_on"))
  assert.ok(line.endsWith(",912.40,owed,200.00,2026-10-20"), line)
  const row = (extra) => ({ row: 2, date: "2026-10-14", expense: "Hotel", amount: "456.20", externalCategory: "wants", tag: "Lodging", isSplit: true, ...extra })
  const plan = csv.planCsvImport([row({ splitTotal: "912.40", splitSettle: "owed", splitPaidBack: "200.00", splitPaidBackOn: "2026-10-20" })], [], { year: 2026, userId: "u", batchId: "b" })
  const [imported] = plan.accepted
  assert.deepEqual([imported.amountCents, imported.splitTotalCents, imported.splitSettle, imported.splitPaidBackCents, imported.splitPaidBackOn], [45620, 91240, "owed", 20000, "2026-10-20"])
  assert.equal(split.owedCents(imported), 25620)
  const old = csv.planCsvImport([row({})], [], { year: 2026, userId: "u", batchId: "b" }).accepted[0]
  assert.deepEqual([old.isSplit, old.splitTotalCents], [true, null], "is_split alone is an old split")
  const settled = csv.planCsvImport([row({ isSplit: false, splitTotal: "912.40", splitSettle: "settled" })], [], { year: 2026, userId: "u", batchId: "b" }).accepted[0]
  assert.deepEqual([settled.isSplit, settled.splitSettle], [true, "settled"], "what you paid makes it a split")
  const bad = csv.planCsvImport([row({ splitTotal: "100.00" })], [], { year: 2026, userId: "u", batchId: "b" })
  assert.deepEqual([bad.accepted.length, bad.errors[0]?.field], [0, "amount"], "a share above what you paid is a row error")
  const tooMuch = csv.planCsvImport([row({ splitTotal: "912.40", splitPaidBack: "500.00" })], [], { year: 2026, userId: "u", batchId: "b" })
  assert.deepEqual([tooMuch.accepted.length, tooMuch.errors[0]?.field], [0, "split_paid_back"], "paid back above what's owed is a row error")
}

// Rent: each month's charge starts owed, or already paid back on its due date.
{
  const { occurrenceSplit } = require("../lib/domain/financial/recurring.ts")
  const rule = { amountCents: 150000, splitTotalCents: 300000, splitSettle: "owed", splitPaidBackEachMonth: false }
  assert.deepEqual(occurrenceSplit(rule, "2026-12-01"), { isSplit: true, splitTotalCents: 300000, splitSettle: "owed", splitPaidBackCents: null, splitPaidBackOn: null })
  assert.deepEqual(occurrenceSplit({ ...rule, splitPaidBackEachMonth: true }, "2026-12-01"), { isSplit: true, splitTotalCents: 300000, splitSettle: "owed", splitPaidBackCents: 150000, splitPaidBackOn: "2026-12-01" })
  assert.deepEqual(occurrenceSplit({ amountCents: 150000 }, "2026-12-01"), { isSplit: false })
}

// Old splits: which still need a share.
assert.equal(split.needsShare({ amountCents: 500, isSplit: true }), true)
assert.equal(split.needsShare({ amountCents: 500, isSplit: true, splitLegacyChecked: true }), false)
assert.equal(split.needsShare(hotel()), false)
assert.equal(split.oldSplitsLine(1), "1 old split needs a share")
assert.equal(split.oldSplitsLine(12), "12 old splits need a share")

console.log("Split purchase tests passed")
