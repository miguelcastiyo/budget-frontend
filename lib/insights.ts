import type { InsightsDayOfWeekSpendItem } from "@/lib/domain/financial/app-types"
import { formatCurrency } from "@/lib/formatters"

export function formatShortCurrency(value: number): string {
  if (!Number.isFinite(value)) {
    return "$0"
  }

  if (value >= 1000) {
    return `$${(value / 1000).toFixed(1)}k`
  }

  return formatCurrency(value)
}

export function dayLabel(day: InsightsDayOfWeekSpendItem["day"]): string {
  return day.slice(0, 3).toUpperCase()
}
