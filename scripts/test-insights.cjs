// Insights: what counts as spending, "usual", What changed, habits, Stood out,
// and the period control and headline copy.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const { insightsReview, insightRecords, usualWindows } = require("../lib/domain/financial/insights-review.ts")
const history = require("../lib/domain/financial/insights-history.ts")
const period = require("../app/insights/_lib/insights-period.ts")
const copy = require("../app/insights/_lib/insights-copy.ts")
const prefill = require("../lib/recurring-prefill.ts")

let sequence = 0
const tx = (date, dollars, extra = {}) => ({ id: `t${++sequence}`, userId: "u", date, expense: extra.expense ?? "Item", amountCents: Math.round(dollars * 100), category: extra.category ?? "wants", isSplit: false, notes: null, source: extra.source ?? "manual", recurringExpenseId: extra.recurringExpenseId ?? null, importFingerprint: null, tagId: extra.tagId ?? null, contextId: extra.contextId ?? null, cardId: extra.cardId ?? null, isDeleted: false, createdSequence: sequence })
const bill = (date, dollars, rule = "rent") => tx(date, dollars, { source: "recurring", recurringExpenseId: rule, category: "needs", tagId: "home", expense: "Rent" })

// --- What counts as spending -------------------------------------------------
{
  const charged = bill("2026-12-01", 1450)
  const projectedSame = { ...bill("2026-12-01", 1450), id: "projected:rent:2026-12" }
  const projectedLater = { ...bill("2026-12-28", 60, "internet"), id: "projected:internet:2026-12" }
  const records = insightRecords([charged], [projectedSame, projectedLater], "2026-12-01", "2026-12-31")
  assert.equal(records.filter((item) => item.recurringExpenseId === "rent").length, 1, "a bill already charged is counted once, not again as projected")
  assert.equal(records.length, 2)

  const review = insightsReview({
    transactions: [charged, tx("2026-12-03", 40, { tagId: "food" }), tx("2026-12-05", 400, { category: "savings" }), tx("2026-12-20", 99, { tagId: "food" }), { ...tx("2026-12-04", 500), isDeleted: true }],
    projectedRecurring: [projectedSame, projectedLater],
    from: "2026-12-01", to: "2026-12-31", today: "2026-12-11",
  })
  assert.equal(review.status, "current")
  assert.equal(review.through, "2026-12-11")
  assert.equal(review.spentCents, 149000, "spending: rent + one purchase; not savings, not later-dated, not deleted")
  assert.equal(review.count, 2)
  assert.equal(review.savingsCents, 40000, "savings is reported on its own")
  assert.equal(review.upcomingCents, 15900, "later-dated purchase and the bill not due yet are upcoming")
  assert.equal(review.usual, null, "no earlier months, no usual")
  assert.deepEqual(review.changes, [])
  assert.deepEqual(review.notable.map((item) => item.amountCents), [4000], "Stood out leaves bills out")
  assert.equal(review.flexible.days, 11)
  assert.equal(review.flexible.cents, 4000, "flexible spending leaves bills out")
  assert.equal(review.flexible.perDayCents, 364, "per day divides by days, not by transactions")
  assert.equal(review.flexible.weekendDays, 2, "Dec 1-11 2026 holds one weekend: Sat 5 and Sun 6")

  const upcoming = insightsReview({ transactions: [charged], projectedRecurring: [], from: "2027-01-01", to: "2027-01-31", today: "2026-12-11" })
  assert.equal(upcoming.status, "upcoming")
  assert.equal(upcoming.spentCents, 0)
  assert.equal(upcoming.flexible.days, 0)

  const past = insightsReview({ transactions: [tx("2026-11-30", 10)], projectedRecurring: [], from: "2026-11-01", to: "2026-11-30", today: "2026-12-11" })
  assert.equal(past.status, "past")
  assert.equal(past.through, "2026-11-30")
  assert.equal(past.spentCents, 1000)
}

// --- Usual -------------------------------------------------------------------
assert.deepEqual(usualWindows("2026-12", 11, "2026-08-20"), [{ from: "2026-11-01", to: "2026-11-11" }, { from: "2026-10-01", to: "2026-10-11" }, { from: "2026-09-01", to: "2026-09-11" }], "the same days of the 3 months before")
assert.deepEqual(usualWindows("2026-12", null, "2026-10-03").map((item) => item.to), ["2026-11-30"], "whole months; the first, partly used month never counts")
assert.deepEqual(usualWindows("2026-03", 31, "2025-01-01").map((item) => item.to), ["2026-02-28", "2026-01-31", "2025-12-31"], "day 31 is cut to the end of shorter months")
assert.deepEqual(usualWindows("2026-12", 11, null), [])

{
  // Sep, Oct, Nov each: food $60 by the 11th (2 purchases), transport $90 (1); rent each month.
  const history = []
  for (const month of ["09", "10", "11"]) {
    history.push(tx(`2026-${month}-02`, 30, { tagId: "food" }), tx(`2026-${month}-09`, 30, { tagId: "food" }), tx(`2026-${month}-05`, 90, { tagId: "transport" }), bill(`2026-${month}-01`, 1450), tx(`2026-${month}-25`, 500, { tagId: "food" }))
  }
  history.unshift(tx("2026-08-15", 5, { tagId: "food" }))
  const december = [bill("2026-12-01", 1450), tx("2026-12-03", 70, { tagId: "food" }), tx("2026-12-06", 60, { tagId: "food" }), tx("2026-12-08", 20, { tagId: "food" }), tx("2026-12-10", 95, { tagId: "shopping" }), tx("2026-12-10", 3, { tagId: "coffee" })]
  const review = insightsReview({ transactions: [...history, ...december], projectedRecurring: [], from: "2026-12-01", to: "2026-12-31", today: "2026-12-11" })
  assert.deepEqual(review.usual, { cents: 160000, count: 4, months: 3, throughDay: 11 }, "usual: same days of Sep, Oct, Nov; purchases after the 11th left out")
  assert.equal(review.spentCents, 169800)
  const tag = (id) => review.tags.find((item) => item.tagId === id)
  assert.deepEqual(tag("food"), { tagId: "food", cents: 15000, count: 3, usualCents: 6000, usualCount: 2 })
  assert.deepEqual(tag("transport"), { tagId: "transport", cents: 0, count: 0, usualCents: 9000, usualCount: 1 }, "a tag with nothing yet this month still shows its usual")
  assert.deepEqual(review.changes.map((item) => [item.tagId, item.deltaCents]), [["shopping", 9500], ["food", 9000], ["transport", -9000]], "biggest moves first, top 3")
  assert.ok(!review.changes.some((item) => item.tagId === "coffee"), "a $3 move is too small to mention")
  assert.ok(!review.changes.some((item) => item.tagId === "home"), "rent did not move")

  const whole = insightsReview({ transactions: [...history, ...december], projectedRecurring: [], from: "2026-11-01", to: "2026-11-30", today: "2026-12-11" })
  assert.equal(whole.usual.throughDay, null, "a finished month compares whole months")
  assert.equal(whole.usual.months, 2, "Aug is the first month, so Sep and Oct count")

  const quarter = insightsReview({ transactions: [...history, ...december], projectedRecurring: [], from: "2026-10-01", to: "2026-12-31", today: "2026-12-11" })
  assert.equal(quarter.usual, null, "usual only applies to one month")
  assert.ok(quarter.tags.every((item) => item.usualCents === null))
}

// --- Period control ----------------------------------------------------------
{
  const today = "2026-12-11"
  const month = period.currentInsightsPeriod("month", today)
  assert.deepEqual(period.insightsPeriodRange(month), { date_from: "2026-12-01", date_to: "2026-12-31" })
  assert.equal(period.insightsPeriodLabel(month), "December 2026")
  assert.equal(period.canStepInsightsPeriodForward(month, today), false, "no stepping past the current month")
  const november = period.stepInsightsPeriod(month, -1)
  assert.equal(period.insightsPeriodLabel(november), "November 2026")
  assert.equal(period.canStepInsightsPeriodForward(november, today), true)

  const six = period.switchInsightsPeriod(month, "6m", today)
  assert.deepEqual(period.insightsPeriodRange(six), { date_from: "2026-07-01", date_to: "2026-12-31" })
  assert.equal(period.insightsPeriodLabel(six), "Jul – Dec 2026")
  assert.equal(period.insightsPeriodLabel(period.stepInsightsPeriod(six, -1)), "Jan – Jun 2026")
  assert.equal(period.insightsPeriodLabel(period.switchInsightsPeriod(period.stepInsightsPeriod(month, -12), "3m", today)), "Oct – Dec 2025")
  assert.equal(period.insightsPeriodLabel({ kind: "3m", end: "2027-01" }), "Nov 2026 – Jan 2027")

  const year = period.switchInsightsPeriod(november, "year", today)
  assert.deepEqual(period.insightsPeriodRange(year), { date_from: "2026-01-01", date_to: "2026-12-31" })
  assert.equal(period.insightsPeriodLabel(year), "2026")
  assert.equal(period.insightsPeriodLabel(period.stepInsightsPeriod(year, -1)), "2025")
  assert.deepEqual(period.switchInsightsPeriod(year, "month", today), month, "back to Month in this year lands on this month")
  assert.deepEqual(period.switchInsightsPeriod(period.stepInsightsPeriod(year, -1), "month", today), { kind: "month", end: "2025-12" })
}

// --- Headline copy -----------------------------------------------------------
assert.equal(copy.dateWindowLabel("2026-12-01", "2026-12-11"), "Dec 1–11")
assert.equal(copy.dateWindowLabel("2026-12-01", "2026-12-01"), "Dec 1")
assert.equal(copy.dateWindowLabel("2026-10-01", "2026-12-11"), "Oct 1 – Dec 11")
assert.equal(copy.dateWindowLabel("2025-11-01", "2026-01-31"), "Nov 1, 2025 – Jan 31, 2026")
assert.equal(copy.headlineLabel({ from: "2026-12-01", to: "2026-12-31", through: "2026-12-11", status: "current", singleMonth: true }), "Spent so far, Dec 1–11")
assert.equal(copy.headlineLabel({ from: "2026-11-01", to: "2026-11-30", through: "2026-11-30", status: "past", singleMonth: true }), "Spent in November")
assert.equal(copy.headlineLabel({ from: "2026-01-01", to: "2026-06-30", through: "2026-06-30", status: "past", singleMonth: false }), "Spent, Jan 1 – Jun 30")
assert.deepEqual(copy.compareWithUsual(2310, 2490), { kind: "less", amount: 180 })
assert.deepEqual(copy.compareWithUsual(2500, 2490), { kind: "same" }, "within 5% reads as about usual")
assert.deepEqual(copy.compareWithUsual(12, 8), { kind: "same" }, "small months: within $5 is about usual")
assert.deepEqual(copy.compareWithUsual(300, 200), { kind: "more", amount: 100 })
assert.equal(copy.usualExplanation({ throughDay: 11, months: 3 }), "Usual is your average for the same days (1–11) of the last 3 months.")
assert.equal(copy.usualExplanation({ throughDay: 1, months: 1 }), "Usual is what you spent on day 1 of last month.")
assert.equal(copy.usualExplanation({ throughDay: null, months: 3 }), "Usual is your average month over the 3 months before.")
assert.equal(copy.usualExplanation({ throughDay: null, months: 1 }), "Usual is what you spent the month before.")
assert.equal(copy.changeDetail(6, 3, "current"), "6 transactions · usually 3")
assert.equal(copy.changeDetail(1, 0, "current"), "1 transaction · new this month")
assert.equal(copy.changeDetail(0, 2, "current"), "None so far · usually 2")
assert.equal(copy.changeDetail(0, 2, "past"), "None · usually 2")

// --- Spending by month ---------------------------------------------------------
{
  const bars = history.spendingByMonth({
    transactions: [tx("2026-10-03", 100, { category: "needs" }), tx("2026-10-04", 40), tx("2026-10-05", 300, { category: "savings" }), tx("2026-12-02", 20), tx("2026-12-20", 999)],
    projectedRecurring: [], months: ["2026-10", "2026-11", "2026-12", "2027-01"], today: "2026-12-11",
  })
  assert.deepEqual(bars, [
    { month: "2026-10", needsCents: 10000, wantsCents: 4000, inProgress: false },
    { month: "2026-11", needsCents: 0, wantsCents: 0, inProgress: false },
    { month: "2026-12", needsCents: 0, wantsCents: 2000, inProgress: true },
  ], "Needs and Wants per month; savings and later-dated rows out; future months dropped")
}

// --- One tag over time ----------------------------------------------------------
{
  const dining = (date, dollars) => tx(date, dollars, { tagId: "dining" })
  const past = []
  for (const month of ["09", "10", "11"]) past.push(dining(`2026-${month}-03`, 20), dining(`2026-${month}-08`, 25), dining(`2026-${month}-20`, 30))
  past.unshift(tx("2026-08-01", 1))
  const big = insightsReviewInput([...past, dining("2026-12-02", 20), dining("2026-12-05", 96.4), dining("2026-12-09", 72.8)])
  const detail = history.tagDetail({ ...big, tagId: "dining" })
  assert.equal(detail.cents, 18920)
  assert.equal(detail.usualCents, 4500, "usual by Dec 11: the 3rd and 8th of each month")
  assert.equal(detail.usualMonthCents, 7500, "a whole usual month for the chart line")
  assert.deepEqual(detail.months.map((item) => [item.month, item.cents]), [["2026-07", 0], ["2026-08", 0], ["2026-09", 7500], ["2026-10", 7500], ["2026-11", 7500], ["2026-12", 18920]])
  assert.deepEqual(detail.transactions.map((item) => item.amountCents), [7280, 9640, 2000], "newest first")
  assert.equal(detail.largeIds.length, 2, "twice the typical $25 is large")
  assert.deepEqual(detail.reason, { kind: "large_purchases", count: 2, overCents: 7000 }, "most of the difference is 2 purchases over $70")

  const often = history.tagDetail({ ...insightsReviewInput([...past, dining("2026-12-01", 20), dining("2026-12-02", 20), dining("2026-12-04", 20), dining("2026-12-06", 20)]), tagId: "dining" })
  assert.deepEqual(often.reason, { kind: "more_often", count: 4, usualCount: 2 })

  const fewer = history.tagDetail({ ...insightsReviewInput([...past, dining("2026-12-02", 20)]), tagId: "dining" })
  assert.deepEqual(fewer.reason, { kind: "less_often", count: 1, usualCount: 2 })

  const none = history.tagDetail({ ...insightsReviewInput([tx("2026-12-02", 20, { tagId: "dining" })]), tagId: "dining" })
  assert.equal(none.reason, null, "no history, no reason")
  assert.equal(none.usualMonthCents, null)

  const untagged = history.tagDetail({ ...insightsReviewInput([tx("2026-12-02", 20)]), tagId: null })
  assert.equal(untagged.cents, 2000, "spending without a tag has its own detail")
}

// --- Subscriptions -------------------------------------------------------------
{
  const charge = (date, name, dollars) => tx(date, dollars, { expense: name, tagId: "fun", cardId: "amex" })
  const found = history.detectSubscriptions({
    today: "2026-12-11",
    recurringNames: ["Rent"],
    transactions: [
      charge("2026-09-14", "Netflix", 15.49), charge("2026-10-14", "netflix", 15.49), charge("2026-11-14", "Netflix ", 15.49), charge("2026-12-08", "Netflix", 15.49),
      charge("2026-10-03", "Spotify", 11.99), charge("2026-11-03", "Spotify", 11.99),
      charge("2026-09-01", "Gym", 39), charge("2026-10-01", "Gym", 40), charge("2026-11-01", "Gym", 39.5),
      charge("2026-09-05", "Coffee", 5), charge("2026-10-05", "Coffee", 5), charge("2026-11-05", "Coffee", 5), charge("2026-11-19", "Coffee", 5),
      charge("2026-08-02", "Rent", 1450), charge("2026-09-02", "Rent", 1450), charge("2026-10-02", "Rent", 1450),
      charge("2026-04-10", "Audiobooks", 14.95), charge("2026-05-10", "Audiobooks", 14.95), charge("2026-06-10", "Audiobooks", 14.95),
      charge("2025-01-10", "Old app", 3), charge("2025-02-10", "Old app", 3), charge("2025-03-10", "Old app", 3),
      tx("2026-09-20", 100, { expense: "Rainy day", category: "savings" }), tx("2026-10-20", 100, { expense: "Rainy day", category: "savings" }), tx("2026-11-20", 100, { expense: "Rainy day", category: "savings" }),
    ],
  })
  assert.deepEqual(found.map((item) => [item.expense, item.months, item.active]), [["Gym", 3, true], ["Netflix", 4, true], ["Audiobooks", 3, false]], "active first, then by amount")
  const netflix = found.find((item) => item.key === "netflix")
  assert.equal(netflix.startsMonth, "2027-01", "charged this month already: a recurring bill starts next month")
  assert.equal(netflix.billingDay, 8)
  assert.equal(netflix.cardId, "amex")
  assert.equal(found.find((item) => item.key === "gym").startsMonth, "2026-12", "not charged yet this month: starts this month")
  assert.equal(found.find((item) => item.key === "audiobooks").monthsSinceLast, 6)
  assert.ok(!found.some((item) => item.key === "spotify"), "2 months is not enough")
  assert.ok(!found.some((item) => item.key === "coffee"), "two charges in one month is not a subscription")
  assert.ok(!found.some((item) => item.key === "rent"), "already a recurring bill")
  assert.ok(!found.some((item) => item.key === "old app"), "nothing for over 6 months")
  assert.ok(!found.some((item) => item.key === "rainy day"), "savings transfers are not subscriptions")
}

// --- Trips and cards -------------------------------------------------------------
{
  const trip = (date, dollars, tagId, cardId) => ({ ...tx(date, dollars, { tagId }), contextId: "tahoe", cardId })
  const groups = history.groupSpending([trip("2026-11-14", 290, "lodging", "amex"), trip("2026-11-15", 60, "food", "amex"), trip("2026-11-16", 130, "food", null), tx("2026-11-20", 10, { tagId: "food" })], "contextId")
  assert.deepEqual(groups[0], { id: "tahoe", cents: 48000, count: 3, firstDate: "2026-11-14", lastDate: "2026-11-16", tags: [{ tagId: "lodging", cents: 29000 }, { tagId: "food", cents: 19000 }] })
  assert.equal(groups[1].id, null, "spending outside any trip is its own group")
  const cards = history.groupSpending([trip("2026-11-14", 290, "lodging", "amex"), trip("2026-11-16", 130, "food", null)], "cardId")
  assert.deepEqual(cards.map((item) => [item.id, item.cents]), [["amex", 29000], [null, 13000]])
}

// --- Reasons and the recurring prefill -----------------------------------------
assert.equal(copy.tagReasonText({ kind: "large_purchases", count: 2, over: "70.00" }), "Most of the difference is 2 purchases over $70.")
assert.equal(copy.tagReasonText({ kind: "more_often", count: 4, usual_count: 2 }), "You bought more often: 4 times, usually 2.")
assert.equal(copy.tagReasonText({ kind: "less_often", count: 1, usual_count: 2 }), "You bought less often: once, usually 2.")
assert.equal(copy.tagReasonText({ kind: "smaller", average: "12.50", usual_average: "20.00" }), "Purchases were smaller: about $12.50 each, usually $20.")
assert.equal(copy.ordinalDay(1), "1st"); assert.equal(copy.ordinalDay(12), "12th"); assert.equal(copy.ordinalDay(22), "22nd"); assert.equal(copy.ordinalDay(23), "23rd")
{
  const href = prefill.recurringPrefillHref({ expense: "Netflix & Co", amount: "15.49", category: "wants", tag_id: "fun", card_id: "", billing_day: 8, starts_month: "2027-01" })
  assert.equal(href, "/settings/recurring?start=1&expense=Netflix+%26+Co&amount=15.49&category=wants&billing_day=8&starts_month=2027-01&tag_id=fun")
  const back = prefill.recurringPrefillFromParams(new URL(href, "https://x").searchParams)
  assert.deepEqual(back, { expense: "Netflix & Co", amount: "15.49", category: "wants", billing_day: "8", starts_month: "2027-01", tag_id: "fun" })
  assert.deepEqual(prefill.recurringPrefillFromParams(new URLSearchParams("start=1&amount=-3&category=bogus&billing_day=40&starts_month=2027-13&expense=%20")), null, "bad values are dropped")
  assert.equal(prefill.recurringPrefillFromParams(new URLSearchParams("start=1")), null)
}

function insightsReviewInput(transactions) {
  return { transactions, projectedRecurring: [], from: "2026-12-01", to: "2026-12-31", today: "2026-12-11" }
}

console.log("Insights checks passed")
