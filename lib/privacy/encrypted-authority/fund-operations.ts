import type { CreateFundEntryRequest, CreateFundRequest, FundDetail, FundEntriesPage, FundEntry, FundListItem, FundsListResponse, Transaction, UpdateFundEntryRequest, UpdateFundRequest } from "@/lib/domain/financial/app-types"
import { formatMoneyCents, parseMoneyCents } from "@/lib/domain/financial/money"
import { formatCurrencyCents } from "@/lib/formatters"
import { getCurrentMonthKey, getLocalDateKey } from "@/lib/date-filters"
import { fundVMFromState, transactionsPageFromState } from "@/lib/domain/financial/view-models"
import { fundFlows, isFundSpent, ledgerBalance, sourceBreakdown, type Fund, type FundLedgerEntry } from "@/lib/domain/financial/funds"
import { createEncryptedRecordId } from "../encrypted-records/crypto"
import { fundEntryFromData, fundEntrySourceId, requireEncryptedAuthority, resolveFundEntryRecord, resolveRecord, sameReference, transactionData, type EncryptedOperationDependencies } from "./authority-adapters"
import { createTransaction } from "@/lib/domain/financial/transactions"
import type { PreparedSourceBatch } from "./authority"

export type PreparedSavingsContribution = { batch: PreparedSourceBatch; fundId: string; transactionId: string; entryId: string }

function activeLinks(authority: ReturnType<typeof requireEncryptedAuthority>, record: NonNullable<ReturnType<typeof resolveRecord>>) {
  const ids = [record.sourceId, record.envelope.record_id, String(record.data.id ?? "")].filter(Boolean)
  const flag = (value: unknown) => value === true || value === 1 || value === "1"
  return authority.store.values().filter((item) => item.family === "fund_ledger_entry" && !flag(item.data.is_voided) && !flag(item.data.is_deleted) && item.data.deleted_at == null && ids.some((id) => Boolean(item.data.source_transaction_id) && sameReference(String(item.data.source_transaction_id), id)))
}

/** Read all finalized Savings transactions; pending and projected records are not transaction sources. */
export async function eligibleSavingsTransactions(deps: EncryptedOperationDependencies): Promise<Transaction[]> {
  const authority = requireEncryptedAuthority(deps)
  await authority.bootstrap()
  const items: Transaction[] = []
  for (let page = 1; ; page++) {
    const result = transactionsPageFromState(authority.getState(), { categories: ["savings"], page, pageSize: 100 }, getLocalDateKey(), false)
    for (const transaction of result.items) {
      const record = resolveRecord(authority, "transaction", transaction.id)
      if (record?.family !== "transaction") continue
      const links = activeLinks(authority, record)
      if (links.length > 1) throw new Error("Conflicting Fund links were found for a savings transaction. Synchronize and resolve them before linking another transaction.")
      if (links.length === 0) items.push(transaction)
    }
    if (page * result.page_size >= result.total_items) break
  }
  return items
}

export async function prepareLinkedSavingsContribution(deps: EncryptedOperationDependencies, fundId: string, input: CreateFundEntryRequest): Promise<PreparedSavingsContribution> {
  const authority = requireEncryptedAuthority(deps)
  await authority.bootstrap()
  const fund = fundRecord(authority, fundId)
  if (!fund || (fund.data.status ?? "active") !== "active" || fund.data.is_deleted === true) throw new Error("An active fund is required.")
  if (input.budget_tracking !== "link_existing_transaction" || input.entry_type !== "contribution" || input.direction !== "in" || !input.transaction_id || input.transaction) throw new Error("Choose a finalized savings transaction.")
  const record = resolveRecord(authority, "transaction", input.transaction_id)
  const transaction = authority.getState().transactions.find((item) => record && sameReference(item.id, record.sourceId))
  if (!record || record.family !== "transaction" || !transaction || transaction.isDeleted || transaction.category !== "savings" || (transaction.source === "recurring" && transaction.date > getLocalDateKey())) throw new Error("This finalized savings transaction is no longer available.")
  const links = activeLinks(authority, record)
  if (links.length > 1) throw new Error("This transaction has conflicting Fund links. Synchronize and resolve them before continuing.")
  if (links.length) throw new Error("This transaction is already linked to a Fund.")
  if (transaction.amountCents <= 0 || parseMoneyCents(input.amount) !== transaction.amountCents) throw new Error("The contribution amount must match the savings transaction.")
  const transactionId = record.envelope.record_id
  const entryId = createEncryptedRecordId()
  const entry = { id: entryId, fund_id: fundId, entry_date: transaction.date, entry_type: "contribution", direction: "in", amount_cents: transaction.amountCents, source_type: "transaction", source_transaction_id: transactionId, source_closeout_id: null, note: input.note ?? transaction.notes, is_voided: false, is_deleted: false }
  // The unchanged transaction update is the compare-and-swap boundary for
  // concurrent links and edits. Its decrypted fields remain authoritative.
  const batch = await authority.prepareSourceDiff({ creates: [{ id: entryId, family: "fund_ledger_entry", data: entry }], updates: [{ id: transactionId, family: "transaction", data: record.data }, { id: fund.envelope.record_id, family: "fund", data: fund.data }], tombstones: [] })
  return { batch, fundId, transactionId, entryId }
}

/** Prepare both financial effects together. The returned batch belongs to this authority instance. */
export async function prepareSavingsContribution(deps: EncryptedOperationDependencies, fundId: string, input: CreateFundEntryRequest): Promise<PreparedSavingsContribution> {
  const authority = requireEncryptedAuthority(deps)
  await authority.bootstrap()
  const fund = fundRecord(authority, fundId)
  if (!fund || (fund.data.status ?? "active") !== "active" || fund.data.is_deleted === true) throw new Error("An active fund is required.")
  if (input.budget_tracking !== "create_transaction" || input.entry_type !== "contribution" || input.direction !== "in" || input.transaction_id || !input.transaction) throw new Error("Invalid savings contribution.")
  const { transaction } = input
  const state = authority.getState()
  if (!transaction.tag_id || !state.tags.some((tag) => !tag.isDeleted && sameReference(tag.id, transaction.tag_id))) throw new Error("Choose an active tag for the savings transaction.")
  if (transaction.card_id && !state.cards.some((card) => !card.isDeleted && sameReference(card.id, transaction.card_id!))) throw new Error("Choose an active card for the savings transaction.")
  const tagRecord = resolveRecord(authority, "taxonomy_tag", transaction.tag_id)
  const cardRecord = transaction.card_id ? resolveRecord(authority, "taxonomy_card", transaction.card_id) : undefined
  if (!tagRecord || (transaction.card_id && !cardRecord)) throw new Error("Selected transaction references are unavailable.")
  const transactionId = createEncryptedRecordId()
  const entryId = createEncryptedRecordId()
  const record = createTransaction({ id: transactionId, userId: "authority-user", date: input.entry_date ?? "", expense: transaction.expense, amount: input.amount, category: "savings", tagId: transaction.tag_id, cardId: transaction.card_id, notes: transaction.notes })
  const entry = { id: entryId, fund_id: fundId, entry_date: record.date, entry_type: "contribution", direction: "in", amount_cents: record.amountCents, source_type: "transaction", source_transaction_id: transactionId, source_closeout_id: null, note: input.note ?? record.notes, is_voided: false, is_deleted: false }
  const references = [fund, tagRecord, ...(cardRecord ? [cardRecord] : [])].map((item) => ({ id: item.envelope.record_id, family: item.family, data: item.data }))
  const batch = await authority.prepareSourceDiff({ creates: [{ id: transactionId, family: "transaction", data: transactionData(record) }, { id: entryId, family: "fund_ledger_entry", data: entry }], updates: references, tombstones: [] })
  return { batch, fundId, transactionId, entryId }
}

/** The fund a transaction is tied to: money it added (`in`) or spending the fund paid (`out`). */
export function transactionFundLink(deps: EncryptedOperationDependencies, transactionId: string): { fundId: string; direction: "in" | "out" } | null {
  const authority = requireEncryptedAuthority(deps)
  const record = resolveRecord(authority, "transaction", transactionId)
  if (!record || record.family !== "transaction") return null
  const links = activeLinks(authority, record)
  if (links.length !== 1) return null
  return { fundId: String(links[0].data.fund_id ?? ""), direction: links[0].data.direction === "out" ? "out" : "in" }
}

export interface FundSpendingRequest {
  entry_date: string
  amount: string
  /** What the money was for; the transaction's description. */
  expense: string
  category: "needs" | "wants"
  tag_id: string
  card_id?: string | null
  notes?: string | null
}

/**
 * Use money from a fund and count it as spending: one Needs or Wants transaction and one
 * withdrawal entry linked to it, prepared together. Submit and confirm it like a savings
 * contribution (the same ids are remembered for recovery).
 */
export async function prepareFundSpending(deps: EncryptedOperationDependencies, fundId: string, input: FundSpendingRequest): Promise<PreparedSavingsContribution> {
  const authority = requireEncryptedAuthority(deps)
  await authority.bootstrap()
  const fund = fundRecord(authority, fundId)
  if (!fund || (fund.data.status ?? "active") !== "active" || fund.data.is_deleted === true) throw new Error("An active fund is required.")
  if (input.category !== "needs" && input.category !== "wants") throw new Error("Spending from a fund is Needs or Wants.")
  if (!input.expense.trim()) throw new Error("Say what the money was for.")
  const state = authority.getState()
  if (!input.tag_id || !state.tags.some((tag) => !tag.isDeleted && sameReference(tag.id, input.tag_id))) throw new Error("Choose an active tag.")
  if (input.card_id && !state.cards.some((card) => !card.isDeleted && sameReference(card.id, input.card_id!))) throw new Error("Choose an active card.")
  const tagRecord = resolveRecord(authority, "taxonomy_tag", input.tag_id)
  const cardRecord = input.card_id ? resolveRecord(authority, "taxonomy_card", input.card_id) : undefined
  if (!tagRecord || (input.card_id && !cardRecord)) throw new Error("Selected transaction references are unavailable.")
  const transactionId = createEncryptedRecordId()
  const entryId = createEncryptedRecordId()
  const record = createTransaction({ id: transactionId, userId: "authority-user", date: input.entry_date, expense: input.expense.trim(), amount: input.amount, category: input.category, tagId: input.tag_id, cardId: input.card_id ?? null, notes: input.notes ?? null })
  const entry = { id: entryId, fund_id: fundId, entry_date: record.date, entry_type: "withdrawal", direction: "out", amount_cents: record.amountCents, source_type: "transaction", source_transaction_id: transactionId, source_closeout_id: null, note: record.notes, is_voided: false, is_deleted: false }
  const references = [fund, tagRecord, ...(cardRecord ? [cardRecord] : [])].map((item) => ({ id: item.envelope.record_id, family: item.family, data: item.data }))
  const batch = await authority.prepareSourceDiff({ creates: [{ id: transactionId, family: "transaction", data: transactionData(record) }, { id: entryId, family: "fund_ledger_entry", data: entry }], updates: references, tombstones: [] })
  return { batch, fundId, transactionId, entryId }
}

export function savingsContributionConfirmed(deps: EncryptedOperationDependencies, ids: Pick<PreparedSavingsContribution, "fundId" | "transactionId" | "entryId">): boolean {
  const authority = requireEncryptedAuthority(deps)
  const transaction = authority.store.get(ids.transactionId)
  const entry = authority.store.get(ids.entryId)
  return transaction?.family === "transaction" && entry?.family === "fund_ledger_entry" && entry.data.source_transaction_id === ids.transactionId && String(entry.data.fund_id) === ids.fundId && activeLinks(authority, transaction).length === 1
}

export async function submitSavingsContribution(deps: EncryptedOperationDependencies, prepared: PreparedSavingsContribution): Promise<void> {
  const authority = requireEncryptedAuthority(deps)
  await authority.submitPreparedSourceDiff(prepared.batch)
  if (!savingsContributionConfirmed(deps, prepared)) {
    await authority.bootstrap()
    if (!savingsContributionConfirmed(deps, prepared)) throw new Error("Contribution outcome is unresolved. Synchronize before continuing.")
  }
}

function ledgerEntriesFromState(deps: EncryptedOperationDependencies): FundLedgerEntry[] {
  const authority = requireEncryptedAuthority(deps)
  return authority.getState().fundLedgerEntries.map((raw) => ({
    id: String(raw.id ?? ""),
    fundId: String(raw.fund_id ?? ""),
    entryType: String(raw.entry_type ?? "contribution"),
    direction: String(raw.direction ?? "in") as FundLedgerEntry["direction"],
    amountCents: raw.amount_cents == null ? parseMoneyCents(String(raw.amount ?? "0")) : Number(raw.amount_cents),
    sourceType: String(raw.source_type ?? "manual") as FundLedgerEntry["sourceType"],
    sourceTransactionId: raw.source_transaction_id == null ? null : String(raw.source_transaction_id),
    sourceCloseoutId: raw.source_closeout_id == null ? null : String(raw.source_closeout_id),
    entryDate: String(raw.entry_date ?? ""),
    isVoided: raw.is_voided === true,
    isDeleted: raw.is_deleted === true,
  }))
}

export async function createEncryptedFundEntry(deps: EncryptedOperationDependencies, fundId: string, input: CreateFundEntryRequest): Promise<FundEntry> {
  const authority = requireEncryptedAuthority(deps)
  // Transaction-backed entries must never degrade to an unrelated manual entry.
  // Until their atomic creation and recovery path is available, reject them here
  // as well as disabling the controls in the form.
  if ((input.budget_tracking ?? "fund_only") !== "fund_only" || input.transaction_id || input.transaction || input.source_type === "transaction") {
    throw new Error("Transaction-linked fund contributions are not available yet.")
  }
  const fund = fundRecord(authority, fundId)
  if (!fund || fund.data.status === "archived" || fund.data.is_deleted === true) throw new Error("An active fund is required.")
  const id = createEncryptedRecordId()
  const amountCents = parseMoneyCents(input.amount)
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("Amount must be greater than zero.")
  const entryDate = input.entry_date ?? ""
  await authority.createSource("fund_ledger_entry", "fund_ledger_entry_v1", id, {
    id, fund_id: fundId, entry_date: entryDate, entry_type: input.entry_type, direction: input.direction,
    amount_cents: amountCents, source_type: input.source_type ?? "manual", source_transaction_id: input.transaction_id ?? null,
    source_closeout_id: null, note: input.note ?? null, is_voided: false, is_deleted: false,
  })
  return { id, fund_id: fundId, entry_date: entryDate, entry_type: input.entry_type, direction: input.direction, amount: formatMoneyCents(amountCents), source_type: input.source_type ?? "manual", source_month: null, source_transaction_id: input.transaction_id ?? null, source_closeout_id: null, note: input.note ?? null, created_at: "", updated_at: "" }
}

function fundRecord(authority: ReturnType<typeof requireEncryptedAuthority>, fundId: string) {
  return authority.store.values().find((record) => record.family === "fund" && String(record.data.id ?? record.sourceId) === fundId)
}

export async function createEncryptedFund(deps: EncryptedOperationDependencies, input: CreateFundRequest): Promise<FundListItem> {
  const authority = requireEncryptedAuthority(deps)
  const id = createEncryptedRecordId()
  const goalAmount = input.goal_amount ? parseMoneyCents(input.goal_amount) : null
  const creates: Array<{ id: string; family: string; data: Record<string, unknown> }> = [{
    id,
    family: "fund",
    data: { id, name: input.name.trim(), fund_type: "goal", goal_amount_cents: goalAmount, target_month: input.target_month ?? null, status: "active", sort_order: 0, notes: input.notes ?? null },
  }]
  const startingBalance = input.starting_balance ? parseMoneyCents(input.starting_balance) : 0
  if (startingBalance > 0) {
    const entryId = createEncryptedRecordId()
    creates.push({ id: entryId, family: "fund_ledger_entry", data: { id: entryId, fund_id: id, entry_date: `${getCurrentMonthKey()}-01`, entry_type: "contribution", direction: "in", amount_cents: startingBalance, source_type: "starting_balance", source_transaction_id: null, source_closeout_id: null, note: null, is_voided: false, is_deleted: false } })
  }
  await authority.commitSourceDiff({ creates, updates: [], tombstones: [] })
  const result = await getEncryptedFunds(deps, { status: "all" })
  const fund = result.items.find((item) => item.id === id)
  if (!fund) throw new Error("ENCRYPTED_AUTHORITY_STATE_INVALID")
  return fund
}

export async function updateEncryptedFund(deps: EncryptedOperationDependencies, fundId: string, input: UpdateFundRequest): Promise<FundListItem> {
  const authority = requireEncryptedAuthority(deps)
  const current = fundRecord(authority, fundId)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  const data = { ...current.data, name: input.name?.trim() || String(current.data.name ?? ""), goal_amount_cents: input.goal_amount ? parseMoneyCents(input.goal_amount) : null, target_month: input.target_month ?? null, notes: input.notes ?? null }
  await authority.commitSourceDiff({ creates: [], updates: [{ id: current.envelope.record_id, family: "fund", data }], tombstones: [] })
  const result = await getEncryptedFunds(deps, { status: "all" })
  const fund = result.items.find((item) => item.id === fundId)
  if (!fund) throw new Error("ENCRYPTED_AUTHORITY_STATE_INVALID")
  return fund
}

export async function setEncryptedFundStatus(deps: EncryptedOperationDependencies, fundId: string, status: "active" | "archived"): Promise<void> {
  const authority = requireEncryptedAuthority(deps)
  const current = fundRecord(authority, fundId)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  await authority.commitSourceDiff({ creates: [], updates: [{ id: current.envelope.record_id, family: "fund", data: { ...current.data, status } }], tombstones: [] })
}

export async function getEncryptedFunds(deps: EncryptedOperationDependencies, filters?: { status?: "active" | "archived" | "all" }): Promise<FundsListResponse> {
  const authority = requireEncryptedAuthority(deps)
  const state = authority.getState()
  const entries = ledgerEntriesFromState(deps)
  const funds: Fund[] = state.funds.map((item) => ({ id: String(item.id ?? ""), name: String(item.name ?? ""), fundType: String(item.fund_type ?? "other"), goalAmountCents: item.goal_amount_cents == null ? (item.goal_amount == null ? null : parseMoneyCents(String(item.goal_amount))) : Number(item.goal_amount_cents), status: String(item.status ?? "active") as Fund["status"], sortOrder: Number(item.sort_order ?? 0) }))
  const items: FundListItem[] = funds.filter((fund) => !filters?.status || filters.status === "all" || fund.status === filters.status).map((fund) => {
    const view = fundVMFromState(fund, entries)
    const breakdown = sourceBreakdown(entries, fund.id)
    const balanceCents = ledgerBalance(entries, fund.id)
    const source = state.funds.find((item) => String(item.id ?? "") === fund.id)
    const flows = fundFlows(entries, fund.id)
    const purchases = purchasesPaid(authority, fund.id)
    return { id: view.id, name: view.name, fund_type: view.fundType as FundListItem["fund_type"], goal_amount: view.goalAmount, target_month: source?.target_month == null ? null : String(source.target_month), notes: source?.notes == null ? null : String(source.notes), status: view.status, sort_order: view.sortOrder, current_balance: view.balance, remaining_amount: view.remaining, percent_funded: view.goalAmount === null ? null : formatMoneyCents(Math.round((balanceCents * 10000) / (fund.goalAmountCents ?? 1))), is_goal_met: view.isGoalMet, created_at: "", updated_at: "", archived_at: null, entries_count: entries.filter((entry) => entry.fundId === fund.id && !entry.isVoided && !entry.isDeleted).length, first_entry_date: activeEntryDates(entries, fund.id)[0] ?? null, ...breakdown,
      saved_in_amount: formatMoneyCents(flows.savedInCents), purchases_paid_amount: formatMoneyCents(flows.purchasesPaidCents), purchases_paid_count: purchases.count, purchases_context: purchases.context,
      is_spent: isFundSpent(fund.goalAmountCents, flows), done_dismissed_key: source?.done_dismissed_key == null ? null : String(source.done_dismissed_key) }
  })
  return { items }
}

export async function updateEncryptedFundEntry(deps: EncryptedOperationDependencies, fundId: string, entry: FundEntry, input: UpdateFundEntryRequest): Promise<FundEntry> {
  const authority = requireEncryptedAuthority(deps)
  const current = resolveFundEntryRecord(authority, entry)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  if (String(current.data.fund_id ?? "") !== fundId) throw new Error("Fund entry does not belong to this fund.")
  if (current.data.source_type === "transaction" || current.data.source_type === "closeout") throw new Error("Linked fund entries cannot be edited directly.")
  if (current.data.source_type === "transfer") throw new Error("A move between funds can only be deleted.")
  if (input.amount !== undefined && parseMoneyCents(input.amount) <= 0) throw new Error("Amount must be greater than zero.")
  const data = { ...current.data, entry_date: input.entry_date ?? current.data.entry_date, entry_type: input.entry_type ?? current.data.entry_type, direction: input.direction ?? current.data.direction, amount_cents: input.amount === undefined ? current.data.amount_cents : parseMoneyCents(input.amount), note: input.note === undefined ? current.data.note : input.note }
  const recordId = current.envelope.record_id
  await authority.commitSourceDiff({ creates: [], updates: [{ id: recordId, family: "fund_ledger_entry", data }], tombstones: [] })
  const saved = authority.store.get(recordId)
  if (!saved) throw new Error("ENCRYPTED_AUTHORITY_STATE_INVALID")
  return fundEntryFromData(saved.data, recordId, fundId)
}

export async function deleteEncryptedFundEntry(deps: EncryptedOperationDependencies, fundId: string, entry: FundEntry): Promise<void> {
  const authority = requireEncryptedAuthority(deps)
  const current = resolveFundEntryRecord(authority, entry)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  if (String(current.data.fund_id ?? "") !== fundId) throw new Error("Fund entry does not belong to this fund.")
  if (current.data.source_type === "transaction" || current.data.source_type === "closeout") throw new Error("Linked fund entries cannot be deleted directly.")
  // A move between funds goes as a pair, so the two funds never drift apart.
  const pair = current.data.source_type === "transfer" && current.data.transfer_id != null
    ? authority.store.values().filter((record) => record.family === "fund_ledger_entry" && record.envelope.record_id !== current.envelope.record_id && record.data.transfer_id === current.data.transfer_id)
    : []
  await authority.commitSourceDiff({ creates: [], updates: [], tombstones: [current, ...pair].map((record) => ({ id: record.envelope.record_id, family: "fund_ledger_entry", data: record.data })) })
}

/** How many purchases the fund paid, and the context they all share, if they share one. */
function purchasesPaid(authority: ReturnType<typeof requireEncryptedAuthority>, fundId: string): { count: number; context: string | null } {
  const state = authority.getState()
  const contexts = new Set<string | null>()
  let count = 0
  for (const raw of state.fundLedgerEntries) {
    if (String(raw.fund_id ?? "") !== fundId || raw.is_voided === true || raw.is_deleted === true || raw.direction !== "out" || raw.source_type !== "transaction" || raw.source_transaction_id == null) continue
    count += 1
    const linked = resolveRecord(authority, "transaction", String(raw.source_transaction_id))
    const transaction = linked ? state.transactions.find((item) => sameReference(item.id, linked.sourceId)) : undefined
    const context = transaction?.contextId ? state.contexts.find((item) => sameReference(item.id, transaction.contextId!)) : undefined
    contexts.add(context?.name ?? null)
  }
  const only = contexts.size === 1 ? [...contexts][0] : null
  return { count, context: only ?? null }
}

/**
 * Move money from one fund to another: one write, an entry out of one and an entry into the other, sharing
 * a `transfer_id`. Only the funds change; nothing reaches Activity or the budget. Both funds must be active
 * and the amount no more than the first fund holds.
 */
export async function moveEncryptedFundMoney(deps: EncryptedOperationDependencies, fromId: string, toId: string, amount: string, entryDate: string = getLocalDateKey()): Promise<{ transferId: string }> {
  const authority = requireEncryptedAuthority(deps)
  const from = fundRecord(authority, fromId)
  const to = fundRecord(authority, toId)
  const active = (record: typeof from) => Boolean(record) && (record!.data.status ?? "active") === "active" && record!.data.is_deleted !== true
  if (!active(from)) throw new Error("Move money from an active fund.")
  if (fromId === toId) throw new Error("Choose another fund to move the money to.")
  if (!active(to)) throw new Error("Choose an active fund to move the money to.")
  const amountCents = parseMoneyCents(amount)
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("Amount must be greater than zero.")
  const balance = ledgerBalance(ledgerEntriesFromState(deps), fromId)
  if (amountCents > balance) throw new Error(`${String(from!.data.name ?? "This fund")} has only ${formatCurrencyCents(Math.max(balance, 0))}.`)
  const transferId = createEncryptedRecordId()
  const entry = (fundId: string, otherId: string, direction: "in" | "out") => {
    const id = createEncryptedRecordId()
    return { id, family: "fund_ledger_entry", data: { id, fund_id: fundId, entry_date: entryDate, entry_type: direction === "out" ? "withdrawal" : "contribution", direction, amount_cents: amountCents, source_type: "transfer", source_transaction_id: null, source_closeout_id: null, transfer_id: transferId, transfer_fund_id: otherId, note: null, is_voided: false, is_deleted: false } }
  }
  await authority.commitSourceDiff({ creates: [entry(fromId, toId, "out"), entry(toId, fromId, "in")], updates: [], tombstones: [] })
  return { transferId }
}

/** "Not yet" on "The trip’s done": remembered on the fund, so it holds on every device until the fund changes. */
export async function dismissEncryptedFundDone(deps: EncryptedOperationDependencies, fundId: string, key: string): Promise<void> {
  const authority = requireEncryptedAuthority(deps)
  const current = fundRecord(authority, fundId)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  await authority.commitSourceDiff({ creates: [], updates: [{ id: current.envelope.record_id, family: "fund", data: { ...current.data, done_dismissed_key: key } }], tombstones: [] })
}

function activeEntryDates(entries: FundLedgerEntry[], fundId: string): string[] {
  return entries.filter((entry) => entry.fundId === fundId && !entry.isVoided && !entry.isDeleted && entry.entryDate).map((entry) => entry.entryDate).sort()
}

/** Fund entries for display: the closeout month and the linked transaction's description. */
function describedEntries(authority: ReturnType<typeof requireEncryptedAuthority>, fundId: string): FundEntry[] {
  const state = authority.getState()
  return state.fundLedgerEntries.filter((raw) => String(raw.fund_id ?? "") === fundId && raw.is_voided !== true && raw.is_deleted !== true).map((raw) => {
    const entry = fundEntryFromData(raw, fundEntrySourceId(authority, raw), fundId)
    const closeout = entry.source_closeout_id ? state.closeouts.find((item) => sameReference(String(item.id ?? ""), entry.source_closeout_id!)) : undefined
    const linked = entry.source_transaction_id ? resolveRecord(authority, "transaction", entry.source_transaction_id) : undefined
    const transaction = linked ? state.transactions.find((item) => sameReference(item.id, linked.sourceId)) : undefined
    const context = transaction?.contextId ? state.contexts.find((item) => sameReference(item.id, transaction.contextId!)) : undefined
    const otherFund = raw.transfer_fund_id == null ? undefined : state.funds.find((item) => String(item.id ?? "") === String(raw.transfer_fund_id))
    const transfer = raw.source_type === "transfer" ? { transfer_id: raw.transfer_id == null ? null : String(raw.transfer_id), transfer_fund_id: raw.transfer_fund_id == null ? null : String(raw.transfer_fund_id), transfer_fund_name: otherFund?.name == null ? null : String(otherFund.name) } : {}
    return { ...entry, ...transfer, source_month: closeout?.month == null ? null : String(closeout.month).slice(0, 7), transaction_expense: transaction?.expense ?? null, transaction_date: transaction?.date ?? null, transaction_context: context ? { id: context.id, name: context.name } : null }
  })
}

export async function getEncryptedFund(deps: EncryptedOperationDependencies, fundId: string): Promise<FundDetail> {
  const authority = requireEncryptedAuthority(deps)
  const list = await getEncryptedFunds(deps, { status: "all" })
  const item = list.items.find((fund) => fund.id === fundId)
  if (!item) throw new Error("FUND_NOT_FOUND")
  const ledgerEntries = ledgerEntriesFromState(deps)
  const entries = describedEntries(authority, fundId)
  return { ...item, source_breakdown: sourceBreakdown(ledgerEntries, fundId), entries_count: entries.length, recent_entries: entries }
}

export async function getEncryptedFundEntries(deps: EncryptedOperationDependencies, fundId: string): Promise<FundEntriesPage> {
  const authority = requireEncryptedAuthority(deps)
  const entries = describedEntries(authority, fundId)
  return { items: entries, page: 1, page_size: entries.length, total_items: entries.length }
}

export interface FundPaymentsRequest {
  /** The purchases being decided on (for example every purchase in a context). */
  candidates: string[]
  /** What the fund pays for each picked purchase; candidates left out are not paid by this fund. */
  payments: Array<{ transaction_id: string; amount: string }>
}

/**
 * Pay purchases from a fund, in one write: a withdrawal linked to each picked purchase, changed where the
 * amount differs, and voided for a candidate no longer picked. A purchase another fund already paid, a
 * Savings transaction and one not logged yet are refused.
 */
export async function setEncryptedFundPayments(deps: EncryptedOperationDependencies, fundId: string, input: FundPaymentsRequest): Promise<{ paid: number; totalCents: number }> {
  const authority = requireEncryptedAuthority(deps)
  const fund = fundRecord(authority, fundId)
  if (!fund || (fund.data.status ?? "active") !== "active" || fund.data.is_deleted === true) throw new Error("Choose an active fund.")
  const picked = new Map(input.payments.map((item) => [item.transaction_id, parseMoneyCents(item.amount)]))
  const creates: Array<{ id: string; family: string; data: Record<string, unknown> }> = []
  const updates: typeof creates = []
  let totalCents = 0
  for (const id of new Set([...input.candidates, ...picked.keys()])) {
    const record = resolveRecord(authority, "transaction", id)
    if (!record || record.family !== "transaction" || record.data.is_deleted === true) throw new Error("A picked purchase is no longer there. Refresh and try again.")
    const links = activeLinks(authority, record)
    if (links.length > 1) throw new Error("This purchase has conflicting fund links. Synchronize and resolve the conflict first.")
    const link = links[0]
    const cents = picked.get(id)
    if (cents === undefined) {
      // No longer picked: take this fund's withdrawal off it.
      if (link && String(link.data.fund_id ?? "") === fundId && link.data.direction === "out") updates.push({ id: link.envelope.record_id, family: link.family, data: { ...link.data, is_voided: true, void_reason: "unpicked" } })
      continue
    }
    if (record.data.category === "savings") throw new Error("Savings transactions can’t be paid from a fund.")
    if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error("Each purchase needs an amount above zero.")
    if (link && (String(link.data.fund_id ?? "") !== fundId || link.data.direction !== "out")) throw new Error(`${String(record.data.expense ?? "A purchase")} is already linked to another fund.`)
    totalCents += cents
    if (link) {
      if (Number(link.data.amount_cents ?? 0) !== cents) updates.push({ id: link.envelope.record_id, family: link.family, data: { ...link.data, amount_cents: cents } })
      continue
    }
    const entryId = createEncryptedRecordId()
    creates.push({ id: entryId, family: "fund_ledger_entry", data: { id: entryId, fund_id: fundId, entry_date: String(record.data.date ?? getLocalDateKey()), entry_type: "withdrawal", direction: "out", amount_cents: cents, source_type: "transaction", source_transaction_id: record.envelope.record_id, source_closeout_id: null, note: record.data.notes ?? null, is_voided: false, is_deleted: false } })
  }
  if (creates.length || updates.length) await authority.commitSourceDiff({ creates, updates, tombstones: [] })
  return { paid: picked.size, totalCents }
}
