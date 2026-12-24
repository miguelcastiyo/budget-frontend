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
import { INSET_DIVIDER } from "./activity-list"

/**
 * Recurring bills due this month and not logged yet: the list's first group, drawn as not logged (a dashed
 * tile), with their total. Its one row opens into the bills, so they stay apart from what was spent.
 */
export function ComingUpRow({ items, total, month, isCurrentMonth, onSelect }: { items: Transaction[]; total: string; month: string; isCurrentMonth: boolean; onSelect: (transaction: Transaction) => void }) {
  const [open, setOpen] = useState(false)
  if (items.length === 0) return null
  const title = isCurrentMonth ? "Coming up" : `Not logged in ${monthAndYear(month)}`
  const bills = `${items.length} ${items.length === 1 ? "bill" : "bills"}`
  return (
    <section aria-label={title} data-testid="activity-coming-up">
      <h3 className="flex justify-between px-4 pb-1 text-[13px] font-semibold text-muted-foreground">
        <span>{title}</span>
        <span className="tabular-nums"><Amount>{formatCurrency(total)}</Amount></span>
      </h3>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${title}, ${bills}`}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/50"
      >
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-dashed border-muted-foreground/50 text-muted-foreground">
          <Repeat className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-muted-foreground">{comingUpLine(items.map((item) => item.expense))}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{bills} not logged yet</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <div>
          {items.map((item) => <TransactionRow key={item.id} transaction={item} withDate onSelect={onSelect} className={INSET_DIVIDER} />)}
        </div>
      )}
    </section>
  )
}
