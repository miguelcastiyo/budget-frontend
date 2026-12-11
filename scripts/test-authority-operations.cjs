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

function makeAuthority(initialRecords = []) {
  const records = new Map(initialRecords.map((record) => [record.envelope.record_id, record]))
  const authority = {
    store: { get: (id) => records.get(id), values: () => [...records.values()] },
    getState: () => ({
      transactions: [...records.values()].filter((record) => record.family === "transaction").map((record) => ({ id: record.sourceId, ...record.data })),
      tags: [...records.values()].filter((record) => record.family === "taxonomy_tag").map((record) => ({ id: record.sourceId, name: record.data.name, iconKey: record.data.icon_key, isDeleted: record.data.is_deleted === true })),
      cards: [...records.values()].filter((record) => record.family === "taxonomy_card").map((record) => ({ id: record.sourceId, name: record.data.name, isFavorite: record.data.is_favorite === true, isDeleted: record.data.is_deleted === true })),
      contexts: [...records.values()].filter((record) => record.family === "taxonomy_context").map((record) => ({ id: record.sourceId, name: record.data.name, iconKey: record.data.icon_key, isDeleted: record.data.is_deleted === true })),
      funds: [...records.values()].filter((record) => record.family === "fund").map((record) => record.data),
      fundLedgerEntries: [...records.values()].filter((record) => record.family === "fund_ledger_entry").map((record) => record.data),
      importRuns: [...records.values()].filter((record) => record.family === "import_run").map((record) => record.data),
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
  await updateEncryptedTransaction(deps(created.authority), spendingUi, { amount: "35.00", category: "wants" })
  assert(created.records.get(spending.entryId).data.amount_cents === 3500, "editing the spending updates the withdrawal")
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
  await updateEncryptedTransaction(deps(created.authority), spendingAgain, { amount: "30.00", fund_id: null })
  assert(created.records.get(spending.entryId)?.data.amount_cents === 3000 && transactionFundLink(deps(created.authority), spending.transactionId)?.direction === "out", "fund_id never detaches spending paid from a fund")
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

  const importPlan = planEncryptedCsvImport(created.authority, [{ row: 2, date: "2026-08-04", expense: "Groceries", amount: "42.50", externalCategory: "needs", tag: "Imported tag", card: "Imported card", context: "Imported context" }], { year: 2026, tagValueMap: {} })
  const validRecordId = (id) => /^rec_[A-Za-z0-9_-]{8,90}$/.test(id)
  assert(validRecordId(importPlan.batchId) && importPlan.accepted.every((item) => validRecordId(item.id)) && importPlan.taxonomyCreates.every((item) => validRecordId(item.id)), "CSV import plans use backend-compatible encrypted record IDs")
  assert(importPlan.taxonomyCreates.some((item) => item.id === importPlan.accepted[0].tagId) && importPlan.taxonomyCreates.some((item) => item.id === importPlan.accepted[0].cardId) && importPlan.taxonomyCreates.some((item) => item.id === importPlan.accepted[0].contextId), "CSV import keeps taxonomy relationships attached to generated IDs")
  const committedImport = await commitEncryptedCsvImport(created.authority, importPlan, "august.csv")
  assert(created.records.has(committedImport.batchId), "import operation creates an import run alongside its transactions")
  assert(getEncryptedDataRuns(created.authority, 10)[0]?.source_filename === "august.csv", "import operation projects encrypted run activity")
  await rollbackEncryptedCsvImport(created.authority, committedImport.batchId)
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

  console.log("Encrypted authority operation tests passed")
})().catch((error) => { console.error(error); process.exitCode = 1 })
