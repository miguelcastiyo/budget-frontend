import { monthDateRange } from "./clock"
import { resolvedAmounts, resolvedBudget } from "./budgets"
import { formatMoneyCents, parseMoneyCents } from "./money"
import { filterTransactions, transactionSummary } from "./transactions"
import type { BudgetSettingsRecord, TransactionRecord } from "./types"
import { sameRecurringReference, type RecurringOccurrence } from "./recurring"
import { budgetRecords } from "./fund-paid"

export function monthOverview(input: { transactions: TransactionRecord[]; budgets: BudgetSettingsRecord[]; occurrences: RecurringOccurrence[]; projectedRecurring?: TransactionRecord[]; month: string; currentDate: string; recentLimit?: number; rollovers?: { needs: number; wants: number; savings: number } }) {
  const range = monthDateRange(input.month)
  const recentTransactions = filterTransactions(input.transactions, { from: range.from, to: range.to, sort: "date_asc" }).filter((item) => item.source !== "recurring" || item.date <= input.currentDate)
  const existingRecurring = recentTransactions.filter((item) => item.source === "recurring")
  const projected = (input.projectedRecurring ?? []).filter((item) => !existingRecurring.some((existing) => existing.date === item.date && sameRecurringReference(existing.recurringExpenseId, item.recurringExpenseId)))
  // The budget sees each purchase less what a fund paid for it.
  const monthTransactions = budgetRecords([...recentTransactions, ...projected])
  const fundPaid = recentTransactions.reduce((total, item) => total + Math.min(item.fundPaidCents ?? 0, item.amountCents), 0)
  const fundPaidCount = recentTransactions.filter((item) => (item.fundPaidCents ?? 0) > 0).length
  const summary = transactionSummary(monthTransactions, {})
  const categoryTotals = ["needs", "wants", "savings"].map((category) => ({ category, total: formatMoneyCents(monthTransactions.filter((item) => item.category === category).reduce((sum, item) => sum + item.amountCents, 0)) }))
  const tagTotals = [...new Set(monthTransactions.map((item) => item.tagId).filter(Boolean))]
    .map((tagId) => ({ tagId, totalCents: monthTransactions.filter((item) => item.tagId === tagId).reduce((sum, item) => sum + item.amountCents, 0) }))
    .sort((a, b) => b.totalCents - a.totalCents || String(a.tagId).localeCompare(String(b.tagId)))
    .map(({ tagId, totalCents }) => ({ tagId, total: formatMoneyCents(totalCents) }))
  let budget: ReturnType<typeof resolvedBudget> | null = null
  try { budget = resolvedBudget(input.budgets, input.month) } catch { budget = null }
  const base = budget ? resolvedAmounts(budget.settings) : null
  // Money rolled in from an earlier month's closeout adds to that category's budget.
  const withRollover = (category: "needs" | "wants" | "savings") => formatMoneyCents(parseMoneyCents(base![category]) + (input.rollovers?.[category] ?? 0))
  const allocations = base ? { needs: withRollover("needs"), wants: withRollover("wants"), savings: withRollover("savings") } : { needs: "0.00", wants: "0.00", savings: "0.00" }
  const recurring = input.occurrences.filter((item) => item.occurrenceMonth === `${input.month}-01` && item.dueDate <= input.currentDate)
  const recurringTotal = monthTransactions.filter((item) => item.source === "recurring").reduce((sum, item) => sum + item.amountCents, 0)
  const recent = [...recentTransactions].sort((a, b) => b.date.localeCompare(a.date) || b.createdSequence - a.createdSequence || a.id.localeCompare(b.id)).slice(0, input.recentLimit ?? 5)
  const totalCents = monthTransactions.reduce((sum, item) => sum + item.amountCents, 0)
  const monthProgress = input.currentDate < range.from ? "upcoming" : input.currentDate > range.to ? "past" : "current"
  return { month: input.month, budget: budget ? { ...budget, allocations } : { hasBudget: false }, summary, categories: categoryTotals, tags: tagTotals, remaining: formatMoneyCents(Math.max(0, (budget?.settings.monthlyIncomeCents ?? 0) + (budget ? (input.rollovers?.needs ?? 0) + (input.rollovers?.wants ?? 0) + (input.rollovers?.savings ?? 0) : 0) - totalCents)), progress: totalCents, monthProgress, fundPaid: { cents: fundPaid, count: fundPaidCount }, statusCards: categoryTotals, recurring: { generatedTotal: formatMoneyCents(recurringTotal), count: recurring.length }, recentTransactions: recent }
}
