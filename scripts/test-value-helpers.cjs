const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const money = require("../lib/domain/financial/money.ts")
const dates = require("../lib/date-filters.ts")
const months = require("../lib/month-labels.ts")
const snapshots = require("../lib/form-state/canonical-snapshot.ts")
const assert = (condition, message) => { if (!condition) throw new Error(message) }

assert(money.parseMoneyCents("1,234.50") === 123450, "strict money parsing")
assert(money.tryParseMoneyCents("bad") === null && money.parseDisplayMoney("$1,234.50") === 1234.5, "strict and display money policies")
assert(dates.parseIsoDate("2026-02-30") === null, "date validation")
assert(months.addMonths("2026-12", 1) === "2027-01" && months.addMonths("2026-01", -1) === "2025-12" && months.addMonths("2026-03", -14) === "2025-01", "month arithmetic across years")
assert(months.monthName("2026-12") === "December" && months.monthAbbr("2026-05-09") === "May" && months.monthAndYear("2026-05") === "May 2026" && months.monthAbbrAndYear("2026-05") === "May 2026", "month words")
assert(months.monthInYear("2026-03", "2026-12") === "March" && months.monthInYear("2025-12", "2026-01") === "December 2025", "month words drop this year only")
assert(months.dayShort("2026-12-03") === "Dec 3" && months.ordinal(1) === "1st" && months.ordinal(12) === "12th" && months.ordinal(23) === "23rd", "day words")
assert(snapshots.equalCanonicalSnapshots({ amount: snapshots.canonicalMoney("12.50"), id: snapshots.canonicalNullableId("") }, { amount: snapshots.canonicalMoney(12.5), id: null }), "canonical snapshots normalize equivalent values")
assert(!snapshots.equalCanonicalSnapshots({ enabled: true }, { enabled: false }), "canonical snapshots detect boolean changes")
console.log("Money, date, and canonical snapshot helper tests passed")
