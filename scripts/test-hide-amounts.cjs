// Hide amounts: which text counts as an amount, how it is split and masked, and how saved settings are read.
// The screens use these rules through <Amount> and label(); see docs/privacy.md, "Hide amounts".
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const hide = require("../lib/privacy/hide-amounts.ts")

const amounts = (text) => hide.splitAmounts(text).filter((part) => part.amount).map((part) => part.text)

// What counts as an amount
assert.deepEqual(amounts("$1,234.56"), ["$1,234.56"])
assert.deepEqual(amounts("$45"), ["$45"])
assert.deepEqual(amounts("Oct $1.2k"), ["$1.2k"])
assert.deepEqual(amounts("Spent $1,600 of $6,000"), ["$1,600", "$6,000"])
assert.deepEqual(amounts("$1,645/mo"), ["$1,645"], "a unit after the amount stays")
assert.deepEqual(amounts("50/30/20 · 12% · 3 payments"), [], "percentages and counts are not amounts")
assert.deepEqual(amounts("$ and $x"), [], "a dollar sign needs a digit")
assert.deepEqual(amounts("Oct $1,664, Nov $45. Done"), ["$1,664", "$45"], "sentence punctuation stays outside")
assert.deepEqual(amounts("$1234567.89"), ["$1234567.89"])

// A sign stays visible, outside the amount
assert.deepEqual(hide.splitAmounts("-$140.00"), [{ text: "-", amount: false }, { text: "$140.00", amount: true }])
assert.deepEqual(hide.splitAmounts("+$85 more than usual"), [{ text: "+", amount: false }, { text: "$85", amount: true }, { text: " more than usual", amount: false }])
assert.deepEqual(hide.splitAmounts("No amounts here"), [{ text: "No amounts here", amount: false }])
assert.deepEqual(hide.splitAmounts(""), [])
assert.equal(hide.splitAmounts("Owed $456.20 · Paid back").map((part) => part.text).join(""), "Owed $456.20 · Paid back", "the parts rebuild the text")

// The pattern is global; using it twice gives the same answer
assert.equal(hide.hasAmount("$5"), true)
assert.equal(hide.hasAmount("$5"), true)
assert.equal(hide.hasAmount("five"), false)

// Labels
assert.equal(hide.maskAmountsInLabel("Funds, $2,500 across 1 active"), "Funds, amount hidden across 1 active")
assert.equal(hide.maskAmountsInLabel("Spending by month: Oct $1,664, Nov $1,720.50"), "Spending by month: Oct amount hidden, Nov amount hidden")
assert.equal(hide.maskAmountsInLabel("Open Funds"), "Open Funds")
assert.equal(hide.HIDDEN_AMOUNT, "••••")

// Saved settings
assert.deepEqual(hide.parseHideAmountsSettings(null), { hide: false, startHidden: false, hideOnLeave: false })
assert.deepEqual(hide.parseHideAmountsSettings("not json"), hide.DEFAULT_HIDE_AMOUNTS)
assert.deepEqual(hide.parseHideAmountsSettings('{"hide":true}'), { hide: true, startHidden: false, hideOnLeave: false })
assert.deepEqual(hide.parseHideAmountsSettings('{"hide":"yes","startHidden":1,"hideOnLeave":true}'), { hide: false, startHidden: false, hideOnLeave: true }, "only true counts")
assert.deepEqual(hide.parseHideAmountsSettings("null"), hide.DEFAULT_HIDE_AMOUNTS)
assert.equal(hide.HIDE_AMOUNTS_STORAGE_KEY, "budget.hide-amounts")
hide.parseHideAmountsSettings('{"hide":true}').hide = false
assert.equal(hide.DEFAULT_HIDE_AMOUNTS.hide, false, "the default is not shared")

// Opening Budget
assert.deepEqual(hide.settingsOnOpen({ hide: false, startHidden: true, hideOnLeave: false }), { hide: true, startHidden: true, hideOnLeave: false })
assert.deepEqual(hide.settingsOnOpen({ hide: true, startHidden: false, hideOnLeave: false }).hide, true, "left hidden, opens hidden")
assert.deepEqual(hide.settingsOnOpen({ hide: false, startHidden: false, hideOnLeave: true }).hide, false)

console.log("hide amounts: ok")
