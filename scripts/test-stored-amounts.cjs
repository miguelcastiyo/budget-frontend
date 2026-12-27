// Amounts in stored records. The app writes whole cents (`amount_cents`); records copied from the old server hold
// dollars as text (`amount: "12.50"`) and no cents. Every reader has to take both, and never one for the other.
const assert = require("node:assert/strict")
const { webcrypto } = require("node:crypto")
require("./ts-loader.cjs")
globalThis.window = { isSecureContext: true, crypto: webcrypto }
const { storedMoneyCents } = require("../lib/domain/financial/money.ts")
const { recurringRuleFromRaw } = require("../lib/domain/financial/recurring.ts")
const { rehydrateFinancialState } = require("../lib/privacy/encrypted-authority/rehydrate.ts")
const { updateEncryptedTransaction } = require("../lib/privacy/encrypted-authority/transaction-operations.ts")
const { getEncryptedFunds } = require("../lib/privacy/encrypted-authority/fund-operations.ts")
const { uiTransaction } = require("../lib/privacy/encrypted-authority/authority-adapters.ts")

const record = (id, family, data) => ({ envelope: { record_id: id, record_revision: 1 }, family, schemaVersion: `${family}_v1`, sourceId: id, data: { id, ...data } })
function authorityWith(records) {
  const byId = new Map(records.map((item) => [item.envelope.record_id, item]))
  const store = { get: (id) => byId.get(id), values: () => [...byId.values()] }
  return {
    store, getState: () => rehydrateFinancialState(byId.values()), bootstrap: async () => {},
    commitSourceDiff: async ({ creates, updates, tombstones }) => {
      for (const item of updates) byId.set(item.id, { ...byId.get(item.id), data: item.data })
      for (const item of creates) byId.set(item.id, record(item.id, item.family, item.data))
      for (const item of tombstones) byId.delete(item.id)
    },
  }
}
const deps = (authority) => ({ authority, isAuthenticated: true })
const tag = record("tag", "taxonomy_tag", { name: "Dining" })
const fund = record("fund", "fund", { name: "Trips", status: "active", goal_amount: "500.00" })
const oldPurchase = { transaction_date: "2026-01-05", date: "2026-01-05", expense: "Cafe", amount: "12.50", category: "wants", tag_id: "tag", source: "manual", notes: null }

// One reader. Cents are whole cents, as a number or as text; dollars are dollars.
for (const [cents, dollars, expected, why] of [
  [1250, undefined, 1250, "cents"], [0, "12.50", 0, "zero cents is an amount"], ["1250", undefined, 1250, "cents as text, not $1,250"],
  [undefined, "12.50", 1250, "old dollars"], [null, "12.50", 1250, "empty cents"], ["", "12.50", 1250, "blank cents"], ["bad", "12.50", 1250, "unreadable cents"],
  [undefined, 12.5, 1250, "dollars as a number"], [undefined, 500, 50000, "whole dollars as a number"], [undefined, "-3.20", -320, "negative"], [undefined, "1,234.50", 123450, "thousands"],
  [undefined, "12.345", 1235, "three decimals, not 12 cents"], [undefined, "12.3400", 1234, "four decimals"], [undefined, "12.999", 1300, "rounds up a dollar"], [undefined, "-12.345", -1235, "negative, three decimals"],
  [undefined, undefined, null, "nothing"], [undefined, "abc", null, "unreadable"], [undefined, "", null, "blank"], [NaN, NaN, null, "not numbers"], [undefined, { a: 1 }, null, "an object"],
]) assert.equal(storedMoneyCents(cents, dollars), expected, why)

// Records: the same purchase, budget and rule in either shape come out the same.
{
  const read = (...records) => rehydrateFinancialState(records)
  const amount = (data) => read(record("t", "transaction", { date: "2026-01-05", category: "wants", ...data })).transactions[0].amountCents
  assert.deepEqual([{ amount_cents: 1250 }, { amount: "12.50" }, { amount_cents: null, amount: "12.50" }, { amount: "12.500" }, { amount_cents: "1250" }].map(amount), [1250, 1250, 1250, 1250, 1250])
  assert.equal(amount({ amount: "abc" }), 0, "an unreadable amount doesn't stop the Vault from opening")
  const { id: _a, ...inCents } = read(record("a", "budget_version", { effective_month: "2026-01-01", monthly_income_cents: 500000, primary_monthly_income_cents: 500000, needs_amount_cents: 250000 })).budgets[0]
  const { id: _b, ...inDollars } = read(record("b", "budget_version", { effective_month: "2026-01-01", monthly_income: "5000.00", primary_monthly_income: "5000.00", needs_amount_cents: null, needs_amount: 2500 })).budgets[0]
  assert.deepEqual(inDollars, inCents)
  assert.equal(inCents.wantsAmountCents, null, "an empty amount stays empty")
  assert.equal(recurringRuleFromRaw({ id: "r", amount: "15.990" }, "2026-01").amountCents, 1599)
}

;(async () => {
  // Editing the note of an old purchase a fund paid for: the amount didn't change, so neither does the fund.
  for (const [entryAmount, why] of [[{ amount_cents: 1250 }, "paid in this app"], [{ amount: "12.50" }, "copied from the old server"]]) {
    const authority = authorityWith([tag, fund, record("tx", "transaction", oldPurchase),
      record("in", "fund_ledger_entry", { fund_id: "fund", direction: "in", entry_type: "contribution", source_type: "manual", amount: "100.00", entry_date: "2026-01-01" }),
      record("out", "fund_ledger_entry", { fund_id: "fund", direction: "out", entry_type: "withdrawal", source_type: "transaction", source_transaction_id: "tx", entry_date: "2026-01-05", ...entryAmount })])
    const current = uiTransaction(authority, authority.store.get("tx"))
    assert.equal(current.amount, "12.50", `an old transaction shows its amount (fund entry ${why})`)
    await updateEncryptedTransaction(deps(authority), current, { notes: "with Sam" })
    assert.notEqual(authority.store.get("out").data.is_voided, true, `the fund's payment stays (${why})`)
    assert.equal(authority.getState().transactions[0].fundPaidCents, 1250, why)
    assert.equal((await getEncryptedFunds(deps(authority))).items[0].current_balance, "87.50", why)
  }

  // A fund paid part of it: still no question about a change that didn't happen.
  {
    const authority = authorityWith([tag, fund, record("tx", "transaction", oldPurchase),
      record("out", "fund_ledger_entry", { fund_id: "fund", direction: "out", entry_type: "withdrawal", source_type: "transaction", source_transaction_id: "tx", entry_date: "2026-01-05", amount_cents: 500 })])
    await updateEncryptedTransaction(deps(authority), uiTransaction(authority, authority.store.get("tx")), { notes: "with Sam" })
    assert.equal(authority.store.get("out").data.amount_cents, 500, "a part payment stays as it was")
    assert.equal(authority.store.get("tx").data.amount_cents, 1250, "the edited record now holds cents")
  }
  console.log("Stored amount checks passed")
})().catch((error) => { console.error(error); process.exit(1) })
