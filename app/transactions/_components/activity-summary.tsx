"use client"

import Link from "next/link"
import { withFrom } from "@/lib/navigation/origin"
import type { ReactNode } from "react"
import { ChevronRight, HandCoins, PiggyBank, X } from "lucide-react"
import { oldSplitsLine, owedSummaryLine, type OwedSummary } from "@/lib/domain/financial/split"
import { formatCurrencyCents } from "@/lib/formatters"
import { formatCurrency } from "@/lib/formatters"
import { countLabel, type PartRow } from "@/lib/domain/financial/activity"
import type { Category } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

const PART_COLORS: Record<Category, string> = { needs: "bg-needs", wants: "bg-wants", savings: "bg-savings" }

/** The month at a glance: what was spent, and each part against its budget. Tapping a part filters to it. */
export function MonthSummaryCard({ title, total, count, parts, onPart }: { title: string; total: string; count: number; parts: PartRow[]; onPart: (category: Category) => void }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-border/70 bg-card px-4 pb-2 pt-4" data-testid="activity-month-summary">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-medium text-muted-foreground">{title}</h2>
        <span className="text-xs text-muted-foreground">{countLabel(count)}</span>
      </div>
      <p className="mb-3 mt-1 text-[34px] font-bold leading-[38px] tracking-tight tabular-nums" data-testid="activity-month-total"><Amount>{formatCurrency(total)}</Amount></p>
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
            <span className="mt-0.5 block text-base font-semibold tabular-nums"><Amount>{formatCurrency(part.spent)}</Amount></span>
            {part.budget !== null && <span className="block text-[11px] tabular-nums text-muted-foreground">of <Amount>{formatCurrency(part.budget)}</Amount></span>}
          </button>
        ))}
      </div>
    </section>
  )
}

/** With a filter on: the total for what you picked, its share of the part, and a way to compare in Insights. */
export function FilteredSummaryCard({ title, total, line, onClear, children }: { title: string; total: string; line: string; onClear: () => void; children?: ReactNode }) {
  return (
    <section aria-label="Matching" className="rounded-2xl border border-border/70 bg-card px-4 py-3.5" data-testid="activity-filtered-summary">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-medium text-muted-foreground">{title}</h2>
        <button type="button" onClick={onClear} className="-my-1.5 cursor-pointer py-1.5 text-[13px] font-semibold">Clear</button>
      </div>
      <p className="mt-0.5 text-[28px] font-bold leading-8 tabular-nums"><Amount>{formatCurrency(total)}</Amount></p>
      <p className="mt-1 text-[13px] text-muted-foreground">{line}</p>
      {children}
      <Link href="/insights" className="mt-2.5 flex min-h-8 items-center justify-between border-t border-border/70 pt-2.5 text-[13px] font-semibold">
        How this compares in Insights
        <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
      </Link>
    </section>
  )
}

/** The month's purchases funds paid for: they are spending, but not on this month's budget. */
export function FundPaidRow({ total, count, monthWord, onSelect }: { total: string; count: number; monthWord: string; onSelect: () => void }) {
  return (
    <button type="button" onClick={onSelect} aria-label="Paid from funds" className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl border border-border/70 bg-card px-3 py-2.5 text-left" data-testid="activity-fund-paid">
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-secondary/70 text-muted-foreground"><PiggyBank className="size-[17px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">Paid from funds</span>
        <span className="block text-xs text-muted-foreground">{count} {count === 1 ? "purchase" : "purchases"} · not in {monthWord}’s budget</span>
      </span>
      <span className="text-[15px] font-semibold tabular-nums"><Amount>{formatCurrency(total)}</Amount></span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  )
}

/** On one context's summary: what funds paid and what reached the budget, and the way to change it. */
export function ContextFundBlock({ total, fundPaidTotal, fundPaidCount, fundNames, onPay }: { total: string; fundPaidTotal: string; fundPaidCount: number; fundNames: string[]; onPay: () => void }) {
  // One fund by name; two or more as "2 funds", so the total is never put on one fund.
  const fundName = fundNames.length === 1 ? fundNames[0] : fundNames.length > 1 ? `${fundNames.length} funds` : null
  const paid = Number(fundPaidTotal)
  if (!(paid > 0)) {
    return (
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border/70 pt-3">
        <span className="text-[13px] leading-[18px] text-muted-foreground">All of it counts toward your budget</span>
        <button type="button" onClick={onPay} className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-secondary px-3.5 text-sm font-semibold">
          <PiggyBank className="size-4" aria-hidden="true" />Pay from a fund
        </button>
      </div>
    )
  }
  const budget = Math.max(Number(total) - paid, 0)
  const share = Number(total) > 0 ? Math.min((paid / Number(total)) * 100, 100) : 0
  return (
    <div className="mt-3 grid gap-2 border-t border-border/70 pt-3" data-testid="activity-context-fund">
      <div aria-hidden="true" className="flex h-2 gap-[3px] overflow-hidden rounded-full bg-muted">
        <span className="bg-savings" style={{ width: `${share}%` }} />
        <span className="flex-1 bg-wants" />
      </div>
      <div className="flex justify-between text-[13px]"><span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[2px] bg-savings" />Paid from {fundName ?? "funds"}</span><span className="font-semibold tabular-nums"><Amount>{formatCurrency(fundPaidTotal)}</Amount></span></div>
      <div className="flex justify-between text-[13px]"><span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[2px] bg-wants" />In your budget</span><span className="font-semibold tabular-nums"><Amount>{formatCurrency(budget.toFixed(2))}</Amount></span></div>
      <button type="button" onClick={onPay} className="flex min-h-8 cursor-pointer items-center justify-between text-left text-[13px] font-semibold">
        {fundPaidCount} paid from {fundName ?? "funds"} · Change
        <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
      </button>
    </div>
  )
}

/** Money owed to you on split purchases, across months: opens Owed to you. */
export function OwedRow({ summary }: { summary: OwedSummary }) {
  return (
    <Link href={withFrom("/transactions/owed", "activity")} aria-label="Owed to you" className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border/70 bg-card px-3 py-2.5 text-left" data-testid="activity-owed">
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200"><HandCoins className="size-[17px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">Owed to you</span>
        <span className="block text-xs text-muted-foreground">{owedSummaryLine(summary)}</span>
      </span>
      <span className="text-[15px] font-semibold tabular-nums"><Amount>{formatCurrencyCents(summary.totalCents)}</Amount></span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}

/** Old splits (Split before shares) that still need a share: a way to finish them, dismissible. */
export function OldSplitsBanner({ count, onDismiss }: { count: number; onDismiss: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-border/70 bg-card py-1.5 pl-3 pr-1.5" data-testid="activity-old-splits">
      <Link href={withFrom("/transactions/splits", "activity")} className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-[13px]">
        <span className="min-w-0 flex-1"><span className="font-semibold">{oldSplitsLine(count)}</span><span className="text-muted-foreground"> · Finish</span></span>
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
      <button type="button" onClick={onDismiss} aria-label="Dismiss old splits" className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent/60"><X className="size-4" aria-hidden="true" /></button>
    </div>
  )
}
