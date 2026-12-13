// Funds: the pace math (on track, behind, needed per month, finish month), what the
// screens say about funds and entries, and the payloads the entry dialog sends.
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
const copy = require("../app/funds/_lib/fund-copy.ts")
const funds = require("../lib/domain/financial/funds.ts")
const savings = require("../lib/domain/financial/savings.ts")

const fund = (id, balance, goal = null, extra = {}) => ({ id, name: id, status: "active", goal_amount: goal, target_month: null, notes: null, current_balance: balance, percent_funded: goal ? String((Number(balance) / Number(goal)) * 100) : null, entries_count: 0, ...extra })
const entry = (amount, extra = {}) => ({ id: extra.id ?? `e${amount}`, fund_id: "f", entry_date: "2026-12-01", entry_type: "contribution", direction: "in", amount, source_type: "manual", source_month: null, source_transaction_id: null, source_closeout_id: null, note: null, created_at: "", updated_at: "", ...extra })

// --- Parsing and ordering -----------------------------------------------------
{
  assert.equal(view.parseAmount("7.25"), 7.25)
  assert.equal(view.parseAmount(""), 0)
  const funds = [
    fund("trip", "10", "400", { target_month: "2027-09" }),
    fund("laptop", "5", "900"),
    fund("emergency", "0", "6000", { target_month: "2027-06" }),
  ]
  assert.deepEqual(view.sortWorkingFunds(funds).map((item) => item.id), ["emergency", "trip", "laptop"], "earliest target month first, no target last")
}

// --- Editability ----------------------------------------------------------------
{
  assert.equal(view.canEditEntry(entry("5")), true)
  assert.equal(view.canEditEntry(entry("5", { source_type: "starting_balance" })), true)
  assert.equal(view.canEditEntry(entry("5", { source_type: "transaction" })), false, "linked entries change from their transaction")
  assert.equal(view.canEditEntry(entry("5", { source_type: "month_closeout" })), false)
}

// --- Pace: on track, behind, needed per month, finish month -----------------------
{
  const pace = (input) => funds.fundPace({ balanceCents: 0, goalCents: 600000, targetMonth: null, startDate: "2026-01-03", today: "2026-12-11", monthlyCents: 0, ...input })
  assert.equal(pace({ goalCents: null }).status, "open_ended")
  assert.equal(pace({ balanceCents: 600000 }).status, "reached")

  const noTarget = pace({ balanceCents: 450000, monthlyCents: 30000 })
  assert.equal(noTarget.status, "no_target")
  assert.equal(noTarget.finishMonth, "2027-04", "$1,500 left at $300 a month: Dec, Jan, Feb, Mar, Apr")
  assert.equal(noTarget.neededPerMonthCents, null)

  // Jan 1 2026 to the end of Jun 2027 is 546 days; the check is at Dec 1, day 334.
  const onTrack = pace({ balanceCents: 450000, targetMonth: "2027-06", monthlyCents: 30000 })
  assert.equal(onTrack.status, "on_track")
  assert.equal(onTrack.expectedCents, Math.round(600000 * 334 / 546))
  assert.equal(onTrack.monthsLeft, 7)
  assert.equal(onTrack.neededPerMonthCents, 21500, "$1,500 over 7 months is $214.29, rounded up to $215")
  assert.equal(onTrack.finishMonth, "2027-04")

  const behind = pace({ balanceCents: 120000, goalCents: 400000, targetMonth: "2027-09", startDate: "2026-06-20" })
  // Jun 1 2026 to Oct 1 2027 is 487 days; Dec 1 is day 183: expected $1,503.08, gap $303.08 → $304.
  assert.equal(behind.status, "behind")
  assert.equal(behind.gapCents, 30400)
  assert.equal(behind.neededPerMonthCents, 28000, "$2,800 over 10 months")

  const late = pace({ balanceCents: 100000, goalCents: 200000, targetMonth: "2026-10" })
  assert.equal(late.status, "behind", "a passed target month without the goal is behind")
  assert.equal(late.monthsLeft, 0)
  assert.equal(late.neededPerMonthCents, null)
  assert.equal(late.gapCents, 100000)

  assert.equal(pace({ balanceCents: 0, targetMonth: "2027-06", startDate: null }).status, "on_track", "no one is behind in their first month")
}

// --- Copy: rows, summary, activity entries -------------------------------------------
{
  assert.equal(copy.money(150000), "$1,500")
  assert.equal(copy.money(1250), "$12.50")
  assert.equal(copy.monthShort("2027-06"), "Jun 2027")
  assert.equal(copy.monthLong("2027-06"), "June 2027")

  const emergency = { ...fund("Emergency fund", "4500", "6000", { target_month: "2027-06" }), first_entry_date: "2026-01-03" }
  const row = copy.fundRowView(emergency, 30000, "2026-12-11")
  assert.equal(row.percent, 75)
  assert.equal(row.meta, "$300 a month")
  assert.equal(row.status, "On track · Jun 2027")
  assert.equal(row.behind, false)
  assert.equal(row.markerPercent, 61)
  assert.equal(copy.fundSummary(row, 30000, "2027-06"), "At $300 a month you reach $6,000 in April 2027.")
  assert.equal(copy.fundSummary(copy.fundRowView(emergency, 0, "2026-12-11"), 0, "2027-06"), "Save $215 a month to reach $6,000 by June 2027.")

  const trip = { ...fund("Japan trip", "1200", "4000", { target_month: "2027-09" }), first_entry_date: "2026-06-20" }
  const tripRow = copy.fundRowView(trip, 0, "2026-12-11")
  assert.equal(tripRow.meta, "Sep 2027 · needs $280 a month")
  assert.equal(tripRow.status, "Behind $304")
  assert.equal(tripRow.behind, true)

  const reached = copy.fundRowView(fund("Laptop", "900", "900"), 0, "2026-12-11")
  assert.equal(reached.status, "Reached")
  assert.equal(reached.markerPercent, null)
  assert.equal(copy.fundRowView(fund("Bike", "10", "500"), 0, "2026-12-11").meta, "No target month")

  assert.deepEqual(copy.entryView(entry("2500", { source_type: "starting_balance", entry_date: "2026-01-01" })), { title: "Starting balance", meta: "Jan 1", amountCents: 250000, linked: false })
  assert.deepEqual(copy.entryView(entry("150", { source_type: "month_closeout", source_month: "2026-11", entry_date: "2026-12-01" })), { title: "November leftover", meta: "Dec 1 · from closing November", amountCents: 15000, linked: false })
  assert.deepEqual(copy.entryView(entry("200", { source_type: "transaction", transaction_expense: "Savings transfer", entry_date: "2026-12-05" })), { title: "Savings transfer", meta: "Dec 5 · Savings transaction", amountCents: 20000, linked: true })
  assert.deepEqual(copy.entryView(entry("400", { source_type: "transaction", direction: "out", transaction_expense: "Vet bill", entry_date: "2026-10-14" })), { title: "Vet bill", meta: "Oct 14 · not in the budget", amountCents: -40000, linked: true })
  assert.equal(copy.entryView(entry("40", { direction: "out", entry_type: "withdrawal", entry_date: "2026-12-02" })).title, "Used money")
  assert.equal(copy.entryView(entry("40", { note: "Birthday money", entry_date: "2026-12-02" })).meta, "Dec 2 · fund only")

  const list = [entry("1", { id: "a", entry_date: "2026-11-02" }), entry("2", { id: "b", entry_date: "2026-12-01" }), entry("3", { id: "c", entry_date: "2026-12-01" })]
  assert.deepEqual(copy.sortEntries(list).map((item) => item.id), ["c", "b", "a"], "newest first; later-recorded first within a day")
  assert.equal(copy.addedInMonth([...list, entry("9", { direction: "out", entry_date: "2026-12-03" }), entry("50", { source_type: "starting_balance", entry_date: "2026-12-01" })], "2026-12"), 500, "money used and the starting balance are not added this month")
  assert.equal(copy.fundRowView({ ...fund("New", "0", "1000", { target_month: "2027-06" }), first_entry_date: "2026-12-01" }, 0, "2026-12-11").markerPercent, null, "no mark at the start of the line")
}

// --- Entry payloads and tag defaults ----------------------------------------------
{
  const base = { ...view.getEntryFormState(null, "add"), entry_date: "2026-12-11", amount: "200", note: "  Bonus  " }
  assert.equal(base.counted, true, "Add money counts in the budget by default")
  assert.equal(base.entry_type, "contribution")
  assert.deepEqual(view.addMoneyPayload(base, "Emergency fund", "tag"), { entry_date: "2026-12-11", entry_type: "contribution", direction: "in", amount: "200", source_type: "manual", note: "Bonus", budget_tracking: "create_transaction", transaction_id: null, transaction: { expense: "Emergency fund transfer", tag_id: "tag", card_id: null, notes: "Bonus" } })

  const linked = view.linkPayload({ ...base, transaction_id: "tx1" })
  assert.equal(linked.budget_tracking, "link_existing_transaction")
  assert.equal(linked.transaction_id, "tx1")
  assert.equal(linked.transaction, null)

  const used = view.getEntryFormState(null, "use")
  assert.equal(used.entry_type, "withdrawal")
  assert.equal(used.counted, true, "Use money counts as spending by default")
  assert.equal(used.category, "needs")

  const editing = view.getEntryFormState(entry("90", { note: "Nov" }), "add")
  assert.equal(editing.amount, "90")
  assert.equal(editing.note, "Nov")

  const tags = [{ id: "home", name: "Home" }, { id: "rainy", name: "Savings" }, { id: "pets", name: "Pets" }]
  const history = [
    { date: "2026-12-01", category: "savings", tagId: "home" },
    { date: "2026-12-05", category: "needs", tagId: "pets" },
    { date: "2026-11-20", category: "savings", tagId: "gone" },
  ]
  assert.equal(view.lastTagFor(history, ["savings"], tags), "home", "the tag on the latest Savings transaction")
  assert.equal(view.lastTagFor(history, ["needs", "wants"], tags), "pets")
  assert.equal(view.lastTagFor([], ["savings"], tags), "rainy", "with no history, a tag named like Savings")
  assert.equal(view.lastTagFor([], ["needs", "wants"], tags), null)
  assert.equal(view.lastTagFor([{ date: "2026-12-09", category: "savings", tagId: "gone" }], ["savings"], [{ id: "x", name: "Travel" }]), null, "deleted tags are skipped")
}

// --- Fund form state ------------------------------------------------------------
{
  assert.deepEqual(view.getFundFormState(null), { name: "", goal_amount: "", target_month: "", notes: "", starting_balance: "" })
  assert.deepEqual(view.getFundFormState(fund("Trip", "10", "400", { target_month: "2027-09", notes: "Tokyo" })), { name: "Trip", goal_amount: "400", target_month: "2027-09", notes: "Tokyo", starting_balance: "" })
}

// --- Split it for me ------------------------------------------------------------
{
  // Needs first, in order, then the rest evenly in whole dollars (extra dollars to the first funds).
  assert.deepEqual(savings.splitSavings(50000, [{ id: "a", neededCents: 21500 }, { id: "b", neededCents: null }, { id: "c", neededCents: 10000 }]), { a: 21500 + 6200, b: 6200, c: 10000 + 6100 }, "$185 left: $61 each, the 2 extra dollars to the first funds")
  assert.deepEqual(savings.splitSavings(20000, [{ id: "a", neededCents: null }, { id: "b", neededCents: null }]), { a: 10000, b: 10000 })
  assert.deepEqual(savings.splitSavings(10000, [{ id: "a", neededCents: null }, { id: "b", neededCents: null }, { id: "c", neededCents: null }]), { a: 3400, b: 3300, c: 3300 }, "the extra dollar goes to the first fund")
  assert.deepEqual(savings.splitSavings(30000, [{ id: "a", neededCents: 25000 }, { id: "b", neededCents: 25000 }]), { a: 25000, b: 5000 }, "the budget runs out: earlier targets come first")
  assert.deepEqual(savings.splitSavings(10050, [{ id: "a", neededCents: null }]), { a: 10000 }, "only whole dollars are spread")
  assert.deepEqual(savings.splitSavings(0, [{ id: "a", neededCents: 5000 }]), { a: 0 })
  assert.deepEqual(savings.splitSavings(5000, []), {})
}

// --- Spent as planned, moving money, archiving ----------------------------------------------
{
  const ledger = (fundId, direction, cents, sourceType, extra = {}) => ({ id: `${fundId}${direction}${cents}${sourceType}`, fundId, entryType: direction === "in" ? "contribution" : "withdrawal", direction, amountCents: cents, sourceType, sourceTransactionId: null, sourceCloseoutId: null, entryDate: "2026-10-01", isVoided: false, isDeleted: false, ...extra })
  const entries = [
    ledger("trip", "in", 300000, "starting_balance"), ledger("trip", "in", 50000, "transaction"),
    ledger("trip", "out", 346608, "transaction"), ledger("trip", "out", 10000, "transaction", { isVoided: true }),
    ledger("trip", "out", 1000, "manual"),
  ]
  const flows = funds.fundFlows(entries, "trip")
  assert.deepEqual(flows, { savedInCents: 350000, purchasesPaidCents: 346608 }, "voided and fund-only uses don't count as purchases")
  assert.equal(funds.isFundSpent(350000, flows), true)
  assert.equal(funds.isFundSpent(400000, flows), false, "not saved to the goal yet")
  assert.equal(funds.isFundSpent(null, flows), false, "open-ended funds are never spent")
  assert.equal(funds.isFundSpent(350000, { savedInCents: 350000, purchasesPaidCents: 0 }), false, "reached but unused")
  assert.equal(funds.fundPace({ balanceCents: 3392, goalCents: 350000, targetMonth: "2026-10", startDate: "2026-01-01", today: "2026-12-11", monthlyCents: 0, spent: true }).status, "spent", "a spent fund is never behind")
  assert.equal(funds.sourceBreakdown([ledger("trip", "in", 500, "transfer")], "trip").transfer, "5.00")

  const spent = fund("Japan vacation", "33.92", "3500", { id: "trip", saved_in_amount: "3500.00", purchases_paid_amount: "3466.08", purchases_paid_count: 18, purchases_context: "Japan 2026", is_spent: true, target_month: "2026-10", current_balance: "33.92" })
  const row = copy.fundRowView(spent, 0, "2026-12-11")
  assert.equal(row.status, "Spent as planned")
  assert.equal(row.meta, "Paid $3,466.08 for Japan 2026")
  assert.equal(row.behind, false)
  assert.equal(row.percent, 99, "the bar shows how much of what was saved was spent")
  assert.equal(row.markerPercent, null)
  assert.equal(copy.fundSummary(row, 0, "2026-10"), "Saved $3,500 of $3,500 · paid $3,466.08 for Japan 2026")
  assert.equal(copy.fundRowView({ ...spent, purchases_context: null, purchases_paid_count: 3 }, 0, "2026-12-11").meta, "Paid $3,466.08 for 3 purchases")

  assert.equal(copy.doneKey(spent), "3466.08:33.92")
  assert.equal(copy.showDoneCard(spent), true)
  assert.equal(copy.showDoneCard({ ...spent, done_dismissed_key: "3466.08:33.92" }), false, "Not yet hides it")
  assert.equal(copy.showDoneCard({ ...spent, done_dismissed_key: "3466.08:50.00" }), true, "and it comes back once the fund changes")
  assert.equal(copy.showDoneCard({ ...spent, status: "archived" }), false)
  assert.equal(copy.doneCardText("Japan vacation", 3392), "Move the $33.92 left to another fund, then archive Japan vacation. It stays in your history.")
  assert.equal(copy.doneCardText("Japan vacation", 0), "Nothing’s left in Japan vacation. Archive it to tidy up your funds. It stays in your history.")
  assert.deepEqual(copy.moveEffect("Japan vacation", 3392, "Emergency Fund", 1477392, 3392), ["Japan vacation goes to $0", "Emergency Fund goes up to $14,807.84"])
  assert.equal(copy.moveButtonLabel(3392, "Emergency Fund"), "Move $33.92 to Emergency Fund")
  assert.equal(copy.moveButtonLabel(0, "Emergency Fund"), "Move money")
  const question = copy.archiveQuestionCopy("Japan vacation", 3392, 1725784)
  assert.equal(question.intro, "$33.92 is still in Japan vacation. What should happen to it?")
  assert.equal(question.keep.label, "Archive with $33.92 in it")
  assert.equal(question.keep.effect, "Total in funds goes down to $17,257.84")

  const moved = entry("33.92", { source_type: "transfer", direction: "out", entry_type: "withdrawal", entry_date: "2026-10-20", transfer_fund_name: "Emergency Fund" })
  assert.deepEqual(copy.entryView(moved), { title: "Moved to Emergency Fund", meta: "Oct 20 · between funds", amountCents: -3392, linked: false })
  assert.equal(copy.entryView({ ...moved, direction: "in", transfer_fund_name: "Japan vacation" }).title, "Moved from Japan vacation")
  assert.equal(copy.addedInMonth([{ ...moved, direction: "in", entry_date: "2026-12-02" }, entry("10.00", { entry_date: "2026-12-03" })], "2026-12"), 1000, "a move in isn't money added this month")
  assert.equal(view.canEditEntry(moved), false)
  assert.equal(view.canDeleteEntry(moved), true, "a move can only be deleted")
  assert.equal(view.canDeleteEntry(entry("5.00", { source_type: "transaction" })), false)
}

console.log("Funds checks passed")
