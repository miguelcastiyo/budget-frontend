// The transaction sheet's helpers: Log again, each tag's usual category, tags by use, the save
// button's words, the Date row's words, and the category that follows a picked tag.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const transactions = require("../lib/domain/financial/transactions.ts")
const viewModels = require("../lib/domain/financial/view-models.ts")
const sheet = require("../components/budget/transaction-editor-types.ts")

let sequence = 0
const record = (id, date, expense, category, extra = {}) => ({ ...transactions.createTransaction({ id, userId: "user_1", date, expense, amount: "5.00", category, ...extra }), isDeleted: Boolean(extra.isDeleted), createdSequence: ++sequence })
const tag = (id, name) => ({ id, userId: "user_1", name, iconKey: null, isFavorite: false, isDeleted: false, createdSequence: 1 })
const card = (id, name) => ({ id, userId: "user_1", name, iconKey: null, isFavorite: false, isDeleted: false, createdSequence: 1 })
const state = (records) => ({ transactions: records, tags: [tag("coffee", "Coffee"), tag("food", "Groceries"), tag("rides", "Rides"), tag("subs", "Subscriptions"), tag("unused", "Unused")], contexts: [], cards: [card("visa", "Visa"), card("amex", "Amex")], budgets: [] })
const today = "2026-12-14"

// --- Log again ------------------------------------------------------------------------
{
  const records = [
    record("c1", "2026-12-13", "Blue Bottle", "wants", { tagId: "coffee", cardId: "visa" }),
    record("c2", "2026-12-10", "blue bottle ", "wants", { tagId: "coffee", cardId: "visa" }),
    record("c3", "2026-12-02", "Blue Bottle", "wants", { tagId: "coffee", cardId: "amex" }),
    record("g1", "2026-12-12", "Trader Joe’s", "needs", { tagId: "food" }),
    record("g2", "2026-11-30", "Trader Joe’s", "needs", { tagId: "food" }),
    record("u1", "2026-12-14", "Uber", "wants", { tagId: "rides", cardId: "amex" }),
    // Logged by a recurring rule: it logs itself, so it is not offered.
    record("n1", "2026-12-01", "Netflix", "wants", { tagId: "subs", source: "recurring", recurringExpenseId: "rule_1" }),
    record("n2", "2026-11-01", "Netflix", "wants", { tagId: "subs", source: "recurring", recurringExpenseId: "rule_1" }),
    record("n3", "2026-10-01", "Netflix", "wants", { tagId: "subs", source: "recurring", recurringExpenseId: "rule_1" }),
    // No tag: there is no setup to fill in.
    record("x1", "2026-12-11", "Cash", "needs"),
    record("x2", "2026-12-11", "Cash", "needs"),
    // Older than 60 days, deleted, or after today: not counted.
    record("o1", "2026-09-01", "Old shop", "needs", { tagId: "food" }),
    record("d1", "2026-12-12", "Gone", "needs", { tagId: "food", isDeleted: true }),
    record("f1", "2026-12-20", "Later", "needs", { tagId: "food" }),
  ]
  const recent = viewModels.recentSetupsFromState(state(records), today, 5)
  assert.deepEqual(recent.map((item) => item.expense), ["Blue Bottle", "Trader Joe’s", "Uber"], "most often first, then most recent; recurring, untagged, old, deleted and future ones left out")
  assert.equal(recent[0].usage_count, 3, "counts every use in the window, whatever the spelling")
  assert.equal(recent[0].last_used_at, "2026-12-13")
  assert.equal(recent[0].tag.name, "Coffee")
  assert.equal(recent[0].category, "wants")
  assert.equal(recent[0].card.id, "visa", "the usual card: Visa twice, Amex once")
  assert.equal(recent[2].card.id, "amex")
  assert.deepEqual(viewModels.recentSetupsFromState(state(records), today, 1).map((item) => item.expense), ["Blue Bottle"], "keeps to the limit")
  assert.deepEqual(viewModels.recentSetupsFromState(state([]), today, 5), [], "nothing logged, nothing offered")
  // The window is 60 days: a purchase 59 days back counts, one 60 days back doesn't.
  const edge = [record("e1", "2026-10-16", "Edge in", "needs", { tagId: "food" }), record("e2", "2026-10-15", "Edge out", "needs", { tagId: "food" })]
  assert.deepEqual(viewModels.recentSetupsFromState(state(edge), today, 5).map((item) => item.expense), ["Edge in"])
}

// --- Each tag's usual category -------------------------------------------------------------
{
  const records = [
    record("a1", "2026-12-10", "Lunch", "wants", { tagId: "coffee" }),
    record("a2", "2026-12-09", "Lunch", "wants", { tagId: "coffee" }),
    record("a3", "2026-12-08", "Beans", "needs", { tagId: "coffee" }),
    // A tie: the most recent wins.
    record("b1", "2026-12-12", "Shop", "savings", { tagId: "food" }),
    record("b2", "2026-12-01", "Shop", "needs", { tagId: "food" }),
    // Deleted ones don't count.
    record("r1", "2026-12-12", "Ride", "needs", { tagId: "rides", isDeleted: true }),
    record("r2", "2026-12-11", "Ride", "wants", { tagId: "rides" }),
  ]
  // Only the last ten uses count: eleven old Needs, then ten newer Wants.
  for (let i = 0; i < 11; i++) records.push(record(`s_old${i}`, "2026-01-01", "Plan", "needs", { tagId: "subs" }))
  for (let i = 0; i < 10; i++) records.push(record(`s_new${i}`, "2026-12-01", "Plan", "wants", { tagId: "subs" }))
  const categories = viewModels.tagCategoriesFromState(state(records))
  assert.deepEqual(categories, { coffee: "wants", food: "savings", rides: "wants", subs: "wants" }, "an unused tag has no entry")
}

// --- Tags by use ------------------------------------------------------------------------------
{
  const records = [
    record("t1", "2026-12-10", "A", "needs", { tagId: "food" }),
    record("t2", "2026-12-09", "A", "needs", { tagId: "food" }),
    record("t3", "2026-12-12", "B", "wants", { tagId: "rides" }),
  ]
  assert.deepEqual(viewModels.tagsByUseFromState(state(records)).map((item) => item.id), ["food", "rides", "coffee", "subs", "unused"], "most used, then most recent, then by name")
}

// --- Typed suggestions keep working the same ---------------------------------------------------
{
  const records = [
    record("s1", "2026-12-01", "Uber", "wants", { tagId: "rides", cardId: "amex" }),
    record("s2", "2026-12-02", "Uber", "wants", { tagId: "rides", cardId: "amex" }),
    record("s3", "2026-12-03", "Uber Eats", "wants", { tagId: "food" }),
  ]
  const items = viewModels.transactionSuggestionsFromState(state(records), "ub", 5).items
  assert.deepEqual(items.map((item) => [item.expense, item.usage_count, item.confidence]), [["Uber", 2, "medium"], ["Uber Eats", 1, "medium"]])
  assert.equal(viewModels.transactionSuggestionsFromState(state(records), "uber", 5).items[0].confidence, "high")
}

// --- The save button's words ---------------------------------------------------------------------
{
  const base = { isEditMode: false, isSubmitting: false, recurringEditScope: "transaction", normalizedAmount: "12.50", expense: "Blue Bottle", tagId: "coffee" }
  assert.equal(sheet.submitLabel(base), "Add · $12.50")
  assert.equal(sheet.submitLabel({ ...base, savedAmount: "6.25", split: true }), "Add · $6.25 your share")
  assert.equal(sheet.submitLabel({ ...base, normalizedAmount: "1234.00" }), "Add · $1,234.00")
  assert.equal(sheet.submitLabel({ ...base, tagId: "" }), "Choose tag")
  assert.equal(sheet.submitLabel({ ...base, expense: " " }), "Add description")
  assert.equal(sheet.submitLabel({ ...base, normalizedAmount: null }), "Enter amount")
  assert.equal(sheet.submitLabel({ ...base, isSubmitting: true }), "Adding...")
  assert.equal(sheet.submitLabel({ ...base, isEditMode: true }), "Save Changes")
  assert.equal(sheet.submitLabel({ ...base, isEditMode: true, recurringEditScope: "future" }), "Save and apply to future")
}

// --- The Date row ----------------------------------------------------------------------------------
{
  assert.equal(sheet.dateRowLabel("2026-12-14", today), "Today")
  assert.equal(sheet.dateRowLabel("2026-12-13", today), "Yesterday")
  assert.equal(sheet.dateRowLabel("2026-12-12", today), "Sat, Dec 12")
  assert.equal(sheet.dateRowLabel("2026-12-31", "2027-01-01"), "Yesterday", "across a new year")
  assert.equal(sheet.dateRowLabel("2025-11-03", today), "Nov 3, 2025", "another year shows the year")
}

// --- The category follows the tag --------------------------------------------------------------------
{
  const usual = { coffee: "wants", food: "needs" }
  assert.equal(sheet.categoryForTag("coffee", usual, "needs", false), "wants")
  assert.equal(sheet.categoryForTag("coffee", usual, "savings", true), "savings", "a category picked by hand stays")
  assert.equal(sheet.categoryForTag("new", usual, "wants", false), "wants", "a tag never used keeps the category")
}

console.log("Transaction sheet checks passed")
