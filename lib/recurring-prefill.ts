// A new recurring bill, filled in from somewhere else (a subscription Insights
// found), passed to /settings/recurring?start=1 in the query string.

import type { Category } from "@/lib/api/types"

export interface RecurringPrefill {
  expense: string
  amount: string
  category: Category
  tag_id: string
  card_id: string
  billing_day: string
  starts_month: string
}

const CATEGORIES: Category[] = ["needs", "wants", "savings"]

export function recurringPrefillHref(input: { expense: string; amount: string; category: Category; tag_id: string; card_id: string; billing_day: number; starts_month: string }): string {
  const params = new URLSearchParams({ start: "1", expense: input.expense, amount: input.amount, category: input.category, billing_day: String(input.billing_day), starts_month: input.starts_month })
  if (input.tag_id) params.set("tag_id", input.tag_id)
  if (input.card_id) params.set("card_id", input.card_id)
  return `/settings/recurring?${params.toString()}`
}

/** The filled-in fields, or null when the query carries none. Bad values are dropped. */
export function recurringPrefillFromParams(params: { get: (key: string) => string | null }): Partial<RecurringPrefill> | null {
  const result: Partial<RecurringPrefill> = {}
  const expense = params.get("expense")?.trim()
  if (expense) result.expense = expense.slice(0, 255)
  const amount = params.get("amount")
  if (amount && /^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) > 0) result.amount = amount
  const category = params.get("category") as Category | null
  if (category && CATEGORIES.includes(category)) result.category = category
  const day = Number(params.get("billing_day"))
  if (Number.isInteger(day) && day >= 1 && day <= 31) result.billing_day = String(day)
  const month = params.get("starts_month")
  if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) result.starts_month = month
  const tag = params.get("tag_id")
  if (tag) result.tag_id = tag
  const card = params.get("card_id")
  if (card) result.card_id = card
  return Object.keys(result).length === 0 ? null : result
}
