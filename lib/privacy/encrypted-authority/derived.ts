import { pendingMonthSummary, isClosedCloseout } from "./pending-summary"
import { getAllocationTypeLabel } from "@/lib/month-closeout"
import { formatCurrencyCents } from "@/lib/formatters"
import type { CommitmentsResponse, InsightsMetricsResponse, InsightsTagDetailResponse, MonthCloseoutAllocationType } from "@/lib/domain/financial/app-types"
import { monthOverview } from "@/lib/domain/financial/overview"
import { resolvedAmounts, resolvedBudget } from "@/lib/domain/financial/budgets"
import { addMonths, insightsReview, USUAL_MONTHS } from "@/lib/domain/financial/insights-review"
import { budgetCents } from "@/lib/domain/financial/fund-paid"
import { splitView } from "@/lib/domain/financial/split"
import { detectSubscriptions, groupSpending, monthsFrom, spendingByMonth, tagDetail, TAG_MONTHS_SHOWN } from "@/lib/domain/financial/insights-history"
import { resolveRules, dueDate, generatedTransaction, recurringRuleFromRaw, type RecurringOccurrence } from "@/lib/domain/financial/recurring"
import { formatMoneyCents, parseMoneyCents } from "@/lib/domain/financial/money"
import { fundFlows, isFundSpent, ledgerBalance, type Fund, type FundLedgerEntry } from "@/lib/domain/financial/funds"
import { planSummary, type SavingsPlan } from "@/lib/domain/financial/savings"
import { getCurrentMonthKey, getLocalDateKey } from "@/lib/date-filters"
import { dailyAllowanceCents } from "@/lib/domain/financial/pace"
import { recurringTimeline } from "@/lib/domain/financial/recurring-timeline"
import type { RehydratedFinancialState } from "./rehydrate"

const cents = (value: unknown) => value == null ? 0 : value === Number(value) ? Number(value) : parseMoneyCents(String(value))
const percent = (partCents: number, wholeCents: number) => wholeCents === 0 ? "0.00" : formatMoneyCents(Math.round((partCents * 10000) / wholeCents))
const sameReferenceId = (left: string, right: string) => left.trim() === right.trim() || (Number.isFinite(Number(left)) && Number.isFinite(Number(right)) && Number(left) === Number(right))
const fundState = (state: RehydratedFinancialState) => ({
  funds: state.funds.map((raw): Fund => ({ id: String(raw.id ?? ""), name: String(raw.name ?? ""), fundType: String(raw.fund_type ?? "other"), goalAmountCents: raw.goal_amount_cents == null ? (raw.goal_amount == null ? null : cents(raw.goal_amount)) : Number(raw.goal_amount_cents), status: String(raw.status ?? "active") as Fund["status"], sortOrder: Number(raw.sort_order ?? 0) })),
  entries: state.fundLedgerEntries.map((raw): FundLedgerEntry => ({ id: String(raw.id ?? ""), fundId: String(raw.fund_id ?? ""), entryType: String(raw.entry_type ?? "contribution"), direction: String(raw.direction ?? "in") as FundLedgerEntry["direction"], amountCents: raw.amount_cents == null ? cents(raw.amount) : Number(raw.amount_cents), sourceType: String(raw.source_type ?? "manual") as FundLedgerEntry["sourceType"], sourceTransactionId: raw.source_transaction_id == null ? null : String(raw.source_transaction_id), sourceCloseoutId: raw.source_closeout_id == null ? null : String(raw.source_closeout_id), entryDate: String(raw.entry_date ?? ""), isVoided: raw.is_voided === true, isDeleted: raw.is_deleted === true })),
})
function monthsBetween(from: string, to: string): string[] {
  const result: string[] = []
  const [startYear, startMonth] = from.slice(0, 7).split("-").map(Number)
  const [endYear, endMonth] = to.slice(0, 7).split("-").map(Number)
  for (let year = startYear, month = startMonth; year < endYear || (year === endYear && month <= endMonth); month++) {
    result.push(`${year}-${String(month).padStart(2, "0")}`)
    if (month === 12) { year++; month = 1 }
  }
  return result
}

function encryptedSavingsOverview(state: RehydratedFinancialState, month: string, savingsBudgetCents: number): any {
  const { funds, entries } = fundState(state)
  const monthTransactions = state.transactions.filter((item) => !item.isDeleted && item.date.startsWith(month) && item.category === "savings")
  const savedAmountCents = monthTransactions.reduce((sum, item) => sum + item.amountCents, 0)
  const transactionIds = monthTransactions.map((item) => item.id)
  const transactionDirectedCents = entries.filter((entry) => entry.sourceType === "transaction" && entry.direction === "in" && entry.sourceTransactionId != null && transactionIds.some((id) => sameReferenceId(id, entry.sourceTransactionId!))).reduce((sum, entry) => sum + entry.amountCents, 0)
  const rawPlan = state.savingsPlans.find((item) => String(item.month ?? item.effective_month ?? "").slice(0, 7) === month)
  const allocations = state.savingsPlans.filter((item) => String(item.month ?? "").slice(0, 7) === month && item.fund_id != null).map((item) => ({ fundId: String(item.fund_id), month, plannedAmountCents: item.planned_amount_cents == null ? cents(item.planned_amount) : Number(item.planned_amount_cents) }))
  const plan: SavingsPlan = { id: String(rawPlan?.id ?? `plan:${month}`), month, savingsBudgetCents, allocations, status: String(rawPlan?.status ?? "active") as SavingsPlan["status"] }
  const summary = planSummary(plan, funds, entries)
  const plannedCents = cents(summary.planned)
  const unassignedCents = Math.max(savingsBudgetCents - plannedCents, 0)
  return { has_budget: savingsBudgetCents > 0, has_plan: allocations.length > 0, budget_amount: formatMoneyCents(savingsBudgetCents), saved_amount: formatMoneyCents(savedAmountCents), remaining_to_save: formatMoneyCents(Math.max(savingsBudgetCents - savedAmountCents, 0)), over_saved_amount: formatMoneyCents(Math.max(savedAmountCents - savingsBudgetCents, 0)), planned_to_funds: summary.planned, unassigned_budget: formatMoneyCents(unassignedCents), transaction_directed_to_funds: formatMoneyCents(transactionDirectedCents), saved_outside_funds: formatMoneyCents(Math.max(savedAmountCents - transactionDirectedCents, 0)), is_overallocated: false, overallocation_amount: "0.00", needs_attention: false }
}

export function encryptedMonthOverview(state: RehydratedFinancialState, month: string, currentDate = getLocalDateKey()): any {
  const rules = resolveRules(state.recurringRules.map((raw) => recurringRuleFromRaw(raw, month)), month)
  const projectedRecurring = rules.map((rule) => generatedTransaction(rule, { id: `${rule.id}:${month}`, recurringExpenseId: rule.id, occurrenceMonth: `${month}-01`, dueDate: dueDate(rule, month), transactionId: `projected:${rule.id}:${month}` } as RecurringOccurrence))
  const rollover = rolloverInCents(state, month)
  const result: any = monthOverview({ transactions: state.transactions, budgets: state.budgets, occurrences: state.recurringOccurrences as any, projectedRecurring, month, currentDate, rollovers: rollover.cents })
  const budgetAmounts = result.budget?.allocations ?? { needs: "0.00", wants: "0.00", savings: "0.00" }
  const categories = result.categories.map((item: any) => {
    const budget = budgetAmounts[item.category as keyof typeof budgetAmounts] ?? "0.00"
    const spent = cents(item.total), target = cents(budget)
    const rolloverCents = rollover.cents[item.category as keyof CategoryCents] ?? 0
    return { category: item.category, budget_amount: budget, rollover_amount: formatMoneyCents(rolloverCents), rollover_from_month: rolloverCents > 0 ? rollover.fromMonth : null, actual_spend: item.total, remaining_amount: formatMoneyCents(target - spent), percent_used: percent(spent, target), status: spent > target ? "over" : target > 0 && spent * 100 >= target * 80 ? "near" : "under" }
  })
  const totalSpend = cents(result.summary.totalSpent)
  // Money rolled in from last month adds to what the month can spend.
  const totalBudget = cents(result.budget?.settings?.monthlyIncomeCents) + (result.budget?.settings ? rollover.totalCents : 0)
  const hasBudget = Boolean(result.budget?.settings)
  const leftThisMonth = hasBudget ? formatMoneyCents(totalBudget - totalSpend) : null
  const [year, monthNumber] = month.split("-").map(Number)
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const day = Number(currentDate.slice(8, 10))
  const elapsed = result.monthProgress === "past" ? daysInMonth : result.monthProgress === "upcoming" ? 0 : day
  // Days remaining counts today on the current month: what is left can still be spent today.
  const daysRemaining = result.monthProgress === "current" ? daysInMonth - day + 1 : daysInMonth - elapsed
  const dailyAvailable = result.monthProgress === "current" && hasBudget ? dailyAllowanceCents(totalBudget - totalSpend, daysRemaining) : null
  const progress = { status: result.monthProgress === "upcoming" ? "future" : result.monthProgress, days_in_month: daysInMonth, day_of_month: result.monthProgress === "current" ? day : 0, days_elapsed: elapsed, days_remaining: daysRemaining, percent_elapsed: percent(elapsed, daysInMonth), daily_available_remaining: dailyAvailable == null ? null : formatMoneyCents(dailyAvailable), projected_month_end_spend: null }
  const budgetView = { has_budget: hasBudget, monthly_income: hasBudget ? formatMoneyCents(totalBudget) : null, resolved_effective_month: result.budget?.resolvedEffectiveMonth ?? null, is_exact_match: result.budget?.isExactMatch ?? false }
  return { month, budget: budgetView, fund_paid: { total: formatMoneyCents(result.fundPaid.cents), count: result.fundPaid.count }, summary: { total_spent: result.summary.totalSpent, percent_spent: hasBudget ? percent(totalSpend, totalBudget) : null, total_spend: result.summary.totalSpent, transaction_count: result.summary.count, average_transaction: result.summary.avgTransaction, left_this_month: leftThisMonth, total_budget: hasBudget ? formatMoneyCents(totalBudget) : null, monthly_income: formatMoneyCents(totalBudget) }, month_progress: progress, categories, tags: result.tags.map((item: any) => { const spend = item.total; const percentOfSpend = percent(cents(spend), totalSpend); return { tag_id: item.tagId, tag_name: state.tags.find((tag) => sameReferenceId(tag.id, String(item.tagId)))?.name ?? "", icon_key: state.tags.find((tag) => sameReferenceId(tag.id, String(item.tagId)))?.iconKey ?? null, spend, percent_of_total_spend: percentOfSpend, percent_of_monthly_spend: percentOfSpend } }), recurring: { generated_total: result.recurring.generatedTotal, count: result.recurring.count }, savings_plan: encryptedSavingsOverview(state, month, cents(result.budget?.allocations?.savings ?? 0)), status_cards: categories, recent_transactions: result.recentTransactions.map((item: any) => { const tag = state.tags.find((candidate) => sameReferenceId(candidate.id, String(item.tagId ?? ""))); const context = state.contexts.find((candidate) => sameReferenceId(candidate.id, String(item.contextId ?? ""))); const card = state.cards.find((candidate) => sameReferenceId(candidate.id, String(item.cardId ?? ""))); return { id: item.id, date: item.date, expense: item.expense, amount: formatMoneyCents(item.amountCents), category: item.category, is_split: item.isSplit, notes: item.notes, source: item.source === "import" ? "import" : item.source === "recurring" ? "recurring" : "manual", recurring_expense_id: item.recurringExpenseId, tag: { id: item.tagId ?? "", name: tag?.name ?? "", icon_key: tag?.iconKey ?? null }, context: item.contextId == null ? null : { id: String(item.contextId), name: context?.name ?? "", icon_key: context?.iconKey ?? null }, card: item.cardId == null ? null : { id: String(item.cardId), name: card?.name ?? "", is_favorite: card?.isFavorite ?? false }, created_at: "", updated_at: "", split: splitView(item) } }), }
}

// Projected recurring bills for each month from first to last (YYYY-MM).
function projectedBills(state: RehydratedFinancialState, first: string, last: string) {
  return monthsBetween(first, last).flatMap((month) => resolveRules(state.recurringRules.map((raw) => recurringRuleFromRaw(raw, month)), month).map((rule) => generatedTransaction(rule, { id: `projected:${rule.id}:${month}`, recurringExpenseId: rule.id, occurrenceMonth: `${month}-01`, dueDate: dueDate(rule, month), transactionId: `projected:${rule.id}:${month}` } as RecurringOccurrence)))
}

type CategoryCents = { needs: number; wants: number; savings: number }
const BUDGET_CATEGORIES = ["needs", "wants", "savings"] as const
const isBudgetCategory = (value: unknown): value is keyof CategoryCents => BUDGET_CATEGORIES.includes(value as keyof CategoryCents)

/** Money rolled into a month's budget, by category, and the month it came from. */
export interface RolloverIn { cents: CategoryCents; totalCents: number; fromMonth: string | null }

/**
 * Rollovers into a month: "rollover" allocations of closed closeouts that target the month and name
 * a category. Reopening or replacing the source closeout takes them away. Rollovers saved before
 * they carried a category were notes only, and still are.
 */
export function rolloverInCents(state: RehydratedFinancialState, month: string): RolloverIn {
  const closedMonthById = new Map(state.closeouts.filter(isClosedCloseout).map((item) => [String(item.id ?? ""), String(item.month ?? "").slice(0, 7)]))
  const result: CategoryCents = { needs: 0, wants: 0, savings: 0 }
  let fromMonth = null as string | null
  for (const item of state.closeoutAllocations) {
    if (item.allocation_type !== "rollover" || item.is_deleted === true || !isBudgetCategory(item.category)) continue
    if (String(item.target_month ?? "").slice(0, 7) !== month) continue
    const sourceMonth = closedMonthById.get(String(item.closeout_id ?? ""))
    if (!sourceMonth) continue
    result[item.category] += item.amount_cents == null ? cents(item.amount) : Number(item.amount_cents)
    if (fromMonth == null || sourceMonth > fromMonth) fromMonth = sourceMonth
  }
  return { cents: result, totalCents: result.needs + result.wants + result.savings, fromMonth }
}

/**
 * A month's budget by category in cents: the budget in effect for the month plus anything rolled
 * into it. Every screen that reads a month's targets goes through this. Null without a budget.
 */
export function monthBudgetCents(state: RehydratedFinancialState, month: string): { incomeCents: number; planned: CategoryCents; rollover: RolloverIn; resolution: ReturnType<typeof resolvedBudget> } | null {
  let resolution: ReturnType<typeof resolvedBudget>
  try { resolution = resolvedBudget(state.budgets, month) } catch { return null }
  const base = resolvedAmounts(resolution.settings)
  const rollover = rolloverInCents(state, month)
  const planned = { needs: cents(base.needs) + rollover.cents.needs, wants: cents(base.wants) + rollover.cents.wants, savings: cents(base.savings) + rollover.cents.savings }
  return { incomeCents: resolution.settings.monthlyIncomeCents, planned, rollover, resolution }
}

function budgetFor(state: RehydratedFinancialState, month: string) {
  const budget = monthBudgetCents(state, month)
  return budget ? { incomeCents: budget.incomeCents, amounts: { needs: formatMoneyCents(budget.planned.needs), wants: formatMoneyCents(budget.planned.wants), savings: formatMoneyCents(budget.planned.savings) } } : null
}

const ordinal = (day: number) => `${day}${day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th"}`

export function encryptedInsights(state: RehydratedFinancialState, from: string, to: string, today = getLocalDateKey()): InsightsMetricsResponse {
  // Bills are projected from the recurring rules for the range and for the
  // months before it that usual and the monthly bars read; each bill counts once.
  const projectedRecurring = projectedBills(state, addMonths(from.slice(0, 7), -Math.max(USUAL_MONTHS, TAG_MONTHS_SHOWN - 1)), to.slice(0, 7))
  const review = insightsReview({ transactions: state.transactions, projectedRecurring, from, to, today })
  const spentCents = review.spentCents
  const tag = (id: string | null) => id == null ? undefined : state.tags.find((item) => sameReferenceId(item.id, String(id)))
  const tagName = (id: string | null) => id == null ? "Untagged" : tag(id)?.name ?? ""
  const cardName = (id: unknown) => state.cards.find((card) => sameReferenceId(card.id, String(id ?? "")))?.name ?? null
  const monthlySpendTrend = monthsBetween(from, to).map((month) => ({ month, total_spend: formatMoneyCents(review.spending.filter((item) => item.date.startsWith(month)).reduce((sum, item) => sum + item.amountCents, 0)) }))
  const singleMonth = from.slice(0, 7) === to.slice(0, 7)
  const barMonths = singleMonth ? monthsFrom(addMonths(from.slice(0, 7), -(TAG_MONTHS_SHOWN - 1)), from.slice(0, 7)) : monthsBetween(from, to)
  const monthBars = spendingByMonth({ transactions: state.transactions, projectedRecurring, months: barMonths, today }).map((item) => {
    const budget = budgetFor(state, item.month)
    return { month: item.month, needs: formatMoneyCents(item.needsCents), wants: formatMoneyCents(item.wantsCents), budget: budget ? formatMoneyCents(cents(budget.amounts.needs) + cents(budget.amounts.wants)) : null, in_progress: item.inProgress }
  })
  const moneyKept = singleMonth ? [] : spendingByMonth({ transactions: state.transactions, projectedRecurring, months: monthsBetween(from, to), today }).filter((item) => !item.inProgress).flatMap((item) => {
    const budget = budgetFor(state, item.month)
    if (!budget) return []
    return [keptMonth(state, item.month, budget.incomeCents, item.needsCents + item.wantsCents)]
  }).reverse()
  const cardGroups = groupSpending(review.spending, "cardId")
  return {
    date_from: from,
    date_to: to,
    through: review.through,
    status: review.status,
    months_in_range: monthlySpendTrend.length,
    total_spend: formatMoneyCents(spentCents),
    total_transactions: review.count,
    savings: formatMoneyCents(review.savingsCents),
    upcoming: formatMoneyCents(review.upcomingCents),
    usual: review.usual && { amount: formatMoneyCents(review.usual.cents), transactions_count: review.usual.count, months: review.usual.months, through_day: review.usual.throughDay },
    monthly_spend_trend: monthlySpendTrend,
    tag_breakdown: review.tags.filter((item) => item.cents > 0).map((item) => ({ tag_id: item.tagId ?? "", tag_name: tagName(item.tagId), icon_key: tag(item.tagId)?.iconKey ?? null, spend: formatMoneyCents(item.cents), transactions_count: item.count, usual_spend: item.usualCents == null ? null : formatMoneyCents(item.usualCents), percent_of_total_spend: percent(item.cents, spentCents) })),
    changes: review.changes.map((item) => ({ tag_id: item.tagId ?? "", tag_name: tagName(item.tagId), icon_key: tag(item.tagId)?.iconKey ?? null, spend: formatMoneyCents(item.cents), usual_spend: formatMoneyCents(item.usualCents), change: formatMoneyCents(item.deltaCents), transactions_count: item.count, usual_transactions_count: item.usualCount })),
    flexible: { amount: formatMoneyCents(review.flexible.cents), days: review.flexible.days, per_day: formatMoneyCents(review.flexible.perDayCents), weekend_amount: formatMoneyCents(review.flexible.weekendCents), weekend_days: review.flexible.weekendDays },
    largest_transactions: review.notable.map((item) => ({ transaction_id: item.id, date: item.date, expense: item.expense, amount: formatMoneyCents(item.amountCents), category: item.category, is_split: item.isSplit, notes: item.notes, tag: { id: item.tagId ?? "", name: tag(item.tagId)?.name ?? "", icon_key: tag(item.tagId)?.iconKey ?? null }, card_name: cardName(item.cardId) })),
    month_bars: monthBars,
    money_kept: moneyKept,
    contexts: groupSpending(review.spending, "contextId").filter((group) => group.id != null).map((group) => ({ context_id: group.id ?? "", name: state.contexts.find((item) => sameReferenceId(item.id, String(group.id)))?.name ?? "", spend: formatMoneyCents(group.cents), transactions_count: group.count, first_date: group.firstDate, last_date: group.lastDate, top_tags: group.tags.slice(0, 3).map((item) => ({ tag_name: tagName(item.tagId), spend: formatMoneyCents(item.cents) })) })),
    cards: cardGroups.some((group) => group.id != null) ? cardGroups.map((group) => ({ card_id: group.id ?? "", name: group.id == null ? "No card" : cardName(group.id) ?? "", spend: formatMoneyCents(group.cents), transactions_count: group.count, percent_of_total_spend: percent(group.cents, spentCents) })) : [],
    commitments_monthly: encryptedCommitments(state, today).monthly_total,
  }
}

// Income minus spending for a finished month, and where it went: Savings
// transfers during the month, then what the closeout assigned.
function keptMonth(state: RehydratedFinancialState, month: string, incomeCents: number, spentCents: number) {
  const savingsCents = state.transactions.filter((item) => !item.isDeleted && item.category === "savings" && item.date.startsWith(month)).reduce((sum, item) => sum + item.amountCents, 0)
  const closeout = state.closeouts.find((item) => String(item.month ?? "").slice(0, 7) === month && item.is_deleted !== true && item.deleted_at == null)
  const closed = closeout != null && isClosedCloseout(closeout)
  const { funds } = fundState(state)
  const allocations = closed ? state.closeoutAllocations.filter((item) => String(item.month ?? item.closeout_month ?? "").slice(0, 7) === month && item.is_deleted !== true) : []
  const destinations = [
    ...(savingsCents > 0 ? [{ name: "Savings transfers", amount: formatMoneyCents(savingsCents) }] : []),
    ...allocations.map((item) => {
      const fund = item.fund_id == null ? undefined : funds.find((candidate) => sameReferenceId(candidate.id, String(item.fund_id)))
      const label = item.label == null ? "" : String(item.label).trim()
      return { name: fund?.name || label || getAllocationTypeLabel(String(item.allocation_type ?? "fund") as MonthCloseoutAllocationType), amount: formatMoneyCents(item.amount_cents == null ? cents(item.amount) : Number(item.amount_cents)) }
    }),
  ]
  return { month, income: formatMoneyCents(incomeCents), spend: formatMoneyCents(spentCents), kept: formatMoneyCents(incomeCents - spentCents), closed, destinations }
}

export function encryptedInsightsTag(state: RehydratedFinancialState, tagId: string, from: string, to: string, today = getLocalDateKey()): InsightsTagDetailResponse {
  const projectedRecurring = projectedBills(state, addMonths(from.slice(0, 7), -Math.max(USUAL_MONTHS, TAG_MONTHS_SHOWN - 1)), to.slice(0, 7))
  const id = tagId === "" ? null : (state.tags.find((item) => sameReferenceId(item.id, tagId))?.id ?? tagId)
  const detail = tagDetail({ transactions: state.transactions, projectedRecurring, tagId: id == null ? null : String(id), from, to, today })
  const tag = id == null ? undefined : state.tags.find((item) => sameReferenceId(item.id, String(id)))
  const cardName = (cardId: unknown) => state.cards.find((card) => sameReferenceId(card.id, String(cardId ?? "")))?.name ?? null
  const reason = detail.reason == null ? null
    : detail.reason.kind === "large_purchases" ? { kind: detail.reason.kind, count: detail.reason.count, over: formatMoneyCents(detail.reason.overCents) }
    : detail.reason.kind === "bigger" || detail.reason.kind === "smaller" ? { kind: detail.reason.kind, average: formatMoneyCents(detail.reason.averageCents), usual_average: formatMoneyCents(detail.reason.usualAverageCents) }
    : { kind: detail.reason.kind, count: detail.reason.count, usual_count: detail.reason.usualCount }
  return {
    tag_id: tagId,
    tag_name: id == null ? "Untagged" : tag?.name ?? "",
    date_from: from,
    date_to: to,
    spend: formatMoneyCents(detail.cents),
    transactions_count: detail.count,
    usual_spend: detail.usualCents == null ? null : formatMoneyCents(detail.usualCents),
    usual_transactions_count: detail.usualCount,
    usual_month: detail.usualMonthCents == null ? null : formatMoneyCents(detail.usualMonthCents),
    months: detail.months.map((item) => ({ month: item.month, spend: formatMoneyCents(item.cents), in_progress: item.inProgress })),
    transactions: detail.transactions.map((item) => ({ transaction_id: item.id, date: item.date, expense: item.expense, amount: formatMoneyCents(item.amountCents), category: item.category, card_name: cardName(item.cardId), is_recurring: item.source === "recurring", is_large: detail.largeIds.includes(item.id) })),
    reason,
  }
}

export function encryptedCommitments(state: RehydratedFinancialState, today = getLocalDateKey()): CommitmentsResponse {
  const month = today.slice(0, 7)
  const tagName = (id: unknown) => state.tags.find((item) => sameReferenceId(item.id, String(id ?? "")))?.name ?? null
  const rules = resolveRules(state.recurringRules.map((raw) => recurringRuleFromRaw(raw, month)), month)
  const bills = rules.filter((rule) => rule.category !== "savings").sort((a, b) => b.amountCents - a.amountCents || a.expense.localeCompare(b.expense)).map((rule) => ({
    id: rule.id,
    expense: rule.expense,
    amount: formatMoneyCents(rule.amountCents),
    category: rule.category,
    tag_name: tagName(rule.tagId),
    due_label: rule.billingType === "last_day" ? "Monthly · last day" : `Monthly · ${ordinal(rule.billingDay ?? 1)}`,
  }))
  const billsCents = rules.filter((rule) => rule.category !== "savings").reduce((sum, rule) => sum + rule.amountCents, 0)
  const recurringNames = state.recurringRules.map((raw) => String(raw.expense ?? ""))
  const subscriptions = detectSubscriptions({ transactions: state.transactions, recurringNames, today })
  const subscriptionsCents = subscriptions.filter((item) => item.active).reduce((sum, item) => sum + item.amountCents, 0)
  const income = budgetFor(state, month)?.incomeCents ?? null
  const monthlyCents = billsCents + subscriptionsCents
  return {
    month,
    monthly_total: formatMoneyCents(monthlyCents),
    yearly_total: formatMoneyCents(monthlyCents * 12),
    bills_total: formatMoneyCents(billsCents),
    subscriptions_total: formatMoneyCents(subscriptionsCents),
    income: income == null ? null : formatMoneyCents(income),
    percent_of_income: income == null || income === 0 ? null : percent(monthlyCents, income),
    bills,
    subscriptions: subscriptions.map((item) => ({ key: item.key, expense: item.expense, amount: formatMoneyCents(item.amountCents), months: item.months, last_date: item.lastDate, active: item.active, months_since_last: item.monthsSinceLast, category: item.category, tag_id: item.tagId ?? "", tag_name: tagName(item.tagId), card_id: item.cardId ?? "", billing_day: item.billingDay, starts_month: item.startsMonth })),
  }
}

export function encryptedRecurring(state: RehydratedFinancialState, month: string): any {
  const rules = state.recurringRules.map((raw) => recurringRuleFromRaw(raw, month))
  const resolved = new Set(resolveRules(rules, month).map((rule) => rule.id))
  const items = recurringTimeline(rules).map((rule) => { const raw = state.recurringRules.find((candidate) => String(candidate.id ?? candidate.source_id ?? "") === rule.id); const tagId = String(raw?.tag_id ?? raw?.tagId ?? ""); const cardId = String(raw?.card_id ?? raw?.cardId ?? ""); const tag = state.tags.find((candidate) => sameReferenceId(candidate.id, tagId)); const card = state.cards.find((candidate) => sameReferenceId(candidate.id, cardId)); return { id: rule.id, series_id: rule.seriesId, expense: rule.expense, amount: formatMoneyCents(rule.amountCents), category: rule.category, billing_type: rule.billingType, billing_day: rule.billingDay, projected_date_for_month: dueDate(rule, month), starts_month: rule.startsMonth, ends_month: rule.endsMonth, is_active: rule.isActive, generated_for_month: state.recurringOccurrences.some((occurrence) => sameReferenceId(String(occurrence.recurring_expense_id ?? ""), rule.id) && String(occurrence.occurrence_month ?? "").startsWith(month)), created_at: String(raw?.created_at ?? ""), updated_at: String(raw?.updated_at ?? ""), tag: { id: tagId, name: tag?.name ?? "", icon_key: tag?.iconKey ?? null }, card: card ? { id: card.id, name: card.name, is_favorite: card.isFavorite } : null, split: rule.splitTotalCents ? { total: formatMoneyCents(rule.splitTotalCents), settle: rule.splitSettle ?? "owed", paid_back_each_month: rule.splitPaidBackEachMonth === true } : null } })
  const committedItems = items.filter((item) => resolved.has(item.id))
  const committedCents = committedItems.reduce((sum, item) => sum + cents(item.amount), 0)
  const generatedItems = committedItems.filter((item) => item.generated_for_month)
  const generatedCents = generatedItems.reduce((sum, item) => sum + cents(item.amount), 0)
  const generatedCount = generatedItems.length
  const upcomingCount = Math.max(committedItems.length - generatedCount, 0)
  const ruleIds = items.map((item) => item.id)
  const charges = state.transactions
    .filter((item) => !item.isDeleted && item.source === "recurring" && item.recurringExpenseId != null && ruleIds.some((id) => sameReferenceId(id, String(item.recurringExpenseId))))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdSequence - a.createdSequence)
    .map((item) => ({ recurring_expense_id: String(item.recurringExpenseId), transaction_id: item.id, date: item.date, amount: formatMoneyCents(item.amountCents) }))
  const income = budgetFor(state, month)?.incomeCents ?? null
  return { month, items, charges, income: income == null ? null : formatMoneyCents(income), committed_total: formatMoneyCents(committedCents), generated_total: formatMoneyCents(generatedCents), upcoming_total: formatMoneyCents(committedCents - generatedCents), items_count: items.length, generated_count: generatedCount, upcoming_count: upcomingCount, logged_count: generatedCount }
}

export function encryptedFundCloseoutSummary(state: RehydratedFinancialState, year: number): any {
  const { funds, entries } = fundState(state)
  const yearPrefix = `${year}-`
  const closeouts = state.closeouts.filter((item) => !item.is_deleted && String(item.month ?? "").startsWith(yearPrefix) && String(item.status ?? "") === "closed")
  const allocations = state.closeoutAllocations.filter((item) => !item.is_deleted && String(item.month ?? item.closeout_month ?? "").startsWith(yearPrefix) && String(item.allocation_type ?? "fund") === "fund")
  const fundById = new Map(funds.map((fund) => [fund.id, fund]))
  const fundCloseoutEntries = entries.filter((entry) => entry.sourceType === "month_closeout" && entry.direction === "in" && entry.entryDate.startsWith(yearPrefix))
  const totalCloseoutContributed = fundCloseoutEntries.reduce((sum, entry) => sum + entry.amountCents, 0)
  const fundTotals = new Map<string, { amountCents: number; count: number }>()
  for (const entry of fundCloseoutEntries) {
    const current = fundTotals.get(entry.fundId) ?? { amountCents: 0, count: 0 }
    current.amountCents += entry.amountCents
    current.count += 1
    fundTotals.set(entry.fundId, current)
  }
  const months = closeouts
    .filter((closeout) => String(closeout.result_type ?? "") === "surplus")
    .map((closeout) => {
      const closeoutId = String(closeout.id ?? "")
      const monthKey = String(closeout.month ?? "").slice(0, 7)
      const monthAllocations = allocations.filter((allocation) => String(allocation.month ?? allocation.closeout_month ?? "").slice(0, 7) === monthKey && (allocation.closeout_id == null || sameReferenceId(String(allocation.closeout_id), closeoutId)))
      const allocatedCents = monthAllocations.reduce((sum, allocation) => sum + cents(allocation.amount_cents ?? allocation.amount ?? 0), 0)
      const surplusCents = cents(closeout.surplus_amount_cents ?? closeout.surplus_amount ?? 0)
      return { month: String(closeout.month ?? "").slice(0, 7), result_type: String(closeout.result_type), surplus_amount: formatMoneyCents(surplusCents), allocated_to_funds: formatMoneyCents(allocatedCents), unassigned_amount: formatMoneyCents(Math.max(surplusCents - allocatedCents, 0)), fund_allocations: monthAllocations.map((allocation) => { const fundId = String(allocation.fund_id ?? ""); return { fund_id: fundId, fund_name: fundById.get(fundId)?.name ?? "", amount: formatMoneyCents(cents(allocation.amount_cents ?? allocation.amount ?? 0)) } }) }
    })
  const fundRows = [...fundTotals.entries()]
    .sort((left, right) => right[1].amountCents - left[1].amountCents || (fundById.get(left[0])?.name ?? "").localeCompare(fundById.get(right[0])?.name ?? ""))
    .map(([fundId, total]) => {
      const fund = fundById.get(fundId)
      if (!fund) return null
      const balanceCents = ledgerBalance(entries, fundId)
      return { fund: { id: fund.id, name: fund.name, fund_type: fund.fundType, goal_amount: fund.goalAmountCents == null ? null : formatMoneyCents(fund.goalAmountCents), current_balance: formatMoneyCents(balanceCents), percent_funded: fund.goalAmountCents == null || fund.goalAmountCents === 0 ? null : formatMoneyCents(Math.round((balanceCents * 10000) / fund.goalAmountCents)) }, closeout_contributed: formatMoneyCents(total.amountCents), closeout_count: total.count }
    }).filter(Boolean)
  const unassignedCloseoutTotal = months.reduce((sum, month) => sum + cents(month.unassigned_amount), 0)
  return { year, total_closeout_contributed: formatMoneyCents(totalCloseoutContributed), funds: fundRows, unassigned_closeout_total: formatMoneyCents(unassignedCloseoutTotal), months }
}

export function encryptedSavingsPlan(state: RehydratedFinancialState, month: string): any {
  const { funds, entries } = fundState(state)
  const monthBudget = monthBudgetCents(state, month)
  const budgetResolution = monthBudget?.resolution ?? null
  const savingsBudgetCents = monthBudget ? monthBudget.planned.savings : null
  const rawPlans = state.savingsPlans.filter((item) => String(item.month ?? item.effective_month ?? "").slice(0, 7) === month && item.fund_id == null)
  const rawPlan = rawPlans[rawPlans.length - 1]
  const allocations = state.savingsPlans
    .filter((item) => String(item.month ?? "").slice(0, 7) === month && item.fund_id != null && (item.plan_id == null || rawPlan?.id == null || sameReferenceId(String(item.plan_id), String(rawPlan.id))))
    .map((item) => ({ fundId: String(item.fund_id), month, plannedAmountCents: Number(item.planned_amount_cents ?? cents(item.planned_amount ?? 0)) }))
  const savedTransactions = state.transactions.filter((item) => !item.isDeleted && item.category === "savings" && item.date.startsWith(month))
  const savedAmountCents = savedTransactions.reduce((sum, item) => sum + item.amountCents, 0)
  const transactionIds = savedTransactions.map((item) => item.id)
  const transactionContributions = new Map<string, number>()
  for (const entry of entries) {
    if (entry.sourceType !== "transaction" || entry.direction !== "in" || entry.sourceTransactionId == null || !transactionIds.some((id) => sameReferenceId(id, entry.sourceTransactionId!))) continue
    transactionContributions.set(entry.fundId, (transactionContributions.get(entry.fundId) ?? 0) + entry.amountCents)
  }
  const closeout = state.closeouts.find((item) => !item.is_deleted && String(item.month ?? "").slice(0, 7) === month)
  const closeoutContributions = new Map<string, number>()
  for (const entry of entries) {
    if (entry.sourceType !== "month_closeout" || entry.direction !== "in" || closeout == null || entry.sourceCloseoutId == null || !sameReferenceId(entry.sourceCloseoutId, String(closeout.id ?? ""))) continue
    closeoutContributions.set(entry.fundId, (closeoutContributions.get(entry.fundId) ?? 0) + entry.amountCents)
  }
  const plan: SavingsPlan = { id: String(rawPlan?.id ?? `plan:${month}`), month, savingsBudgetCents: savingsBudgetCents ?? 0, allocations, status: String(rawPlan?.status ?? "active") as SavingsPlan["status"] }
  const summary = planSummary(plan, funds, entries)
  const plannedCents = cents(summary.planned)
  const referencedFundIds = new Set([...allocations.map((item) => item.fundId), ...transactionContributions.keys(), ...closeoutContributions.keys()])
  const responseFunds = funds.filter((fund) => fund.status === "active" || referencedFundIds.has(fund.id))
  const fundRows = responseFunds.map((fund) => {
    const planned = allocations.filter((item) => item.fundId === fund.id).reduce((sum, item) => sum + item.plannedAmountCents, 0)
    const transaction = transactionContributions.get(fund.id) ?? 0
    const closeoutAmount = closeoutContributions.get(fund.id) ?? 0
    const progress = transaction + closeoutAmount
    const rawFund = state.funds.find((item) => sameReferenceId(String(item.id ?? ""), fund.id))
    const goal = fund.goalAmountCents
    const targetMonth = rawFund?.target_month == null ? null : String(rawFund.target_month).slice(0, 7)
    const balance = ledgerBalance(entries, fund.id)
    const basis = balance - transaction
    const shortfall = goal == null ? null : Math.max(goal - basis, 0)
    let pace: any = { status: "unavailable", planning_basis_balance: null, goal_shortfall: null, months_remaining: null, recommended_amount: null }
    if (fund.status !== "active") pace = { status: "unavailable", planning_basis_balance: null, goal_shortfall: null, months_remaining: null, recommended_amount: null }
    else if (goal == null) pace = { status: "no_goal", planning_basis_balance: null, goal_shortfall: null, months_remaining: null, recommended_amount: null }
    // Saved to its goal and used: it needs nothing more.
    else if (isFundSpent(goal, fundFlows(entries, fund.id))) pace = { status: "spent", planning_basis_balance: formatMoneyCents(basis), goal_shortfall: "0.00", months_remaining: null, recommended_amount: "0.00" }
    else if (targetMonth == null) pace = { status: "no_target", planning_basis_balance: null, goal_shortfall: null, months_remaining: null, recommended_amount: null }
    else if (targetMonth < month) pace = { status: "overdue", planning_basis_balance: formatMoneyCents(basis), goal_shortfall: formatMoneyCents(shortfall ?? 0), months_remaining: null, recommended_amount: null }
    else {
      const monthsRemaining = ((Number(targetMonth.slice(0, 4)) * 12) + Number(targetMonth.slice(5, 7))) - ((Number(month.slice(0, 4)) * 12) + Number(month.slice(5, 7))) + 1
      const recommended = shortfall === 0 ? 0 : Math.ceil((shortfall ?? 0) / monthsRemaining)
      pace = { status: shortfall === 0 ? "goal_met" : "on_track_calculable", planning_basis_balance: formatMoneyCents(basis), goal_shortfall: formatMoneyCents(shortfall ?? 0), months_remaining: monthsRemaining, recommended_amount: formatMoneyCents(recommended) }
    }
    return { fund: { id: fund.id, name: fund.name, status: fund.status, goal_amount: goal == null ? null : formatMoneyCents(goal), target_month: targetMonth, current_balance: formatMoneyCents(balance) }, planned_amount: formatMoneyCents(planned), transaction_contributed: formatMoneyCents(transaction), closeout_contributed: formatMoneyCents(closeoutAmount), progress_amount: formatMoneyCents(progress), remaining_planned: formatMoneyCents(Math.max(planned - progress, 0)), over_plan_amount: formatMoneyCents(Math.max(progress - planned, 0)), pace }
  })
  const transactionDirectedCents = [...transactionContributions.values()].reduce((sum, value) => sum + value, 0)
  const closeoutDirectedCents = [...closeoutContributions.values()].reduce((sum, value) => sum + value, 0)
  const goalPacing = savingsBudgetCents == null ? { status: "unavailable", recommended_total: null, gap_to_savings_budget: null, headroom_vs_savings_budget: null } : month !== getCurrentMonthKey() ? { status: "historical", recommended_total: null, gap_to_savings_budget: null, headroom_vs_savings_budget: null } : (() => { const recommended = fundRows.reduce((sum, item) => sum + cents(item.pace.recommended_amount), 0); return { status: "available", recommended_total: formatMoneyCents(recommended), gap_to_savings_budget: formatMoneyCents(Math.max(recommended - savingsBudgetCents, 0)), headroom_vs_savings_budget: formatMoneyCents(Math.max(savingsBudgetCents - recommended, 0)) } })()
  return { month, status: savingsBudgetCents == null ? "missing_budget" : closeout?.status === "closed" ? "closed" : "active", is_editable: savingsBudgetCents != null && closeout?.status !== "closed", has_plan: allocations.length > 0, budget: { has_budget: savingsBudgetCents != null, resolved_effective_month: budgetResolution?.resolvedEffectiveMonth ?? null, savings_budget: savingsBudgetCents == null ? null : formatMoneyCents(savingsBudgetCents) }, summary: { saved_amount: formatMoneyCents(savedAmountCents), remaining_to_save: formatMoneyCents(savingsBudgetCents == null ? 0 : Math.max(savingsBudgetCents - savedAmountCents, 0)), over_saved_amount: formatMoneyCents(savingsBudgetCents == null ? 0 : Math.max(savedAmountCents - savingsBudgetCents, 0)), planned_to_funds: summary.planned, unassigned_budget: formatMoneyCents(savingsBudgetCents == null ? 0 : Math.max(savingsBudgetCents - plannedCents, 0)), transaction_directed_to_funds: formatMoneyCents(transactionDirectedCents), saved_outside_funds: formatMoneyCents(Math.max(savedAmountCents - transactionDirectedCents, 0)), closeout_directed_to_funds: formatMoneyCents(closeoutDirectedCents), is_overallocated: savingsBudgetCents != null && plannedCents > savingsBudgetCents, overallocation_amount: formatMoneyCents(savingsBudgetCents == null ? 0 : Math.max(plannedCents - savingsBudgetCents, 0)) }, funds: fundRows, goal_pacing: goalPacing }
}

/** A month's planned and actual totals by category, in cents: what a closeout snapshots and later compares. */
export interface CloseoutTotalsCents { planned: CategoryCents; actual: CategoryCents }

export function closeoutTotalsCents(state: RehydratedFinancialState, month: string): CloseoutTotalsCents | null {
  const budget = monthBudgetCents(state, month)
  if (!budget) return null
  // A purchase a fund paid counts only for the part the fund didn't pay.
  const actual = state.transactions.filter((item) => !item.isDeleted && item.date.startsWith(month)).reduce((result, item) => { result[item.category] += budgetCents(item); return result }, { needs: 0, wants: 0, savings: 0 })
  return { planned: budget.planned, actual }
}

const CATEGORY_NAMES: Record<keyof CategoryCents, string> = { needs: "Needs", wants: "Wants", savings: "Savings" }
const isTotals = (value: unknown): value is CloseoutTotalsCents => {
  const side = (item: unknown) => typeof item === "object" && item !== null && ["needs", "wants", "savings"].every((key) => Number.isSafeInteger((item as Record<string, unknown>)[key]))
  return typeof value === "object" && value !== null && side((value as CloseoutTotalsCents).planned) && side((value as CloseoutTotalsCents).actual)
}

/**
 * What changed in a closed month since it was closed (or since its changes were last kept), one line
 * per change. Closeouts saved with category totals compare those; older ones compare only the result.
 */
export function closeoutStaleReasons(saved: Record<string, unknown>, live: CloseoutTotalsCents): string[] {
  const baseline = isTotals(saved.reviewed_totals_cents) ? saved.reviewed_totals_cents : isTotals(saved.snapshot_totals_cents) ? saved.snapshot_totals_cents : null
  const was = (before: number, now: number) => `was ${formatCurrencyCents(before)}, now ${formatCurrencyCents(now)}`
  if (baseline) {
    const reasons: string[] = []
    for (const category of ["needs", "wants", "savings"] as const) {
      if (baseline.planned[category] !== live.planned[category]) reasons.push(`${CATEGORY_NAMES[category]} budget: ${was(baseline.planned[category], live.planned[category])}`)
      if (baseline.actual[category] !== live.actual[category]) reasons.push(`${CATEGORY_NAMES[category]} spending: ${was(baseline.actual[category], live.actual[category])}`)
    }
    return reasons
  }
  if (saved.surplus_amount_cents == null && saved.deficit_amount_cents == null) return []
  const savedResult = Number(saved.surplus_amount_cents ?? 0) - Number(saved.deficit_amount_cents ?? 0)
  const liveResult = sum(live.planned) - sum(live.actual)
  return savedResult === liveResult ? [] : [`Result: ${describeResult(savedResult)} when closed, ${describeResult(liveResult)} now`]
}
const sum = (side: CategoryCents) => side.needs + side.wants + side.savings
const describeResult = (resultCents: number) => resultCents === 0 ? "on plan" : `${formatCurrencyCents(Math.abs(resultCents))} ${resultCents > 0 ? "under plan" : "over plan"}`

export function encryptedCloseout(state: RehydratedFinancialState, month: string): any {
  const pendingCount = pendingMonthSummary(state.pendingTransactions, month).count
  const saved = state.closeouts.find((item) => String(item.month ?? "").slice(0, 7) === month && item.is_deleted !== true && item.deleted_at == null)
  const allocations = state.closeoutAllocations.filter((item) => String(item.month ?? item.closeout_month ?? "") === month && item.is_deleted !== true).map((item) => {
    const fund = item.fund_id == null ? undefined : state.funds.find((candidate) => sameReferenceId(String(candidate.id ?? ""), String(item.fund_id)))
    return { id: String(item.id ?? ""), fund_id: item.fund_id == null ? null : String(item.fund_id), fund_name: fund?.name == null ? null : String(fund.name), label: item.label == null ? null : String(item.label), amount: formatMoneyCents(item.amount_cents == null ? cents(item.amount) : Number(item.amount_cents)), allocation_type: String(item.allocation_type ?? "fund"), target_month: item.target_month == null ? null : String(item.target_month), category: isBudgetCategory(item.category) ? item.category : null, notes: item.notes == null ? null : String(item.notes) }
  })
  let budget: ReturnType<typeof resolvedBudget> | null = null
  try { budget = resolvedBudget(state.budgets, month) } catch { budget = null }
  if (!budget) return { month, status: "missing_budget", is_closeable: false, pending_count: pendingCount, computed: null, closeout: null }
  const { planned, actual } = closeoutTotalsCents(state, month)!
  const plannedTotal = planned.needs + planned.wants + planned.savings
  const actualTotal = actual.needs + actual.wants + actual.savings
  const difference = plannedTotal - actualTotal
  const resultType = difference > 0 ? "surplus" : difference < 0 ? "deficit" : "balanced"
  const surplus = Math.max(difference, 0)
  const deficit = Math.max(-difference, 0)
  const spendingDifference = planned.needs + planned.wants - actual.needs - actual.wants
  const computed = { month, budget_effective_month: budget.resolvedEffectiveMonth, budget_allocation_mode: budget.settings.allocationMode, monthly_income: formatMoneyCents(budget.settings.monthlyIncomeCents), planned: { needs: formatMoneyCents(planned.needs), wants: formatMoneyCents(planned.wants), savings: formatMoneyCents(planned.savings), total: formatMoneyCents(plannedTotal) }, actual: { needs: formatMoneyCents(actual.needs), wants: formatMoneyCents(actual.wants), savings: formatMoneyCents(actual.savings), total: formatMoneyCents(actualTotal) }, result_type: resultType, surplus_amount: formatMoneyCents(surplus), deficit_amount: formatMoneyCents(deficit), spending_surplus_amount: formatMoneyCents(Math.max(spendingDifference, 0)), spending_deficit_amount: formatMoneyCents(Math.max(-spendingDifference, 0)) }
  const resultAmount = saved?.result_type === "surplus" ? surplus : deficit
  const allocated = allocations.reduce((sum, item) => sum + cents(item.amount), 0)
  const staleReasons = saved && isClosedCloseout(saved) ? closeoutStaleReasons(saved, { planned, actual }) : []
  const closeout = saved ? { id: String(saved.id ?? ""), month, status: isClosedCloseout(saved) ? "closed" : "reopened", result_type: String(saved.result_type ?? resultType), surplus_amount: formatMoneyCents(saved.surplus_amount_cents == null ? (saved.result_type === "surplus" ? resultAmount : 0) : Number(saved.surplus_amount_cents)), deficit_amount: formatMoneyCents(saved.deficit_amount_cents == null ? (saved.result_type === "deficit" ? resultAmount : 0) : Number(saved.deficit_amount_cents)), allocated_amount: formatMoneyCents(allocated), unallocated_amount: formatMoneyCents(Math.max(resultAmount - allocated, 0)), allocations, is_stale: staleReasons.length > 0, stale_reasons: staleReasons, closed_at: String(saved.closed_at ?? ""), reopened_at: null, notes: saved.notes == null ? null : String(saved.notes) } : null
  const currentMonth = getCurrentMonthKey()
  const status = closeout ? (closeout.status === "reopened" ? "reopened" : "closed") : month < currentMonth ? "ready_to_close" : month > currentMonth ? "future" : "open"
  return { month, status, is_closeable: month < currentMonth && pendingCount === 0, pending_count: pendingCount, computed, closeout }
}
