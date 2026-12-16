import { monthDateRange } from "./clock"
import { resolvedAmounts, resolvedBudget } from "./budgets"
import { formatMoneyCents, parseMoneyCents } from "./money"
import { filterTransactions, transactionSummary } from "./transactions"
import type { BudgetSettingsRecord, TransactionRecord } from "./types"
import { sameRecurringReference } from "./recurring"
import type { Category } from "./app-types"
import { budgetRecords } from "./fund-paid"

const CATEGORIES: Category[] = ["needs", "wants", "savings"]

/** One month's budget, spending by category, progress through the month, and its latest purchases. */
export function monthOverview(input: { transactions: TransactionRecord[]; budgets: BudgetSettingsRecord[]; projectedRecurring?: TransactionRecord[]; month: string; currentDate: string; recentLimit?: number; rollovers?: { needs: number; wants: number; savings: number } }) {
  const range = monthDateRange(input.month)
  const recentTransactions = filterTransactions(input.transactions, { from: range.from, to: range.to, sort: "date_asc" }).filter((item) => item.source !== "recurring" || item.date <= input.currentDate)
  const existingRecurring = recentTransactions.filter((item) => item.source === "recurring")
  const projected = (input.projectedRecurring ?? []).filter((item) => !existingRecurring.some((existing) => existing.date === item.date && sameRecurringReference(existing.recurringExpenseId, item.recurringExpenseId)))
  // The budget sees each purchase less what a fund paid for it.
  const monthTransactions = budgetRecords([...recentTransactions, ...projected])
  const summary = transactionSummary(monthTransactions, {})
  const categories = CATEGORIES.map((category) => ({ category, total: formatMoneyCents(monthTransactions.filter((item) => item.category === category).reduce((sum, item) => sum + item.amountCents, 0)) }))
  let budget: ReturnType<typeof resolvedBudget> | null = null
  try { budget = resolvedBudget(input.budgets, input.month) } catch { budget = null }
  const base = budget ? resolvedAmounts(budget.settings) : null
  // Money rolled in from an earlier month's closeout adds to that category's budget.
  const withRollover = (category: Category) => formatMoneyCents(parseMoneyCents(base![category]) + (input.rollovers?.[category] ?? 0))
  const recent = [...recentTransactions].sort((a, b) => b.date.localeCompare(a.date) || b.createdSequence - a.createdSequence || a.id.localeCompare(b.id)).slice(0, input.recentLimit ?? 5)
  const monthProgress = input.currentDate < range.from ? "upcoming" as const : input.currentDate > range.to ? "past" as const : "current" as const
  return {
    month: input.month,
    budget: budget ? { ...budget, allocations: { needs: withRollover("needs"), wants: withRollover("wants"), savings: withRollover("savings") } } : null,
    summary,
    categories,
    monthProgress,
    recentTransactions: recent,
  }
}
