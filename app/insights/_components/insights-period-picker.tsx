"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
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
      <div className="flex items-center justify-center gap-2">
        <Button variant="ghost" size="icon" className="size-11 rounded-full" onClick={() => onChange(stepInsightsPeriod(period, -1))}>
          <ChevronLeft className="size-5" aria-hidden="true" />
          <span className="sr-only">Previous {unit}</span>
        </Button>
        <h1 className="min-w-[190px] text-center text-lg font-semibold">
          <span className="sr-only">Insights, </span>
          {insightsPeriodLabel(period)}
        </h1>
        <Button variant="ghost" size="icon" className="size-11 rounded-full" disabled={!canGoForward} onClick={() => onChange(stepInsightsPeriod(period, 1))}>
          <ChevronRight className="size-5" aria-hidden="true" />
          <span className="sr-only">Next {unit}</span>
        </Button>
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
