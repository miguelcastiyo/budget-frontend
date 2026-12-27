// Linking transactions to the recurring bill that made them when the Vault's records are read: which one matches,
// and that a long history stays fast. This runs after every save.
const assert = require("node:assert/strict")
require("./ts-loader.cjs")
const { rehydrateFinancialState } = require("../lib/privacy/encrypted-authority/rehydrate.ts")

const record = (id, family, data) => ({ envelope: { record_id: id, record_revision: 1 }, family, schemaVersion: `${family}_v1`, sourceId: id, data })
const transaction = (id) => record(id, "transaction", { date: "2026-01-05", expense: "Rent", amount_cents: 100, category: "needs" })
const occurrence = (id, transactionId, rule) => record(id, "recurring_occurrence", { transaction_id: transactionId, recurring_expense_id: rule })
const ruleOf = (id, ...occurrences) => rehydrateFinancialState([transaction(id), ...occurrences]).transactions[0].recurringExpenseId

assert.equal(ruleOf("rec_a", occurrence("o1", "rec_b", "other"), occurrence("o2", "rec_a", "rent")), "rent")
assert.equal(ruleOf("12", occurrence("o1", 12, "rent")), "rent", "an old id stored as a number")
assert.equal(ruleOf("12", occurrence("o1", "012", "rent")), "rent", "equal numbers written differently")
assert.equal(ruleOf("12", occurrence("o1", "12.0", "first"), occurrence("o2", "12", "second")), "first", "the first match wins, however it matches")
assert.equal(ruleOf("rec_a", occurrence("o1", "rec_a", "first"), occurrence("o2", "rec_a", "second")), "first")
for (const none of [null, undefined, "rec_A", "NaN", "Infinity"]) assert.equal(ruleOf("rec_a", occurrence("o1", none, "rent")), null, `${none} is no match`)
assert.equal(rehydrateFinancialState([transaction("rec_a"), occurrence("o1", "rec_a", "rent")]).transactions[0].source, "recurring")

// A long history. Searching every bill for every transaction took over half a second here; the limit is loose so a
// busy machine doesn't fail it.
const many = []
for (let index = 0; index < 20000; index++) many.push(transaction(`rec_${index}`))
for (let index = 0; index < 4000; index++) many.push(occurrence(`occ_${index}`, `rec_${index * 5}`, "rent"))
const started = performance.now()
const state = rehydrateFinancialState(many)
const elapsed = performance.now() - started
assert.equal(state.transactions.filter((item) => item.source === "recurring").length, 4000)
assert.ok(elapsed < 500, `a long history is read quickly (${Math.round(elapsed)} ms)`)
console.log("Recurring link checks passed")
