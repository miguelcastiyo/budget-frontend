"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { TransactionDetailSheet } from "@/components/budget/transaction-detail-sheet"
import { MarkPaidBackSheet } from "@/components/budget/mark-paid-back-sheet"
import { useTransactionSheet } from "@/components/budget/transaction-sheet-provider"
import { ErrorDialog, transactionError, type ErrorDialogState } from "@/components/common/error-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { getLocalDateKey } from "@/lib/date-filters"
import { monthFilters, moreLikeThisLine, recurringScheduleLine } from "@/lib/domain/financial/activity"
import type { RecurringExpense, Transaction, TransactionSummary, TransactionsPage } from "@/lib/domain/financial/app-types"
import type { FundDelete } from "@/lib/domain/financial/fund-paid"

/**
 * The transaction detail tray for Overview's Recent: the same tray Activity opens, with Edit, Delete,
 * Mark paid back and More like this. Tag, Card and More like this go to Activity filtered for the month.
 */
export function OverviewTransactionTray({
  transaction,
  onClose,
  month,
  recurring,
  onChanged,
}: {
  transaction: Transaction | null
  onClose: () => void
  month: string
  recurring: RecurringExpense[] | null
  /** After an edit, a delete or a paid back: the transaction as it is now, or null once deleted. */
  onChanged: (transaction: Transaction | null) => void
}) {
  const router = useRouter()
  const authority = useFinancialAuthority()
  const { openEdit } = useTransactionSheet()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [paidBackFor, setPaidBackFor] = useState<Transaction | null>(null)
  const [moreLikeThis, setMoreLikeThis] = useState<{ id: string; summary: TransactionSummary } | null>(null)
  const [error, setError] = useState<ErrorDialogState | null>(null)
  const today = getLocalDateKey()

  // "More like this": the transaction's tag in the month Overview shows.
  useEffect(() => {
    if (!transaction || transaction.is_projected) return
    let current = true
    const target = transaction
    void Promise.resolve()
      .then(() => authority.getTransactionsPage({ ...monthFilters(month, "exclude"), tag_ids: target.tag.id }, 1) as Promise<TransactionsPage>)
      .then((page) => { if (current) setMoreLikeThis({ id: target.id, summary: page.summary }) })
      .catch(() => undefined)
    return () => { current = false }
  }, [authority, month, transaction])

  const showInActivity = (filter: Record<string, string>) => {
    onClose()
    router.push(`/transactions?${new URLSearchParams({ ...filter, month }).toString()}`)
  }

  const handleDelete = async (transactionId: string, fundDelete?: FundDelete) => {
    if (!transaction || transaction.id !== transactionId) return
    setDeletingId(transactionId)
    try {
      await authority.deleteTransaction(transaction, fundDelete)
      onClose()
      onChanged(null)
    } catch (err) {
      setError(transactionError(err, "Unable to delete transaction"))
    } finally {
      setDeletingId(null)
    }
  }

  const rule = transaction?.recurring_expense_id
    ? recurring?.find((item) => item.id === transaction.recurring_expense_id || item.series_id === transaction.recurring_expense_id)
    : null

  return (
    <>
      <ErrorDialog error={error} onOpenChange={(open) => { if (!open) setError(null) }} />
      <TransactionDetailSheet
        transaction={transaction}
        open={!!transaction}
        onOpenChange={(open) => { if (!open) onClose() }}
        onEdit={(target) => {
          onClose()
          openEdit(target, onChanged)
        }}
        onDelete={(transactionId, fundDelete) => void handleDelete(transactionId, fundDelete)}
        isDeleting={deletingId !== null && deletingId === transaction?.id}
        onFilterTag={(tag) => showInActivity({ tag_id: tag.id })}
        onFilterCard={(card) => showInActivity({ card_id: card.id })}
        moreLikeThis={transaction ? {
          line: moreLikeThisLine(transaction.tag.name, moreLikeThis?.id === transaction.id ? moreLikeThis.summary : null, month, today),
          onSelect: () => showInActivity({ tag_id: transaction.tag.id }),
        } : null}
        recurringLine={recurringScheduleLine(rule)}
        onMarkPaidBack={(target) => { onClose(); setPaidBackFor(target) }}
        from="overview"
      />
      <MarkPaidBackSheet
        transaction={paidBackFor}
        open={!!paidBackFor}
        onOpenChange={(open) => { if (!open) setPaidBackFor(null) }}
        today={today}
        onDone={onChanged}
      />
    </>
  )
}
