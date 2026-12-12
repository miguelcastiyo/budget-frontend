"use client"

import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { formatCurrency } from "@/lib/formatters"
import { countLabel, type PartRow } from "@/lib/domain/financial/activity"
import type { Category } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"

const PART_COLORS: Record<Category, string> = { needs: "bg-needs", wants: "bg-wants", savings: "bg-savings" }

/** The month at a glance: what was spent, and each part against its budget. Tapping a part filters to it. */
export function MonthSummaryCard({ title, total, count, parts, onPart }: { title: string; total: string; count: number; parts: PartRow[]; onPart: (category: Category) => void }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-border/70 bg-card px-4 pb-2 pt-4" data-testid="activity-month-summary">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-medium text-muted-foreground">{title}</h2>
        <span className="text-xs text-muted-foreground">{countLabel(count)}</span>
      </div>
      <p className="mb-3 mt-1 text-[34px] font-bold leading-[38px] tracking-tight tabular-nums" data-testid="activity-month-total">{formatCurrency(total)}</p>
      <div aria-hidden="true" className="flex h-2.5 gap-[3px] overflow-hidden rounded-full bg-muted">
        {parts.map((part) => <span key={part.category} className={PART_COLORS[part.category]} style={{ width: `${part.share}%` }} />)}
      </div>
      <div className="mt-1.5 flex gap-2">
        {parts.map((part) => (
          <button
            key={part.category}
            type="button"
            aria-label={`Show ${part.label} only`}
            onClick={() => onPart(part.category)}
            className="min-w-0 flex-1 cursor-pointer rounded-lg py-2 text-left transition-colors hover:bg-accent/50"
            data-testid={`activity-part-${part.category}`}
          >
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span aria-hidden="true" className={cn("size-2 rounded-[2px]", PART_COLORS[part.category])} />
              {part.label}
            </span>
            <span className="mt-0.5 block text-base font-semibold tabular-nums">{formatCurrency(part.spent)}</span>
            {part.budget !== null && <span className="block text-[11px] tabular-nums text-muted-foreground">of {formatCurrency(part.budget)}</span>}
          </button>
        ))}
      </div>
    </section>
  )
}

/** With a filter on: the total for what you picked, its share of the part, and a way to compare in Insights. */
export function FilteredSummaryCard({ title, total, line, onClear }: { title: string; total: string; line: string; onClear: () => void }) {
  return (
    <section aria-label="Matching" className="rounded-2xl border border-border/70 bg-card px-4 py-3.5" data-testid="activity-filtered-summary">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-medium text-muted-foreground">{title}</h2>
        <button type="button" onClick={onClear} className="-my-1.5 cursor-pointer py-1.5 text-[13px] font-semibold">Clear</button>
      </div>
      <p className="mt-0.5 text-[28px] font-bold leading-8 tabular-nums">{formatCurrency(total)}</p>
      <p className="mt-1 text-[13px] text-muted-foreground">{line}</p>
      <Link href="/insights" className="mt-2.5 flex min-h-8 items-center justify-between border-t border-border/70 pt-2.5 text-[13px] font-semibold">
        How this compares in Insights
        <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
      </Link>
    </section>
  )
}
