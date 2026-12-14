const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const { webcrypto } = require("node:crypto")
const ts = require("typescript")

const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) {
  return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options)
}
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText, filename)
global.window = { isSecureContext: true, crypto: webcrypto }

const { createEncryptedTransaction, updateEncryptedTransaction, deleteEncryptedTransaction } = require("../lib/privacy/encrypted-authority/transaction-operations.ts")
const { createEncryptedTag, createEncryptedCard, createEncryptedContext, getEncryptedContexts, updateEncryptedTag, deleteEncryptedTag, updateEncryptedCard, deleteEncryptedCard, updateEncryptedContext, deleteEncryptedContext } = require("../lib/privacy/encrypted-authority/taxonomy-operations.ts")
const { createEncryptedFundEntry, eligibleSavingsTransactions, prepareFundSpending, transactionFundLink, prepareSavingsContribution, prepareLinkedSavingsContribution, submitSavingsContribution, updateEncryptedFundEntry, deleteEncryptedFundEntry, getEncryptedFunds, getEncryptedFundEntries } = require("../lib/privacy/encrypted-authority/fund-operations.ts")
const { saveEncryptedBudget } = require("../lib/privacy/encrypted-authority/budget-operations.ts")
const { commitEncryptedCsvImport, getEncryptedDataRuns, planEncryptedCsvImport, rollbackEncryptedCsvImport } = require("../lib/privacy/encrypted-authority/import-operations.ts")
const assert = (condition, message) => { if (!condition) throw new Error(message) }

function makeRecord(id, family, data) {
  return { envelope: { record_id: id, record_revision: 1 }, family, schemaVersion: `${family}_v1`, sourceId: id, data: { id, ...data } }
}

// The fund side the real rehydration adds: what each purchase's fund paid.
function withFundPayments(state) {
  const { applyFundWithdrawals } = require("../lib/domain/financial/fund-paid.ts")
  applyFundWithdrawals(state.fundLedgerEntries, (id) => state.transactions.find((item) => item.id === id))
  return state
}

function makeAuthority(initialRecords = []) {
  const records = new Map(initialRecords.map((record) => [record.envelope.record_id, record]))
  const authority = {
    store: { get: (id) => records.get(id), values: () => [...records.values()] },
    getState: () => withFundPayments({
      transactions: [...records.values()].filter((record) => record.family === "transaction").map((record) => ({ id: record.sourceId, ...record.data })),
      tags: [...records.values()].filter((record) => record.family === "taxonomy_tag").map((record) => ({ id: record.sourceId, name: record.data.name, iconKey: record.data.icon_key, isDeleted: record.data.is_deleted === true })),
      cards: [...records.values()].filter((record) => record.family === "taxonomy_card").map((record) => ({ id: record.sourceId, name: record.data.name, isFavorite: record.data.is_favorite === true, isDeleted: record.data.is_deleted === true })),
      contexts: [...records.values()].filter((record) => record.family === "taxonomy_context").map((record) => ({ id: record.sourceId, name: record.data.name, iconKey: record.data.icon_key, isDeleted: record.data.is_deleted === true })),
      funds: [...records.values()].filter((record) => record.family === "fund").map((record) => record.data),
      fundLedgerEntries: [...records.values()].filter((record) => record.family === "fund_ledger_entry").map((record) => record.data),
      importRuns: [...records.values()].filter((record) => record.family === "import_run").map((record) => record.data),
      recurringRules: [...records.values()].filter((record) => record.family === "recurring_series").map((record) => record.data),
      recurringOccurrences: [],
    }),
    createSource: async (family, schemaVersion, id, data) => { records.set(id, makeRecord(id, family, data)); return records.get(id) },
    bootstrap: async () => {},
    prepareSourceDiff: async (diff) => ({ diff }),
    submitPreparedSourceDiff: async (batch) => authority.commitSourceDiff(batch.diff),
    update: async (id, data) => { const current = records.get(id); records.set(id, { ...current, data }); return records.get(id) },
    commitSourceDiff: async ({ creates, updates, tombstones }) => {
      for (const record of updates) records.set(record.id, { ...records.get(record.id), data: record.data })
      for (const record of creates) records.set(record.id, makeRecord(record.id, record.family, record.data))
      for (const record of tombstones) records.delete(record.id)
    },
  }
  return { authority, records }
}

;(async () => {
  const deps = (authority) => ({ authority, isAuthenticated: true })

  const created = makeAuthority([
    makeRecord("tag_1", "taxonomy_tag", { name: "Home", icon_key: null, is_deleted: false }),
    makeRecord("fund_1", "fund", { name: "Emergency", fund_type: "goal", goal_amount_cents: 100000, status: "active", sort_order: 0 }),
  ])
  const tag = await createEncryptedTag(deps(created.authority), { name: "Travel", icon_key: "plane" })
  const card = await createEncryptedCard(deps(created.authority), { name: "Visa" })
  const context = await createEncryptedContext(deps(created.authority), { name: "Work", icon_key: "briefcase" })
  assert(tag.name === "Travel" && card.name === "Visa" && context.name === "Work", "taxonomy operations return created references")
  assert(getEncryptedContexts(deps(created.authority)).items.some((item) => item.name === "Work"), "taxonomy adapter reads encrypted contexts")
  const updatedTag = await updateEncryptedTag(created.authority, tag.id, { name: "Trips", icon_key: "plane" })
  const updatedCard = await updateEncryptedCard(created.authority, card.id, { is_favorite: true })
  const updatedContext = await updateEncryptedContext(created.authority, context.id, { name: "Office", icon_key: "briefcase" })
  assert(updatedTag.name === "Trips" && updatedCard.is_favorite && updatedContext.name === "Office", "taxonomy update operations resolve source records")
  // Cards copied from the old server store the default as 1 or "1"; picking a new default clears them too, in one write.
  const migratedCards = makeAuthority([
    makeRecord("mig:taxonomy_card:5", "taxonomy_card", { name: "Old Visa", is_favorite: 1, is_deleted: 0 }),
    makeRecord("mig:taxonomy_card:6", "taxonomy_card", { name: "Old Amex", is_favorite: "1", is_deleted: 0 }),
    makeRecord("card_new", "taxonomy_card", { name: "New Chase", is_favorite: false, is_deleted: false }),
  ])
  let cardWrites = 0
  const commitCards = migratedCards.authority.commitSourceDiff
  migratedCards.authority.commitSourceDiff = async (diff) => { cardWrites++; return commitCards(diff) }
  const chosen = await updateEncryptedCard(migratedCards.authority, "card_new", { is_favorite: true })
  const { boolValue } = require("../lib/privacy/encrypted-authority/rehydrate.ts")
  const defaults = [...migratedCards.records.values()].filter((record) => boolValue(record.data.is_favorite)).map((record) => record.data.name)
  assert(chosen.is_favorite && JSON.stringify(defaults) === JSON.stringify(["New Chase"]), `picking a default clears migrated defaults stored as 1 or "1" (got ${defaults})`)
  assert(cardWrites === 1, "changing the default card is one write")
  assert(migratedCards.records.get("mig:taxonomy_card:5").data.name === "Old Visa", "clearing a default keeps the rest of the card")
  await updateEncryptedCard(migratedCards.authority, "card_new", { is_favorite: false })
  assert(![...migratedCards.records.values()].some((record) => boolValue(record.data.is_favorite)), "Stop using as default leaves no default")

  await deleteEncryptedTag(created.authority, tag.id)
  await deleteEncryptedCard(created.authority, card.id)
  await deleteEncryptedContext(created.authority, context.id)
  assert(!created.records.has(tag.id) && !created.records.has(card.id) && !created.records.has(context.id), "taxonomy delete operations tombstone resolved records")
  await saveEncryptedBudget(created.authority, "2026-08", { effective_month: "2026-08", monthly_income_cents: 500000 })
  const budget = [...created.records.values()].find((record) => record.family === "budget_version")
  await saveEncryptedBudget(created.authority, "2026-08", { ...budget.data, monthly_income_cents: 600000 })
  const savedBudget = [...created.records.values()].find((record) => record.family === "budget_version")
  assert([...created.records.values()].filter((record) => record.family === "budget_version").length === 1 && savedBudget.data.monthly_income_cents === 600000, "budget operation updates its existing month record")

  const transaction = await createEncryptedTransaction(deps(created.authority), { date: "2026-08-01", expense: "Coffee", amount: "5.25", category: "wants", is_split: false, tag_id: tag.id, card_id: card.id, context_id: context.id })
  assert(transaction.amount === "5.25" && transaction.tag.id === tag.id, "transaction operation maps encrypted data to UI data")
  const updated = await updateEncryptedTransaction(deps(created.authority), transaction, { date: "2026-08-02", expense: "Coffee shop", amount: "6.25", category: "wants", is_split: false, notes: "Morning", tag_id: tag.id, card_id: card.id, context_id: context.id })
  assert(updated.expense === "Coffee shop" && updated.notes === "Morning", "transaction update remains routed through the operation module")
  await deleteEncryptedTransaction(deps(created.authority), updated)
  assert(!created.records.has(updated.id), "historical transaction deletion remains routed through the transaction operation")

  const entry = await createEncryptedFundEntry(deps(created.authority), "fund_1", { entry_date: "2026-08-03", entry_type: "contribution", direction: "in", amount: "25.00", source_type: "manual", note: "Seed" })
  const funds = await getEncryptedFunds(deps(created.authority), { status: "active" })
  const entries = await getEncryptedFundEntries(deps(created.authority), "fund_1")
  assert(funds.items.length === 1 && entries.items[0]?.id === entry.id, "fund operations preserve fund and ledger lookups")
  for (const mode of ["create_transaction", "link_existing_transaction", "unknown"]) {
    const before = created.records.size
    await require("node:assert/strict").rejects(() => createEncryptedFundEntry(deps(created.authority), "fund_1", { entry_date: "2026-08-03", entry_type: "contribution", direction: "in", amount: "25.00", source_type: "manual", budget_tracking: mode }))
    assert(created.records.size === before, "unsupported tracking modes must not create a manual entry")
  }
  await require("node:assert/strict").rejects(() => createEncryptedFundEntry(deps(created.authority), "fund_1", { entry_type: "contribution", direction: "in", amount: "0", source_type: "manual" }))
  const linked = makeRecord("linked_1", "fund_ledger_entry", { fund_id: "fund_1", source_type: "transaction", source_transaction_id: "tx_1", amount_cents: 500, entry_date: "2026-08-01" })
  created.records.set("linked_1", linked)
  const linkedEntry = { id: "linked_1" }
  await require("node:assert/strict").rejects(() => updateEncryptedFundEntry(deps(created.authority), "fund_1", linkedEntry, { amount: "10.00" }))
  await require("node:assert/strict").rejects(() => deleteEncryptedFundEntry(deps(created.authority), "fund_1", linkedEntry))
  const linkedTransaction = await createEncryptedTransaction(deps(created.authority), { date: "2026-08-01", expense: "Transfer", amount: "5.00", category: "savings", is_split: false, tag_id: "tag_1" })
  linked.data.source_transaction_id = linkedTransaction.id
  created.records.get(linkedTransaction.id).data.pending_transaction_id = "original_pending"
  created.records.get(linkedTransaction.id).data.import_fingerprint = "original_fingerprint"
  const linkedUpdated = await updateEncryptedTransaction(deps(created.authority), linkedTransaction, { amount: "10.00", date: "2026-08-02", notes: "Changed" })
  assert(created.records.get(linkedTransaction.id).data.amount_cents === 1000 && linked.data.amount_cents === 500 && created.records.get("linked_1").data.amount_cents === 1000 && created.records.get("linked_1").data.entry_date === "2026-08-02", "linked transaction edits update the fund ledger atomically")
  assert(created.records.get("linked_1").data.note === "Changed" && created.records.get(linkedTransaction.id).data.pending_transaction_id === "original_pending" && created.records.get(linkedTransaction.id).data.import_fingerprint === "original_fingerprint", "linked notes follow transaction notes and unrelated transaction fields survive")
  created.records.get("linked_1").data.note = "Custom"
  const editedAgain = await updateEncryptedTransaction(deps(created.authority), linkedUpdated, { notes: "New transaction note" })
  assert(created.records.get("linked_1").data.note === "Custom", "custom fund notes are preserved")
  await require("node:assert/strict").rejects(() => updateEncryptedTransaction(deps(created.authority), editedAgain, { category: "needs" }))
  await deleteEncryptedTransaction(deps(created.authority), editedAgain)
  assert(created.records.get("linked_1").data.is_voided === true && !created.records.has(linkedTransaction.id), "deletion voids the linked entry")
  assert(!(await getEncryptedFundEntries(deps(created.authority), "fund_1")).items.some((item) => item.id === "linked_1"), "voided entries are excluded from the visible ledger")

  const request = { entry_date: "2026-08-03", entry_type: "contribution", direction: "in", amount: "200.00", source_type: "manual", budget_tracking: "create_transaction", transaction: { expense: "Reserve", tag_id: "tag_1", card_id: null, notes: "Savings" } }
  const prepared = await prepareSavingsContribution(deps(created.authority), "fund_1", request)
  assert(prepared.batch.diff.creates.length === 2 && prepared.batch.diff.updates.some((record) => record.id === "fund_1"), "savings contribution prepares both records and revision-checks the fund")
  assert(!created.records.has(prepared.transactionId) && !created.records.has(prepared.entryId), "preparation alone does not save either record")
  const submitBatch = created.authority.submitPreparedSourceDiff
  created.authority.submitPreparedSourceDiff = async () => { throw new Error("network failure") }
  await require("node:assert/strict").rejects(() => submitSavingsContribution(deps(created.authority), prepared))
  assert(!created.records.has(prepared.transactionId) && !created.records.has(prepared.entryId), "failed batch has no partial effects")
  created.authority.submitPreparedSourceDiff = submitBatch
  await submitSavingsContribution(deps(created.authority), prepared)
  assert(created.records.get(prepared.transactionId).data.category === "savings" && created.records.get(prepared.entryId).data.source_transaction_id === prepared.transactionId, "confirmed batch creates one Savings transaction and linked ledger entry")
  for (const invalid of [{ ...request, amount: "0" }, { ...request, transaction: { ...request.transaction, tag_id: "missing" } }]) await require("node:assert/strict").rejects(() => prepareSavingsContribution(deps(created.authority), "fund_1", invalid))
  created.records.get("tag_1").data.is_deleted = true
  await require("node:assert/strict").rejects(() => prepareSavingsContribution(deps(created.authority), "fund_1", request))
  created.records.get("tag_1").data.is_deleted = false
  created.records.get("fund_1").data.status = "archived"
  await require("node:assert/strict").rejects(() => prepareSavingsContribution(deps(created.authority), "fund_1", request))
  created.records.get("fund_1").data.status = "active"
  // Using money as spending: one Needs transaction and one linked withdrawal, together.
  const spendingRequest = { entry_date: "2026-08-05", amount: "40.00", expense: "Vet bill", category: "needs", tag_id: "tag_1", notes: "Paid from Emergency" }
  for (const invalid of [{ ...spendingRequest, category: "savings" }, { ...spendingRequest, expense: " " }, { ...spendingRequest, tag_id: "missing" }, { ...spendingRequest, amount: "0" }]) await require("node:assert/strict").rejects(() => prepareFundSpending(deps(created.authority), "fund_1", invalid))
  const spending = await prepareFundSpending(deps(created.authority), "fund_1", spendingRequest)
  assert(!created.records.has(spending.transactionId), "preparing spending saves nothing")
  await submitSavingsContribution(deps(created.authority), spending)
  const spendingTransaction = created.records.get(spending.transactionId).data
  const spendingEntry = created.records.get(spending.entryId).data
  assert(spendingTransaction.category === "needs" && spendingTransaction.amount_cents === 4000 && spendingTransaction.expense === "Vet bill", "spending from a fund is a real Needs transaction")
  assert(spendingEntry.direction === "out" && spendingEntry.entry_type === "withdrawal" && spendingEntry.amount_cents === 4000 && spendingEntry.source_transaction_id === spending.transactionId, "and a linked withdrawal from the fund")
  const spendingUi = (await require("../lib/privacy/encrypted-authority/authority-adapters.ts").uiTransaction(created.authority, created.records.get(spending.transactionId)))
  await require("node:assert/strict").rejects(() => updateEncryptedTransaction(deps(created.authority), spendingUi, { amount: "35.00", category: "wants" }), /FUND_CHANGE_REQUIRED/)
  await updateEncryptedTransaction(deps(created.authority), spendingUi, { amount: "35.00", category: "wants", fund_change: "fund" })
  assert(created.records.get(spending.entryId).data.amount_cents === 3500, "money that went back to the fund lowers the withdrawal with the purchase")
  await require("node:assert/strict").rejects(() => updateEncryptedTransaction(deps(created.authority), { ...spendingUi, amount: "35.00", category: "wants" }, { category: "savings" }), /Needs or Wants/)
  // Logging Savings straight into a fund, then moving it, then taking it out.
  created.records.set("fund_2", makeRecord("fund_2", "fund", { name: "Trip", status: "active" }))
  await require("node:assert/strict").rejects(() => createEncryptedTransaction(deps(created.authority), { date: "2026-08-06", expense: "Lunch", amount: "12.00", category: "wants", tag_id: "tag_1", fund_id: "fund_1" }), /Only Savings/)
  await require("node:assert/strict").rejects(() => createEncryptedTransaction(deps(created.authority), { date: "2026-08-06", expense: "Transfer", amount: "12.00", category: "savings", tag_id: "tag_1", fund_id: "missing" }), /active fund/)
  const intoFund = await createEncryptedTransaction(deps(created.authority), { date: "2026-08-06", expense: "Paycheck savings", amount: "80.00", category: "savings", tag_id: "tag_1", fund_id: "fund_1" })
  const entriesFor = (fundId) => [...created.records.values()].filter((record) => record.family === "fund_ledger_entry" && record.data.fund_id === fundId && record.data.source_transaction_id === intoFund.id)
  assert(entriesFor("fund_1").length === 1 && entriesFor("fund_1")[0].data.amount_cents === 8000 && entriesFor("fund_1")[0].data.direction === "in", "a Savings transaction logged with a fund adds the money to it")
  assert(transactionFundLink(deps(created.authority), intoFund.id)?.fundId === "fund_1", "the link can be read back for editing")
  const kept = await updateEncryptedTransaction(deps(created.authority), intoFund, { amount: "90.00", fund_id: "fund_1" })
  assert(entriesFor("fund_1")[0].data.amount_cents === 9000, "keeping the fund updates its entry")
  const moved = await updateEncryptedTransaction(deps(created.authority), kept, { fund_id: "fund_2" })
  assert(entriesFor("fund_1").length === 0 && entriesFor("fund_2").length === 1 && entriesFor("fund_2")[0].data.amount_cents === 9000, "choosing another fund moves the money")
  await require("node:assert/strict").rejects(() => updateEncryptedTransaction(deps(created.authority), moved, { category: "needs", fund_id: "fund_2" }), /Only Savings/)
  const removed = await updateEncryptedTransaction(deps(created.authority), moved, { category: "needs", fund_id: null })
  assert(entriesFor("fund_2").length === 0 && removed.category === "needs" && transactionFundLink(deps(created.authority), intoFund.id) === null, "No fund takes the money out, and the transaction can then leave Savings")
  const spendingAgain = (await require("../lib/privacy/encrypted-authority/authority-adapters.ts").uiTransaction(created.authority, created.records.get(spending.transactionId)))
  await updateEncryptedTransaction(deps(created.authority), spendingAgain, { amount: "30.00", fund_id: null, fund_change: "fund" })
  assert(created.records.get(spending.entryId)?.data.amount_cents === 3000 && transactionFundLink(deps(created.authority), spending.transactionId)?.direction === "out", "fund_id never detaches spending paid from a fund")
  // Paid back to you: the fund still paid what it paid; your share is the new amount.
  const paidBack = (await require("../lib/privacy/encrypted-authority/authority-adapters.ts").uiTransaction(created.authority, created.records.get(spending.transactionId)))
  await updateEncryptedTransaction(deps(created.authority), paidBack, { amount: "15.00", fund_change: "elsewhere" })
  assert(created.records.get(spending.entryId).data.amount_cents === 3000, "\"I kept it\" leaves the withdrawal as it was")
  const paidBackUi = (await require("../lib/privacy/encrypted-authority/authority-adapters.ts").uiTransaction(created.authority, created.records.get(spending.transactionId)))
  assert(paidBackUi.fund_paid?.amount === "30.00" && paidBackUi.fund_paid?.paid_back === "15.00", "the purchase shows what the fund paid and what came back")
  // A raise paid elsewhere leaves the withdrawal; the extra reaches the budget.
  await updateEncryptedTransaction(deps(created.authority), paidBackUi, { amount: "45.00", fund_change: "elsewhere" })
  const partly = created.authority.getState().transactions.find((item) => item.id === spending.transactionId)
  assert(created.records.get(spending.entryId).data.amount_cents === 3000 && partly.fundPaidCents === 3000 && partly.amountCents === 4500, "a raise paid elsewhere keeps the withdrawal")
  // Other edits ask nothing.
  const partlyUi = (await require("../lib/privacy/encrypted-authority/authority-adapters.ts").uiTransaction(created.authority, created.records.get(spending.transactionId)))
  await updateEncryptedTransaction(deps(created.authority), partlyUi, { expense: "Vet visit", date: "2026-08-07" })
  assert(created.records.get(spending.entryId).data.entry_date === "2026-08-07", "a date change moves the withdrawal's date")
  // Lowering to nothing through the fund voids the withdrawal.
  const vetUi = (await require("../lib/privacy/encrypted-authority/authority-adapters.ts").uiTransaction(created.authority, created.records.get(spending.transactionId)))
  await updateEncryptedTransaction(deps(created.authority), vetUi, { amount: "10.00", fund_change: "fund" })
  assert(created.records.get(spending.entryId).data.amount_cents === 0 || created.records.get(spending.entryId).data.is_voided === true, "the fund can't pay less than nothing")
  const existingSavings = await createEncryptedTransaction(deps(created.authority), { date: "2026-08-04", expense: "Existing savings", amount: "42.00", category: "savings", is_split: false, tag_id: "tag_1", notes: "Transaction note" })
  const linkRequest = { entry_date: "2026-09-01", entry_type: "contribution", direction: "in", amount: "42.00", source_type: "manual", budget_tracking: "link_existing_transaction", transaction_id: existingSavings.id, note: "Custom note" }
  await require("node:assert/strict").rejects(() => prepareLinkedSavingsContribution(deps(created.authority), "missing", linkRequest))
  await require("node:assert/strict").rejects(() => prepareLinkedSavingsContribution(deps(created.authority), "fund_1", { ...linkRequest, amount: "43.00" }))
  const originalRecordCount = created.records.size
  const linkedPlan = await prepareLinkedSavingsContribution(deps(created.authority), "fund_1", linkRequest)
  assert(linkedPlan.batch.diff.creates.length === 1 && linkedPlan.batch.diff.creates[0].family === "fund_ledger_entry" && linkedPlan.batch.diff.updates.some((item) => item.id === existingSavings.id), "link prepares one ledger record and revision-checks the existing transaction")
  await submitSavingsContribution(deps(created.authority), linkedPlan)
  assert(created.records.size === originalRecordCount + 1 && created.records.get(linkedPlan.entryId).data.entry_date === "2026-08-04", "link adds only a ledger entry and uses transaction date")
  await require("node:assert/strict").rejects(() => prepareLinkedSavingsContribution(deps(created.authority), "fund_1", linkRequest))
  const editedLinked = await updateEncryptedTransaction(deps(created.authority), existingSavings, { amount: "50.00", date: "2026-08-05", notes: "Updated" })
  assert(created.records.get(linkedPlan.entryId).data.amount_cents === 5000 && created.records.get(linkedPlan.entryId).data.entry_date === "2026-08-05" && created.records.get(linkedPlan.entryId).data.note === "Custom note", "linked edits update the ledger and retain a custom note")
  await deleteEncryptedTransaction(deps(created.authority), editedLinked)
  assert(created.records.get(linkedPlan.entryId).data.is_voided === true, "deleting linked transaction voids its contribution")
  const competing = makeAuthority([
    makeRecord("fund_a", "fund", { name: "A", status: "active" }),
    makeRecord("fund_b", "fund", { name: "B", status: "active" }),
    makeRecord("tx_shared", "transaction", { date: "2026-08-04", expense: "Shared", amountCents: 4200, amount_cents: 4200, category: "savings", isDeleted: false, source: "manual", notes: null }),
  ])
  competing.authority.prepareSourceDiff = async (diff) => ({ diff, revisions: new Map(diff.updates.map((item) => [item.id, competing.records.get(item.id).envelope.record_revision])) })
  competing.authority.submitPreparedSourceDiff = async (batch) => {
    for (const [id, expected] of batch.revisions) if (competing.records.get(id)?.envelope.record_revision !== expected) throw new Error("REVISION_CONFLICT")
    await competing.authority.commitSourceDiff(batch.diff)
    for (const [id] of batch.revisions) competing.records.get(id).envelope.record_revision++
  }
  const competingRequest = { ...linkRequest, transaction_id: "tx_shared" }
  competing.records.get("fund_a").data.status = "archived"
  await require("node:assert/strict").rejects(() => prepareLinkedSavingsContribution(deps(competing.authority), "fund_a", competingRequest), /active fund/)
  competing.records.get("fund_a").data.status = "active"
  competing.records.set("pending_2", makeRecord("pending_2", "pending_transaction", { amount_cents: 4200, category: "savings" }))
  await require("node:assert/strict").rejects(() => prepareLinkedSavingsContribution(deps(competing.authority), "fund_a", { ...competingRequest, transaction_id: "pending_2" }))
  competing.records.set("needs_1", makeRecord("needs_1", "transaction", { date: "2026-08-04", expense: "Needs", amountCents: 4200, category: "needs", isDeleted: false, source: "manual" }))
  await require("node:assert/strict").rejects(() => prepareLinkedSavingsContribution(deps(competing.authority), "fund_a", { ...competingRequest, transaction_id: "needs_1" }))
  const first = await prepareLinkedSavingsContribution(deps(competing.authority), "fund_a", competingRequest)
  const second = await prepareLinkedSavingsContribution(deps(competing.authority), "fund_b", competingRequest)
  await submitSavingsContribution(deps(competing.authority), first)
  await require("node:assert/strict").rejects(() => submitSavingsContribution(deps(competing.authority), second), /REVISION_CONFLICT/)
  assert(!competing.records.has(second.entryId) && competing.records.has(first.entryId), "competing links conflict atomically on the shared transaction revision")
  await require("node:assert/strict").rejects(() => prepareLinkedSavingsContribution(deps(competing.authority), "fund_b", competingRequest), /already linked/)
  competing.records.set("extra_link", makeRecord("extra_link", "fund_ledger_entry", { source_transaction_id: "tx_shared", fund_id: "fund_b", is_voided: false }))
  await require("node:assert/strict").rejects(() => prepareLinkedSavingsContribution(deps(competing.authority), "fund_b", competingRequest), /conflicting Fund links/)
  const eligible = makeAuthority(Array.from({ length: 105 }, (_, index) => makeRecord(`savings_${index}`, "transaction", { date: "2026-01-01", expense: `Savings ${index}`, amountCents: 100, category: "savings", isDeleted: false, isSplit: false, source: "manual", tagId: null, contextId: null, cardId: null, createdSequence: index })))
  eligible.records.set("pending_1", makeRecord("pending_1", "pending_transaction", { amount_cents: 100 }))
  eligible.records.set("future_1", makeRecord("future_1", "transaction", { date: "2999-01-01", expense: "Future recurring", amountCents: 100, category: "savings", isDeleted: false, source: "recurring" }))
  eligible.records.set("used_1", makeRecord("used_1", "fund_ledger_entry", { source_transaction_id: "savings_0", is_voided: false }))
  const choices = await eligibleSavingsTransactions(deps(eligible.authority))
  assert(choices.length === 104 && !choices.some((item) => ["savings_0", "pending_1", "future_1"].includes(item.id)), "picker reads all pages and excludes linked, pending and projected transactions")

  const { resolveImportCategory } = require("../app/settings/data/_lib/import-export.ts")
  const selections = { Housing: "needs", Rent: "needs", Dining: "wants", Reserve: "savings" }
  const mappedRows = Object.entries(selections).map(([source], index) => ({ row: index + 2, date: "2026-08-04", expense: source, amount: String(index + 1), externalCategory: resolveImportCategory("value_map", source, selections, "needs"), tag: "Shared" }))
  const mapAuthority = makeAuthority()
  const mapPreview = planEncryptedCsvImport(mapAuthority.authority, mappedRows, { year: 2026, tagValueMap: { Shared: { mode: "new", name: "Independent tag" } } })
  assert(mapPreview.accepted.map((item) => item.category).join(",") === "needs,needs,wants,savings", "category mappings drive planned transactions")
  assert(mapPreview.accepted.reduce((sum, item) => sum + item.amountCents, 0) === 1000 && mapPreview.newTags[0] === "Independent tag", "mapped totals and tag mapping remain independent")
  assert(resolveImportCategory("value_map", "Unknown", selections, "needs") === undefined && resolveImportCategory("value_map", "bad", { bad: "invalid" }, "needs") === undefined, "missing and invalid mappings never fall back")
  assert(resolveImportCategory("default", "Dining", selections, "savings") === "savings" && resolveImportCategory("exact_column", "Wants", selections, "needs") === "Wants", "default and exact category modes stay distinct")
  const badCategory = planEncryptedCsvImport(mapAuthority.authority, [{ ...mappedRows[0], externalCategory: undefined }], { year: 2026, tagValueMap: {} })
  assert(badCategory.accepted.length === 0 && badCategory.errors[0].field === "category", "unresolved category produces validation error")
  const mappedCommit = await commitEncryptedCsvImport(mapAuthority.authority, mapPreview, "mapped.csv")
  const importedMapped = [...mapAuthority.records.values()].filter((item) => item.family === "transaction")
  assert(importedMapped.map((item) => item.data.category).join(",") === "needs,needs,wants,savings" && importedMapped.every((item) => item.data.import_run_id === mappedCommit.batchId), "committed categories and lineage match preview")
  const duplicatePlan = require("../lib/domain/financial/csv.ts").planCsvImport(mappedRows, mapPreview.accepted, { year: 2026, userId: "authority-user", batchId: "another", tagValueMap: { Shared: { mode: "new", name: "Independent tag" } } })
  assert(duplicatePlan.duplicates.length === 4, "mapped imports retain duplicate fingerprints")
  await rollbackEncryptedCsvImport(mapAuthority.authority, mappedCommit.batchId)
  assert(![...mapAuthority.records.values()].some((item) => item.family === "transaction") && mapAuthority.records.get(mappedCommit.batchId).data.status === "rolled_back", "mapped transactions retain rollback lineage")
  const mappedRun = mapAuthority.records.get(mappedCommit.batchId).data
  assert(/^\d{4}-\d{2}-\d{2}T/.test(mappedRun.created_at) && /^\d{4}-\d{2}-\d{2}T/.test(mappedRun.rolled_back_at) && mappedRun.rolled_back_rows === 4 && mappedRun.skipped_rows === 0, "an import run keeps when it was saved and undone, and how many it removed")
  mapAuthority.records.set("older_run", makeRecord("older_run", "import_run", { id: "older_run", source_filename: "older.csv", status: "completed" }))
  mapAuthority.records.set("newest_run", makeRecord("newest_run", "import_run", { id: "newest_run", source_filename: "newest.csv", status: "completed", created_at: "2999-01-01T00:00:00.000Z" }))
  assert(getEncryptedDataRuns(mapAuthority.authority, 10).map((item) => item.source_filename).join(",") === "newest.csv,mapped.csv,older.csv", "past imports list newest first; runs without a date keep their saved order after dated ones")

  const importPlan = planEncryptedCsvImport(created.authority, [{ row: 2, date: "2026-08-04", expense: "Groceries", amount: "42.50", externalCategory: "needs", tag: "Imported tag", card: "Imported card", context: "Imported context" }], { year: 2026, tagValueMap: {} })
  const validRecordId = (id) => /^rec_[A-Za-z0-9_-]{8,90}$/.test(id)
  assert(validRecordId(importPlan.batchId) && importPlan.accepted.every((item) => validRecordId(item.id)) && importPlan.taxonomyCreates.every((item) => validRecordId(item.id)), "CSV import plans use backend-compatible encrypted record IDs")
  assert(importPlan.taxonomyCreates.some((item) => item.id === importPlan.accepted[0].tagId) && importPlan.taxonomyCreates.some((item) => item.id === importPlan.accepted[0].cardId) && importPlan.taxonomyCreates.some((item) => item.id === importPlan.accepted[0].contextId), "CSV import keeps taxonomy relationships attached to generated IDs")
  const committedImport = await commitEncryptedCsvImport(created.authority, importPlan, "august.csv")
  assert(created.records.has(committedImport.batchId), "import operation creates an import run alongside its transactions")
  assert(getEncryptedDataRuns(created.authority, 10)[0]?.source_filename === "august.csv", "import operation projects encrypted run activity")
  // A purchase from the import paid from a fund: rolling the import back gives the fund its money back.
  const importedPurchase = importPlan.accepted[0].id
  await require("../lib/privacy/encrypted-authority/fund-operations.ts").setEncryptedFundPayments(deps(created.authority), "fund_1", { candidates: [importedPurchase], payments: [{ transaction_id: importedPurchase, amount: "42.50" }] })
  const importedWithdrawal = [...created.records.values()].find((record) => record.family === "fund_ledger_entry" && record.data.source_transaction_id === importedPurchase && record.data.is_voided !== true)
  assert(importedWithdrawal, "the imported purchase is paid from the fund")
  await rollbackEncryptedCsvImport(created.authority, committedImport.batchId)
  assert(created.records.get(importedWithdrawal.envelope.record_id).data.is_voided === true && created.records.get(importedWithdrawal.envelope.record_id).data.void_reason === "import_rolled_back", "rolling back an import voids the fund entries linked to its purchases")
  assert(created.records.get(committedImport.batchId)?.data.status === "rolled_back" && ![...created.records.values()].some((record) => record.family === "transaction" && record.data.import_run_id === committedImport.batchId), "import rollback operation tombstones imported transactions and marks the run")
  const rolledBackRun = getEncryptedDataRuns(created.authority, 10).find((item) => item.id === committedImport.batchId)
  assert(rolledBackRun?.is_rolled_back && !rolledBackRun.rollback_available && !rolledBackRun.rollback_unavailable_reason && !rolledBackRun.lineage_repair_status, "confirmed rollback has no false repair warning")
  created.records.set("inconsistent_imported", makeRecord("inconsistent_imported", "transaction", { import_run_id: committedImport.batchId }))
  const inconsistentRun = getEncryptedDataRuns(created.authority, 10).find((item) => item.id === committedImport.batchId)
  assert(!inconsistentRun.is_rolled_back && !inconsistentRun.rollback_available && inconsistentRun.error_summary.includes("conflicts"), "remaining transactions prevent false rollback confirmation")
  created.records.delete("inconsistent_imported")

  const { EncryptedFinancialAuthority } = require("../lib/privacy/encrypted-authority/authority.ts")
  const guarded = new EncryptedFinancialAuthority({ request: async () => { throw new Error("unexpected network request") } }, null, "vault")
  const pendingRecord = { envelope: { record_id: "rec_pending", record_revision: 1 }, family: "pending_transaction", schemaVersion: "pending_transaction_v1", sourceId: "rec_pending", data: {} }
  guarded.store.replace(pendingRecord)
  for (const operation of [
    () => guarded.create("pending_transaction", "pending_transaction_v1", "rec_new", {}),
    () => guarded.update("rec_pending", {}),
    () => guarded.remove("rec_pending"),
    () => guarded.commitSourceDiff({ creates: [], updates: [], tombstones: [{ id: "rec_pending", family: "transaction", data: {} }] }),
  ]) {
    let blocked = false
    try { await operation() } catch (error) { blocked = error.message === "PENDING_TRANSACTION_WRITES_DISABLED" }
    assert(blocked, "pending writes are blocked before network access")
  }

  // Pay from a fund: one write that links picked purchases and unlinks unpicked ones.
  {
    const { setEncryptedFundPayments } = require("../lib/privacy/encrypted-authority/fund-operations.ts")
    const { uiTransaction } = require("../lib/privacy/encrypted-authority/authority-adapters.ts")
    const purchase = (id, cents, extra = {}) => makeRecord(id, "transaction", { date: "2026-10-0" + id.slice(-1), expense: "Trip " + id, amountCents: cents, amount_cents: cents, category: "wants", isDeleted: false, source: "manual", notes: null, ...extra })
    const pay = makeAuthority([
      makeRecord("fund_e", "fund", { name: "Emergency", status: "active" }),
      makeRecord("fund_o", "fund", { name: "Other", status: "active" }),
      makeRecord("fund_x", "fund", { name: "Old", status: "archived" }),
      purchase("tx_1", 10000), purchase("tx_2", 5000), purchase("tx_3", 2000), purchase("tx_4", 3000, { category: "savings" }),
    ])
    let commits = 0
    const commit = pay.authority.commitSourceDiff
    pay.authority.commitSourceDiff = async (diff) => { commits += 1; return commit(diff) }
    const outFor = (txId) => [...pay.records.values()].filter((record) => record.family === "fund_ledger_entry" && record.data.source_transaction_id === txId && record.data.is_voided !== true)
    const first = await setEncryptedFundPayments(deps(pay.authority), "fund_e", { candidates: ["tx_1", "tx_2", "tx_3"], payments: [{ transaction_id: "tx_1", amount: "100.00" }, { transaction_id: "tx_2", amount: "30.00" }] })
    assert(commits === 1 && first.paid === 2 && first.totalCents === 13000, "paying from a fund is one write")
    assert(outFor("tx_1")[0].data.amount_cents === 10000 && outFor("tx_1")[0].data.direction === "out" && outFor("tx_1")[0].data.fund_id === "fund_e" && outFor("tx_2")[0].data.amount_cents === 3000 && outFor("tx_3").length === 0, "each picked purchase gets a withdrawal for its amount")
    const partial = pay.authority.getState().transactions.find((item) => item.id === "tx_2")
    assert(partial.fundPaidCents === 3000 && partial.fundPaidFundId === "fund_e", "a partly paid purchase knows what the fund paid")
    const firstEntry = outFor("tx_1")[0].envelope.record_id
    await setEncryptedFundPayments(deps(pay.authority), "fund_e", { candidates: ["tx_1", "tx_2", "tx_3"], payments: [{ transaction_id: "tx_1", amount: "100.00" }, { transaction_id: "tx_3", amount: "20.00" }] })
    assert(commits === 2 && outFor("tx_1")[0].envelope.record_id === firstEntry && outFor("tx_2").length === 0 && outFor("tx_3")[0].data.amount_cents === 2000, "Change keeps kept picks, voids unpicked ones and adds new ones")
    assert(pay.records.get([...pay.records.values()].find((record) => record.data.source_transaction_id === "tx_2").envelope.record_id).data.void_reason === "unpicked", "an unpicked withdrawal is voided, not deleted")
    await setEncryptedFundPayments(deps(pay.authority), "fund_e", { candidates: ["tx_1", "tx_2", "tx_3"], payments: [{ transaction_id: "tx_1", amount: "100.00" }, { transaction_id: "tx_3", amount: "20.00" }] })
    assert(commits === 2, "nothing changed means no write")
    await require("node:assert/strict").rejects(() => setEncryptedFundPayments(deps(pay.authority), "fund_o", { candidates: ["tx_1"], payments: [{ transaction_id: "tx_1", amount: "10.00" }] }), /another fund/)
    await require("node:assert/strict").rejects(() => setEncryptedFundPayments(deps(pay.authority), "fund_e", { candidates: ["tx_4"], payments: [{ transaction_id: "tx_4", amount: "30.00" }] }), /Savings/)
    await require("node:assert/strict").rejects(() => setEncryptedFundPayments(deps(pay.authority), "fund_e", { candidates: ["tx_2"], payments: [{ transaction_id: "tx_2", amount: "0" }] }), /above zero/)
    await require("node:assert/strict").rejects(() => setEncryptedFundPayments(deps(pay.authority), "fund_x", { candidates: ["tx_2"], payments: [{ transaction_id: "tx_2", amount: "5.00" }] }), /active fund/)
    assert(commits === 2, "refused payments write nothing")
    // Unpicking from another fund's sheet leaves this fund's withdrawal alone.
    await setEncryptedFundPayments(deps(pay.authority), "fund_o", { candidates: ["tx_1"], payments: [] })
    assert(outFor("tx_1").length === 1, "a fund only unlinks its own withdrawals")
    // Delete: "the money is gone" keeps a fund-only entry; "returned" voids it.
    const goneEntry = outFor("tx_1")[0].envelope.record_id
    await deleteEncryptedTransaction(deps(pay.authority), await uiTransaction(pay.authority, pay.records.get("tx_1")), "gone")
    const gone = pay.records.get(goneEntry).data
    assert(gone.is_voided !== true && gone.source_type === "manual" && gone.source_transaction_id === null && gone.amount_cents === 10000 && gone.note === "Trip tx_1", "\"No, the money is gone\" keeps the withdrawal without the purchase")
    const returnedEntry = outFor("tx_3")[0].envelope.record_id
    await deleteEncryptedTransaction(deps(pay.authority), await uiTransaction(pay.authority, pay.records.get("tx_3")), "returned")
    assert(pay.records.get(returnedEntry).data.is_voided === true, "\"Yes\" voids the withdrawal so the money is back in the fund")
  }

  // The trip's done: a spent goal fund, moving what's left, Not yet, and deleting a move.
  {
    const { setEncryptedFundPayments, moveEncryptedFundMoney, dismissEncryptedFundDone, getEncryptedFunds, getEncryptedFundEntries, deleteEncryptedFundEntry, updateEncryptedFundEntry, updateEncryptedFund } = require("../lib/privacy/encrypted-authority/fund-operations.ts")
    const entryRecord = (id, fundId, direction, cents, sourceType = "manual") => makeRecord(id, "fund_ledger_entry", { fund_id: fundId, entry_date: "2026-09-01", entry_type: direction === "in" ? "contribution" : "withdrawal", direction, amount_cents: cents, source_type: sourceType, source_transaction_id: null, source_closeout_id: null, note: null, is_voided: false, is_deleted: false })
    const done = makeAuthority([
      makeRecord("trip", "fund", { name: "Japan vacation", status: "active", goal_amount_cents: 40000, target_month: "2026-10" }),
      makeRecord("ef", "fund", { name: "Emergency Fund", status: "active" }),
      makeRecord("old", "fund", { name: "Old", status: "archived" }),
      makeRecord("ctx_japan", "taxonomy_context", { name: "Japan 2026" }),
      entryRecord("e_trip", "trip", "in", 40000, "starting_balance"),
      entryRecord("e_ef", "ef", "in", 100000, "starting_balance"),
      makeRecord("tx_hotel", "transaction", { date: "2026-10-03", expense: "Hotel", amountCents: 30000, amount_cents: 30000, category: "wants", contextId: "ctx_japan", isDeleted: false, source: "manual", notes: null }),
      makeRecord("tx_train", "transaction", { date: "2026-10-04", expense: "Train", amountCents: 8000, amount_cents: 8000, category: "wants", contextId: "ctx_japan", isDeleted: false, source: "manual", notes: null }),
    ])
    const fundsNow = async () => (await getEncryptedFunds(deps(done.authority), { status: "all" })).items
    let trip = (await fundsNow()).find((item) => item.id === "trip")
    assert(trip.is_spent === false && trip.saved_in_amount === "400.00", "saved to the goal but unused is not spent")
    await setEncryptedFundPayments(deps(done.authority), "trip", { candidates: ["tx_hotel", "tx_train"], payments: [{ transaction_id: "tx_hotel", amount: "300.00" }, { transaction_id: "tx_train", amount: "80.00" }] })
    trip = (await fundsNow()).find((item) => item.id === "trip")
    assert(trip.is_spent === true && trip.purchases_paid_amount === "380.00" && trip.purchases_paid_count === 2 && trip.purchases_context === "Japan 2026" && trip.current_balance === "20.00", "paying for the trip makes the fund spent, with what it paid and for what")

    // Not yet is kept on the fund, and an edit of the fund keeps it.
    await dismissEncryptedFundDone(deps(done.authority), "trip", "380.00:20.00")
    await updateEncryptedFund(deps(done.authority), "trip", { name: "Japan vacation", goal_amount: "400.00", target_month: "2026-10", notes: null })
    assert((await fundsNow()).find((item) => item.id === "trip").done_dismissed_key === "380.00:20.00", "Not yet is remembered on the fund")

    // Refusals write nothing.
    let commits = 0
    const commit = done.authority.commitSourceDiff
    done.authority.commitSourceDiff = async (diff) => { commits += 1; return commit(diff) }
    for (const [from, to, amount, message] of [["trip", "trip", "5.00", /another fund/], ["trip", "old", "5.00", /active fund/], ["old", "ef", "5.00", /active fund/], ["trip", "ef", "20.01", /has only \$20\.00/], ["trip", "ef", "0", /greater than zero/]]) {
      await require("node:assert/strict").rejects(() => moveEncryptedFundMoney(deps(done.authority), from, to, amount), message)
    }
    assert(commits === 0, "refused moves write nothing")

    const { transferId } = await moveEncryptedFundMoney(deps(done.authority), "trip", "ef", "20.00", "2026-10-20")
    assert(commits === 1, "a move is one write")
    const pair = [...done.records.values()].filter((record) => record.data.transfer_id === transferId)
    assert(pair.length === 2 && pair.every((record) => record.data.source_type === "transfer" && record.data.amount_cents === 2000 && record.data.entry_date === "2026-10-20"), "two entries share the move")
    const after = await fundsNow()
    assert(after.find((item) => item.id === "trip").current_balance === "0.00" && after.find((item) => item.id === "ef").current_balance === "1020.00", "the money moves between the funds")
    assert(after.find((item) => item.id === "trip").is_spent === true, "a fund still reads spent after moving what's left")
    const efEntries = (await getEncryptedFundEntries(deps(done.authority), "ef")).items
    const movedIn = efEntries.find((item) => item.source_type === "transfer")
    assert(movedIn.direction === "in" && movedIn.transfer_fund_name === "Japan vacation", "each side names the other fund")
    await require("node:assert/strict").rejects(() => updateEncryptedFundEntry(deps(done.authority), "ef", movedIn, { amount: "10.00" }), /only be deleted/)
    await deleteEncryptedFundEntry(deps(done.authority), "ef", movedIn)
    assert([...done.records.values()].filter((record) => record.data.transfer_id === transferId).length === 0, "deleting one side deletes both")
    const restored = await fundsNow()
    assert(restored.find((item) => item.id === "trip").current_balance === "20.00" && restored.find((item) => item.id === "ef").current_balance === "1000.00", "and both funds go back")
  }

  // Fund-paid recurring purchase, "this and future": the amount change asks where the money went too.
  {
    const { setEncryptedFundPayments } = require("../lib/privacy/encrypted-authority/fund-operations.ts")
    const { uiTransaction } = require("../lib/privacy/encrypted-authority/authority-adapters.ts")
    const { updateEncryptedRecurringTransactionScope } = require("../lib/privacy/encrypted-authority/transaction-operations.ts")
    const month = require("../lib/date-filters.ts").getCurrentMonthKey()
    const rec = makeAuthority([
      makeRecord("fund_r", "fund", { name: "Car", status: "active" }),
      makeRecord("tag_r", "taxonomy_tag", { name: "Parking" }),
      makeRecord("rule_r", "recurring_series", { series_id: "series_r", expense: "Parking", amount: "50.00", amount_cents: 5000, category: "needs", billing_type: "day_of_month", billing_day: 1, tag_id: "tag_r", starts_month: "2026-01-01", ends_month: null, is_active: true, is_deleted: false }),
      makeRecord("tx_r", "transaction", { date: `${month}-01`, expense: "Parking", amountCents: 5000, amount_cents: 5000, category: "needs", tag_id: "tag_r", card_id: null, recurring_expense_id: "rule_r", isDeleted: false, source: "recurring", notes: null }),
    ])
    await setEncryptedFundPayments(deps(rec.authority), "fund_r", { candidates: ["tx_r"], payments: [{ transaction_id: "tx_r", amount: "50.00" }] })
    const withdrawal = () => [...rec.records.values()].find((record) => record.family === "fund_ledger_entry" && record.data.source_transaction_id === "tx_r").data
    const ui = await uiTransaction(rec.authority, rec.records.get("tx_r"))
    await require("node:assert/strict").rejects(() => updateEncryptedRecurringTransactionScope(deps(rec.authority), ui, { amount: "60.00" }), /FUND_CHANGE_REQUIRED/)
    await updateEncryptedRecurringTransactionScope(deps(rec.authority), ui, { amount: "60.00", fund_change: "fund" })
    assert(withdrawal().amount_cents === 6000 && rec.records.get("tx_r").data.amount_cents === 6000, "this and future saves with the answer: the fund paid the extra")
    assert([...rec.records.values()].some((record) => record.family === "recurring_series" && record.sourceId !== "rule_r" && record.data.amount_cents === 6000), "and the next months' template changes too")
  }

  // Raising a purchase back up after a payback asks nothing: less came back, nothing new was paid.
  {
    const { setEncryptedFundPayments } = require("../lib/privacy/encrypted-authority/fund-operations.ts")
    const { uiTransaction } = require("../lib/privacy/encrypted-authority/authority-adapters.ts")
    const back = makeAuthority([
      makeRecord("fund_b", "fund", { name: "Trip", status: "active" }),
      makeRecord("tx_b", "transaction", { date: "2026-10-03", expense: "Hotel", amountCents: 8000, amount_cents: 8000, category: "wants", isDeleted: false, source: "manual", notes: null }),
    ])
    await setEncryptedFundPayments(deps(back.authority), "fund_b", { candidates: ["tx_b"], payments: [{ transaction_id: "tx_b", amount: "80.00" }] })
    const withdrawal = () => [...back.records.values()].find((record) => record.family === "fund_ledger_entry" && record.data.source_transaction_id === "tx_b").data
    await updateEncryptedTransaction(deps(back.authority), await uiTransaction(back.authority, back.records.get("tx_b")), { amount: "40.00", fund_change: "elsewhere" })
    await updateEncryptedTransaction(deps(back.authority), await uiTransaction(back.authority, back.records.get("tx_b")), { amount: "60.00" })
    assert(withdrawal().amount_cents === 8000, "raising up to what the fund paid needs no answer and keeps the withdrawal")
    await require("node:assert/strict").rejects(async () => updateEncryptedTransaction(deps(back.authority), await uiTransaction(back.authority, back.records.get("tx_b")), { amount: "90.00" }), /FUND_CHANGE_REQUIRED/)
    await updateEncryptedTransaction(deps(back.authority), await uiTransaction(back.authority, back.records.get("tx_b")), { amount: "90.00", fund_change: "fund" })
    assert(withdrawal().amount_cents === 9000, "past what the fund paid, only the extra $10 is asked about and taken from the fund")
  }

  // Split purchases: the amount is your share; paying back can go into the fund that paid. Each is one write.
  {
    const { setEncryptedFundPayments } = require("../lib/privacy/encrypted-authority/fund-operations.ts")
    const { uiTransaction } = require("../lib/privacy/encrypted-authority/authority-adapters.ts")
    const { markEncryptedSplitPaidBack, markEncryptedSplitsPaidBack } = require("../lib/privacy/encrypted-authority/transaction-operations.ts")
    const strict = require("node:assert/strict")
    const trip = makeAuthority([
      makeRecord("tag_t", "taxonomy_tag", { name: "Travel", icon_key: null, is_deleted: false }),
      makeRecord("fund_t", "fund", { name: "Emergency Fund", status: "active" }),
      makeRecord("tx_old", "transaction", { date: "2026-09-01", expense: "Dinner", amount_cents: 5000, category: "wants", is_split: true, tag_id: "tag_t", is_deleted: false, source: "manual", notes: "still not split" }),
    ])
    let writes = 0
    const commit = trip.authority.commitSourceDiff
    trip.authority.commitSourceDiff = async (diff) => { writes++; return commit(diff) }
    const ui = (id) => uiTransaction(trip.authority, trip.records.get(id))
    const withdrawal = (id) => [...trip.records.values()].find((record) => record.family === "fund_ledger_entry" && record.data.source_transaction_id === id)?.data
    const hotel = await createEncryptedTransaction(deps(trip.authority), { date: "2026-10-14", expense: "Hotel", amount: "456.20", category: "wants", tag_id: "tag_t", split: { total: "912.40", settle: "owed" } })
    strict.equal(hotel.amount, "456.20", "the amount is your share")
    strict.deepEqual(hotel.split, { status: "owed", total: "912.40", owed: "456.20", paid_back: "0.00", paid_back_on: null, settle: "owed" })
    strict.equal(hotel.is_split, true)
    strict.equal(trip.records.get(hotel.id).data.split_total_cents, 91240)
    await strict.rejects(() => createEncryptedTransaction(deps(trip.authority), { date: "2026-10-14", expense: "Hotel", amount: "999.00", category: "wants", tag_id: "tag_t", split: { total: "912.40", settle: "owed" } }), /Request validation failed/)

    // A fund pays the whole charge while half is owed.
    await setEncryptedFundPayments(deps(trip.authority), "fund_t", { candidates: [hotel.id], payments: [{ transaction_id: hotel.id, amount: "912.40" }] })
    strict.equal(withdrawal(hotel.id).amount_cents, 91240, "a fund can pay all of an owed split")
    const renamed = await updateEncryptedTransaction(deps(trip.authority), ui(hotel.id), { expense: "Hotel Gracery" })
    strict.equal(renamed.split.total, "912.40", "an edit without a split keeps it")
    strict.equal(withdrawal(hotel.id).amount_cents, 91240)

    // Partly paid back into the fund, then the rest kept.
    writes = 0
    await strict.rejects(() => markEncryptedSplitPaidBack(deps(trip.authority), ui(hotel.id), { amount: "200.00", date: "2026-10-20" }), /FUND_CHANGE_REQUIRED/)
    const partly = await markEncryptedSplitPaidBack(deps(trip.authority), ui(hotel.id), { amount: "200.00", date: "2026-10-20", fund_change: "fund" })
    strict.equal(writes, 1, "a payback is one write")
    strict.equal(partly.split.owed, "256.20")
    strict.equal(partly.split.paid_back_on, "2026-10-20")
    strict.equal(withdrawal(hotel.id).amount_cents, 71240, "back into the fund: the fund paid that much less")
    await strict.rejects(() => markEncryptedSplitPaidBack(deps(trip.authority), ui(hotel.id), { amount: "300.00", date: "2026-10-21", fund_change: "fund" }), /Request validation failed/)
    const done = await markEncryptedSplitPaidBack(deps(trip.authority), ui(hotel.id), { amount: "256.20", date: "2026-10-28", fund_change: "elsewhere" })
    strict.equal(done.split.status, "settled")
    strict.equal(done.split.paid_back, "456.20")
    strict.equal(withdrawal(hotel.id).amount_cents, 71240, "kept: the withdrawal stays as the bank shows")

    // Turning Split on for a fund-paid purchase asks nothing: the owed half hasn't come back yet.
    const ramen = await createEncryptedTransaction(deps(trip.authority), { date: "2026-10-15", expense: "Ramen", amount: "40.00", category: "wants", tag_id: "tag_t" })
    await setEncryptedFundPayments(deps(trip.authority), "fund_t", { candidates: [ramen.id], payments: [{ transaction_id: ramen.id, amount: "40.00" }] })
    const halved = await updateEncryptedTransaction(deps(trip.authority), ui(ramen.id), { amount: "20.00", split: { total: "40.00", settle: "owed" } })
    strict.equal(halved.split.owed, "20.00")
    strict.equal(withdrawal(ramen.id).amount_cents, 4000)
    const unsplit = await updateEncryptedTransaction(deps(trip.authority), ui(ramen.id), { amount: "40.00", is_split: false })
    strict.equal(unsplit.split, null, "Split off clears it")

    // Several at once: full amounts, one date, one write; the fund-paid one goes back into the fund.
    const taxi = await createEncryptedTransaction(deps(trip.authority), { date: "2026-10-16", expense: "Taxi", amount: "15.00", category: "wants", tag_id: "tag_t", split: { total: "30.00", settle: "owed" } })
    const sushi = await createEncryptedTransaction(deps(trip.authority), { date: "2026-10-17", expense: "Sushi", amount: "60.00", category: "wants", tag_id: "tag_t", split: { total: "120.00", settle: "owed" } })
    await setEncryptedFundPayments(deps(trip.authority), "fund_t", { candidates: [sushi.id], payments: [{ transaction_id: sushi.id, amount: "120.00" }] })
    writes = 0
    await markEncryptedSplitsPaidBack(deps(trip.authority), [ui(taxi.id), ui(sushi.id), ui(hotel.id)], "2026-10-30")
    strict.equal(writes, 1, "several paybacks are one write")
    strict.equal(ui(taxi.id).split.status, "settled")
    strict.equal(ui(sushi.id).split.paid_back_on, "2026-10-30")
    strict.equal(withdrawal(sushi.id).amount_cents, 6000)

    // An old-style split is left as it was.
    const old = await updateEncryptedTransaction(deps(trip.authority), ui("tx_old"), { expense: "Dinner out" })
    strict.equal(old.is_split, true)
    strict.equal(old.split.status, "legacy")
    strict.equal(trip.records.get("tx_old").data.split_total_cents, null)

    // Finish old splits: half is mine (note removed), already my share, one write; done ones are skipped.
    const { finishEncryptedOldSplits } = require("../lib/privacy/encrypted-authority/transaction-operations.ts")
    const { oldSplitsFromState } = require("../lib/domain/financial/view-models.ts")
    const cleanup = makeAuthority([
      makeRecord("tag_c", "taxonomy_tag", { name: "Travel", icon_key: null, is_deleted: false }),
      makeRecord("fund_c", "fund", { name: "Trip", status: "active" }),
      makeRecord("old_hotel", "transaction", { date: "2026-08-01", expense: "Hotel", amountCents: 91241, isSplit: true, amount_cents: 91241, category: "wants", is_split: true, tag_id: "tag_c", is_deleted: false, source: "manual", notes: "not paid back yet" }),
      makeRecord("old_dinner", "transaction", { date: "2026-08-02", expense: "Dinner", amountCents: 4000, isSplit: true, isDeleted: false, amount_cents: 4000, category: "wants", is_split: true, tag_id: "tag_c", is_deleted: false, source: "manual", notes: null }),
    ])
    await setEncryptedFundPayments(deps(cleanup.authority), "fund_c", { candidates: ["old_hotel"], payments: [{ transaction_id: "old_hotel", amount: "912.41" }] })
    let cleanupWrites = 0
    const cleanupCommit = cleanup.authority.commitSourceDiff
    cleanup.authority.commitSourceDiff = async (diff) => { cleanupWrites++; return cleanupCommit(diff) }
    const oldUi = (id) => uiTransaction(cleanup.authority, cleanup.records.get(id))
    strict.equal(oldUi("old_dinner").split.status, "legacy")
    const finished = await finishEncryptedOldSplits(deps(cleanup.authority), [{ transaction: oldUi("old_hotel"), choice: "half_owed", remove_note: true }, { transaction: oldUi("old_dinner"), choice: "mine" }])
    strict.equal(finished, 2)
    strict.equal(cleanupWrites, 1, "finishing old splits is one write")
    const hotelDone = oldUi("old_hotel")
    strict.equal(hotelDone.amount, "456.21", "half is yours, with the odd cent")
    strict.deepEqual([hotelDone.split.status, hotelDone.split.total, hotelDone.split.owed, hotelDone.notes], ["owed", "912.41", "456.20", null])
    const fundEntry = [...cleanup.records.values()].find((record) => record.family === "fund_ledger_entry" && record.data.source_transaction_id === "old_hotel")
    strict.equal(fundEntry.data.amount_cents, 91241, "what the fund paid stays")
    const dinnerDone = oldUi("old_dinner")
    strict.deepEqual([dinnerDone.amount, dinnerDone.split.status, dinnerDone.split.legacy_checked], ["40.00", "legacy", true], "already my share keeps the amount and leaves the list")
    strict.equal(oldSplitsFromState(cleanup.authority.getState()).length, 0)
    const renamedDinner = await updateEncryptedTransaction(deps(cleanup.authority), oldUi("old_dinner"), { expense: "Dinner out" })
    strict.equal(renamedDinner.split.legacy_checked, true, "an edit keeps it checked")
    strict.equal(await finishEncryptedOldSplits(deps(cleanup.authority), [{ transaction: oldUi("old_dinner"), choice: "half_owed" }]), 0, "a checked one is left alone")
  }

  console.log("Encrypted authority operation tests passed")
})().catch((error) => { console.error(error); process.exitCode = 1 })
