"use client"

import Link from "next/link"
import { withFrom } from "@/lib/navigation/origin"
import type { ReactNode } from "react"
import { ChevronRight, HandCoins, PiggyBank } from "lucide-react"
import { owedSummaryLine, type OwedSummary } from "@/lib/domain/financial/split"
import { formatCurrency, formatCurrencyCents, formatWholeDollars } from "@/lib/formatters"
import type { PartRow } from "@/lib/domain/financial/activity"
import type { Category } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

const PART_COLORS: Record<Category, string> = { needs: "bg-needs", wants: "bg-wants", savings: "bg-savings" }

/**
 * The month at a glance, straight on the page: what reached the budget against the whole budget, a bar by part,
 * and one line for Needs, Wants and Savings in whole dollars, so it fits a phone (each filters to itself). When funds paid for some of the month's
 * purchases, a quiet link says how much, and filters to them.
 */
export function MonthSummary({ monthWord, total, budget, parts, fundPaid, onPart, onFundPaid }: {
  monthWord: string
  total: string
  /** The month's whole budget, or null without a full plan. */
  budget: string | null
  parts: PartRow[]
  fundPaid: { total: string; count: number } | null
  onPart: (category: Category) => void
  onFundPaid: () => void
}) {
  return (
    <section aria-label={`Spent in ${monthWord}`} className="grid gap-2.5" data-testid="activity-month-summary">
      <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
        <span className="text-[34px] font-bold leading-[40px] tracking-tight" data-testid="activity-month-total"><Amount>{formatCurrency(total)}</Amount></span>
        <span className="text-[15px] text-muted-foreground">{budget === null ? "spent" : <>spent of <Amount>{formatCurrency(budget)}</Amount></>}</span>
      </p>
      <div aria-hidden="true" className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-muted">
        {parts.map((part) => <span key={part.category} className={PART_COLORS[part.category]} style={{ width: `${part.share}%` }} />)}
      </div>
      <div className="-mt-1 flex flex-wrap justify-between gap-x-3">
        {parts.map((part) => (
          <button
            key={part.category}
            type="button"
            aria-label={`Show ${part.label} only`}
            onClick={() => onPart(part.category)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[13px] transition-opacity hover:opacity-70"
            data-testid={`activity-part-${part.category}`}
          >
            <span aria-hidden="true" className={cn("size-2 rounded-[2px]", PART_COLORS[part.category])} />
            <span className="text-muted-foreground">{part.label}</span>
            <span className="font-semibold tabular-nums"><Amount>{formatWholeDollars(part.spent)}</Amount></span>
          </button>
        ))}
      </div>
      {fundPaid && (
        <button type="button" onClick={onFundPaid} aria-label="Paid from funds" className="-mt-2 inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 justify-self-start text-[13px] text-muted-foreground transition-colors hover:text-foreground" data-testid="activity-fund-paid">
          <PiggyBank className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate"><span className="font-semibold tabular-nums text-foreground"><Amount>{formatCurrency(fundPaid.total)}</Amount></span> from funds · {fundPaid.count} {fundPaid.count === 1 ? "purchase" : "purchases"} · not in {monthWord}’s budget</span>
          <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
        </button>
      )}
    </section>
  )
}

/** With a filter on: the total for what you picked, its share of the part, and a way to compare in Insights. */
export function FilteredSummaryCard({ title, total, line, onClear, children }: { title: string; total: string; line: string; onClear: () => void; children?: ReactNode }) {
  return (
    <section aria-label="Matching" className="rounded-2xl bg-card px-4 py-3.5" data-testid="activity-filtered-summary">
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

/** Money owed to you on split purchases, across months: a row above the list that opens Owed to you. */
export function OwedRow({ summary }: { summary: OwedSummary }) {
  return (
    <Link href={withFrom("/transactions/owed", "activity")} aria-label="Owed to you" className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/50" data-testid="activity-owed">
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200"><HandCoins className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">Owed to you</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{owedSummaryLine(summary)}</span>
      </span>
      <span className="text-[15px] font-semibold tabular-nums"><Amount>{formatCurrencyCents(summary.totalCents)}</Amount></span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}
