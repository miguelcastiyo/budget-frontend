// Recurring: how series and their versions resolve for a month, the status of this month's
// charge, the page's month view, detail, edit and new helpers, "Not recurring" storage, and
// command error messages.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const series = require("../app/recurring/_lib/recurring-series.ts")
const status = require("../app/recurring/_lib/recurring-status.ts")
const form = require("../app/recurring/_lib/recurring.ts")
const view = require("../app/recurring/_lib/recurring-view.ts")
const errors = require("../app/recurring/_lib/recurring-errors.ts")
const { FinancialDomainError } = require("../lib/domain/financial/errors.ts")
const { ApiError } = require("../lib/api/core.ts")

const DEC_11 = new Date(2026, 11, 11, 12)
const item = (id, extra = {}) => ({
  id, series_id: extra.series_id ?? id, expense: "Rent", amount: "1725.00", category: "needs",
  tag: { id: "t1", name: "Housing", icon_key: null }, card: null, billing_type: "day_of_month", billing_day: 27,
  projected_date_for_month: "2026-12-27", starts_month: "2026-04", ends_month: null, is_active: true,
  generated_for_month: false, created_at: "", updated_at: "", ...extra,
})

// --- Versions of a series --------------------------------------------------------
const v1 = item("v1", { series_id: "rent", amount: "907.00", starts_month: "2026-04", ends_month: "2026-09" })
const v2 = item("v2", { series_id: "rent", starts_month: "2026-10", ends_month: "2026-12" })
const v3 = item("v3", { series_id: "rent", amount: "1800.00", starts_month: "2027-01", projected_date_for_month: "2027-01-27" })
{
  const grouped = series.groupRecurringRulesBySeries([v3, v1, v2])
  assert.deepEqual(grouped.get("rent").map((rule) => rule.id), ["v1", "v2", "v3"], "versions in start-month order")
  assert.equal(series.getVersionForMonth([v1, v2, v3], "2026-08").id, "v1")
  assert.equal(series.getVersionForMonth([v1, v2, v3], "2026-12").id, "v2")
  assert.equal(series.getVersionForMonth([v1, v2, v3], "2027-03").id, "v3")
  assert.equal(series.getVersionForMonth([v1, v2, v3], "2026-03"), null, "before the first version")
  assert.equal(series.getVersionForMonth([item("e", { ends_month: "2026-10" })], "2026-12"), null, "after the end month")
  assert.equal(series.getNextScheduledVersion([v1, v2, v3], "2026-12").id, "v3")
  assert.equal(series.getNextScheduledVersion([v1, v2, { ...v3, is_active: false }], "2026-12"), null, "a paused later version is not a scheduled change")
  assert.equal(series.isMonthWithinRecurringWindow(v1, "2026-09"), true)
  assert.equal(series.isMonthWithinRecurringWindow(v1, "2026-10"), false)
}

// --- This month's charge ------------------------------------------------------------
{
  assert.equal(series.getRecurringOccurrenceStatus(item("a", { generated_for_month: true }), "2026-12", DEC_11), "logged")
  assert.equal(series.getRecurringOccurrenceStatus(item("a"), "2026-11", DEC_11), "due", "a past month never logged")
  assert.equal(series.getRecurringOccurrenceStatus(item("a"), "2027-01", DEC_11), "upcoming")
  assert.equal(series.getRecurringOccurrenceStatus(item("a", { projected_date_for_month: "2026-12-27" }), "2026-12", DEC_11), "upcoming")
  assert.equal(series.getRecurringOccurrenceStatus(item("a", { projected_date_for_month: "2026-12-03" }), "2026-12", DEC_11), "due", "past its day and not logged yet")

  const display = (extra, month = "2026-12") => status.getRecurringDisplayStatus(item("a", extra), month, DEC_11)
  assert.equal(display({ ends_month: "2026-11" }), "ended")
  assert.equal(display({ starts_month: "2027-02" }), "starts_later")
  assert.equal(display({ is_active: false }), "paused")
  assert.equal(display({ generated_for_month: true, projected_date_for_month: "2026-12-03" }), "generated")
  assert.equal(display({ projected_date_for_month: "2026-12-27" }), "upcoming")
  assert.equal(display({ projected_date_for_month: "2026-12-11" }), "due_today")
  assert.equal(display({ projected_date_for_month: "2026-12-03" }), "overdue")
  assert.equal(status.getRecurringDisplayStatusLabel("generated"), "Logged")
}

// --- The month view -------------------------------------------------------------------
const tag = (id, name) => ({ id, name, icon_key: null })
const debit = { id: "c1", name: "Debit", is_favorite: false }
const sample = [
  v1, { ...v2, card: debit }, { ...v3, card: debit },
  item("elec", { expense: "Electric", amount: "96.00", billing_day: 15, projected_date_for_month: "2026-12-15", tag: tag("t4", "Utilities"), card: debit }),
  item("icloud", { expense: "iCloud storage", amount: "2.99", category: "wants", billing_day: 18, projected_date_for_month: "2026-12-18", tag: tag("t5", "Subscriptions") }),
  item("phone", { expense: "Phone", amount: "65.00", billing_day: 8, projected_date_for_month: "2026-12-08", generated_for_month: true, tag: tag("t6", "Phone") }),
  item("gym", { expense: "Gym", amount: "45.00", category: "wants", billing_day: 1, projected_date_for_month: "2026-12-01", generated_for_month: true, tag: tag("t2", "Health") }),
  item("late", { expense: "Water", amount: "38.00", billing_day: 9, projected_date_for_month: "2026-12-09", tag: tag("t4", "Utilities") }),
  item("save", { expense: "Discover Savings", amount: "300.00", category: "savings", is_active: false, tag: tag("t3", "Savings") }),
  item("old", { expense: "Old gym", amount: "30.00", starts_month: "2026-01", ends_month: "2026-06" }),
  item("future", { expense: "Parking", amount: "120.00", billing_day: 3, starts_month: "2027-02", projected_date_for_month: "2026-12-03" }),
  item("ending", { expense: "Magazine", amount: "9.00", billing_day: 20, ends_month: "2026-12", projected_date_for_month: "2026-12-20", category: "wants" }),
]
{
  const month = view.recurringMonthView(sample, "2026-12", DEC_11)
  assert.equal(month.activeCount, 7, "active items this month (paused, ended and not-started ones don't count)")
  assert.equal(month.monthlyCents, 172500 + 9600 + 299 + 6500 + 4500 + 3800 + 900)
  assert.deepEqual(month.byCategory, { needs: 172500 + 9600 + 6500 + 3800, wants: 299 + 4500 + 900, savings: 0 })
  assert.equal(month.paidCents, 6500 + 4500)
  assert.equal(month.toComeCents, month.monthlyCents - month.paidCents)
  assert.deepEqual(month.comingUp.map((row) => row.name), ["Water", "Electric", "iCloud storage", "Magazine", "Rent"], "coming up by date")
  assert.deepEqual(month.comingUp.map((row) => row.status), ["due", "upcoming", "upcoming", "upcoming", "upcoming"], "past its day and not logged is due")
  assert.deepEqual(month.logged.map((row) => row.name), ["Gym", "Phone"])
  assert.deepEqual(month.later.map((row) => [row.name, row.date]), [["Parking", "2027-02-03"]], "a later item's tile shows its first charge")
  assert.deepEqual(month.inactive.map((row) => [row.name, row.status]), [["Discover Savings", "paused"], ["Old gym", "ended"]])
  const rent = month.comingUp.find((row) => row.name === "Rent")
  assert.equal(rent.change, "Goes up to $1,800 in January")
  assert.equal(rent.meta, "Housing · Debit")
  assert.equal(rent.tileMonth, "DEC")
  assert.equal(rent.tileDay, "27")
  assert.equal(month.comingUp.find((row) => row.name === "Magazine").change, "Ends after December")
  assert.equal(view.namesLine(month.logged), "Gym, Phone")
  assert.equal(view.namesLine([...month.comingUp, ...month.logged]), "Water, Electric, iCloud storage and 4 more")
  assert.equal(view.overviewLine(month, DEC_11), "$1,980.99 a month · 2 coming up this week")
  assert.equal(view.overviewLine(view.recurringMonthView([], "2026-12", DEC_11), DEC_11), null)
}
{
  // Scheduled pause and resume lines.
  const pausing = [item("p1", { series_id: "p", ends_month: "2026-12" }), item("p2", { series_id: "p", starts_month: "2027-01", is_active: false })]
  assert.equal(view.recurringMonthView(pausing, "2026-12", DEC_11).comingUp[0].change, "Pauses in January")
  const resuming = [item("r1", { series_id: "r", is_active: false, ends_month: "2026-12" }), item("r2", { series_id: "r", starts_month: "2027-01" })]
  assert.equal(view.recurringMonthView(resuming, "2026-12", DEC_11).inactive[0].change, "Starts again in January")
  assert.equal(view.changeLine(item("a"), item("b", { amount: "1500.00", starts_month: "2027-01" })), "Goes down to $1,500 in January")
  assert.equal(view.changeLine(item("a"), item("b", { billing_type: "last_day", billing_day: null, starts_month: "2027-01" })), "Moves to the last day in January")
  assert.equal(view.changeLine(item("a"), item("b", { expense: "Rent (new)", starts_month: "2027-01" })), "Changes in January")
}

// --- Formatting -----------------------------------------------------------------------
{
  assert.equal(view.money(172500), "$1,725")
  assert.equal(view.money(299), "$2.99")
  assert.equal(view.ordinal(1), "1st")
  assert.equal(view.ordinal(12), "12th")
  assert.equal(view.ordinal(22), "22nd")
  assert.equal(view.billingDayLabel({ billing_type: "last_day", billing_day: null }), "on the last day")
  assert.equal(view.chargeDate({ billing_type: "day_of_month", billing_day: 31 }, "2027-02"), "2027-02-28", "a short month uses its last day")
  assert.equal(view.chargeDate({ billing_type: "last_day", billing_day: null }, "2028-02"), "2028-02-29")
  assert.equal(view.monthLabel("2027-01", "2026-12"), "January", "next January needs no year")
  assert.equal(view.monthLabel("2027-03", "2026-12"), "March 2027")
  assert.equal(view.soonLabel("2026-12-15", DEC_11), "In 4 days")
  assert.equal(view.soonLabel("2026-12-12", DEC_11), "Tomorrow")
  assert.equal(view.soonLabel("2026-12-27", DEC_11), null, "more than a week out")
  assert.equal(view.nextChargeLabel("2026-12-27", DEC_11), "Sunday, in 16 days")
  assert.equal(view.nextChargeLabel("2027-03-27", DEC_11), "Mar 27")
  assert.equal(view.percentLabel(4), "+4%")
  assert.equal(view.percentLabel(-12), "−12%")
  assert.equal(view.suggestionLine({ amount: "38.00", billing_day: 9, months: 4 }), "$38 on the 9th · 4 months in a row")
  assert.equal(form.formatRecurringAmount("0"), "0.00")
  assert.equal(form.formatRecurringAmount("96"), "96.00")
}

// --- Detail ---------------------------------------------------------------------------
{
  const charges = [
    { recurring_expense_id: "v2", transaction_id: "t-nov", date: "2026-11-27", amount: "1725.00" },
    { recurring_expense_id: "other", transaction_id: "x", date: "2026-11-20", amount: "5.00" },
    { recurring_expense_id: "v2", transaction_id: "t-oct", date: "2026-10-27", amount: "1725.00" },
    { recurring_expense_id: "v1", transaction_id: "t-sep", date: "2026-09-27", amount: "907.00" },
    { recurring_expense_id: "v1", transaction_id: "t-aug", date: "2026-08-27", amount: "907.00" },
  ]
  const detail = view.seriesDetail([v3, v1, v2], charges, "2026-12", DEC_11)
  assert.equal(detail.current.id, "v2")
  assert.equal(detail.next.id, "v3")
  assert.equal(detail.status, "upcoming")
  assert.deepEqual(detail.nextCharge, { date: "2026-12-27", amountCents: 172500 })
  assert.equal(detail.started, "2026-04")
  assert.deepEqual(detail.priceHistory, [
    { label: "From January 2027", amountCents: 180000, changePercent: 4 },
    { label: "Oct 2026 – now", amountCents: 172500, changePercent: 90 },
    { label: "Apr – Sep 2026", amountCents: 90700, changePercent: null },
  ])
  assert.deepEqual(detail.logged.map((charge) => charge.transactionId), ["t-nov", "t-oct", "t-sep"], "the last three of this series")

  const logged = view.seriesDetail([item("g", { generated_for_month: true, billing_day: 1, projected_date_for_month: "2026-12-01" })], [], "2026-12", DEC_11)
  assert.deepEqual(logged.nextCharge, { date: "2027-01-01", amountCents: 172500 }, "after this month's charge logs, the next is next month's")
  assert.deepEqual(logged.priceHistory, [], "no history while the price never changed")
  assert.equal(view.seriesDetail([item("p", { is_active: false })], [], "2026-12", DEC_11).nextCharge, null, "paused: no next charge")
  assert.equal(view.seriesDetail([item("e", { ends_month: "2026-10" })], [], "2026-12", DEC_11).status, "ended")
  const later = view.seriesDetail([item("f", { starts_month: "2027-02", billing_day: 3 })], [], "2026-12", DEC_11)
  assert.equal(later.notStarted, true)
  assert.deepEqual(later.nextCharge, { date: "2027-02-03", amountCents: 172500 })
  const samePrice = view.priceHistory([item("a", { ends_month: "2026-09" }), item("b", { starts_month: "2026-10", expense: "Rent (renamed)" })], "2026-12")
  assert.deepEqual(samePrice, [], "versions at the same price are one step")
}

// --- Edit and New ---------------------------------------------------------------------
{
  const rent = { ...v2, card: debit }
  const values = view.editValuesFrom(rent)
  assert.deepEqual(values, { expense: "Rent", amount: "1725.00", category: "needs", tag_id: "t1", card_id: "c1", billing_type: "day_of_month", billing_day: 27, split: { on: false, shareMode: "half", otherShare: "", rest: "owed" } })
  // Rent split in half: the field holds what you pay, the rule's amount is your share.
  const split = { ...values, amount: "3000.00", split: { on: true, shareMode: "half", otherShare: "", rest: "owed" } }
  assert.deepEqual(view.recurringAmountInput(split.amount, split.split, false).input, { amount: "1500.00", split: { total: "3000.00", settle: "owed", paid_back_each_month: false } })
  assert.deepEqual(view.recurringAmountInput("3000.00", { ...split.split, rest: "each_month" }, false).input.split, { total: "3000.00", settle: "owed", paid_back_each_month: true })
  assert.equal(view.recurringAmountInput("3000.00", { ...split.split, shareMode: "other", otherShare: "3500.00" }, false).error, "Your share can’t be more than what you paid.")
  assert.deepEqual(view.recurringAmountInput("1500.00", { ...split.split, on: false }, true).input, { amount: "1500.00", split: null }, "turning Split off clears it")
  const splitRent = { ...rent, amount: "1500.00", split: { total: "3000.00", settle: "owed", paid_back_each_month: true } }
  const splitValues = view.editValuesFrom(splitRent)
  assert.equal(splitValues.amount, "3000.00")
  assert.deepEqual(splitValues.split, { on: true, shareMode: "half", otherShare: "", rest: "each_month" })
  assert.equal(view.hasEditChanges(splitRent, splitValues), false)
  assert.equal(view.hasEditChanges(splitRent, { ...splitValues, split: { ...splitValues.split, rest: "owed" } }), true)
  assert.equal(view.hasEditChanges(splitRent, { ...splitValues, split: { ...splitValues.split, on: false } }), true)
  assert.equal(view.hasEditChanges(rent, values), false)
  assert.equal(view.hasEditChanges(rent, { ...values, amount: "1725" }), false, "the same amount typed differently is no change")
  assert.equal(view.hasEditChanges(rent, { ...values, card_id: "" }), true)
  assert.equal(view.hasEditChanges(rent, { ...values, billing_type: "last_day", billing_day: null }), true)
  assert.equal(view.startMonthFor("this", "2026-12", "2027-04"), "2026-12")
  assert.equal(view.startMonthFor("next", "2026-12", "2027-04"), "2027-01")
  assert.equal(view.startMonthFor("later", "2026-12", "2027-04"), "2027-04")
  assert.deepEqual(view.editPreview(rent, { ...values, amount: "1800.00" }, "2027-01", "2026-12"), [{ label: "Dec 27", amountCents: 172500 }, { label: "Jan 27 onward", amountCents: 180000 }])
  assert.deepEqual(view.editPreview(rent, { ...values, amount: "1800.00" }, "2027-03", "2026-12"), [{ label: "Dec 27 – Feb 27", amountCents: 172500 }, { label: "Mar 27 onward", amountCents: 180000 }])
  assert.deepEqual(view.editPreview(rent, { ...values, amount: "1800.00", billing_day: 1 }, "2026-12", "2026-12"), [{ label: "Dec 1 onward", amountCents: 180000 }])
  assert.equal(view.saveLabel("2027-01", "2026-12"), "Save · from January")
  assert.equal(view.saveLabel("2027-05", "2026-12"), "Save · from May 2027")
  assert.equal(view.repeatsLabel({ billing_type: "day_of_month", billing_day: 27 }), "Monthly on the 27th")
  assert.equal(view.defaultFirstCharge({ billing_type: "day_of_month", billing_day: 3 }, DEC_11), "next", "a day already passed starts next month")
  assert.equal(view.defaultFirstCharge({ billing_type: "day_of_month", billing_day: 11 }, DEC_11), "this", "today still counts as this month")
  assert.equal(view.defaultFirstCharge({ billing_type: "last_day", billing_day: null }, DEC_11), "this")
  assert.equal(view.addLabel("96.00"), "Add · $96 every month")
  assert.equal(view.addLabel(""), "Add")
}

// --- Error messages -------------------------------------------------------------------
{
  assert.equal(errors.formatRecurringCommandError(new FinancialDomainError("RECURRING_NO_OP_CHANGE"), "x"), "Nothing changed yet. Change the amount, day, name, category, tag or card first.")
  assert.equal(errors.formatRecurringCommandError(new FinancialDomainError("RECURRING_SCHEDULE_MUST_BE_CANCELED"), "x"), "Undo the scheduled change first.")
  assert.equal(errors.formatRecurringCommandError(new FinancialDomainError("VALIDATION_FAILED", "VALIDATION_FAILED", [{ field: "amount", message: "Amount must be positive." }]), "x"), "Amount must be positive.")
  assert.equal(errors.formatRecurringCommandError(new Error("ENCRYPTED_RECORD_NOT_FOUND"), "x"), "This item is no longer available. Refresh and try again.")
  assert.equal(errors.formatRecurringCommandError(new Error("boom"), "Unable to save"), "Unable to save", "unknown errors use the fallback")
  assert.equal(errors.formatRecurringCommandError(new ApiError(422, { code: "X", message: "Invalid.", details: [{ field: "a", message: "Too big." }] }), "x"), "Invalid. Too big.")
}

// --- "Not recurring" ------------------------------------------------------------------
;(async () => {
  const dismissals = require("../lib/recurring-dismissals.ts")
  const memory = new Map()
  const store = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) }
  assert.equal((await dismissals.dismissedKeys(["water bill"], store)).size, 0)
  await dismissals.dismissKey("water bill", store)
  await dismissals.dismissKey("water bill", store)
  const saved = [...memory.values()][0]
  assert.ok(!saved.includes("water"), "the name is never stored in plain text")
  assert.equal(JSON.parse(saved).hashes.length, 1, "dismissing twice keeps one entry")
  assert.deepEqual([...(await dismissals.dismissedKeys(["water bill", "phone"], store))], ["water bill"])
  memory.set([...memory.keys()][0], "not json")
  assert.equal((await dismissals.dismissedKeys(["water bill"], store)).size, 0, "unreadable storage hides nothing")
  console.log("Recurring checks passed")
})().catch((error) => { console.error(error); process.exitCode = 1 })
