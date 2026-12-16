"use client"

import { format } from "date-fns"

export function monthValueFromParts(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`
}

export const monthPickerMonths = Array.from({ length: 12 }, (_, index) => ({
  index,
  label: format(new Date(2026, index, 1), "MMM"),
}))
