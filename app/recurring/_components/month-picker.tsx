"use client"

import { useState } from "react"
import { format } from "date-fns"
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { getCurrentMonthKey, parseMonthKey } from "@/lib/date-filters"
import { cn } from "@/lib/utils"
import { monthPickerMonths, monthValueFromParts } from "../_lib/recurring"

interface MonthPickerProps {
  id?: string
  value: string
  onChange: (next: string) => void
  placeholder: string
  className?: string
  allowClear?: boolean
  disabled?: boolean
  minMonth?: string
}

export function MonthPicker({
  id,
  value,
  onChange,
  placeholder,
  className,
  allowClear = false,
  disabled = false,
  minMonth,
}: MonthPickerProps) {
  const selectedMonth = parseMonthKey(value)
  const displayLabel = selectedMonth ? format(selectedMonth, "MMMM yyyy") : placeholder
  const currentMonthValue = getCurrentMonthKey()
  const initialYear = selectedMonth?.getFullYear() ?? parseMonthKey(currentMonthValue)?.getFullYear() ?? new Date().getFullYear()
  const [visibleYear, setVisibleYear] = useState(initialYear)
  const [open, setOpen] = useState(false)

  // Follow the selected month's year when the value changes. Compared as a string: the parsed
  // Date is new on every render, which would undo the year arrows straight away.
  const [followedValue, setFollowedValue] = useState(value)
  if (value !== followedValue) {
    setFollowedValue(value)
    const parsed = parseMonthKey(value)
    if (parsed) setVisibleYear(parsed.getFullYear())
  }

  return (
    <div className="space-y-1">
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-label={`Select month. Current selection: ${displayLabel}`}
        className={cn("h-10 justify-start rounded-xl text-left font-normal", !selectedMonth && "text-muted-foreground", className)}
        onClick={() => setOpen(true)}
      >
        <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="truncate">{displayLabel}</span>
      </Button>

      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Select month"
        description="Choose which month to view."
        mobileSize="compact"
        desktopClassName="sm:w-[min(calc(100dvw-2rem),22rem)] sm:max-w-[22rem]"
        bodyClassName="px-4 py-4 sm:px-5 sm:py-5"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" size="icon-sm" className="rounded-full" aria-label="Previous year" onClick={() => setVisibleYear((year) => year - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <p className="text-sm font-semibold">{visibleYear}</p>
            <Button type="button" variant="ghost" size="icon-sm" className="rounded-full" aria-label="Next year" onClick={() => setVisibleYear((year) => year + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {monthPickerMonths.map((monthOption) => {
              const monthValue = monthValueFromParts(visibleYear, monthOption.index)
              const isSelected = value === monthValue
              const isCurrent = currentMonthValue === monthValue
              const isBeforeMinimum = minMonth != null && monthValue < minMonth

              return (
                <button
                  key={monthValue}
                  type="button"
                  aria-pressed={isSelected}
                  disabled={isBeforeMinimum}
                  onClick={() => {
                    onChange(monthValue)
                    setOpen(false)
                  }}
                  className={cn(
                    "h-11 rounded-xl border text-sm font-medium transition-colors",
                    isSelected ? "border-primary bg-primary text-primary-foreground shadow-sm" : isBeforeMinimum ? "cursor-default border-border/40 bg-muted/10 text-muted-foreground/40" : "border-border/60 bg-muted/20 text-foreground hover:bg-muted/60",
                    isCurrent && !isSelected && "border-primary/40"
                  )}
                >
                  {monthOption.label}
                </button>
              )
            })}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="ghost"
              className="h-10 rounded-xl text-sm text-muted-foreground"
              onClick={() => {
                const currentMonth = parseMonthKey(currentMonthValue)
                setVisibleYear(currentMonth?.getFullYear() ?? new Date().getFullYear())
                onChange(currentMonthValue)
                setOpen(false)
              }}
            >
              Current month
            </Button>
            {allowClear && value ? (
              <Button
                type="button"
                variant="ghost"
                className="h-10 rounded-xl text-sm text-muted-foreground"
                onClick={() => {
                  onChange("")
                  setOpen(false)
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </div>
      </ResponsiveDialog>
    </div>
  )
}
