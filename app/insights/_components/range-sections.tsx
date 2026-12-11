import type { InsightsMetricsResponse } from "@/lib/api/types"
import { formatCurrency } from "@/lib/formatters"
import { cn } from "@/lib/utils"
import { InsightsSection } from "./insights-section"

function numberFrom(value: string | number | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number.parseFloat(value ?? "0")
  return Number.isFinite(parsed) ? parsed : 0
}

function formatMoney(value: string | number | null | undefined): string {
  return formatCurrency(numberFrom(value))
}

function formatPercent(value: string | number | null | undefined): string {
  return `${Math.round(numberFrom(value))}%`
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(value, 100))
}

export function SpendingRhythmSection({ data }: { data: InsightsMetricsResponse }) {
  const points = data.monthly_spend_trend ?? []
  const maxSpend = Math.max(...points.map((point) => numberFrom(point.total_spend)), 0)

  if (data.months_in_range <= 1 || points.length <= 1) return null

  return (
    <InsightsSection title="Spending by month">
      <div className="mt-3 space-y-3">
        {points.map((point) => {
          const spend = numberFrom(point.total_spend)
          const width = maxSpend > 0 ? (spend / maxSpend) * 100 : 0

          return (
            <div key={point.month} className="grid min-w-0 grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3">
              <p className="text-xs font-medium text-muted-foreground">{formatMonthLabel(point.month)}</p>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary/70" style={{ width: `${clampPercent(width)}%` }} />
              </div>
              <p className="shrink-0 text-sm font-medium">{formatMoney(spend)}</p>
            </div>
          )
        })}
      </div>
    </InsightsSection>
  )
}

export function FixedVsFlexibleSection({ data }: { data: InsightsMetricsResponse }) {
  const recurring = numberFrom(data.recurring_vs_variable?.recurring)
  const variable = numberFrom(data.recurring_vs_variable?.variable)
  const total = recurring + variable
  const recurringPercent = total > 0 ? numberFrom(data.recurring_vs_variable?.recurring_percent) : 0
  const variablePercent = total > 0 ? numberFrom(data.recurring_vs_variable?.variable_percent) : 0

  return (
    <InsightsSection title="Fixed vs flexible" description="Recurring bills compared with everything else.">
      {total <= 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No spending in this period.</p>
      ) : (
        <div className="mt-3 space-y-4">
          <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="bg-primary/70" style={{ width: `${clampPercent(recurringPercent)}%` }} />
            <div className="bg-muted-foreground/35" style={{ width: `${clampPercent(variablePercent)}%` }} />
          </div>
          <div className="grid gap-3">
            <FixedFlexibleRow label="Recurring bills" amount={recurring} percent={recurringPercent} markerClassName="bg-primary/70" />
            <FixedFlexibleRow label="Variable spending" amount={variable} percent={variablePercent} markerClassName="bg-muted-foreground/35" />
          </div>
        </div>
      )}
    </InsightsSection>
  )
}

function FixedFlexibleRow({
  label,
  amount,
  percent,
  markerClassName,
}: {
  label: string
  amount: number
  percent: number
  markerClassName: string
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <div className="min-w-0 flex items-center gap-2">
        <span className={cn("h-2.5 w-2.5 rounded-full", markerClassName)} />
        <p className="truncate text-sm font-medium">{label}</p>
      </div>
      <p className="shrink-0 text-sm text-muted-foreground">
        {formatMoney(amount)} · {formatPercent(percent)}
      </p>
    </div>
  )
}

function formatMonthLabel(value: string): string {
  const [yearRaw, monthRaw] = value.split("-")
  const year = Number(yearRaw)
  const month = Number(monthRaw) - 1
  if (!Number.isInteger(year) || !Number.isInteger(month)) {
    return value
  }

  return new Date(year, month, 1).toLocaleDateString("en-US", { month: "short" })
}
