"use client"

import { useEffect, useState } from "react"
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react"
import { useResetOnOpen } from "@/hooks/use-reset-on-open"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { getCurrentMonthKey, parseMonthKey } from "@/lib/date-filters"
import { cn } from "@/lib/utils"
import { monthPickerMonths } from "../_lib/fund-view"
import { monthAndYear } from "@/lib/month-labels"

export function FundTargetMonthPicker({
  value,
  disabled = false,
  onChange,
}: {
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const currentMonth = getCurrentMonthKey()
  const selectedMonth = value || currentMonth
  const parsedMonth = parseMonthKey(selectedMonth) ?? parseMonthKey(currentMonth) ?? new Date()
  const selectedYear = parsedMonth.getFullYear()
  const [viewYear, setViewYear] = useState(selectedYear)
  const selectedLabel = value ? monthAndYear(value) : "No target month"

  useResetOnOpen(open, selectedYear, () => setViewYear(selectedYear))

  useEffect(() => {
    if (disabled && value) {
      onChange("")
    }
  }, [disabled, onChange, value])

  const selectMonth = (monthIndex: number) => {
    if (disabled) {
      return
    }

    onChange(`${viewYear}-${String(monthIndex + 1).padStart(2, "0")}`)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id="fund-target-month"
          type="button"
          variant="outline"
          disabled={disabled}
          className="h-11 w-full justify-start rounded-xl border-border/60 px-3 font-normal hover:border-foreground/20"
        >
          <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
          <span className={cn("truncate", !value && "text-muted-foreground")}>{selectedLabel}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(calc(100svw-2rem),24rem)] rounded-2xl p-4" align="start" avoidCollisions>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 rounded-full"
              onClick={() => setViewYear((year) => year - 1)}
              aria-label="Previous year"
            >
              <ChevronLeft className="size-5" />
            </Button>
            <p className="text-lg font-semibold text-foreground">{viewYear}</p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 rounded-full"
              onClick={() => setViewYear((year) => year + 1)}
              aria-label="Next year"
            >
              <ChevronRight className="size-5" />
            </Button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {monthPickerMonths.map((month, monthIndex) => {
              const monthKey = `${viewYear}-${String(monthIndex + 1).padStart(2, "0")}`
              const isSelected = value === monthKey
              const isCurrent = currentMonth === monthKey

              return (
                <Button
                  key={month}
                  type="button"
                  variant={isSelected ? "default" : "outline"}
                  className={cn(
                    "h-11 rounded-xl px-2 font-medium",
                    !isSelected && "border-border/60 bg-background hover:bg-muted/30",
                    isCurrent && !isSelected && "border-primary/40 text-foreground"
                  )}
                  aria-pressed={isSelected}
                  onClick={() => selectMonth(monthIndex)}
                >
                  {month}
                </Button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
            <p className="text-sm text-muted-foreground">
              {value ? `Target ${monthAndYear(value)}` : "Optional goal timing"}
            </p>
            <div className="flex shrink-0 flex-wrap items-center gap-1">
              <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => onChange(currentMonth)}>
                This month
              </Button>
              <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => onChange("")}>
                Clear
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
