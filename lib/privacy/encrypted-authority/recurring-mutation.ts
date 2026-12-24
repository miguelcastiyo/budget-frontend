import { ApiError } from "@/lib/api/core"
import { FinancialDomainError } from "@/lib/domain/financial/errors"
import { getCurrentMonthKey, getLocalDateKey } from "@/lib/date-filters"
import { existingTransactionForOccurrence, generatedTransaction, planMaterialization, recurringRuleFromRaw, sameRecurringReference, type RecurringOccurrence } from "@/lib/domain/financial/recurring"
import type { TransactionRecord } from "@/lib/domain/financial/types"
import type { EncryptedFinancialAuthority } from "./authority"
import { createDeterministicEncryptedRecordId } from "../encrypted-records/crypto"
import { validateRecurringRule } from "@/lib/domain/financial/recurring-validation"

export type RecurringMaterializationResult =
  | { status: "not_needed"; month: string; created_count: 0 }
  | { status: "completed" | "conflict_retried"; month: string; created_count: number }
  | { status: "failed"; month: string; created_count: 0; code: string }

async function postRecurringOccurrences(authority: EncryptedFinancialAuthority, month: string): Promise<RecurringMaterializationResult> {
  const state = authority.getState()
  const rules = state.recurringRules.map((raw) => recurringRuleFromRaw(raw, month))
  for (const rule of rules) if (rule.isActive && !rule.isDeleted) validateRecurringRule(rule, state)
  const existing: RecurringOccurrence[] = state.recurringOccurrences.map((raw) => ({
    id: String(raw.id ?? ""),
    recurringExpenseId: String(raw.recurring_expense_id ?? ""),
    occurrenceMonth: String(raw.occurrence_month ?? "").slice(0, 7) + "-01",
    dueDate: String(raw.due_date ?? ""),
    transactionId: String(raw.transaction_id ?? ""),
  }))
  const transactions: TransactionRecord[] = state.transactions.map((raw) => ({
    id: String(raw.id ?? ""), userId: "authority-user", date: raw.date, expense: raw.expense,
    amountCents: raw.amountCents, category: raw.category, isSplit: raw.isSplit, notes: raw.notes,
    source: raw.source, recurringExpenseId: raw.recurringExpenseId, importFingerprint: raw.importFingerprint,
    tagId: raw.tagId, contextId: raw.contextId, cardId: raw.cardId, isDeleted: raw.isDeleted, createdSequence: 0,
  }))
  const planned = planMaterialization(rules, month, existing, transactions, getCurrentMonthKey(), getLocalDateKey())
  if (planned.length === 0) return { status: "not_needed", month, created_count: 0 }
  const creates = (await Promise.all(planned.map(async (occurrence) => {
    const rule = rules.find((item) => sameRecurringReference(item.id, occurrence.recurringExpenseId))
    if (!rule) return []
    const transaction = generatedTransaction(rule, occurrence)
    // A rule created from an existing transaction links its first occurrence
    // directly to that seed transaction. The seed remains a manual row until
    // rehydration sees the occurrence link, so matching only source="recurring"
    // would create a duplicate for the first month.
    const existingTransaction = existingTransactionForOccurrence(transactions, occurrence, rule)
    const transactionId = existingTransaction?.id ?? await createDeterministicEncryptedRecordId(`recurring-transaction:${rule.id}:${occurrence.occurrenceMonth.slice(0, 7)}`)
    const occurrenceId = await createDeterministicEncryptedRecordId(`recurring-occurrence:${rule.id}:${occurrence.occurrenceMonth.slice(0, 7)}`)
    return [
      ...(existingTransaction ? [] : [{ id: transactionId, family: "transaction", data: { id: transactionId, date: transaction.date, expense: transaction.expense, amount_cents: transaction.amountCents, category: transaction.category, is_split: transaction.isSplit, split_total_cents: transaction.splitTotalCents ?? null, split_settle: transaction.splitSettle ?? null, split_paid_back_cents: transaction.splitPaidBackCents ?? null, split_paid_back_on: transaction.splitPaidBackOn ?? null, notes: null, source: "recurring", recurring_expense_id: rule.id, tag_id: rule.tagId ?? null, context_id: rule.contextId ?? null, card_id: rule.cardId ?? null, is_deleted: false } }]),
      { id: occurrenceId, family: "recurring_occurrence", data: { id: occurrenceId, recurring_expense_id: rule.id, occurrence_month: occurrence.occurrenceMonth, due_date: occurrence.dueDate, transaction_id: transactionId, is_deleted: false } },
    ]
  }))).flat()
  if (creates.length === 0) return { status: "not_needed", month, created_count: 0 }

  // Each freshly encrypted batch gets a new key. The record IDs carry the occurrence identity across devices.
  const result = await authority.commitSourceDiff({ creates, updates: [], tombstones: [] })
  return { status: result.idempotent ? "conflict_retried" : "completed", month, created_count: planned.length }
}

async function reconcileRecurringMaterialization(authority: EncryptedFinancialAuthority, month: string): Promise<RecurringMaterializationResult> {
  try {
    return await postRecurringOccurrences(authority, month).catch(async (error: unknown): Promise<RecurringMaterializationResult> => {
      if (!(error instanceof ApiError) || error.status !== 409
        || !["ENCRYPTED_RECORD_ALREADY_EXISTS", "ENCRYPTED_RECORD_TOMBSTONED", "ENCRYPTED_BATCH_IDEMPOTENCY_CONFLICT"].includes(error.error.code)) {
        throw error
      }

      // Another client may have posted only part of our plan. Replan from its committed records once.
      await authority.bootstrap()
      const result = await postRecurringOccurrences(authority, month)
      return { status: "conflict_retried", month, created_count: result.created_count }
    })
  } catch (error) {
    const code = error instanceof ApiError ? error.error.code
      : error instanceof FinancialDomainError ? error.code
        : error instanceof Error && error.message ? error.message.split(":")[0] : "RECURRING_MATERIALIZATION_FAILED"
    return { status: "failed", month, created_count: 0, code }
  }
}

const pendingMaterializations = new WeakMap<EncryptedFinancialAuthority, Map<string, Promise<RecurringMaterializationResult>>>()

export function materializeEncryptedRecurring(authority: EncryptedFinancialAuthority, month: string): Promise<RecurringMaterializationResult> {
  let months = pendingMaterializations.get(authority)
  if (!months) {
    months = new Map()
    pendingMaterializations.set(authority, months)
  }
  const existing = months.get(month)
  if (existing) return existing

  const pending = reconcileRecurringMaterialization(authority, month).finally(() => months.delete(month))
  months.set(month, pending)
  return pending
}
