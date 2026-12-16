"use client"

import { useState } from "react"
import { ChevronDown, Repeat } from "lucide-react"
import { formatCurrency } from "@/lib/formatters"
import { comingUpLine } from "@/lib/domain/financial/activity"
import { monthAndYear } from "@/lib/month-labels"
import type { Transaction } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { TransactionRow } from "@/components/budget/transaction-row"
import { Amount } from "@/components/privacy/amount"

/**
 * Recurring bills due this month and not logged yet: one row with their total that opens into the bills,
 * so they stay out of the list of what was spent.
 */
export function ComingUpRow({ items, total, month, isCurrentMonth, onSelect }: { items: Transaction[]; total: string; month: string; isCurrentMonth: boolean; onSelect: (transaction: Transaction) => void }) {
  const [open, setOpen] = useState(false)
  if (items.length === 0) return null
  const title = isCurrentMonth ? "Coming up this month" : `Not logged in ${monthAndYear(month)}`
  return (
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card" data-testid="activity-coming-up">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${title}, ${items.length} ${items.length === 1 ? "bill" : "bills"}`}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 py-2.5 pl-3 pr-3.5 text-left"
      >
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-secondary text-muted-foreground">
          <Repeat className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{title}</span>
          <span className="mt-px block truncate text-xs text-muted-foreground">{comingUpLine(items.map((item) => item.expense))}</span>
        </span>
        <span className="text-[15px] font-semibold tabular-nums"><Amount>{formatCurrency(total)}</Amount></span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <div className="divide-y divide-border/70 border-t border-border/70">
          {items.map((item) => <TransactionRow key={item.id} transaction={item} withDate onSelect={onSelect} />)}
        </div>
      )}
    </section>
  )
}
