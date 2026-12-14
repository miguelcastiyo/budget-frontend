import type { SetupStatus, SetupTask } from "@/lib/api/types"
import type { Category, FundListItem, MonthCloseoutAllocation, MonthCloseoutResponse, MonthCloseoutResultType, MonthOverviewCategoryItem, MonthOverviewResponse } from "@/lib/domain/financial/app-types"
import { monthPace, type PaceResult } from "@/lib/domain/financial/pace"
import { parseDisplayMoney } from "@/lib/domain/financial/money"
import type { OwedSummary } from "@/lib/domain/financial/split"

/** Pure view models for the Overview screen. Formatting stays in the components. */

const toCents = (value: string | number | null | undefined) => Math.round(parseDisplayMoney(value) * 100)
const clampPercent = (value: number) => Math.min(100, Math.max(0, value))

export interface MonthResult {
  type: MonthCloseoutResultType
  amountCents: number
}

export type SummaryView =
  | { kind: "no_budget" }
  | { kind: "future"; budgetCents: number }
  | {
      kind: "current"
      leftCents: number
      spentCents: number
      budgetCents: number
      daysRemaining: number
      dailyCents: number | null
      spentPercent: number
      elapsedPercent: number
      pace: PaceResult | null
    }
  | {
      kind: "ended"
      spentCents: number
      budgetCents: number
      spentPercent: number
      result: MonthResult
      /** "close" for a month ready to close, "reclose" for a reopened one. */
      closeAction: "close" | "reclose" | null
      closed: { closedAt: string; allocations: MonthCloseoutAllocation[]; stale: boolean } | null
    }

function resultFrom(source: { result_type: MonthCloseoutResultType; surplus_amount: string; deficit_amount: string } | null | undefined): MonthResult | null {
  if (!source) return null
  const amount = source.result_type === "surplus" ? source.surplus_amount : source.result_type === "deficit" ? source.deficit_amount : "0"
  return { type: source.result_type, amountCents: toCents(amount) }
}

export function summaryView(overview: MonthOverviewResponse, closeout: MonthCloseoutResponse | null): SummaryView {
  if (!overview.budget.has_budget) return { kind: "no_budget" }
  const budgetCents = toCents(overview.summary.total_budget)
  const spentCents = toCents(overview.summary.total_spent)
  const spentPercent = budgetCents > 0 ? clampPercent((spentCents / budgetCents) * 100) : spentCents > 0 ? 100 : 0
  const progress = overview.month_progress

  if (progress.status === "future") return { kind: "future", budgetCents }

  if (progress.status === "current") {
    return {
      kind: "current",
      leftCents: toCents(overview.summary.left_this_month),
      spentCents,
      budgetCents,
      daysRemaining: progress.days_remaining,
      dailyCents: progress.daily_available_remaining == null ? null : toCents(progress.daily_available_remaining),
      spentPercent,
      elapsedPercent: clampPercent(parseDisplayMoney(progress.percent_elapsed)),
      pace: monthPace({ budgetCents, actualCents: spentCents, elapsedDays: progress.days_elapsed, daysInMonth: progress.days_in_month }),
    }
  }

  const saved = closeout?.closeout ?? null
  const isClosed = closeout?.status === "closed" && saved !== null
  const fallback: MonthResult = budgetCents >= spentCents
    ? { type: budgetCents === spentCents ? "balanced" : "surplus", amountCents: budgetCents - spentCents }
    : { type: "deficit", amountCents: spentCents - budgetCents }
  const result = (isClosed ? resultFrom(saved) : resultFrom(closeout?.computed)) ?? fallback

  return {
    kind: "ended",
    spentCents,
    budgetCents,
    spentPercent,
    result,
    closeAction: closeout?.status === "ready_to_close" ? "close" : closeout?.status === "reopened" ? "reclose" : null,
    closed: isClosed && saved ? { closedAt: saved.closed_at, allocations: saved.allocations.filter((item) => toCents(item.amount) !== 0), stale: saved.is_stale } : null,
  }
}

export type BudgetRowTone = "neutral" | "good" | "warning" | "danger"

export interface BudgetRowView {
  category: Category
  spentCents: number
  budgetCents: number
  /** Bar fill, 0-100. */
  fillPercent: number
  isOver: boolean
  /** Right-hand figure, e.g. "left", "over", "to go". */
  headline: { amountCents: number; label: "left" | "over" | "to go" | "short" | "extra" } | { text: "Saved" | "No budget" }
  note: { text: string; tone: BudgetRowTone } | null
  /** Money in budgetCents that a closeout rolled in, and the month it came from (YYYY-MM). */
  rollover: { amountCents: number; fromMonth: string } | null
}

/**
 * One row per category. Savings reads the other way round: putting away more than the
 * even spread is ahead of plan, not over pace.
 */
export function budgetRows(overview: MonthOverviewResponse, formatAmount: (cents: number) => string): BudgetRowView[] {
  const progress = overview.month_progress
  return overview.categories.map((item: MonthOverviewCategoryItem) => {
    const spentCents = toCents(item.actual_spend)
    const budgetCents = toCents(item.budget_amount)
    const remainingCents = budgetCents - spentCents
    const isSavings = item.category === "savings"
    const isOver = !isSavings && spentCents > budgetCents
    const fillPercent = budgetCents > 0 ? clampPercent((spentCents / budgetCents) * 100) : spentCents > 0 ? 100 : 0
    const isPast = progress.status === "past"

    let headline: BudgetRowView["headline"]
    if (budgetCents <= 0 && spentCents <= 0) headline = { text: "No budget" }
    else if (isSavings) headline = remainingCents > 0 ? { amountCents: remainingCents, label: isPast ? "short" : "to go" } : remainingCents < 0 ? { amountCents: -remainingCents, label: "extra" } : { text: "Saved" }
    else headline = remainingCents >= 0 ? { amountCents: remainingCents, label: "left" } : { amountCents: -remainingCents, label: "over" }

    let note: BudgetRowView["note"] = null
    if (progress.status === "current") {
      const pace = monthPace({ budgetCents, actualCents: spentCents, elapsedDays: progress.days_elapsed, daysInMonth: progress.days_in_month })
      if (pace) {
        const gap = formatAmount(Math.abs(pace.deltaCents))
        if (isSavings) note = pace.status === "on" ? { text: "On track", tone: "good" } : pace.status === "over" ? { text: "Ahead of plan", tone: "good" } : { text: `${gap} behind plan`, tone: "warning" }
        else note = pace.status === "on" ? { text: "On pace", tone: "good" } : pace.status === "over" ? { text: `${gap} over pace`, tone: "warning" } : { text: `${gap} under pace`, tone: "good" }
      }
    } else if (isPast && budgetCents > 0) {
      if (isSavings) note = remainingCents > 0 ? { text: "Below plan", tone: "warning" } : { text: "Saved in full", tone: "good" }
      else note = isOver ? { text: "Over budget", tone: "danger" } : { text: "Under budget", tone: "good" }
    }

    const rolloverCents = toCents(item.rollover_amount)
    const rollover = rolloverCents > 0 && item.rollover_from_month ? { amountCents: rolloverCents, fromMonth: item.rollover_from_month } : null
    return { category: item.category, spentCents, budgetCents, fillPercent, isOver, headline, note, rollover }
  })
}

export type TodoItem =
  | { kind: "review"; count: number }
  | { kind: "close_previous"; month: string; result: MonthResult | null }
  | { kind: "recurring_failed" }
  | { kind: "owed"; totalCents: number; count: number }
  | { kind: "setup"; task: SetupTask }

export interface TodoInput {
  pendingCount: number
  reviewEnabled: boolean
  /** The month before the one shown, when the one shown is the current month. */
  previousCloseout: MonthCloseoutResponse | null
  recurringFailed: boolean
  setupStatus: SetupStatus | null
  setupDismissed: boolean
  /** Money owed to you on split purchases, across months. */
  owed?: OwedSummary | null
}

export const TODO_LIMIT = 4

/** The To do card's items, most urgent first. An empty list hides the card. */
export function todoItems(input: TodoInput): TodoItem[] {
  const items: TodoItem[] = []
  if (input.reviewEnabled && input.pendingCount > 0) items.push({ kind: "review", count: input.pendingCount })
  const previous = input.previousCloseout
  if (previous && (previous.status === "ready_to_close" || previous.status === "reopened")) {
    items.push({ kind: "close_previous", month: previous.month, result: resultFrom(previous.computed) })
  }
  if (input.recurringFailed) items.push({ kind: "recurring_failed" })
  if (input.owed && input.owed.count > 0) items.push({ kind: "owed", totalCents: input.owed.totalCents, count: input.owed.count })
  const setup = input.setupStatus
  if (setup?.budget_profile_complete && !setup.onboarding_dismissed && !input.setupDismissed) {
    for (const task of setup.setup_tasks) if (!task.completed) items.push({ kind: "setup", task })
  }
  return items.slice(0, TODO_LIMIT)
}

export interface FundsSummary {
  activeCount: number
  totalCents: number
}

export function fundsSummary(funds: FundListItem[]): FundsSummary {
  const active = funds.filter((fund) => fund.status === "active")
  return { activeCount: active.length, totalCents: active.reduce((sum, fund) => sum + toCents(fund.current_balance), 0) }
}
