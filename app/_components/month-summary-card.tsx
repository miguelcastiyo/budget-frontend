"use client"

import { Check, ChevronRight, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { formatSavingsCurrency } from "@/lib/formatters"
import { formatDateValue, formatMonthValue } from "@/lib/date-filters"
import { getAllocationTypeLabel } from "@/lib/month-closeout"
import { cn } from "@/lib/utils"
import type { MonthCloseoutAllocation } from "@/lib/domain/financial/app-types"
import type { MonthResult, SummaryView } from "../_lib/overview-view"
import { ProgressBar } from "./progress-bar"
import { Amount } from "@/components/privacy/amount"

const money = (cents: number) => formatSavingsCurrency(cents / 100)

interface MonthSummaryCardProps {
  month: string
  view: SummaryView
  onSetBudget: () => void
  onCloseMonth: () => void
  onViewCloseout: () => void
  onReviewCloseout: () => void
}

/** The first card on Overview: what is left this month, or how a finished month came out. */
export function MonthSummaryCard({ month, view, onSetBudget, onCloseMonth, onViewCloseout, onReviewCloseout }: MonthSummaryCardProps) {
  const monthName = formatMonthValue(month, { month: "long" }) ?? month

  if (view.kind === "no_budget") {
    return (
      <Card className="flex-row flex-wrap items-center justify-between gap-4 border-0 p-5" role="region" aria-label="Month summary">
        <div>
          <h2 className="text-lg font-semibold">{monthName} budget</h2>
          <p className="text-sm text-muted-foreground">Not set</p>
        </div>
        <Button type="button" className="rounded-full" onClick={onSetBudget}>Set budget</Button>
      </Card>
    )
  }

  if (view.kind === "future") {
    return (
      <SummaryShell label="Budget" aside={`Starts ${formatMonthValue(month, { month: "short" }) ?? month} 1`}>
        <BigAmount><Amount>{money(view.budgetCents)}</Amount></BigAmount>
        <p className="mt-0.5 text-[15px] text-muted-foreground">{monthName} hasn&apos;t started yet.</p>
      </SummaryShell>
    )
  }

  if (view.kind === "current") {
    const isOver = view.leftCents < 0
    const daysLabel = view.daysRemaining === 1 ? "Last day" : `${view.daysRemaining} days to go`
    return (
      <SummaryShell label={isOver ? "Over budget" : "Left this month"} aside={daysLabel}>
        <BigAmount className={isOver ? "text-destructive" : undefined}><Amount>{money(Math.abs(view.leftCents))}</Amount></BigAmount>
        {!isOver && view.dailyCents !== null && (
          <p className="mt-0.5 text-[15px] text-muted-foreground">
            About <span className="font-semibold tabular-nums text-foreground"><Amount>{money(view.dailyCents)}</Amount></span> a day
          </p>
        )}
        <div className="mt-2">
          <ProgressBar value={view.spentPercent} marker={view.elapsedPercent} showMarkerLabel size="md" fillClassName={isOver ? "bg-destructive" : "bg-primary"} />
        </div>
        <div className="mt-2 flex justify-between text-xs tabular-nums text-muted-foreground">
          <span><Amount>{money(view.spentCents)}</Amount> spent</span>
          <span>of <Amount>{money(view.budgetCents)}</Amount></span>
        </div>
        {view.pace && (
          <>
            <Divider />
            <div className="flex items-center gap-2 text-sm">
              <span className={cn("size-2 shrink-0 rounded-full", view.pace.status === "over" ? "bg-warning" : "bg-success")} aria-hidden="true" />
              <span className="font-medium tabular-nums">
                <Amount>{view.pace.status === "on"
                  ? "On pace"
                  : `${money(Math.abs(view.pace.deltaCents))} ${view.pace.status === "over" ? "over" : "under"} today's pace`}</Amount>
              </span>
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">Pace <Amount>{money(view.pace.expectedCents)}</Amount></span>
            </div>
          </>
        )}
      </SummaryShell>
    )
  }

  const { result, closed, closeAction } = view
  const isSpentOver = view.spentCents > view.budgetCents
  return (
    <SummaryShell
      label={resultLabel(result)}
      aside={closed ? <ClosedChip closedAt={closed.closedAt} stale={closed.stale} /> : "Month ended"}
    >
      <BigAmount className={result.type === "deficit" ? "text-destructive" : undefined}><Amount>{money(result.amountCents)}</Amount></BigAmount>
      <p className="mt-0.5 text-[15px] tabular-nums text-muted-foreground">
        Spent <span className="font-semibold text-foreground"><Amount>{money(view.spentCents)}</Amount></span> of <Amount>{money(view.budgetCents)}</Amount>
      </p>
      <div className="mt-4">
        <ProgressBar value={view.spentPercent} size="md" fillClassName={isSpentOver ? "bg-destructive" : "bg-primary"} />
      </div>

      {closeAction && (
        <>
          <Divider />
          {closeAction === "reclose" && <p className="mb-3 text-center text-sm text-muted-foreground">{monthName} was reopened for review.</p>}
          <Button type="button" className="h-12 w-full rounded-full text-[15px] font-semibold" onClick={onCloseMonth}>
            Close {monthName}
          </Button>
        </>
      )}

      {closed && (
        <>
          <Divider />
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-muted-foreground"><Amount>{allocationHeading(result)}</Amount></p>
            <button
              type="button"
              onClick={closed.stale ? onReviewCloseout : onViewCloseout}
              className="-my-3 inline-flex min-h-11 cursor-pointer items-center gap-0.5 text-[13px] font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {closed.stale ? "Review closeout" : "View closeout"}
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
          {closed.allocations.length > 0 ? (
            <ul className="mt-1">
              {closed.allocations.map((allocation) => (
                <li key={allocation.id} className="flex items-center gap-2.5 py-1.5 text-sm">
                  <span className="size-2 shrink-0 rounded-full bg-savings" aria-hidden="true" />
                  <span className="min-w-0 truncate">{allocationName(allocation)}</span>
                  <span className="ml-auto font-semibold tabular-nums"><Amount>{formatSavingsCurrency(allocation.amount)}</Amount></span>
                </li>
              ))}
            </ul>
          ) : result.type !== "balanced" ? (
            <p className="mt-1 text-sm text-muted-foreground">Nothing assigned yet.</p>
          ) : null}
        </>
      )}
    </SummaryShell>
  )
}

function SummaryShell({ label, aside, children }: { label: string; aside: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="gap-0 border-0 p-5" role="region" aria-label="Month summary">
      <div className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
        <span className="font-medium">{label}</span>
        {typeof aside === "string" ? <span>{aside}</span> : aside}
      </div>
      {children}
    </Card>
  )
}

function BigAmount({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("mt-1.5 text-[2.5rem] font-bold leading-[2.75rem] tracking-tight tabular-nums", className)}>{children}</p>
}

function Divider() {
  return <div className="my-4 h-px bg-border/60" aria-hidden="true" />
}

function ClosedChip({ closedAt, stale }: { closedAt: string; stale: boolean }) {
  const closedDate = closedAt ? formatDateValue(closedAt, { month: "short", day: "numeric" }, "") : ""
  if (stale) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/80 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
        <TriangleAlert className="size-3.5" aria-hidden="true" />
        Changed since closing
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
      <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
      {closedDate ? `Closed ${closedDate}` : "Closed"}
    </span>
  )
}

function resultLabel(result: MonthResult): string {
  return result.type === "surplus" ? "Under plan" : result.type === "deficit" ? "Over plan" : "On plan"
}

function allocationHeading(result: MonthResult): string {
  if (result.type === "surplus") return `Where the ${money(result.amountCents)} went`
  if (result.type === "deficit") return `How the ${money(result.amountCents)} was covered`
  return "Closeout"
}

function allocationName(allocation: MonthCloseoutAllocation): string {
  if (allocation.allocation_type === "rollover" && allocation.category && allocation.target_month) {
    const category = `${allocation.category[0].toUpperCase()}${allocation.category.slice(1)}`
    return `${formatMonthValue(allocation.target_month, { month: "long" }) ?? allocation.target_month} ${category}`
  }
  return allocation.fund_name?.trim() || allocation.label?.trim() || getAllocationTypeLabel(allocation.allocation_type)
}
