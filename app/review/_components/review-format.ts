import { format } from "date-fns"
import type { Category } from "@/lib/domain/financial/app-types"
import { parseDateValue } from "@/lib/date-filters"
import { parseTypedMoneyCents } from "@/lib/domain/financial/money"
import { formatCurrencyCents as money } from "@/lib/formatters"

export const CATEGORIES: Array<{ value: Category; label: string; dot: string; selected: string }> = [
  { value: "needs", label: "Needs", dot: "bg-needs", selected: "border-needs bg-needs/15" },
  { value: "wants", label: "Wants", dot: "bg-wants", selected: "border-wants bg-wants/15" },
  { value: "savings", label: "Savings", dot: "bg-savings", selected: "border-savings bg-savings/15" },
]

export function categoryLabel(category: Category | ""): string {
  return CATEGORIES.find((item) => item.value === category)?.label ?? ""
}

/** "$1,234.50", "-$12.00" */
export { formatCurrencyCents as money } from "@/lib/formatters"

/** "Thu, Dec 10 · 8:42 AM" */
export function capturedLabel(capturedAt: string): string {
  const date = new Date(capturedAt)
  return Number.isNaN(date.getTime()) ? "" : format(date, "EEE, MMM d · h:mm a")
}

/** A draft's typed amount as money, or "" while it is not a valid amount. */
export function amountLabel(amount: string): string {
  const cents = parseTypedMoneyCents(amount)
  return cents === null || cents <= 0 ? "" : money(cents)
}

/** The local calendar day a capture was made, as yyyy-MM-dd. */
export function capturedDay(capturedAt: string): string {
  const date = new Date(capturedAt)
  return Number.isNaN(date.getTime()) ? "" : format(date, "yyyy-MM-dd")
}

/** "Thu, Dec 10" */
export function dayLabel(value: string): string {
  const date = parseDateValue(value)
  return date ? format(date, "EEE, MMM d") : value
}
