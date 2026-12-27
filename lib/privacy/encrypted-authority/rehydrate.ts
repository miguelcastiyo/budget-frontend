import { createPendingTransaction, type PendingTransaction } from "../../domain/financial/pending-transactions"
import { formatMoneyCents, storedMoneyCents } from "../../domain/financial/money"
import type { FinancialState, BudgetSettingsRecord, TaxonomyRecord, TransactionRecord } from "../../domain/financial/types"
import type { DecryptedFinancialRecord } from "./record-store"
import type { RecordDataByFamily } from "../encrypted-records/record-types"
import { canonicalRecordFamily } from "../encrypted-records/adapters"
import { applyFundWithdrawals } from "../../domain/financial/fund-paid"

export interface RehydratedFinancialState extends FinancialState {
  pendingTransactions: PendingTransaction[]
  recurringRules: RecordDataByFamily["recurring_series"][]
  recurringOccurrences: RecordDataByFamily["recurring_occurrence"][]
  funds: RecordDataByFamily["fund"][]
  fundLedgerEntries: RecordDataByFamily["fund_ledger_entry"][]
  savingsPlans: Array<RecordDataByFamily["savings_plan"] | RecordDataByFamily["savings_plan_allocation"]>
  closeouts: RecordDataByFamily["month_closeout"][]
  closeoutAllocations: RecordDataByFamily["closeout_allocation"][]
  importRuns: RecordDataByFamily["import_run"][]
}

function stringValue(value: unknown, fallback = ""): string { return typeof value === "string" ? value : fallback }
function nullableString(value: unknown): string | null { return value === null || value === undefined || value === "" ? null : stringValue(value) }
function numberValue(value: unknown): number { const n = typeof value === "number" ? value : Number(value); return Number.isFinite(n) ? n : 0 }
function hundredths(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 100) : null
}
function percentageHundredths(value: unknown): number | null {
  return hundredths(value)
}
/** A record's amount in cents. One that can't be read counts as 0, as every unreadable number here does. */
function moneyCents(cents: unknown, dollars: unknown): number { return storedMoneyCents(cents, dollars) ?? 0 }
/** The same for a field that can be empty. */
function nullableMoneyCents(cents: unknown, dollars: unknown): number | null { return cents == null && dollars == null ? null : moneyCents(cents, dollars) }
/** True as stored: `true`, or `1` / `"1"` in records copied from the old server. */
export function boolValue(value: unknown): boolean { return value === true || value === 1 || value === "1" }
function relationshipId(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null
  if (typeof value === "object" && value !== null) { const id = (value as Record<string, unknown>).id ?? (value as Record<string, unknown>).tag_id; return id == null ? null : String(id) }
  return String(value)
}

/**
 * Finds the first item that refers to an id, without searching the whole list each time. Ids match as text, or as
 * equal numbers: old server ids can be 12 in one record and "12" in another.
 */
function referenceIndex<T>(items: T[], reference: (item: T) => unknown): (id: unknown) => T | undefined {
  const byText = new Map<string, number>()
  const byNumber = new Map<number, number>()
  items.forEach((item, position) => {
    const value = reference(item)
    if (value == null) return
    const text = String(value)
    if (!byText.has(text)) byText.set(text, position)
    const number = Number(text)
    if (Number.isFinite(number) && !byNumber.has(number)) byNumber.set(number, position)
  })
  return (id) => {
    if (id == null) return undefined
    const text = String(id)
    // A NaN id finds nothing: only finite numbers were added. Text that matches also matches as a number, so the
    // number's position is never later.
    const position = byNumber.get(Number(text)) ?? byText.get(text)
    return position === undefined ? undefined : items[position]
  }
}

function taxonomy(record: DecryptedFinancialRecord): TaxonomyRecord {
  const d = record.data
  return { id: record.sourceId || stringValue(d.id), userId: stringValue(d.user_id), name: stringValue(d.name), iconKey: nullableString(d.icon_key), isFavorite: boolValue(d.is_favorite), isDeleted: boolValue(d.is_deleted) || d.deleted_at != null, createdSequence: numberValue(d.created_sequence ?? d.id) }
}

function transaction(record: DecryptedFinancialRecord): TransactionRecord {
  const d = record.data
  const recurringExpenseId = relationshipId(d.recurring_expense_id ?? d.recurringExpenseId)
  const source = stringValue(d.source, "manual")
  return { id: record.sourceId, userId: stringValue(d.user_id), date: stringValue(d.date ?? d.transaction_date), expense: stringValue(d.expense), amountCents: moneyCents(d.amount_cents, d.amount), category: stringValue(d.category) as TransactionRecord["category"], isSplit: boolValue(d.is_split), notes: nullableString(d.notes), source: (source === "recurring" || recurringExpenseId !== null ? "recurring" : source === "import" ? "import" : "manual"), recurringExpenseId, importFingerprint: nullableString(d.import_fingerprint ?? d.importFingerprint), tagId: relationshipId(d.tag_id ?? d.tagId ?? d.tag), contextId: relationshipId(d.context_id ?? d.contextId ?? d.context), cardId: relationshipId(d.card_id ?? d.cardId ?? d.card), isDeleted: boolValue(d.is_deleted) || d.deleted_at != null, createdSequence: numberValue(d.created_sequence ?? d.id), ...splitValues(d) }
}

/** A split purchase's fields; a record without a valid total is not split (or split from before shares). */
export function splitValues(d: Record<string, unknown>): Pick<TransactionRecord, "splitTotalCents" | "splitSettle" | "splitPaidBackCents" | "splitPaidBackOn" | "splitLegacyChecked"> {
  const total = Number(d.split_total_cents)
  if (d.split_total_cents == null || !Number.isSafeInteger(total) || total <= 0) return d.split_legacy_checked === true ? { splitLegacyChecked: true } : {}
  const paidBack = Number(d.split_paid_back_cents)
  return { splitTotalCents: total, splitSettle: d.split_settle === "owed" ? "owed" : "settled", splitPaidBackCents: Number.isSafeInteger(paidBack) && paidBack > 0 ? paidBack : null, splitPaidBackOn: nullableString(d.split_paid_back_on) }
}

function budget(record: DecryptedFinancialRecord): BudgetSettingsRecord {
  const d = record.data
  const effectiveMonth = stringValue(d.effective_month ?? d.created_at).slice(0, 7)
  const primaryHours = d.primary_weekly_hours_hundredths !== undefined ? numberValue(d.primary_weekly_hours_hundredths) : hundredths(d.primary_weekly_hours)
  const sideHours = d.side_weekly_hours_hundredths !== undefined ? numberValue(d.side_weekly_hours_hundredths) : hundredths(d.side_weekly_hours)
  const needsPercent = d.needs_percent_hundredths !== undefined ? numberValue(d.needs_percent_hundredths) : percentageHundredths(d.needs_percent)
  const wantsPercent = d.wants_percent_hundredths !== undefined ? numberValue(d.wants_percent_hundredths) : percentageHundredths(d.wants_percent)
  const savingsPercent = d.savings_percent_hundredths !== undefined ? numberValue(d.savings_percent_hundredths) : percentageHundredths(d.savings_percent)
  return { id: record.sourceId, userId: stringValue(d.user_id), effectiveMonth, monthlyIncomeCents: moneyCents(d.monthly_income_cents, d.monthly_income), incomeSourceType: stringValue(d.income_source_type, "monthly") as BudgetSettingsRecord["incomeSourceType"], primaryMonthlyIncomeCents: nullableMoneyCents(d.primary_monthly_income_cents, d.primary_monthly_income), primaryHourlyRateCents: nullableMoneyCents(d.primary_hourly_rate_cents, d.primary_hourly_rate), primaryWeeklyHoursHundredths: primaryHours, sideIncomeType: stringValue(d.side_income_type, "none") as BudgetSettingsRecord["sideIncomeType"], sideMonthlyIncomeCents: nullableMoneyCents(d.side_monthly_income_cents, d.side_monthly_income), sideHourlyRateCents: nullableMoneyCents(d.side_hourly_rate_cents, d.side_hourly_rate), sideWeeklyHoursHundredths: sideHours, allocationMode: stringValue(d.allocation_mode, "percent") as BudgetSettingsRecord["allocationMode"], needsPercentHundredths: needsPercent, wantsPercentHundredths: wantsPercent, savingsPercentHundredths: savingsPercent, needsAmountCents: nullableMoneyCents(d.needs_amount_cents, d.needs_amount), wantsAmountCents: nullableMoneyCents(d.wants_amount_cents, d.wants_amount), savingsAmountCents: nullableMoneyCents(d.savings_amount_cents, d.savings_amount) }
}

export function rehydrateFinancialState(records: Iterable<DecryptedFinancialRecord>): RehydratedFinancialState {
  const state: RehydratedFinancialState = { transactions: [], pendingTransactions: [], tags: [], contexts: [], cards: [], budgets: [], recurringRules: [], recurringOccurrences: [], funds: [], fundLedgerEntries: [], savingsPlans: [], closeouts: [], closeoutAllocations: [], importRuns: [] }
  // Every id a transaction can be referred to by: fund withdrawals name it by record id or source id.
  const transactionIds = new Map<string, TransactionRecord>()
  for (const record of records) {
    const family = canonicalRecordFamily(record.family)
    try {
      switch (family) {
        case "pending_transaction": {
          const d = record.data as RecordDataByFamily["pending_transaction"]
          if (typeof d.date !== "string") throw new Error("INVALID_PENDING_DATE")
          if (typeof d.captured_at !== "string" || new Date(d.captured_at).toISOString() !== d.captured_at) throw new Error("INVALID_CAPTURE_TIME")
          if (d.amount_cents != null && (typeof d.amount_cents !== "number" || !Number.isSafeInteger(d.amount_cents))) throw new Error("INVALID_PENDING_AMOUNT")
          const pending = createPendingTransaction(record.envelope.record_id, { date: d.date, amount: d.amount_cents == null ? null : formatMoneyCents(d.amount_cents), description: d.description, category: d.category as PendingTransaction["category"], tagId: d.tag_id, cardId: d.card_id, contextId: d.context_id, isSplit: d.is_split, notes: d.notes }, new Date(d.captured_at))
          state.pendingTransactions.push(pending)
          break
        }
        case "transaction": {
          const item = transaction(record)
          state.transactions.push(item)
          for (const id of [record.envelope.record_id, record.sourceId, record.data.id]) if (id != null && id !== "") transactionIds.set(String(id), item)
          break
        }
        case "taxonomy_tag": state.tags.push(taxonomy(record)); break
        case "taxonomy_context": state.contexts.push(taxonomy(record)); break
        case "taxonomy_card": state.cards.push(taxonomy(record)); break
        case "budget_version": state.budgets.push(budget(record)); break
        case "recurring_series": state.recurringRules.push({ ...(record.data as RecordDataByFamily["recurring_series"]), id: record.data.id ?? record.sourceId, source_id: record.sourceId }); break
        case "recurring_occurrence": state.recurringOccurrences.push({ ...record.data, id: record.data.id ?? record.sourceId }); break
        case "fund": state.funds.push(record.data); break
        case "fund_ledger_entry": state.fundLedgerEntries.push(record.data as RecordDataByFamily["fund_ledger_entry"]); break
        case "savings_plan":
        case "savings_plan_allocation": state.savingsPlans.push(record.data); break
        case "month_closeout": state.closeouts.push(record.data); break
        case "closeout_allocation": state.closeoutAllocations.push(record.data as RecordDataByFamily["closeout_allocation"]); break
        case "import_run": state.importRuns.push(record.data); break
        default: throw new Error(`ENCRYPTED_RECORD_FAMILY_UNSUPPORTED:${record.family}`)
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("ENCRYPTED_RECORD_FAMILY_UNSUPPORTED:")) throw error
      throw new Error(`ENCRYPTED_RECORD_REHYDRATION_FAILED:${record.family}:${record.sourceId}`, { cause: error })
    }
  }
  // Legacy recurring relationships are stored in the occurrence collection;
  // older transaction rows may not carry a source/recurring ID themselves.
  // Reconcile both legacy numeric IDs and encrypted migration IDs before any
  // derived aggregation (Insights, Overview) runs.
  const occurrenceFor = referenceIndex(state.recurringOccurrences, (occurrence) => occurrence.transaction_id)
  for (const transaction of state.transactions) {
    const occurrence = occurrenceFor(transaction.id)
    if (occurrence) {
      transaction.source = "recurring"
      transaction.recurringExpenseId = relationshipId(occurrence.recurring_expense_id)
    }
  }
  const recurringAmounts = new Map(state.recurringRules.map((raw) => [String(raw.id ?? ""), moneyCents(raw.amount_cents, raw.amount)]))
  for (const item of state.transactions) {
    if (item.amountCents <= 0 && item.source === "recurring" && item.recurringExpenseId) {
      const amountCents = recurringAmounts.get(item.recurringExpenseId) ?? 0
      if (amountCents > 0) item.amountCents = amountCents
    }
  }
  // What each purchase's fund paid: the withdrawals linked to it.
  applyFundWithdrawals(state.fundLedgerEntries as Array<Record<string, unknown>>, (id) => transactionIds.get(id))
  return state
}
