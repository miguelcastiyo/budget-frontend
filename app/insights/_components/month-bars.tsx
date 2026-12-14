import { ChevronRight } from "lucide-react"
import type { InsightsMonthBar } from "@/lib/domain/financial/app-types"
import { formatShortCurrency } from "@/lib/insights"
import { cn } from "@/lib/utils"
import { monthShortLabel } from "../_lib/insights-copy"
import { amountOf, InsightsSection, money } from "./insights-section"
import { Amount } from "@/components/privacy/amount"
import { useHideAmounts } from "@/components/privacy/hide-amounts-provider"

const CHART_HEIGHT = 128

/**
 * Needs and Wants per month as stacked bars, with a mark for each month's
 * planned Needs + Wants. The month in progress is drawn lighter.
 */
export function MonthBarsSection({ title, bars, onSeeMore }: { title: string; bars: InsightsMonthBar[]; onSeeMore?: () => void }) {
  const { label } = useHideAmounts()
  const closed = bars.filter((bar) => !bar.in_progress)
  const totals = bars.map((bar) => amountOf(bar.needs) + amountOf(bar.wants))
  if (bars.length < 2 || totals.every((total) => total === 0)) return null
  const scale = Math.max(...totals, ...bars.map((bar) => amountOf(bar.budget)))
  const average = closed.length === 0 ? null : closed.reduce((sum, bar) => sum + amountOf(bar.needs) + amountOf(bar.wants), 0) / closed.length
  const hasBudget = bars.some((bar) => bar.budget != null)
  const overMonths = closed.filter((bar) => bar.budget != null && amountOf(bar.needs) + amountOf(bar.wants) > amountOf(bar.budget))
  const columns = { gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }
  const summary = bars.map((bar, index) => `${monthShortLabel(bar.month)} ${money(totals[index])}${bar.in_progress ? " so far" : ""}`).join(", ")

  return (
    <InsightsSection title={title} aside={average != null ? `avg ${money(Math.round(average))}` : undefined}>
      <div role="img" aria-label={label(`Spending by month: ${summary}`)} className="mt-4">
        <div className={cn("grid items-end", bars.length > 8 ? "gap-1" : "gap-2.5")} style={{ ...columns, height: CHART_HEIGHT }}>
          {bars.map((bar, index) => {
            const needs = amountOf(bar.needs)
            const wants = amountOf(bar.wants)
            const budget = bar.budget == null ? null : amountOf(bar.budget)
            return (
              <div key={bar.month} className="relative flex h-full flex-col justify-end">
                {budget != null && budget > 0 && (
                  <span className="absolute inset-x-0 h-0 border-t-[1.5px] border-dashed border-muted-foreground/70" style={{ bottom: (budget / scale) * CHART_HEIGHT }} />
                )}
                <span className={cn("flex flex-col overflow-hidden rounded-t-md rounded-b-[2px]", bar.in_progress && "opacity-55")} style={{ height: scale > 0 ? Math.max(totals[index] > 0 ? 2 : 0, (totals[index] / scale) * CHART_HEIGHT) : 0 }}>
                  <span className="bg-wants" style={{ height: `${totals[index] > 0 ? (wants / totals[index]) * 100 : 0}%` }} />
                  <span className="bg-needs" style={{ height: `${totals[index] > 0 ? (needs / totals[index]) * 100 : 0}%` }} />
                </span>
              </div>
            )
          })}
        </div>
        <div className={cn("mt-1.5 grid", bars.length > 8 ? "gap-1" : "gap-2.5")} style={columns} aria-hidden="true">
          {bars.map((bar, index) => (
            <span key={bar.month} className={cn("text-center text-[11px] leading-[14px] tabular-nums", bar.in_progress ? "font-semibold text-foreground" : "text-muted-foreground")}>
              {monthShortLabel(bar.month)}
              {bars.length <= 8 && <><br /><Amount>{formatShortCurrency(totals[index])}</Amount></>}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted-foreground" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-needs" />Needs</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-wants" />Wants</span>
        {hasBudget && <span className="flex items-center gap-1.5"><span className="w-3.5 border-t-[1.5px] border-dashed border-muted-foreground/70" />Budget</span>}
      </div>
      {overMonths.length > 0 && (
        <p className="mt-2 text-[13px] leading-snug">
          Over budget in {overMonths.map((bar) => monthShortLabel(bar.month)).join(", ")}.
        </p>
      )}
      {onSeeMore && (
        <button
          type="button"
          onClick={onSeeMore}
          className="-mb-2 mt-2 flex min-h-11 w-full cursor-pointer items-center justify-between border-t border-border/60 text-sm font-semibold text-primary"
        >
          See 6 months and money kept
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      )}
    </InsightsSection>
  )
}
