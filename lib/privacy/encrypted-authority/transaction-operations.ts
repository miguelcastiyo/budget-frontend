import type { CreateTransactionRequest, Transaction, TransactionSuggestionsResponse, UpdateTransactionRequest } from "@/lib/domain/financial/app-types"
import { createTransaction, updateTransaction } from "@/lib/domain/financial/transactions"
import { parseMoneyCents } from "@/lib/domain/financial/money"
import { transactionFundDiff, transactionFundState, type SourceMutationDiff } from "@/lib/domain/financial/transaction-fund-diff"
import { createEncryptedRecordId } from "../encrypted-records/crypto"
import { transactionData, resolveTransactionRecord, requireEncryptedAuthority, uiTransaction, type EncryptedOperationDependencies } from "./authority-adapters"
import { updateEncryptedRecurringTransaction } from "./recurring-commands"
import { transactionSuggestionsFromState } from "@/lib/domain/financial/view-models"
import { amountChangeQuestion, withdrawalAfterChange, type FundChange, type FundDelete } from "@/lib/domain/financial/fund-paid"

function currentTransactionRecord(current: Transaction, deps: EncryptedOperationDependencies) {
  const authority = requireEncryptedAuthority(deps)
  const record = resolveTransactionRecord(authority, current)
  if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  return { authority, record }
}

function linkedFundEntry(authority: ReturnType<typeof requireEncryptedAuthority>, record: ReturnType<typeof currentTransactionRecord>["record"]) {
  const ids = [record.envelope.record_id, record.sourceId, String(record.data.id ?? "")].filter(Boolean)
  const linked = authority.store.values().filter((item) => item.family === "fund_ledger_entry" && (item.data.source_type === "transaction" || item.data.source_type == null) && item.data.is_voided !== true && item.data.is_deleted !== true && ids.includes(String(item.data.source_transaction_id ?? "")))
  if (linked.length > 1) throw new Error("This transaction has conflicting fund links. Synchronize and resolve the conflict before editing.")
  return linked[0]
}

function linkedEntryChange(authority: ReturnType<typeof requireEncryptedAuthority>, record: ReturnType<typeof currentTransactionRecord>["record"], nextData: Record<string, unknown>, fundChange?: FundChange) {
  const entry = linkedFundEntry(authority, record)
  if (!entry) return null
  const note = (entry.data.note ?? null) === (record.data.notes ?? null) ? nextData.notes ?? null : entry.data.note
  const previous = { id: entry.envelope.record_id, family: entry.family, data: entry.data }
  // Money added to a fund is a Savings transaction; money used from a fund is spending.
  if (entry.data.direction === "out") {
    if (nextData.category === "savings") throw new Error("Spending paid from a fund must stay in Needs or Wants.")
    // What the fund paid only changes when the person says the difference went through the fund.
    const oldCents = Number(record.data.amount_cents ?? 0)
    const newCents = Number(nextData.amount_cents ?? 0)
    let paid = Number(entry.data.amount_cents ?? 0)
    if (amountChangeQuestion(paid, oldCents, newCents)) {
      if (!fundChange) throw new Error("FUND_CHANGE_REQUIRED")
      paid = withdrawalAfterChange(paid, oldCents, newCents, fundChange)
    }
    if (paid <= 0) return { previous, next: { ...previous, data: { ...entry.data, is_voided: true, void_reason: "returned_to_fund" } } }
    return { previous, next: { ...previous, data: { ...entry.data, entry_date: nextData.date, amount_cents: paid, note } } }
  }
  if (nextData.category !== "savings") throw new Error("A transaction linked to a fund must remain in Savings.")
  return { previous, next: { ...previous, data: { ...entry.data, entry_date: nextData.date, amount_cents: nextData.amount_cents, note } } }
}

export function activeFundRecord(authority: ReturnType<typeof requireEncryptedAuthority>, fundId: string) {
  const fund = authority.store.values().find((item) => item.family === "fund" && String(item.data.id ?? item.sourceId) === fundId)
  if (!fund || (fund.data.status ?? "active") !== "active" || fund.data.is_deleted === true) throw new Error("Choose an active fund.")
  return fund
}

export function contributionEntry(fundId: string, transactionId: string, data: Record<string, unknown>, id = createEncryptedRecordId()) {
  return { id, family: "fund_ledger_entry", data: { id, fund_id: fundId, entry_date: data.date, entry_type: "contribution", direction: "in", amount_cents: data.amount_cents, source_type: "transaction", source_transaction_id: transactionId, source_closeout_id: null, note: data.notes ?? null, is_voided: false, is_deleted: false } }
}

/**
 * The fund side of an edit that names a fund (`fund_id`): keep, move or remove the money a
 * Savings transaction put in a fund. Spending paid from a fund is not moved this way.
 */
function fundLinkChange(authority: ReturnType<typeof requireEncryptedAuthority>, record: ReturnType<typeof currentTransactionRecord>["record"], nextData: Record<string, unknown>, fundId: string | null) {
  const entry = linkedFundEntry(authority, record)
  if (fundId && nextData.category !== "savings") throw new Error("Only Savings transactions can go to a fund.")
  if (entry && String(entry.data.fund_id ?? "") === fundId) return linkedEntryChange(authority, record, nextData)
  const previous = entry ? { id: entry.envelope.record_id, family: entry.family, data: entry.data } : undefined
  if (!fundId) return previous ? { previous, next: undefined } : null
  activeFundRecord(authority, fundId)
  return { previous, next: contributionEntry(fundId, record.envelope.record_id, nextData) }
}

function nextTransaction(current: Transaction, input: UpdateTransactionRequest, recordSourceId: string, data: Record<string, unknown>) {
  return updateTransaction({
    id: recordSourceId,
    userId: "authority-user",
    date: current.date,
    expense: current.expense,
    amountCents: parseMoneyCents(current.amount),
    category: current.category,
    isSplit: current.is_split,
    notes: current.notes,
    source: current.source,
    recurringExpenseId: current.recurring_expense_id,
    importFingerprint: data.import_fingerprint == null ? null : String(data.import_fingerprint),
    tagId: current.tag.id || null,
    contextId: current.context?.id ?? null,
    cardId: current.card?.id ?? null,
    isDeleted: false,
    createdSequence: Number(data.createdSequence ?? data.created_sequence ?? 0),
  }, {
    date: input.date,
    expense: input.expense,
    amount: input.amount,
    category: input.category,
    isSplit: input.is_split,
    notes: input.notes,
    tagId: input.tag_id,
    contextId: input.context_id,
    cardId: input.card_id,
  })
}

export async function createEncryptedTransaction(deps: EncryptedOperationDependencies, input: CreateTransactionRequest): Promise<Transaction> {
  const authority = requireEncryptedAuthority(deps)
  const id = createEncryptedRecordId()
  const record = createTransaction({
    id,
    userId: "authority-user",
    date: input.date,
    expense: input.expense,
    amount: input.amount,
    category: input.category,
    isSplit: input.is_split,
    notes: input.notes,
    tagId: input.tag_id ?? null,
    contextId: input.context_id ?? null,
    cardId: input.card_id ?? null,
  })
  const data = transactionData(record)
  if (input.fund_id) {
    if (record.category !== "savings") throw new Error("Only Savings transactions can go to a fund.")
    const fund = activeFundRecord(authority, input.fund_id)
    const diff = transactionFundDiff(null, transactionFundState({ id, family: "transaction", data }, contributionEntry(input.fund_id, id, data)))
    // The unchanged fund is the compare-and-swap boundary, as for other fund contributions.
    diff.updates.push({ id: fund.envelope.record_id, family: fund.family, data: fund.data })
    await authority.commitSourceDiff(diff)
  } else {
    await authority.commitSourceDiff(transactionFundDiff(null, transactionFundState({ id, family: "transaction", data })))
  }
  const saved = authority.store.get(id)
  if (!saved) throw new Error("ENCRYPTED_AUTHORITY_STATE_INVALID")
  return uiTransaction(authority, saved)
}

export async function updateEncryptedTransaction(deps: EncryptedOperationDependencies, current: Transaction, input: UpdateTransactionRequest): Promise<Transaction> {
  const { authority, record } = currentTransactionRecord(current, deps)
  const next = nextTransaction(current, input, record.sourceId, record.data)
  const recordId = record.envelope.record_id
  const nextData = { ...record.data, ...transactionData(next) }
  const spending = linkedFundEntry(authority, record)?.data.direction === "out"
  const linked = input.fund_id !== undefined && !spending ? fundLinkChange(authority, record, nextData, input.fund_id) : linkedEntryChange(authority, record, nextData, input.fund_change)
  await authority.commitSourceDiff(transactionFundDiff(transactionFundState({ id: recordId, family: "transaction", data: record.data }, linked?.previous), transactionFundState({ id: recordId, family: "transaction", data: nextData }, linked?.next)))
  const saved = authority.store.get(recordId)
  if (!saved) throw new Error("ENCRYPTED_AUTHORITY_STATE_INVALID")
  return uiTransaction(authority, saved)
}

export async function updateEncryptedRecurringTransactionScope(deps: EncryptedOperationDependencies, current: Transaction, input: UpdateTransactionRequest): Promise<Transaction> {
  const { authority, record } = currentTransactionRecord(current, deps)
  const next = nextTransaction(current, input, record.sourceId, record.data)
  const nextData = { ...record.data, ...transactionData(next) }
  const linked = linkedEntryChange(authority, record, nextData, input.fund_change)
  await updateEncryptedRecurringTransaction(authority, { id: record.envelope.record_id, family: "transaction", data: record.data }, nextData, linked)
  const saved = authority.store.get(record.envelope.record_id)
  if (!saved) throw new Error("ENCRYPTED_AUTHORITY_STATE_INVALID")
  return uiTransaction(authority, saved)
}

export function prepareTransactionDeletion(deps: EncryptedOperationDependencies, current: Transaction): SourceMutationDiff {
  const { authority, record } = currentTransactionRecord(current, deps)
  const recordId = record.envelope.record_id
  const ledgerRecord = linkedFundEntry(authority, record)
  const priorEntry = ledgerRecord ? { id: ledgerRecord.envelope.record_id, family: "fund_ledger_entry", data: ledgerRecord.data } : null
  return transactionFundDiff(
    transactionFundState({ id: recordId, family: "transaction", data: record.data }, priorEntry),
    transactionFundState({ id: recordId, family: "transaction", data: { ...record.data, is_deleted: true } }, null),
  )
}

/**
 * Deletes a transaction. A fund entry linked to it is voided, so the money is back in the fund ("returned",
 * the default). For spending a fund paid, "gone" keeps the withdrawal as a fund-only entry instead, so the
 * fund still matches the bank.
 */
export async function deleteEncryptedTransaction(deps: EncryptedOperationDependencies, current: Transaction, fundDelete: FundDelete = "returned"): Promise<void> {
  const authority = requireEncryptedAuthority(deps)
  const { record } = currentTransactionRecord(current, deps)
  const linked = linkedFundEntry(authority, record)
  const diff = prepareTransactionDeletion(deps, current)
  if (linked) {
    diff.tombstones = diff.tombstones.filter((item) => item.id !== linked.envelope.record_id)
    const keep = fundDelete === "gone" && linked.data.direction === "out"
    const data = keep
      ? { ...linked.data, source_type: "manual", source_transaction_id: null, note: String(linked.data.note ?? "").trim() || String(record.data.expense ?? "").trim() || null }
      : { ...linked.data, is_voided: true, void_reason: "transaction_deleted" }
    diff.updates.push({ id: linked.envelope.record_id, family: linked.family, data })
  }
  await authority.commitSourceDiff(diff)
}

export function getEncryptedTransactionSuggestions(deps: EncryptedOperationDependencies, query: string, limit = 5): TransactionSuggestionsResponse {
  const authority = requireEncryptedAuthority(deps)
  return transactionSuggestionsFromState(authority.getState(), query, limit)
}
