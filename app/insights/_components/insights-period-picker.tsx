"use client"

import { PeriodStepper } from "@/components/budget/month-selector"
import { HideAmountsButton } from "@/components/privacy/amount"
import { cn } from "@/lib/utils"
import {
  canStepInsightsPeriodForward,
  insightsPeriodKinds,
  insightsPeriodLabel,
  stepInsightsPeriod,
  switchInsightsPeriod,
  type InsightsPeriod,
} from "../_lib/insights-period"

/** Arrows step through periods; the tabs set how long a period is. */
export function InsightsPeriodPicker({ period, today, onChange }: { period: InsightsPeriod; today: string; onChange: (period: InsightsPeriod) => void }) {
  const canGoForward = canStepInsightsPeriodForward(period, today)
  const unit = period.kind === "month" ? "month" : period.kind === "year" ? "year" : "period"

  return (
    <div className="space-y-3">
      {/* The same stepper and row as Overview: the period centred, the eye on the right. */}
      <div className="relative">
        <PeriodStepper
          label={<><span className="sr-only">Insights, </span>{insightsPeriodLabel(period)}</>}
          onPrevious={() => onChange(stepInsightsPeriod(period, -1))}
          onNext={() => onChange(stepInsightsPeriod(period, 1))}
          canGoNext={canGoForward}
          unit={unit}
          as="h1"
        />
        <HideAmountsButton className="absolute top-1/2 right-0 -mr-2 -translate-y-1/2" />
      </div>
      <div role="tablist" aria-label="Period length" className="grid h-9 grid-cols-4 rounded-full bg-muted p-[3px]">
        {insightsPeriodKinds.map(({ kind, label }) => {
          const selected = period.kind === kind
          return (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(switchInsightsPeriod(period, kind, today))}
              className={cn(
                "cursor-pointer rounded-full text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                selected ? "bg-card font-semibold text-foreground shadow-sm" : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
