import { PiggyBank } from "lucide-react"
import { Card } from "@/components/ui/card"
import type { InsightsMetricsResponse } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { compareWithUsual, headlineLabel, usualExplanation } from "../_lib/insights-copy"
import { amountOf, money } from "./insights-section"
import { Amount } from "@/components/privacy/amount"

/** The first card: what was spent, how that compares with usual, and what was set aside. */
export function SpendingHeadline({ data, singleMonth, periodLabel }: { data: InsightsMetricsResponse; singleMonth: boolean; periodLabel: string }) {
  const spent = amountOf(data.total_spend)
  const savings = amountOf(data.savings)
  const upcoming = amountOf(data.upcoming)
  const usual = data.usual ? amountOf(data.usual.amount) : null
  const comparison = usual == null ? null : compareWithUsual(spent, usual)
  const scale = Math.max(spent, usual ?? 0)
  const pointInMonth = data.status === "current" ? "by this point in the month" : "for a month"

  return (
    <Card role="region" aria-label="Spending summary" className="min-w-0 gap-0 border-0 p-5 shadow-sm">
      <p className="text-[13px] font-medium text-muted-foreground">{headlineLabel({ from: data.date_from, to: data.date_to, through: data.through, status: data.status, singleMonth })}</p>
      <p className="mt-1.5 text-[40px] font-bold leading-[44px] tracking-tight tabular-nums"><Amount>{money(data.total_spend)}</Amount></p>

      {comparison && usual != null ? (
        <p className="mt-1 text-[15px] leading-snug">
          {comparison.kind === "same" ? (
            <>About your usual {pointInMonth}.</>
          ) : (
            <>
              <span className={cn("font-semibold tabular-nums", comparison.kind === "less" ? "text-success" : "text-destructive")}>
                <Amount>{money(comparison.amount)}</Amount> {comparison.kind}
              </span>{" "}
              than your usual {pointInMonth}.
            </>
          )}
        </p>
      ) : !singleMonth && data.months_in_range > 1 ? (
        <p className="mt-1 text-[15px] text-muted-foreground">
          About <span className="font-semibold tabular-nums text-foreground"><Amount>{money(spent / data.months_in_range)}</Amount></span> a month across {periodLabel}.
        </p>
      ) : null}

      {usual != null && scale > 0 && (
        <div className="mt-4 grid gap-2" aria-hidden="true">
          <ComparisonBar label="This month" amount={spent} scale={scale} strong />
          <ComparisonBar label="Usual" amount={usual} scale={scale} />
        </div>
      )}

      {(savings > 0 || upcoming > 0 || data.usual) && <div className="my-3.5 h-px bg-border/60" />}
      {savings > 0 && (
        <p className="flex items-center gap-2 text-sm">
          <PiggyBank className="size-[17px] shrink-0 text-savings" aria-hidden="true" />
          <span>
            You also put <span className="font-semibold tabular-nums"><Amount>{money(data.savings)}</Amount></span> toward savings.
          </span>
        </p>
      )}
      {(data.usual || upcoming > 0) && (
        <p className={cn("text-xs leading-relaxed text-muted-foreground", savings > 0 && "mt-1.5")}>
          {data.usual && <>{usualExplanation({ throughDay: data.usual.through_day, months: data.usual.months })} </>}
          {upcoming > 0 ? <>Not counted yet: <span className="tabular-nums"><Amount>{money(data.upcoming)}</Amount></span> dated later, like bills not due yet.</> : <>Savings aren&apos;t counted as spending.</>}
        </p>
      )}
    </Card>
  )
}

function ComparisonBar({ label, amount, scale, strong = false }: { label: string; amount: number; scale: number; strong?: boolean }) {
  return (
    <div className={cn("grid grid-cols-[5rem_minmax(0,1fr)_4.5rem] items-center gap-2.5 text-xs", strong ? "font-semibold" : "text-muted-foreground")}>
      <span>{label}</span>
      <span className="h-2 rounded-full bg-muted">
        <span className={cn("block h-full rounded-full", strong ? "bg-primary" : "bg-muted-foreground/35")} style={{ width: `${Math.min(100, (amount / scale) * 100)}%` }} />
      </span>
      <span className="text-right tabular-nums"><Amount>{money(amount)}</Amount></span>
    </div>
  )
}
