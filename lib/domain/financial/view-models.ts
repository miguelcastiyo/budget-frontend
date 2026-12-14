import { fundPaidView } from "./fund-paid"
import { daysBetween, needsShare, owedSummary, splitState, splitView, type OwedSummary } from "./split"
import type { Card, Context, Tag, Transaction, TransactionsPage, TransactionSuggestion, TransactionSuggestionsResponse } from "./app-types"
import { formatMoneyCents } from "./money"
import { paginateTransactions, transactionSummary, type TransactionFilter } from "./transactions"
import { ledgerBalance, type Fund, type FundLedgerEntry } from "./funds"
import type { RehydratedFinancialState } from "../../privacy/encrypted-authority/rehydrate"
import type { TransactionRecord } from "./types"
import { dueDate, generatedTransaction, resolveRules, recurringRuleFromRaw, sameRecurringReference, type RecurringOccurrence } from "./recurring"

export interface TransactionListItemVM { id: string; date: string; expense: string; amount: string; category: TransactionRecord["category"]; isSplit: boolean; notes: string | null; source: TransactionRecord["source"]; recurringExpenseId: string | null; tag: Tag; context: Context | null; card: Card | null }
export interface TransactionSummaryVM { totalSpent: string; count: number; average: string; splitCount: number }
export interface TransactionsVM { items: TransactionListItemVM[]; page: number; pageSize: number; totalItems: number; summary: TransactionSummaryVM }

export interface FundVM { id: string; name: string; fundType: string; goalAmount: string | null; status: "active" | "archived"; sortOrder: number; balance: string; remaining: string | null; isGoalMet: boolean }
export interface RecurringItemVM { id: string; seriesId: string; expense: string; amount: string; category: TransactionRecord["category"]; billingType: "day_of_month" | "last_day"; billingDay: number | null; projectedDate: string; startsMonth: string; endsMonth: string | null; isActive: boolean; generatedForMonth: boolean }
export interface SavingsPlanVM { month: string; status: string; hasPlan: boolean; savedAmount: string; remainingToSave: string; funds: Array<{ fundId: string; fundName: string; plannedAmount: string; progressAmount: string; goalMet: boolean }> }
export interface CloseoutVM { month: string; status: string; resultType: string | null; surplusAmount: string; deficitAmount: string; allocations: Array<{ id: string; fundId: string | null; label: string | null; amount: string; allocationType: string }> }
export interface CsvImportVM { status: string; totalRows: number; validRows: number; importedRows: number; duplicateRows: number; invalidRows: number; skippedRows: number; errors: Array<{ row: number; field: string | null; message: string }> }

const emptyTag = (id: string | null): Tag => ({ id: id ?? "", name: "", icon_key: null })
const emptyCard = (id: string | null): Card | null => id ? { id, name: "", is_favorite: false } : null
const sameReferenceId = (left: string, right: string) => left.trim() === right.trim() || left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase() || (Number.isFinite(Number(left)) && Number.isFinite(Number(right)) && Number(left) === Number(right))
export function tagFromState(state: RehydratedFinancialState, id: string | null): Tag { const item = id == null ? null : state.tags.find((candidate) => sameReferenceId(candidate.id, id) || candidate.name.trim().toLocaleLowerCase() === id.trim().toLocaleLowerCase()); return item ? { id: id ?? item.id, name: item.name, icon_key: item.iconKey } : emptyTag(id) }
function contextFromState(state: RehydratedFinancialState, id: string | null): Context | null { const item = id == null ? null : state.contexts.find((candidate) => sameReferenceId(candidate.id, id) || candidate.name.trim().toLocaleLowerCase() === id.trim().toLocaleLowerCase()); return item ? { id: id ?? item.id, name: item.name, icon_key: item.iconKey } : id ? { id, name: "", icon_key: null } : null }
export function cardFromState(state: RehydratedFinancialState, id: string | null): Card | null { const item = id == null ? null : state.cards.find((candidate) => sameReferenceId(candidate.id, id) || candidate.name.trim().toLocaleLowerCase() === id.trim().toLocaleLowerCase()); return item ? { id: id ?? item.id, name: item.name, is_favorite: item.isFavorite } : emptyCard(id) }

export function transactionSuggestionsFromState(state: RehydratedFinancialState, query: string, limit = 5): TransactionSuggestionsResponse {
  const normalizedQuery = query.trim().toLocaleLowerCase("en-US").replace(/\s+/g, " ")
  if (!normalizedQuery) return { items: [] }
  const groups = new Map<string, { expense: string; rank: number; rows: TransactionRecord[] }>()
  for (const record of state.transactions.filter((item) => !item.isDeleted && item.tagId !== null)) {
    const normalizedExpense = record.expense.trim().toLocaleLowerCase("en-US").replace(/\s+/g, " ")
    if (!normalizedExpense.includes(normalizedQuery)) continue
    const rank = normalizedExpense === normalizedQuery ? 0 : normalizedExpense.startsWith(normalizedQuery) ? 1 : 2
    const group = groups.get(normalizedExpense)
    if (group) { group.rows.push(record); group.rank = Math.min(group.rank, rank) }
    else groups.set(normalizedExpense, { expense: record.expense, rank, rows: [record] })
  }
  const suggestions: Array<TransactionSuggestion & { lastId: string; matchRank: number }> = []
  for (const group of groups.values()) {
    const rows = [...group.rows].sort((a, b) => b.date.localeCompare(a.date) || b.createdSequence - a.createdSequence || b.id.localeCompare(a.id)).slice(0, 5)
    const setups = new Map<string, { count: number; lastUsedAt: string; lastId: string; row: TransactionRecord }>()
    for (const row of rows) {
      const key = [row.category, row.tagId, row.cardId ?? "null", row.isSplit ? "1" : "0"].join("|")
      const setup = setups.get(key)
      if (!setup) setups.set(key, { count: 1, lastUsedAt: row.date, lastId: row.id, row })
      else { setup.count++; if (row.date > setup.lastUsedAt || (row.date === setup.lastUsedAt && row.id > setup.lastId)) { setup.lastUsedAt = row.date; setup.lastId = row.id; setup.row = row } }
    }
    const setup = [...setups.values()].sort((a, b) => b.count - a.count || b.lastUsedAt.localeCompare(a.lastUsedAt) || b.lastId.localeCompare(a.lastId))[0]
    if (!setup) continue
    const tag = tagFromState(state, setup.row.tagId)
    if (!tag.id || !tag.name) continue
    const confidence = group.rank === 0 && setup.count >= 2 ? "high" : group.rank <= 1 || group.rank === 0 ? "medium" : "low"
    suggestions.push({ expense: group.expense, category: setup.row.category, tag, card: cardFromState(state, setup.row.cardId), is_split: setup.row.isSplit, confidence, last_used_at: setup.lastUsedAt, usage_count: setup.count, lastId: setup.lastId, matchRank: group.rank })
  }
  suggestions.sort((a, b) => a.matchRank - b.matchRank || b.usage_count - a.usage_count || b.last_used_at.localeCompare(a.last_used_at) || b.lastId.localeCompare(a.lastId))
  return { items: suggestions.slice(0, Math.max(1, Math.min(10, limit))).map(({ lastId: _lastId, matchRank: _matchRank, ...item }) => item) }
}

export function transactionVM(transaction: Transaction): TransactionListItemVM { return { id: transaction.id, date: transaction.date, expense: transaction.expense, amount: transaction.amount, category: transaction.category, isSplit: transaction.is_split, notes: transaction.notes, source: transaction.source, recurringExpenseId: transaction.recurring_expense_id, tag: transaction.tag, context: transaction.context, card: transaction.card } }

function internalTransactionVM(state: RehydratedFinancialState, record: TransactionRecord): TransactionListItemVM { return { id: record.id, date: record.date, expense: record.expense, amount: formatMoneyCents(record.amountCents), category: record.category, isSplit: record.isSplit, notes: record.notes, source: record.source, recurringExpenseId: record.recurringExpenseId, tag: tagFromState(state, record.tagId), context: contextFromState(state, record.contextId), card: cardFromState(state, record.cardId) } }
export function transactionsVMFromState(state: RehydratedFinancialState, filter: TransactionFilter = {}): TransactionsVM { const page = paginateTransactions(state.transactions, filter); const summary = transactionSummary(state.transactions, filter); return { items: page.items.map((record) => internalTransactionVM(state, record)), page: page.page, pageSize: page.pageSize, totalItems: page.totalItems, summary: { totalSpent: summary.totalSpent, count: summary.count, average: summary.avgTransaction, splitCount: summary.splitCount } } }
/**
 * One page of transactions. With `includeProjectedRecurring` and a one-month range, recurring bills not logged yet
 * join the list as projected items; "only" returns just those, for Activity's Coming up row.
 */
export function transactionsPageFromState(state: RehydratedFinancialState, filter: TransactionFilter = {}, currentDate?: string, includeProjectedRecurring: boolean | "only" = false): TransactionsPage {
  const visibleTransactions = currentDate ? state.transactions.filter((record) => record.source !== "recurring" || record.date <= currentDate) : state.transactions
  const month = filter.from?.slice(0, 7)
  const hasSingleMonthRange = Boolean(month && filter.to?.slice(0, 7) === month)
  const projected = includeProjectedRecurring && hasSingleMonthRange
    ? resolveRules(state.recurringRules.map((raw) => recurringRuleFromRaw(raw, month as string)), month as string)
      .map((rule) => generatedTransaction(rule, { id: `projected:${rule.id}:${month}`, recurringExpenseId: rule.id, occurrenceMonth: `${month}-01`, dueDate: dueDate(rule, month as string), transactionId: `projected:${rule.id}:${month}` } as RecurringOccurrence))
      .filter((item) => !visibleTransactions.some((existing) => existing.source === "recurring" && existing.date === item.date && sameRecurringReference(existing.recurringExpenseId, item.recurringExpenseId)))
    : []
  const sourceRecords = includeProjectedRecurring === "only" ? projected : projected.length > 0 ? [...visibleTransactions, ...projected] : visibleTransactions
  const visibleState = { ...state, transactions: sourceRecords }
  const page = paginateTransactions(visibleState.transactions, filter)
  const summary = transactionSummary(visibleState.transactions, filter)
  return { items: page.items.map((record) => transactionFromState(state, record)), page: page.page, page_size: page.pageSize, total_items: page.totalItems, summary: { total_spent: summary.totalSpent, count: summary.count, avg_transaction: summary.avgTransaction, split_count: summary.splitCount, first_date: summary.firstDate, by_day: summary.byDay, by_month: summary.byMonth, by_category: summary.byCategory, budget_total: summary.budgetTotal, budget_by_category: summary.budgetByCategory, fund_paid_total: summary.fundPaidTotal, fund_paid_count: summary.fundPaidCount, fund_paid_funds: summary.fundPaidFundIds.map((id) => String(state.funds.find((fund) => String(fund.id ?? "") === id)?.name ?? "a fund")) } }
}
export function taxonomyFromState(state: RehydratedFinancialState) { return { tags: state.tags.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name, icon_key: item.iconKey })), contexts: state.contexts.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name, icon_key: item.iconKey })), cards: state.cards.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name, is_favorite: item.isFavorite })) } }
export function tagQuickPicksFromState(state: RehydratedFinancialState, limit = 5): Tag[] { const usage = new Map<string, { count: number; lastUsedAt: string }>(); for (const transaction of state.transactions) { if (transaction.isDeleted || transaction.tagId == null) continue; const current = usage.get(transaction.tagId) ?? { count: 0, lastUsedAt: "" }; current.count++; if (transaction.date > current.lastUsedAt) current.lastUsedAt = transaction.date; usage.set(transaction.tagId, current) }; const tags = state.tags.filter((item) => !item.isDeleted).map((item) => ({ tag: { id: item.id, name: item.name, icon_key: item.iconKey }, usage: usage.get(item.id) ?? { count: 0, lastUsedAt: "" } })); tags.sort((a, b) => b.usage.count - a.usage.count || b.usage.lastUsedAt.localeCompare(a.usage.lastUsedAt) || a.tag.name.localeCompare(b.tag.name, "en-US")); return tags.slice(0, Math.max(0, limit)).map((item) => item.tag) }
export function fundVMFromState(fund: Fund, entries: FundLedgerEntry[]): FundVM { const balance = ledgerBalance(entries, fund.id); return { id: fund.id, name: fund.name, fundType: fund.fundType, goalAmount: fund.goalAmountCents === null ? null : formatMoneyCents(fund.goalAmountCents), status: fund.status, sortOrder: fund.sortOrder, balance: formatMoneyCents(balance), remaining: fund.goalAmountCents === null ? null : formatMoneyCents(Math.max(0, fund.goalAmountCents - balance)), isGoalMet: fund.goalAmountCents !== null && balance >= fund.goalAmountCents } }

/** One record as the screens read it: names for its tag, context and card, and its fund and split sides. */
export function transactionFromState(state: RehydratedFinancialState, record: TransactionRecord): Transaction {
  return { id: record.id, date: record.date, expense: record.expense, amount: formatMoneyCents(record.amountCents), category: record.category, is_split: record.isSplit, notes: record.notes, source: record.source === "import" ? "import" : "manual", recurring_expense_id: record.recurringExpenseId, tag: tagFromState(state, record.tagId), context: contextFromState(state, record.contextId), card: cardFromState(state, record.cardId), created_at: "", updated_at: "", is_projected: record.id.startsWith("projected:"), fund_paid: fundPaidView(record, state.funds), split: splitView(record) }
}

export interface OwedSplits {
  summary: OwedSummary
  /** Still owed to you, oldest first. */
  waiting: Transaction[]
  /** Paid back in the last 30 days, newest first. */
  recent: Transaction[]
}

/** Everything owed to you across months, and what came back recently. */
export function owedSplitsFromState(state: RehydratedFinancialState, today: string): OwedSplits {
  const records = state.transactions.filter((record) => !record.isDeleted)
  const waiting = records.filter((record) => splitState(record) === "owed").sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const recent = records
    .filter((record) => splitState(record) === "settled" && record.splitPaidBackOn && daysBetween(record.splitPaidBackOn, today) <= 30)
    .sort((a, b) => (b.splitPaidBackOn ?? "").localeCompare(a.splitPaidBackOn ?? "") || a.id.localeCompare(b.id))
  return { summary: owedSummary(records, today), waiting: waiting.map((record) => transactionFromState(state, record)), recent: recent.map((record) => transactionFromState(state, record)) }
}

/** Old splits (marked Split before shares) that still need a share, oldest first; recurring charges a rule wrote are left out. */
export function oldSplitsFromState(state: RehydratedFinancialState): Transaction[] {
  return state.transactions
    .filter((record) => !record.isDeleted && needsShare(record))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((record) => transactionFromState(state, record))
}
