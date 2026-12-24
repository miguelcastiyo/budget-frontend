"use client"

import { formatCurrency } from "@/lib/formatters"
import { dayLabel, groupTotal } from "@/lib/domain/financial/activity"
import { monthAndYear } from "@/lib/month-labels"
import type { Transaction, TransactionSummary } from "@/lib/domain/financial/app-types"
import { Amount } from "@/components/privacy/amount"
import { TransactionRow, type ListSelection } from "@/components/budget/transaction-row"

/** A hairline above a row, starting where its text does (past the 36px tile), as between rows of one group. */
export const INSET_DIVIDER = "relative before:pointer-events-none before:absolute before:left-16 before:right-0 before:top-0 before:border-t before:border-border/70"

function groupBy(transactions: Transaction[], keyOf: (transaction: Transaction) => string): Array<[string, Transaction[]]> {
  const groups = new Map<string, Transaction[]>()
  for (const transaction of transactions) {
    const key = keyOf(transaction)
    groups.set(key, [...(groups.get(key) ?? []), transaction])
  }
  return [...groups.entries()]
}

/**
 * The list, straight on the page: by day with each day's total, or by month with a count and total for search
 * across months. Group totals come from the summary, so a day cut by paging still shows its full total.
 * Rows run 16px past the column on each side, so their text lines up with the page's.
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
  const groups = groupBy(transactions, (transaction) => (groupByMonth ? transaction.date.slice(0, 7) : transaction.date))
  return (
    <section aria-label={label} className="-mx-4 grid gap-3.5">
      {groups.map(([key, items]) => {
        const total = groupTotal(groupByMonth ? summary.by_month : summary.by_day, key)
        return (
          <div key={key}>
            <h3 className="flex justify-between px-4 pb-1 text-[13px] font-semibold text-muted-foreground">
              <span>{groupByMonth ? monthAndYear(key) : dayLabel(key, today)}</span>
              {total && <span className="tabular-nums">{groupByMonth && <>{total.count} · </>}<Amount>{formatCurrency(total.total)}</Amount></span>}
            </h3>
            {items.map((transaction, index) => (
              <TransactionRow key={transaction.id} transaction={transaction} withDate={groupByMonth} onSelect={onSelect} selection={selection} className={index > 0 ? INSET_DIVIDER : undefined} />
            ))}
          </div>
        )
      })}
    </section>
  )
}
