"use client"

import { formatCurrency } from "@/lib/formatters"
import { dayLabel, groupTotal } from "@/lib/domain/financial/activity"
import { monthAndYear } from "@/lib/month-labels"
import type { Transaction, TransactionSummary } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"
import { TransactionRow, type ListSelection } from "@/components/budget/transaction-row"

function groupBy(transactions: Transaction[], keyOf: (transaction: Transaction) => string): Array<[string, Transaction[]]> {
  const groups = new Map<string, Transaction[]>()
  for (const transaction of transactions) {
    const key = keyOf(transaction)
    groups.set(key, [...(groups.get(key) ?? []), transaction])
  }
  return [...groups.entries()]
}

/**
 * The list: by day with each day's total, or by month with a count and total for search across months.
 * Group totals come from the summary, so a day cut by paging still shows its full total.
 */
export function ActivityList({
  transactions,
  groupByMonth,
  summary,
  today,
  onSelect,
  selection,
  label = "Transactions",
}: {
  transactions: Transaction[]
  groupByMonth: boolean
  summary: TransactionSummary
  today: string
  onSelect: (transaction: Transaction) => void
  selection?: ListSelection
  label?: string
}) {
  if (groupByMonth) {
    return (
      <section aria-label={label} className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        {groupBy(transactions, (transaction) => transaction.date.slice(0, 7)).map(([month, items], index) => {
          const total = groupTotal(summary.by_month, month)
          return (
            <div key={month} className={cn(index > 0 && "border-t border-border/70")}>
              <div className="flex items-baseline justify-between px-4 pb-1.5 pt-3">
                <h3 className="text-[13px] font-semibold">{monthAndYear(month)}</h3>
                {total && <span className="text-xs tabular-nums text-muted-foreground">{total.count} · <Amount>{formatCurrency(total.total)}</Amount></span>}
              </div>
              {items.map((transaction) => <TransactionRow key={transaction.id} transaction={transaction} withDate onSelect={onSelect} selection={selection} className="min-h-14 py-2" />)}
            </div>
          )
        })}
      </section>
    )
  }

  return (
    <section aria-label={label} className="overflow-hidden rounded-2xl border border-border/70 bg-card">
      {groupBy(transactions, (transaction) => transaction.date).map(([date, items], index) => {
        const total = groupTotal(summary.by_day, date)
        return (
          <div key={date}>
            <div className={cn("flex justify-between bg-secondary/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground", index > 0 && "border-t border-border/70")}>
              <h3>{dayLabel(date, today)}</h3>
              {total && <span className="tabular-nums tracking-normal"><Amount>{formatCurrency(total.total)}</Amount></span>}
            </div>
            <div className="divide-y divide-border/70">
              {items.map((transaction) => <TransactionRow key={transaction.id} transaction={transaction} onSelect={onSelect} selection={selection} />)}
            </div>
          </div>
        )
      })}
    </section>
  )
}
