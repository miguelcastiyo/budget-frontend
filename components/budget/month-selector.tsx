"use client"

import type { ReactNode } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { compareMonthKeys, getCurrentMonthKey } from "@/lib/date-filters"
import { cn } from "@/lib/utils"
import { addMonths, monthAbbrAndYear, monthAndYear } from "@/lib/month-labels"

interface PeriodStepperProps {
  label: ReactNode
  onPrevious: () => void
  onNext: () => void
  canGoNext: boolean
  /** Names the arrows: "Previous month", "Next year". */
  unit?: string
  /** `page`: centred at the top of a screen, the full label. `inline`: beside a page title, a short label. */
  size?: "page" | "inline"
  /** The label's element: a heading where it names the page, a span beside a page title. */
  as?: "h1" | "h2" | "span"
  className?: string
  labelTestId?: string
  /** Arrows only, for a page whose title already names the period: the label stays for screen readers. */
  hideLabel?: boolean
}

const arrowClass =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default disabled:text-muted-foreground/40 disabled:hover:bg-transparent"

/**
 * The app's one way of stepping through months (or periods): ‹ label ›, bare arrows with 44px targets,
 * the label in a fixed width so the arrows never move, and the forward arrow off past the last period.
 */
export function PeriodStepper({ label, onPrevious, onNext, canGoNext, unit = "month", size = "page", as: Label = "h2", className, labelTestId, hideLabel = false }: PeriodStepperProps) {
  return (
    <div data-period-stepper={size} className={cn("flex items-center", size === "page" ? "justify-center gap-1" : "gap-0", className)}>
      <button type="button" className={arrowClass} onClick={onPrevious} aria-label={`Previous ${unit}`}>
        <ChevronLeft className="size-5" aria-hidden="true" />
      </button>
      <Label
        data-testid={labelTestId}
        className={hideLabel ? "sr-only" : cn("truncate text-center text-[17px] font-semibold tabular-nums", size === "page" ? "min-w-[180px]" : "min-w-[84px] text-[15px]")}
      >
        {label}
      </Label>
      <button type="button" className={arrowClass} onClick={onNext} disabled={!canGoNext} aria-label={`Next ${unit}`}>
        <ChevronRight className="size-5" aria-hidden="true" />
      </button>
    </div>
  )
}

interface MonthSelectorProps {
  currentMonth: string // Format: "2024-03"
  onChange: (month: string) => void
  allowFuture?: boolean
  /** The latest month the forward arrow reaches; defaults to this month unless `allowFuture`. */
  maxMonth?: string
  size?: "page" | "inline"
  as?: "h1" | "h2" | "span"
  className?: string
  labelTestId?: string
  hideLabel?: boolean
}

/** `PeriodStepper` for a month key: "December 2026" at the top of a page, "Dec 2026" beside a title. */
export function MonthSelector({ currentMonth, onChange, allowFuture = false, maxMonth, size = "page", as, className, labelTestId, hideLabel }: MonthSelectorProps) {
  const lastMonth = maxMonth ?? getCurrentMonthKey()
  const nextMonth = addMonths(currentMonth, 1)
  const canGoForward = (allowFuture && !maxMonth) || compareMonthKeys(nextMonth, lastMonth) <= 0
  const label = size === "inline"
    ? monthAbbrAndYear(currentMonth)
    : monthAndYear(currentMonth)

  return (
    <PeriodStepper
      label={label}
      onPrevious={() => onChange(addMonths(currentMonth, -1))}
      onNext={() => { if (canGoForward) onChange(nextMonth) }}
      canGoNext={canGoForward}
      size={size}
      as={as ?? (size === "inline" ? "span" : "h2")}
      className={className}
      labelTestId={labelTestId}
      hideLabel={hideLabel}
    />
  )
}
