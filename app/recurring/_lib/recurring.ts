"use client"

import { format } from "date-fns"
import { asNumber, toDecimalString } from "@/lib/income-breakdown"

/** "1725.00" from what the amount field holds; "0.00" for nothing or less. */
export function formatRecurringAmount(value: string): string {
  if (asNumber(value) <= 0) {
    return "0.00"
  }

  return toDecimalString(value)
}

export function monthValueFromParts(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`
}

export const monthPickerMonths = Array.from({ length: 12 }, (_, index) => ({
  index,
  label: format(new Date(2026, index, 1), "MMM"),
}))
