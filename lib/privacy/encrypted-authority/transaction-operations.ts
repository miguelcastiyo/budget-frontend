import type { CreateTransactionRequest, Transaction, TransactionSuggestionsResponse, UpdateTransactionRequest } from "@/lib/domain/financial/app-types"
import { createTransaction, updateTransaction } from "@/lib/domain/financial/transactions"
import { formatMoneyCents, parseMoneyCents, storedMoneyCents } from "@/lib/domain/financial/money"
import { transactionFundDiff, transactionFundState, type SourceMutationDiff } from "@/lib/domain/financial/transaction-fund-diff"
import { createEncryptedRecordId } from "../encrypted-records/crypto"
import { transactionData, resolveTransactionRecord, requireEncryptedAuthority, uiTransaction, type EncryptedOperationDependencies } from "./authority-adapters"
import { updateEncryptedRecurringTransaction } from "./recurring-commands"
import { transactionSuggestionsFromState } from "@/lib/domain/financial/view-models"
import { amountChangeQuestion, withdrawalAfterChange, type FundChange, type FundDelete } from "@/lib/domain/financial/fund-paid"
import { cashCents, halfShareCents, markPaidBack, type SplitInput } from "@/lib/domain/financial/split"
import type { SplitRequest } from "@/lib/domain/financial/app-types"
import { splitValues } from "./rehydrate"

/** A request's split as the domain takes it: undefined keeps, null clears. */
function splitInput(split: SplitRequest | null | undefined): SplitInput | null | undefined {
  if (split == null) return split
  return { totalCents: parseMoneyCents(split.total), settle: split.settle }
}

const recordAmount = (data: Record<string, unknown>) => storedMoneyCents(data.amount_cents, data.amount) ?? 0

/** The money that moved for a record: what you paid when it is split. */
function recordCash(data: Record<string, unknown>): number {
  return cashCents({ amountCents: recordAmount(data), splitTotalCents: splitValues(data).splitTotalCents })
}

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
    // A split compares what you paid, not your share: money still owed to you hasn't come back yet.
    const oldCents = recordCash(record.data)
    const newCents = recordCash(nextData)
    let paid = recordAmount(entry.data)
    if (amountChangeQuestion(paid, oldCents, newCents)) {
      if (!fundChange) throw new Error("FUND_CHANGE_REQUIRED")
      paid = withdrawalAfterChange(paid, oldCents, newCents, fundChange)
    }
    if (paid <= 0) return { previous, next: { ...previous, data: { ...entry.data, is_voided: true, void_reason: "returned_to_fund" } } }
    return { previous, next: { ...previous, data: { ...entry.data, entry_date: nextData.date, amount_cents: paid, note } } }
  }
  if (nextData.category !== "savings") throw new Error("A transaction linked to a fund must remain in Savings.")
  return { previous, next: { ...previous, data: { ...entry.data, entry_date: nextData.date, amount_cents: recordAmount(nextData), note } } }
}

export function activeFundRecord(authority: ReturnType<typeof requireEncryptedAuthority>, fundId: string) {
  const fund = authority.store.values().find((item) => item.family === "fund" && String(item.data.id ?? item.sourceId) === fundId)
  if (!fund || (fund.data.status ?? "active") !== "active" || fund.data.is_deleted === true) throw new Error("Choose an active fund.")
  return fund
}

export function contributionEntry(fundId: string, transactionId: string, data: Record<string, unknown>, id = createEncryptedRecordId()) {
  return { id, family: "fund_ledger_entry", data: { id, fund_id: fundId, entry_date: data.date, entry_type: "contribution", direction: "in", amount_cents: recordAmount(data), source_type: "transaction", source_transaction_id: transactionId, source_closeout_id: null, note: data.notes ?? null, is_voided: false, is_deleted: false } }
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
    ...splitValues(data),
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
    split: splitInput(input.split),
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
    split: splitInput(input.split) ?? undefined,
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

export interface SplitPaidBackInput {
  /** What came back, as money ("456.20"). */
  amount: string
  date: string
  /** Paid from a fund: whether the money went back into the fund ("fund") or you kept it ("elsewhere"). */
  fund_change?: FundChange
}

/** The transaction and fund changes for one payback, without saving them. */
function paidBackDiff(authority: ReturnType<typeof requireEncryptedAuthority>, current: Transaction, input: SplitPaidBackInput): SourceMutationDiff {
  const record = resolveTransactionRecord(authority, current)
  if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  const cents = parseMoneyCents(input.amount)
  const split = markPaidBack({ amountCents: recordAmount(record.data), isSplit: true, ...splitValues(record.data) }, cents, input.date)
  // Records written by transactionData also carry the camelCase copies; keep them in step.
  const nextData = { ...record.data, splitPaidBackCents: split.splitPaidBackCents, splitPaidBackOn: split.splitPaidBackOn, split_paid_back_cents: split.splitPaidBackCents, split_paid_back_on: split.splitPaidBackOn }
  const entry = linkedFundEntry(authority, record)
  let linked: { previous: { id: string; family: string; data: Record<string, unknown> }; next: { id: string; family: string; data: Record<string, unknown> } } | null = null
  if (entry && entry.data.direction === "out") {
    if (!input.fund_change) throw new Error("FUND_CHANGE_REQUIRED")
    const previous = { id: entry.envelope.record_id, family: entry.family, data: entry.data }
    // Back into the fund: the fund paid that much less. Kept: the fund still paid it all, as the bank shows.
    const paid = input.fund_change === "fund" ? Math.max(recordAmount(entry.data) - cents, 0) : recordAmount(entry.data)
    linked = { previous, next: paid <= 0 ? { ...previous, data: { ...entry.data, is_voided: true, void_reason: "returned_to_fund" } } : { ...previous, data: { ...entry.data, amount_cents: paid } } }
  }
  const recordId = record.envelope.record_id
  return transactionFundDiff(transactionFundState({ id: recordId, family: "transaction", data: record.data }, linked?.previous), transactionFundState({ id: recordId, family: "transaction", data: nextData }, linked?.next))
}

/** An old split (Split before shares) finished: half is yours and the rest owed, or it was already your share. */
export interface OldSplitChoice {
  transaction: Transaction
  choice: "half_owed" | "mine"
  /** Clears the note, such as "still not split", that kept track of it. */
  remove_note?: boolean
}

/** Finishes old splits in one write. Ones that already have a share, or were already checked, are left alone. */
export async function finishEncryptedOldSplits(deps: EncryptedOperationDependencies, choices: OldSplitChoice[]): Promise<number> {
  const authority = requireEncryptedAuthority(deps)
  const diff: SourceMutationDiff = { creates: [], updates: [], tombstones: [] }
  let count = 0
  for (const { transaction, choice, remove_note } of choices) {
    if (transaction.split?.status !== "legacy" || transaction.split.legacy_checked) continue
    const record = resolveTransactionRecord(authority, transaction)
    if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
    const notes = remove_note ? { notes: null } : {}
    let nextData: Record<string, unknown>
    if (choice === "half_owed") {
      // What was logged is what you paid; half is your share and the other half is owed to you.
      const paid = parseMoneyCents(transaction.amount)
      const next = nextTransaction(transaction, { amount: formatMoneyCents(halfShareCents(paid)), split: { total: transaction.amount, settle: "owed" }, ...notes }, record.sourceId, record.data)
      nextData = { ...record.data, ...transactionData(next) }
    } else {
      nextData = { ...record.data, splitLegacyChecked: true, split_legacy_checked: true, ...(remove_note ? { notes: null } : {}) }
    }
    // What you paid doesn't change, so a fund that paid keeps its withdrawal; only the note can follow.
    const linked = linkedEntryChange(authority, record, nextData)
    const recordId = record.envelope.record_id
    const part = transactionFundDiff(transactionFundState({ id: recordId, family: "transaction", data: record.data }, linked?.previous), transactionFundState({ id: recordId, family: "transaction", data: nextData }, linked?.next))
    diff.creates.push(...part.creates); diff.updates.push(...part.updates); diff.tombstones.push(...part.tombstones)
    count++
  }
  if (count > 0) await authority.commitSourceDiff(diff)
  return count
}

/** Records money paid back on a split purchase, and, when a fund paid and it went back there, the fund side. One write. */
export async function markEncryptedSplitPaidBack(deps: EncryptedOperationDependencies, current: Transaction, input: SplitPaidBackInput): Promise<Transaction> {
  const authority = requireEncryptedAuthority(deps)
  await authority.commitSourceDiff(paidBackDiff(authority, current, input))
  const record = resolveTransactionRecord(authority, current)
  if (!record) throw new Error("ENCRYPTED_AUTHORITY_STATE_INVALID")
  return uiTransaction(authority, record)
}

/** Marks several splits paid back in full on one date. A purchase a fund paid sends its payback back into the fund. One write. */
export async function markEncryptedSplitsPaidBack(deps: EncryptedOperationDependencies, items: Transaction[], date: string): Promise<void> {
  const authority = requireEncryptedAuthority(deps)
  const diff: SourceMutationDiff = { creates: [], updates: [], tombstones: [] }
  for (const item of items) {
    if (!item.split || item.split.status !== "owed") continue
    const part = paidBackDiff(authority, item, { amount: item.split.owed, date, fund_change: "fund" })
    diff.creates.push(...part.creates); diff.updates.push(...part.updates); diff.tombstones.push(...part.tombstones)
  }
  if (diff.updates.length === 0) return
  await authority.commitSourceDiff(diff)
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
