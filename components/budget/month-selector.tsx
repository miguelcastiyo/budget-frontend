"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  compareMonthKeys,
  formatMonthLabel,
  getCurrentMonthKey,
  getNextMonthKey,
  getPreviousMonthKey,
} from "@/lib/date-filters"

interface MonthSelectorProps {
  currentMonth: string // Format: "2024-03"
  onChange: (month: string) => void
  allowFuture?: boolean
  /** The latest month the forward arrow reaches; defaults to this month unless `allowFuture`. */
  maxMonth?: string
}

export function MonthSelector({ currentMonth, onChange, allowFuture = false, maxMonth }: MonthSelectorProps) {
  const lastMonth = maxMonth ?? getCurrentMonthKey()
  const nextMonth = getNextMonthKey(currentMonth)
  const canGoForward = (allowFuture && !maxMonth) || compareMonthKeys(nextMonth, lastMonth) <= 0
  const monthLabel = formatMonthLabel(currentMonth) ?? currentMonth

  return (
    <div className="flex items-center justify-center gap-4">
      <Button
        variant="ghost"
        size="icon"
        className="h-9 w-9 rounded-full"
        onClick={() => onChange(getPreviousMonthKey(currentMonth))}
      >
        <ChevronLeft className="h-5 w-5" />
        <span className="sr-only">Previous month</span>
      </Button>

      <h2 className="text-lg font-semibold min-w-[160px] text-center">
        {monthLabel}
      </h2>

      <Button
        variant="ghost"
        size="icon"
        className="h-9 w-9 rounded-full"
        onClick={() => {
          if (!canGoForward) {
            return
          }

          onChange(nextMonth)
        }}
        disabled={!canGoForward}
      >
        <ChevronRight className="h-5 w-5" />
        <span className="sr-only">Next month</span>
      </Button>
    </div>
  )
}
