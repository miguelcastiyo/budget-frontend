import Link from "next/link"
import { ChevronRight, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatusPill } from "@/app/settings/_components/settings-row"
import type { BudgetSettingsResolvedResponse } from "@/lib/domain/financial/app-types"
import type { ChangeRow } from "@/lib/domain/financial/budget-plan"
import { formatMonthLabel } from "@/lib/date-filters"
import { formatCurrency } from "@/lib/formatters"
import { Amount } from "@/components/privacy/amount"

export function RolloverCard({ rolloverIn }: { rolloverIn: NonNullable<BudgetSettingsResolvedResponse["rollover_in"]> }) {
  const parts = (["needs", "wants", "savings"] as const)
    .filter((category) => Number(rolloverIn[category]) > 0)
    .map((category) => `${formatCurrency(Number(rolloverIn[category]))} to ${category[0].toUpperCase()}${category.slice(1)}`)
  return (
    <section role="note" aria-label="Rolled over" className="rounded-2xl border border-border/70 bg-card px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-semibold">Rolled over from {formatMonthLabel(rolloverIn.from_month) ?? rolloverIn.from_month}</p>
        <p className="text-[15px] font-semibold tabular-nums">+<Amount>{formatCurrency(Number(rolloverIn.total))}</Amount></p>
      </div>
      <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">
        {parts.join(", ")}. Added on top of this month&apos;s budget; reopening that month takes it back out.
      </p>
    </section>
  )
}

export function ChangesList({ rows }: { rows: ChangeRow[] }) {
  if (rows.length === 0) return null
  return (
    <section aria-labelledby="budget-changes-heading" className="space-y-1.5">
      <h2 id="budget-changes-heading" className="px-1 text-[13px] font-semibold text-muted-foreground">Changes</h2>
      <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
        {rows.map((row) => (
          <li key={row.month}>
            <Link
              href={`/settings/budget?month=${row.month}`}
              className="flex min-h-[60px] items-center gap-3 px-4 py-2 transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{row.label}</span>
                <span className="mt-0.5 block truncate text-xs tabular-nums text-muted-foreground"><Amount>{row.plan}</Amount></span>
              </span>
              {row.tag && <StatusPill tone={row.tag === "Scheduled" ? "warn" : "ok"}>{row.tag}</StatusPill>}
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function EmptyPlan({ monthLabel, onSetUp }: { monthLabel: string; onSetUp: () => void }) {
  return (
    <section aria-labelledby="budget-empty-heading" className="flex flex-col gap-3.5 rounded-2xl border border-border/70 bg-card px-4 py-5">
      <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-xl bg-secondary/70 text-muted-foreground"><Wallet className="size-[22px]" /></span>
      <div>
        <h2 id="budget-empty-heading" className="text-xl font-bold">No plan for {monthLabel} yet</h2>
        <p className="mt-1.5 text-sm leading-5 text-muted-foreground">
          Enter your monthly take-home pay and how to split it. Overview then shows what&apos;s left in each part of your budget.
        </p>
      </div>
      <div className="rounded-xl bg-background px-3.5 py-3">
        <p className="mb-2 text-[13px] font-semibold">A common start</p>
        <div aria-hidden="true" className="flex h-2 gap-[3px] overflow-hidden rounded-full">
          <span className="w-1/2 bg-needs" /><span className="w-[30%] bg-wants" /><span className="w-[20%] bg-savings" />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Needs 50% · Wants 30% · Savings 20%. You can change it before saving.</p>
      </div>
      <Button type="button" className="h-12 rounded-full text-base" onClick={onSetUp}>Set up your plan</Button>
    </section>
  )
}
