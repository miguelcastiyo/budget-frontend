// Settings hub: the short values shown beside each row (budget, recurring, counts, last import).
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const summary = require("../lib/domain/financial/settings-summary.ts")

// --- Budget ---------------------------------------------------------------------------
{
  const percent = { monthly_income: "9100.00", allocation_mode: "percent", needs_percent: "50.00", wants_percent: "30.00", savings_percent: "20.00" }
  assert.equal(summary.budgetSummary(percent), "$9,100 · 50/30/20")
  assert.equal(summary.budgetSummary({ ...percent, needs_percent: "52.5", wants_percent: "27.5" }), "$9,100 · 52.5/27.5/20", "keeps fractional percents")
  assert.equal(summary.budgetSummary({ ...percent, monthly_income: "4250.50" }), "$4,250.50 · 50/30/20", "keeps cents when they matter")
  assert.equal(summary.budgetSummary({ ...percent, allocation_mode: "amount" }), "$9,100", "amount mode shows income only")
  assert.equal(summary.budgetSummary({ ...percent, savings_percent: undefined }), "$9,100", "a missing percent falls back to income")
}

// --- Recurring ------------------------------------------------------------------------
{
  assert.equal(summary.recurringSummary({ items_count: 13, committed_total: "3096.00" }), "13 · $3,096/mo")
  assert.equal(summary.recurringSummary({ items_count: 1, committed_total: "9.99" }), "1 · $9.99/mo")
  assert.equal(summary.recurringSummary({ items_count: 0, committed_total: "0.00" }), "None")
}

// --- Counts ---------------------------------------------------------------------------
{
  assert.equal(summary.countSummary(14), "14")
  assert.equal(summary.countSummary(0), "None")
}

// --- Last import ----------------------------------------------------------------------
{
  const now = new Date(2026, 11, 12, 12)
  const run = (created_at, extra = {}) => ({ type: "import", status: "completed", created_at, ...extra })
  assert.equal(summary.lastImportSummary([], now), null, "no imports")
  assert.equal(summary.lastImportSummary([run("2026-11-02T10:00:00"), run("2026-12-03T10:00:00")], now), "Last import Dec 3", "newest wins, in any order")
  assert.equal(summary.lastImportSummary([run("2026-12-05T10:00:00", { status: "failed" }), run("2026-12-01T10:00:00")], now), "Last import Dec 1", "failed runs are skipped")
  assert.equal(summary.lastImportSummary([run("2026-12-05T10:00:00", { type: "export" })], now), null, "exports are not imports")
  assert.equal(summary.lastImportSummary([run("2025-08-20T10:00:00")], now), "Last import Aug 20, 2025", "adds the year for an earlier year")
  assert.equal(summary.lastImportSummary([run("")], now), null, "ignores a run without a date")
}

console.log("Settings summary checks passed")
