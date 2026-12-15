"use client"

import { Check, FileDown, FileText, HandCoins, PiggyBank, Repeat, Split } from "lucide-react"
import { SplitChip, SplitOfLine } from "@/components/budget/split-chip"
import { formatCurrency, getCategoryColorClass } from "@/lib/formatters"
import { getTagIcon } from "@/lib/tag-icons"
import { dayLabel, groupTotal, monthName, shortDate } from "@/lib/domain/financial/activity"
import type { Transaction, TransactionMark, TransactionSummary } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"
import { useRecentlyAddedTransactionId } from "@/components/budget/transaction-sheet-provider"

const MARK_ICONS: Record<TransactionMark, { icon: typeof Repeat; label: string }> = {
  recurring: { icon: Repeat, label: "Recurring" },
  split: { icon: Split, label: "Split" },
  note: { icon: FileText, label: "Has a note" },
  imported: { icon: FileDown, label: "Imported" },
  fund: { icon: PiggyBank, label: "Paid from a fund" },
  owed: { icon: HandCoins, label: "Owed to you" },
}

export function transactionMarks(transaction: Transaction): TransactionMark[] {
  const marks: TransactionMark[] = []
  if (transaction.recurring_expense_id || transaction.source === "recurring") marks.push("recurring")
  if (transaction.is_split) marks.push("split")
  if (transaction.notes?.trim()) marks.push("note")
  if (transaction.source === "import") marks.push("imported")
  if (transaction.fund_paid) marks.push("fund")
  return marks
}

/** Small icons for recurring, split, note, imported and paid from a fund, each with a name for screen readers. */
export function TransactionMarks({ transaction }: { transaction: Transaction }) {
  return (
    <>
      {transactionMarks(transaction).map((mark) => {
        const { icon: Icon, label } = MARK_ICONS[mark]
        return (
          <span key={mark} role="img" aria-label={label} title={label} className="inline-flex shrink-0 text-muted-foreground">
            <Icon className="size-3" aria-hidden="true" />
          </span>
        )
      })}
    </>
  )
}

/** "Dining out · Amex Gold", with the date first in search results. */
export function rowMeta(transaction: Transaction, withDate = false): string {
  return [withDate ? shortDate(transaction.date) : null, transaction.tag.name, transaction.card?.name, transaction.context?.name].filter(Boolean).join(" · ")
}

/** Rows become checkboxes while selecting several. */
export interface ListSelection {
  ids: ReadonlySet<string>
  onToggle: (transaction: Transaction) => void
}

export function ActivityRow({ transaction, withDate = false, onSelect, selection, className }: { transaction: Transaction; withDate?: boolean; onSelect: (transaction: Transaction) => void; selection?: ListSelection; className?: string }) {
  const TagIcon = getTagIcon(transaction.tag.name, transaction.tag.icon_key)
  const checked = selection ? selection.ids.has(transaction.id) : false
  // Just added from the sheet: tinted for a moment, so you see where it landed.
  const justAdded = useRecentlyAddedTransactionId() === transaction.id
  return (
    <button
      type="button"
      data-transaction-row="true"
      data-just-added={justAdded || undefined}
      role={selection ? "checkbox" : undefined}
      aria-checked={selection ? checked : undefined}
      onClick={() => (selection ? selection.onToggle(transaction) : onSelect(transaction))}
      className={cn("flex min-h-[60px] w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none duration-700", checked && "bg-secondary/70", justAdded && "bg-primary/10", className)}
    >
      {selection && (
        <span aria-hidden="true" className={cn("flex size-[22px] shrink-0 items-center justify-center rounded-[7px]", checked ? "bg-primary text-primary-foreground" : "border-2 border-muted-foreground/40")}>
          {checked && <Check className="size-3.5" strokeWidth={3} />}
        </span>
      )}
      <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", getCategoryColorClass(transaction.category))}>
        <TagIcon className="size-4 text-white" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{transaction.expense}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">{rowMeta(transaction, withDate)}</span>
          <TransactionMarks transaction={transaction} />
          <SplitChip split={transaction.split} />
        </span>
      </span>
      <span className="shrink-0 text-right text-[15px] font-semibold tabular-nums">
        <Amount>{formatCurrency(transaction.amount)}</Amount>
        <SplitOfLine split={transaction.split} />
      </span>
    </button>
  )
}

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
                <h3 className="text-[13px] font-semibold">{monthName(month)}</h3>
                {total && <span className="text-xs tabular-nums text-muted-foreground">{total.count} · <Amount>{formatCurrency(total.total)}</Amount></span>}
              </div>
              {items.map((transaction) => <ActivityRow key={transaction.id} transaction={transaction} withDate onSelect={onSelect} selection={selection} className="min-h-14 py-2" />)}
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
              {items.map((transaction) => <ActivityRow key={transaction.id} transaction={transaction} onSelect={onSelect} selection={selection} />)}
            </div>
          </div>
        )
      })}
    </section>
  )
}
