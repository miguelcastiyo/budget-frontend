"use client"

import Link from "next/link"
import { Card } from "@/components/ui/card"
import { formatCategory, formatSavingsCurrency, getCategoryColorClass } from "@/lib/formatters"
import { cn } from "@/lib/utils"
import { formatMonthValue } from "@/lib/date-filters"
import { Amount } from "@/components/privacy/amount"
import { useHideAmounts } from "@/components/privacy/hide-amounts-provider"
import type { BudgetRowView } from "../_lib/overview-view"
import { ProgressBar } from "./progress-bar"

const money = (cents: number) => formatSavingsCurrency(cents / 100)

const NOTE_DOT: Record<string, string> = {
  good: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  neutral: "bg-muted-foreground",
}

interface BudgetRowsProps {
  rows: BudgetRowView[]
  /** The "today" tick, 0-100, on the current month only. */
  marker: number | null
  categoryHref: (category: string) => string
  editHref: string
}

function rolloverText(rollover: { amountCents: number; fromMonth: string }) {
  return `Includes ${money(rollover.amountCents)} from ${formatMonthValue(rollover.fromMonth, { month: "long" }) ?? rollover.fromMonth}`
}

/** Needs, Wants and Savings as bars, one row each. A row opens Activity filtered to that category. */
export function BudgetRows({ rows, marker, categoryHref, editHref }: BudgetRowsProps) {
  const { label } = useHideAmounts()
  return (
    <Card className="gap-0 overflow-hidden border-0 py-0" role="region" aria-label="Budgets">
      <div className="flex items-center justify-between px-5 py-3.5">
        <h2 className="text-base font-semibold">Budgets</h2>
        <Link href={editHref} className="py-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground">Edit</Link>
      </div>
      {rows.map((row) => {
        const name = formatCategory(row.category)
        const headline = "text" in row.headline ? row.headline.text : `${money(row.headline.amountCents)} ${row.headline.label}`
        return (
          <Link
            key={row.category}
            href={categoryHref(row.category)}
            aria-label={label(`${name}: ${headline}, ${money(row.spentCents)} of ${money(row.budgetCents)}${row.rollover ? `, ${rolloverText(row.rollover)}` : ""}${row.note ? `, ${row.note.text}` : ""}. View ${name} transactions`)}
            className="block border-t border-border/60 px-5 py-3.5 transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <div className="flex items-center gap-2.5">
              <span className={cn("size-2.5 shrink-0 rounded-full", getCategoryColorClass(row.category))} aria-hidden="true" />
              <span className="text-[15px] font-semibold">{name}</span>
              <span className={cn("ml-auto text-[15px] font-semibold tabular-nums", row.isOver && "text-destructive")}><Amount>{headline}</Amount></span>
            </div>
            <div className="mt-2.5">
              <ProgressBar value={row.fillPercent} marker={marker} fillClassName={row.isOver ? "bg-destructive" : getCategoryColorClass(row.category)} />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-3 text-xs tabular-nums text-muted-foreground">
              <span><Amount>{`${money(row.spentCents)} of ${money(row.budgetCents)}`}</Amount></span>
              {row.note && (
                <span className="flex items-center gap-1.5">
                  <span className={cn("size-1.5 rounded-full", NOTE_DOT[row.note.tone])} aria-hidden="true" />
                  <Amount>{row.note.text}</Amount>
                </span>
              )}
            </div>
            {row.rollover && <p className="mt-1 text-xs text-muted-foreground"><Amount>{rolloverText(row.rollover)}</Amount></p>}
          </Link>
        )
      })}
    </Card>
  )
}
