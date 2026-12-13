// Paid from a fund: the budget rule (a purchase counts only for what no fund paid), picking purchases
// against a statement, the edit and delete questions, and the words the screens show.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const paid = require("../lib/domain/financial/fund-paid.ts")
const { monthOverview } = require("../lib/domain/financial/overview.ts")
const { spendingByMonth } = require("../lib/domain/financial/insights-history.ts")
const { hasMark, transactionSummary } = require("../lib/domain/financial/transactions.ts")
const { activityRows, entryView } = require("../app/funds/_lib/fund-copy.ts")

let sequence = 0
const record = (id, date, cents, extra = {}) => ({ id, userId: "u", date, expense: id, amountCents: cents, category: "wants", isSplit: false, notes: null, source: "manual", recurringExpenseId: null, importFingerprint: null, tagId: "tag", contextId: null, cardId: null, isDeleted: false, createdSequence: ++sequence, ...extra })

// --- The budget rule ------------------------------------------------------------------
{
  assert.equal(paid.budgetCents({ amountCents: 10000 }), 10000, "no fund: all of it counts")
  assert.equal(paid.budgetCents({ amountCents: 10000, fundPaidCents: 10000 }), 0, "paid in full: none of it counts")
  assert.equal(paid.budgetCents({ amountCents: 10000, fundPaidCents: 3000 }), 7000, "paid in part: the rest counts")
  assert.equal(paid.budgetCents({ amountCents: 1500, fundPaidCents: 3000 }), 0, "paid back after the fund paid: never below zero")
  assert.equal(paid.paidBackCents({ amountCents: 1500, fundPaidCents: 3000 }), 1500)
  assert.equal(paid.paidBackCents({ amountCents: 4500, fundPaidCents: 3000 }), 0)
  const kept = paid.budgetRecords([record("a", "2026-10-01", 5000), record("b", "2026-10-02", 5000, { fundPaidCents: 5000 }), record("c", "2026-10-03", 5000, { fundPaidCents: 2000 })])
  assert.deepEqual(kept.map((item) => [item.id, item.amountCents]), [["a", 5000], ["c", 3000]], "fully paid purchases leave; partly paid ones count the rest")
  assert.equal(paid.isFundPaid({ fundPaidCents: 1 }), true)
  assert.equal(paid.isFundPaid({}), false)
  const view = paid.fundPaidView({ amountCents: 1500, fundPaidCents: 3000, fundPaidFundId: "f1" }, [{ id: "f1", name: "Emergency Fund" }])
  assert.deepEqual(view, { fund_id: "f1", fund_name: "Emergency Fund", amount: "30.00", paid_back: "15.00" })
  assert.equal(paid.fundPaidView({ amountCents: 1500 }, []), null)
}

// --- Loading: withdrawals become what the fund paid -------------------------------------
{
  const items = { t1: { category: "wants" }, t2: { category: "savings" }, t3: { category: "needs" } }
  paid.applyFundWithdrawals([
    { direction: "out", source_type: "transaction", source_transaction_id: "t1", amount_cents: 4000, fund_id: "f1" },
    { direction: "out", source_type: "transaction", source_transaction_id: "t2", amount_cents: 4000, fund_id: "f1" },
    { direction: "out", source_type: "transaction", source_transaction_id: "t3", amount_cents: 4000, fund_id: "f1", is_voided: true },
    { direction: "in", source_type: "transaction", source_transaction_id: "t3", amount_cents: 4000, fund_id: "f1" },
    { direction: "out", source_type: "manual", source_transaction_id: null, amount_cents: 4000, fund_id: "f1" },
  ], (id) => items[id])
  assert.equal(items.t1.fundPaidCents, 4000)
  assert.equal(items.t1.fundPaidFundId, "f1")
  assert.equal(items.t2.fundPaidCents, undefined, "Savings is never paid from a fund")
  assert.equal(items.t3.fundPaidCents, undefined, "voided withdrawals and contributions don't count")
}

// --- Every budget reader follows the rule -----------------------------------------------
{
  const transactions = [
    record("hotel", "2026-10-03", 60000, { fundPaidCents: 60000, fundPaidFundId: "f1", contextId: "japan" }),
    record("train", "2026-10-04", 10000, { fundPaidCents: 4000, fundPaidFundId: "f1", contextId: "japan" }),
    record("groceries", "2026-10-05", 8000, { category: "needs" }),
  ]
  const overview = monthOverview({ transactions, budgets: [], occurrences: [], month: "2026-10", currentDate: "2026-10-20" })
  assert.equal(overview.progress, 6000 + 8000, "the month counts only what no fund paid")
  assert.deepEqual(overview.categories.map((item) => [item.category, item.total]), [["needs", "80.00"], ["wants", "60.00"], ["savings", "0.00"]])
  assert.deepEqual(overview.fundPaid, { cents: 64000, count: 2 })
  assert.equal(overview.recentTransactions.length, 3, "recent purchases still list every purchase")
  const months = spendingByMonth({ transactions, projectedRecurring: [], months: ["2026-10"], today: "2026-10-20" })
  assert.equal(months[0].wantsCents, 6000, "Insights month bars count only what no fund paid")
  assert.equal(months[0].needsCents, 8000)
  const summary = transactionSummary(transactions, {})
  assert.equal(summary.totalSpent, "780.00", "Activity's total keeps the whole spend")
  assert.equal(summary.budgetTotal, "140.00")
  assert.equal(summary.fundPaidTotal, "640.00")
  assert.equal(summary.fundPaidCount, 2)
  assert.deepEqual(summary.fundPaidFundIds, ["f1"], "the funds that paid, for naming them on the context")
  const bulk = require("../lib/domain/financial/bulk-edit.ts")
  assert.equal(bulk.selectedFundPaid([{ fund_paid: null }]), null, "no fund-paid purchase, no question")
  assert.deepEqual(bulk.selectedFundPaid([{ fund_paid: { fund_name: "Emergency Fund", amount: "300.00" } }, { fund_paid: null }, { fund_paid: { fund_name: "Emergency Fund", amount: "80.00" } }]), { count: 2, cents: 38000, fundName: "Emergency Fund" })
  assert.equal(bulk.selectedFundPaid([{ fund_paid: { fund_name: "A", amount: "1.00" } }, { fund_paid: { fund_name: "B", amount: "1.00" } }]).fundName, null, "two funds read as funds")
  assert.deepEqual(transactions.filter((item) => hasMark(item, "fund")).map((item) => item.id), ["hotel", "train"])
  const derived = fs.readFileSync(path.join(root, "lib/privacy/encrypted-authority/derived.ts"), "utf8")
  assert.match(derived, /result\[item\.category\] \+= budgetCents\(item\)/, "closeout totals count only what no fund paid")
}

// --- Picking purchases against a statement ----------------------------------------------
{
  const picks = [{ id: "b", date: "2026-10-05", amountCents: 3000 }, { id: "a", date: "2026-10-01", amountCents: 5000 }]
  assert.deepEqual(paid.fitPicks([], 8000), { payments: [], totalCents: 0, status: "none", differenceCents: 0, partialId: null })
  assert.equal(paid.fitPicks(picks, null).status, "none")
  assert.equal(paid.fitPicks(picks, null).totalCents, 8000)
  assert.equal(paid.fitPicks(picks, 8000).status, "match")
  assert.deepEqual(paid.fitPicks(picks, 9000), { payments: [{ id: "a", cents: 5000 }, { id: "b", cents: 3000 }], totalCents: 8000, status: "short", differenceCents: 1000, partialId: null })
  const partial = paid.fitPicks(picks, 7000)
  assert.deepEqual(partial.payments, [{ id: "a", cents: 5000 }, { id: "b", cents: 2000 }], "the latest pick is paid only partly")
  assert.equal(partial.status, "partial")
  assert.equal(partial.totalCents, 7000)
  assert.equal(partial.partialId, "b")
  const over = paid.fitPicks(picks, 4000)
  assert.equal(over.status, "over", "trimming would leave the latest pick nothing")
  assert.equal(over.differenceCents, 4000)
  assert.equal(paid.pickStatusLine(paid.fitPicks(picks, 8000)), "Matches your statement")
  assert.equal(paid.pickStatusLine(paid.fitPicks(picks, 9000)), "$10.00 short of your statement")
  assert.equal(paid.pickStatusLine(over), "$40.00 over your statement. Unpick a purchase.")
  assert.equal(paid.pickStatusLine(partial, { b: "Ramen" }), "Matches your statement. Ramen is paid $20.00 from the fund.")
  assert.equal(paid.payButtonLabel(346608, "Emergency Fund"), "Pay $3,466.08 from Emergency Fund")
  assert.equal(paid.payButtonLabel(0, "Emergency Fund"), "Pick purchases")
  assert.equal(paid.leaveBudgetLine(18, ["October"]), "These 18 leave October’s budget. They stay in Activity and Insights, marked paid from the fund.")
  assert.equal(paid.leaveBudgetLine(1, ["October", "November"]), "This one leaves October’s and November’s budgets. They stay in Activity and Insights, marked paid from the fund.")
}

// --- Edit questions -----------------------------------------------------------------
{
  assert.equal(paid.amountChangeQuestion(0, 3000, 1500), null, "no fund paid it: no question")
  assert.equal(paid.amountChangeQuestion(3000, 3000, 3000), null)
  assert.equal(paid.amountChangeQuestion(3000, 3000, 1500), "lowered")
  assert.equal(paid.amountChangeQuestion(3000, 3000, 4500), "raised")
  assert.equal(paid.withdrawalAfterChange(3000, 3000, 1500, "elsewhere"), 3000, "I kept it: the fund still paid what it paid")
  assert.equal(paid.withdrawalAfterChange(3000, 3000, 1500, "fund"), 1500, "it went back to the fund")
  assert.equal(paid.withdrawalAfterChange(3000, 3000, 4500, "elsewhere"), 3000, "another account paid the extra")
  assert.equal(paid.withdrawalAfterChange(3000, 3000, 4500, "fund"), 4500, "the fund paid the extra")
  assert.equal(paid.withdrawalAfterChange(1000, 3000, 500, "fund"), 0, "never below zero")
  // After a payback (the fund paid $80, the purchase is $40): raising it back up to $80 means less came back.
  assert.equal(paid.amountChangeQuestion(8000, 4000, 6000), null, "raising within what the fund paid asks nothing")
  assert.equal(paid.amountChangeQuestion(8000, 4000, 8000), null)
  assert.equal(paid.withdrawalAfterChange(8000, 4000, 6000, "fund"), 8000, "and keeps the withdrawal")
  assert.equal(paid.amountChangeQuestion(8000, 4000, 9000), "raised", "past what the fund paid, it asks")
  assert.equal(paid.raisedExtraCents(8000, 4000, 9000), 1000, "about the $10 beyond it")
  assert.equal(paid.withdrawalAfterChange(8000, 4000, 9000, "fund"), 9000)
  assert.equal(paid.withdrawalAfterChange(8000, 4000, 9000, "elsewhere"), 8000)
  assert.equal(paid.amountChangeCopy("raised", "Trip", 8000, 4000, 9000, 50000).title, "Who paid the extra $10.00?")
  assert.equal(paid.amountChangeCopy("raised", "Trip", 8000, 4000, 9000, 50000).elsewhere.effect, "$10.00 counts toward the month’s budget")
  // Change keeps what a fund pays already; new picks pay the whole purchase.
  assert.equal(paid.payPickCents({ amountCents: 4000, fundPaidCents: 8000, fundPaidFundId: "f1" }, "f1"), 8000, "a payback stays as the fund paid it")
  assert.equal(paid.payPickCents({ amountCents: 5000, fundPaidCents: 2000, fundPaidFundId: "f1" }, "f1"), 2000, "a partial payment stays partial")
  assert.equal(paid.payPickCents({ amountCents: 5000 }, "f1"), 5000)
  assert.equal(paid.payPickCents({ amountCents: 5000, fundPaidCents: 2000, fundPaidFundId: "f2" }, "f1"), 5000)
  const lowered = paid.amountChangeCopy("lowered", "Emergency Fund", 30000, 30000, 15000, 1000000)
  assert.equal(lowered.title, "Where did $150.00 go?")
  assert.equal(lowered.elsewhere.label, "I kept it")
  assert.equal(lowered.fund.label, "It went back to Emergency Fund")
  assert.equal(lowered.fund.effect, "Emergency Fund goes up to $10,150.00")
  const raised = paid.amountChangeCopy("raised", "Emergency Fund", 30000, 30000, 35000, 1000000)
  assert.equal(raised.title, "Who paid the extra $50.00?")
  assert.equal(raised.elsewhere.effect, "$50.00 counts toward the month’s budget")
  assert.equal(raised.fund.effect, "Emergency Fund goes down to $9,950.00")
}

// --- The fund page: purchases in one context fold into one row --------------------------
{
  const entry = (id, date, amount, context, extra = {}) => ({ id, fund_id: "f1", entry_date: date, entry_type: "withdrawal", direction: "out", amount, source_type: "transaction", source_month: null, source_transaction_id: `t${id}`, source_closeout_id: null, note: null, created_at: "", updated_at: "", transaction_date: date, transaction_context: context, ...extra })
  const japan = { id: "japan", name: "Japan 2026" }
  const rows = activityRows([
    entry("1", "2026-10-02", "100.00", japan),
    entry("2", "2026-10-09", "50.00", japan),
    entry("3", "2026-11-01", "20.00", { id: "solo", name: "Solo" }),
    entry("4", "2026-10-05", "30.00", null),
    { ...entry("5", "2026-12-01", "500.00", null), entry_type: "contribution", direction: "in", source_type: "manual", source_transaction_id: null },
  ])
  assert.deepEqual(rows.map((row) => row.kind === "context" ? row.title : row.entry.id), ["5", "3", "Japan 2026", "4"], "grouped where its newest purchase sits; a lone purchase stays a plain row")
  const group = rows.find((row) => row.kind === "context")
  assert.equal(group.amountCents, -15000)
  assert.equal(group.meta, "Oct 2 – Oct 9 · 2 purchases · not in the budget")
  assert.equal(group.href, "/transactions?context_id=japan&when=all")
  assert.equal(entryView(entry("4", "2026-10-05", "30.00", null, { transaction_expense: "Taxi" })).meta, "Oct 5 · not in the budget")
}

console.log("Paid from a fund tests passed")
