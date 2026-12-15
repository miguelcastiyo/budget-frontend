"use client"

import type { CSSProperties } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { TransactionRow } from "@/components/budget/transaction-row"
import { getLocalDateKey } from "@/lib/date-filters"
import { dayLabel } from "@/lib/domain/financial/activity"
import type { Transaction } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"

interface TransactionListProps {
  transactions: Transaction[]
  title: string
  onViewAll: () => void
  /** Opens the transaction's detail tray, the same one Activity opens. */
  onTransactionClick: (transaction: Transaction) => void
  className?: string
  style?: CSSProperties
  emptyTitle?: string
  emptyDescription?: string
  emptyActionLabel?: string
  onEmptyAction?: () => void
}

function groupByDate(transactions: Transaction[]): Array<[string, Transaction[]]> {
  const groups = new Map<string, Transaction[]>()
  for (const transaction of transactions) groups.set(transaction.date, [...(groups.get(transaction.date) ?? []), transaction])
  return [...groups.entries()]
}

/**
 * A short list of transactions in a card (Overview's Recent), grouped by day like Activity and built from
 * the same rows. Day totals are left out: a short list may hold only part of a day.
 */
export function TransactionList({
  transactions,
  title,
  onViewAll,
  onTransactionClick,
  className,
  style,
  emptyTitle = "No transactions found",
  emptyDescription = "Add a transaction to start tracking your spending.",
  emptyActionLabel = "Add Transaction",
  onEmptyAction,
}: TransactionListProps) {
  const today = getLocalDateKey()
  const header = (
    <div className="flex items-center justify-between border-b border-border/50 px-5 py-3">
      <h3 className="text-base font-semibold">{title}</h3>
      {transactions.length > 0 && (
        <button type="button" onClick={onViewAll} className="cursor-pointer text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
          See All
        </button>
      )}
    </div>
  )

  if (transactions.length === 0) {
    return (
      <Card className={cn("overflow-hidden border-0 shadow-sm", className)} style={style}>
        {header}
        <div className="p-8 text-center">
          <p className="text-sm font-medium text-foreground">{emptyTitle}</p>
          <p className="mt-1 text-sm text-muted-foreground">{emptyDescription}</p>
          {onEmptyAction && <Button type="button" size="sm" onClick={onEmptyAction} className="mt-4 rounded-full px-4">{emptyActionLabel}</Button>}
        </div>
      </Card>
    )
  }

  return (
    <Card className={cn("flex flex-col overflow-hidden border-0 shadow-sm", className)} style={style}>
      {header}
      <section aria-label={title}>
        {groupByDate(transactions).map(([date, items], index) => (
          <div key={date}>
            <div className={cn("bg-secondary/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground", index > 0 && "border-t border-border/70")}>
              <h4>{dayLabel(date, today)}</h4>
            </div>
            <div className="divide-y divide-border/70">
              {items.map((transaction) => <TransactionRow key={transaction.id} transaction={transaction} onSelect={onTransactionClick} />)}
            </div>
          </div>
        ))}
      </section>
    </Card>
  )
}
