// Budget page: the Changes list, the next-change line, the Starts choices, the Save label,
// and the income and recurring lines on the plan card.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const plan = require("../lib/domain/financial/budget-plan.ts")

// Versions as getBudgetVersions returns them: until is the next version's start, "-01" form.
const version = (from, until, income, split = ["50.00", "30.00", "20.00"], extra = {}) => ({
  applies_from_month: from, applies_until_month: until ? `${until}-01` : null, monthly_income: income,
  allocation_mode: "percent", needs_percent: split[0], wants_percent: split[1], savings_percent: split[2],
  resolved_amounts: { needs: "0.00", wants: "0.00", savings: "0.00" }, ...extra,
})
const april = version("2026-04", "2026-10", "8400.00", ["55.00", "30.00", "15.00"])
const october = version("2026-10", "2027-01", "9100.00")
const january = version("2027-01", null, "9400.00", ["50.00", "25.00", "25.00"])
const all = [october, january, april]
const NOW = "2026-12"

// --- Changes list ---------------------------------------------------------------------
{
  assert.deepEqual(plan.changeRows(all, NOW, NOW), [
    { month: "2027-01", label: "From January 2027", plan: "$9,400 · 50/25/25", tag: "Scheduled" },
    { month: "2026-10", label: "October – December 2026", plan: "$9,100 · 50/30/20", tag: "This month" },
    { month: "2026-04", label: "April – September 2026", plan: "$8,400 · 55/30/15", tag: null },
  ])
  assert.equal(plan.changeRows(all, "2026-06", NOW)[2].tag, "Showing", "a past month's plan is marked as shown")
  assert.equal(plan.changeRows([version("2026-10", null, "9100.00")], NOW, NOW)[0].label, "Since October 2026")
  assert.equal(plan.rangeLabel(version("2026-03", "2026-04", "1.00"), NOW), "March 2026", "a one-month plan")
  assert.equal(plan.rangeLabel(version("2025-11", "2026-02", "1.00"), NOW), "November 2025 – January 2026", "across a year")
  const byAmount = version("2026-10", null, "9100.00", [null, null, null], { allocation_mode: "amount", resolved_amounts: { needs: "4550.00", wants: "2730.00", savings: "1820.00" } })
  assert.equal(plan.planLine(byAmount), "$9,100 · $4,550 / $2,730 / $1,820")
}

// --- Next change ----------------------------------------------------------------------
{
  assert.equal(plan.nextChangeLine(all, NOW), "Goes up to $9,400 in January 2027")
  assert.equal(plan.nextChangeLine(all, "2026-08"), "Goes up to $9,100 in October")
  assert.equal(plan.nextChangeLine([october, version("2027-01", null, "8000.00")], NOW), "Goes down to $8,000 in January 2027")
  assert.equal(plan.nextChangeLine([october, version("2027-01", null, "9100.00", ["60.00", "20.00", "20.00"])], NOW), "Split changes in January 2027")
  assert.equal(plan.nextChangeLine([october, version("2027-01", null, "9100.00")], NOW), "Changes in January 2027")
  assert.equal(plan.nextChangeLine(all, "2027-01"), null, "nothing after the last plan")
  assert.equal(plan.nextChangeLine([version("2027-01", null, "9400.00")], NOW), "Your plan starts in January 2027")
}

// --- Starts choices -------------------------------------------------------------------
{
  assert.deepEqual(plan.startOptions(all, NOW, NOW), [
    { month: "2026-12", label: "December 2026", description: "Replaces your October plan from December. Your January 2027 change still happens.", replacesExact: false },
    { month: "2027-01", label: "January 2027", description: "Replaces the change you scheduled for January. December 2026 keeps its current plan.", replacesExact: true },
  ])
  const noFuture = [april, version("2026-10", null, "9100.00")]
  assert.deepEqual(plan.startOptions(noFuture, NOW, NOW).map((option) => option.description), [
    "Replaces your October plan from December.",
    "Replaces your October 2026 plan from January. December 2026 keeps its current plan.",
  ])
  assert.deepEqual(plan.startOptions(noFuture, "2026-10", NOW)[0].description, "Updates the plan that starts in October.")
  assert.equal(plan.startOptions(noFuture, "2026-10", NOW)[0].replacesExact, true)
  assert.deepEqual(plan.startOptions([], NOW, NOW).map((option) => option.description), ["Your first plan.", "Your first plan. December 2026 stays without a plan."])
  assert.equal(plan.startOptions([january], NOW, NOW)[0].description, "Your plan from December until January 2027.")
  assert.deepEqual(plan.startOptions(all, "2027-01", NOW).map((option) => option.month), ["2027-01"], "never more than one month past this month")
  assert.deepEqual(plan.startOptions(all, "2026-06", NOW).map((option) => option.month), ["2026-06", "2026-07"], "a past month offers itself and the next")
  assert.equal(plan.saveLabel("2027-01"), "Save · starts January 2027")
}

// --- Plan card lines ------------------------------------------------------------------
{
  const base = { income_source_type: "monthly", primary_monthly_income: "8400.00", primary_hourly_rate: null, primary_weekly_hours: null, side_income_type: "none", side_income_label: null, side_monthly_income: null, side_hourly_rate: null, side_weekly_hours: null }
  assert.equal(plan.incomeSourcesLine(base), "Take-home $8,400")
  assert.equal(plan.incomeSourcesLine({ ...base, side_income_type: "monthly", side_income_label: "Freelance", side_monthly_income: "700.00" }), "Take-home $8,400 · Freelance $700")
  assert.equal(plan.incomeSourcesLine({ ...base, income_source_type: "hourly", primary_hourly_rate: "42.00", primary_weekly_hours: "40.00" }), "$42/hr × 40 hrs a week")
  assert.equal(plan.incomeSourcesLine({ ...base, side_income_type: "hourly", side_income_label: " ", side_hourly_rate: "25.50", side_weekly_hours: "7.5" }), "Take-home $8,400 · Extra income $25.50/hr × 7.5 hrs")
  assert.equal(plan.recurringShareLine("needs", 272100), "$2,721 of it is recurring bills")
  assert.equal(plan.recurringShareLine("savings", 30000), "$300 of it is recurring transfers")
  assert.equal(plan.recurringShareLine("wants", 0), null)
}

console.log("Budget plan checks passed")
