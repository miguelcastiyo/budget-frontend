import { monthDateRange } from "./clock"
import { addMonths, insightRecords, insightsReview, spendingOf, usualWindows } from "./insights-review"
import { filterTransactions } from "./transactions"
import type { TransactionRecord } from "./types"
import { budgetRecords } from "./fund-paid"

// Insights beyond one window: spending by month, one tag over time, repeated
// charges that look like subscriptions, and spending grouped by trip or card.
// Definitions live in docs/insights.md.

export function monthsFrom(first: string, last: string): string[] {
  const result: string[] = []
  for (let month = first.slice(0, 7); month <= last.slice(0, 7); month = addMonths(month, 1)) result.push(month)
  return result
}

const sum = (records: TransactionRecord[]) => records.reduce((total, item) => total + item.amountCents, 0)
const sameTag = (record: TransactionRecord, tagId: string | null) => (record.tagId == null || record.tagId === "" ? null : String(record.tagId)) === tagId

// ---------------------------------------------------------------------------
// Spending by month

export interface MonthSpending { month: string; needsCents: number; wantsCents: number; inProgress: boolean }

/** Spending per month against the budget, split into Needs and Wants: purchases count less what a fund paid. Months after today's month are left out. */
export function spendingByMonth(input: { transactions: TransactionRecord[]; projectedRecurring: TransactionRecord[]; months: string[]; today: string }): MonthSpending[] {
  const currentMonth = input.today.slice(0, 7)
  return input.months.filter((month) => month <= currentMonth).map((month) => {
    const range = monthDateRange(month)
    const spending = budgetRecords(spendingOf(insightRecords(input.transactions, input.projectedRecurring, range.from, range.to), month === currentMonth ? input.today : range.to))
    return {
      month,
      needsCents: sum(spending.filter((item) => item.category === "needs")),
      wantsCents: sum(spending.filter((item) => item.category === "wants")),
      inProgress: month === currentMonth,
    }
  })
}

// ---------------------------------------------------------------------------
// One tag: month by month, its transactions, and why it moved

export const LARGE_PURCHASE_FACTOR = 2
export const LARGE_PURCHASE_MIN_CENTS = 2000
export const TAG_MONTHS_SHOWN = 6

export type TagReason =
  | { kind: "large_purchases"; count: number; overCents: number }
  | { kind: "more_often"; count: number; usualCount: number }
  | { kind: "less_often"; count: number; usualCount: number }
  | { kind: "bigger"; averageCents: number; usualAverageCents: number }
  | { kind: "smaller"; averageCents: number; usualAverageCents: number }

export interface TagDetail {
  tagId: string | null
  cents: number
  count: number
  usualCents: number | null
  usualCount: number | null
  // The average whole month over the months usual uses; for the chart line.
  usualMonthCents: number | null
  months: { month: string; cents: number; inProgress: boolean }[]
  transactions: TransactionRecord[]
  largeIds: string[]
  reason: TagReason | null
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

// Rounds down to a round figure for "over $60".
function roundDownCents(cents: number): number {
  const step = cents >= 10000 ? 5000 : cents >= 2000 ? 1000 : 500
  return Math.floor(cents / step) * step
}

export function tagDetail(input: { transactions: TransactionRecord[]; projectedRecurring: TransactionRecord[]; tagId: string | null; from: string; to: string; today: string }): TagDetail {
  const { tagId, today } = input
  const review = insightsReview({ transactions: input.transactions, projectedRecurring: input.projectedRecurring, from: input.from, to: input.to, today })
  const tag = review.tags.find((item) => item.tagId === tagId)
  const transactions = review.spending.filter((item) => sameTag(item, tagId)).sort((a, b) => b.date.localeCompare(a.date) || b.createdSequence - a.createdSequence)
  const cents = sum(transactions)
  const count = transactions.length

  const firstDate = filterTransactions(input.transactions, { sort: "date_asc" })[0]?.date ?? null
  const startMonth = input.from.slice(0, 7)
  const wholeWindows = usualWindows(startMonth, null, firstDate)
  const history = wholeWindows.flatMap((window) => spendingOf(insightRecords(input.transactions, input.projectedRecurring, window.from, window.to), window.to)).filter((item) => sameTag(item, tagId))
  const usualMonthCents = wholeWindows.length === 0 ? null : Math.round(sum(history) / wholeWindows.length)

  const endMonth = input.to.slice(0, 7) > today.slice(0, 7) ? today.slice(0, 7) : input.to.slice(0, 7)
  const months = spendingByMonthForTag(input.transactions, input.projectedRecurring, tagId, monthsFrom(addMonths(endMonth, -(TAG_MONTHS_SHOWN - 1)), endMonth), today)

  const typical = median(history.map((item) => item.amountCents))
  const threshold = typical == null ? null : Math.max(LARGE_PURCHASE_MIN_CENTS, typical * LARGE_PURCHASE_FACTOR)
  const large = threshold == null ? [] : transactions.filter((item) => item.amountCents >= threshold)

  let reason: TagReason | null = null
  const usualCents = tag?.usualCents ?? null
  const usualCount = tag?.usualCount ?? null
  if (usualCents != null && usualCount != null && cents !== usualCents) {
    const delta = cents - usualCents
    const average = count === 0 ? 0 : Math.round(cents / count)
    const usualAverage = usualCount === 0 ? 0 : Math.round(usualCents / usualCount)
    const largeExtra = sum(large) - large.length * (typical ?? 0)
    if (delta > 0 && large.length > 0 && largeExtra * 2 >= delta) reason = { kind: "large_purchases", count: large.length, overCents: roundDownCents(Math.min(...large.map((item) => item.amountCents))) }
    else if (delta > 0 && count > usualCount) reason = { kind: "more_often", count, usualCount }
    else if (delta > 0 && usualCount > 0) reason = { kind: "bigger", averageCents: average, usualAverageCents: usualAverage }
    else if (delta < 0 && count < usualCount) reason = { kind: "less_often", count, usualCount }
    else if (delta < 0 && count > 0) reason = { kind: "smaller", averageCents: average, usualAverageCents: usualAverage }
  }

  return { tagId, cents, count, usualCents, usualCount, usualMonthCents, months, transactions, largeIds: large.map((item) => item.id), reason }
}

function spendingByMonthForTag(transactions: TransactionRecord[], projected: TransactionRecord[], tagId: string | null, months: string[], today: string) {
  const currentMonth = today.slice(0, 7)
  return months.map((month) => {
    const range = monthDateRange(month)
    const spending = spendingOf(insightRecords(transactions, projected, range.from, range.to), month === currentMonth ? today : range.to)
    return { month, cents: sum(spending.filter((item) => sameTag(item, tagId))), inProgress: month === currentMonth }
  })
}

// ---------------------------------------------------------------------------
// Repeated charges that look like subscriptions

export const SUBSCRIPTION_MIN_MONTHS = 3
// Charges count as the same price within 5%, and at least 50 cents.
export const SUBSCRIPTION_PRICE_TOLERANCE = 0.05
// A subscription with no charge for longer than this is no longer listed.
export const SUBSCRIPTION_STALE_MONTHS = 6

export interface DetectedSubscription {
  key: string
  expense: string
  amountCents: number
  months: number
  lastDate: string
  // Charged this month or last month.
  active: boolean
  monthsSinceLast: number
  category: TransactionRecord["category"]
  tagId: string | null
  cardId: string | null
  billingDay: number
  // The first month a recurring bill set up from it should cover.
  startsMonth: string
}

export function normalizeExpenseName(value: string): string {
  return value.trim().toLowerCase().replace(/[.,/#!$%^&*;:{}=\-_`~()'"]/g, "").replace(/\s+/g, " ")
}

const samePrice = (a: number, b: number) => Math.abs(a - b) <= Math.max(50, Math.round(b * SUBSCRIPTION_PRICE_TOLERANCE))

/**
 * Charges with the same name, charged once a month at the same price for at
 * least 3 months in a row, that are not already a recurring bill.
 */
export function detectSubscriptions(input: { transactions: TransactionRecord[]; recurringNames: string[]; today: string }): DetectedSubscription[] {
  const currentMonth = input.today.slice(0, 7)
  const known = new Set(input.recurringNames.map(normalizeExpenseName))
  const groups = new Map<string, TransactionRecord[]>()
  for (const item of filterTransactions(input.transactions, { to: input.today, sort: "date_asc" })) {
    if (item.source === "recurring" || item.category === "savings") continue
    const key = normalizeExpenseName(item.expense)
    if (!key || known.has(key)) continue
    groups.set(key, [...(groups.get(key) ?? []), item])
  }

  const result: DetectedSubscription[] = []
  for (const [key, records] of groups) {
    const byMonth = new Map<string, TransactionRecord[]>()
    for (const item of records) byMonth.set(item.date.slice(0, 7), [...(byMonth.get(item.date.slice(0, 7)) ?? []), item])
    const last = records[records.length - 1]
    let months = 0
    for (let month = last.date.slice(0, 7); ; month = addMonths(month, -1)) {
      const charges = byMonth.get(month) ?? []
      if (charges.length !== 1 || !samePrice(charges[0].amountCents, last.amountCents)) break
      months++
    }
    if (months < SUBSCRIPTION_MIN_MONTHS) continue
    const lastMonth = last.date.slice(0, 7)
    const monthsSinceLast = monthsFrom(lastMonth, currentMonth).length - 1
    if (monthsSinceLast > SUBSCRIPTION_STALE_MONTHS) continue
    result.push({
      key,
      expense: last.expense.trim(),
      amountCents: last.amountCents,
      months,
      lastDate: last.date,
      active: monthsSinceLast <= 1,
      monthsSinceLast,
      category: last.category,
      tagId: last.tagId,
      cardId: last.cardId,
      billingDay: Number(last.date.slice(8, 10)),
      startsMonth: lastMonth === currentMonth ? addMonths(currentMonth, 1) : currentMonth,
    })
  }
  return result.sort((a, b) => Number(b.active) - Number(a.active) || b.amountCents - a.amountCents || a.key.localeCompare(b.key))
}

// ---------------------------------------------------------------------------
// Spending grouped by trip/event (context) or by card

export interface SpendingGroup { id: string | null; cents: number; count: number; firstDate: string; lastDate: string; tags: { tagId: string | null; cents: number }[] }

export function groupSpending(spending: TransactionRecord[], by: "contextId" | "cardId"): SpendingGroup[] {
  const groups = new Map<string, TransactionRecord[]>()
  for (const item of spending) {
    const value = item[by]
    const key = value == null || value === "" ? "" : String(value)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups.entries()].map(([key, records]) => {
    const tags = new Map<string, number>()
    for (const item of records) {
      const tag = item.tagId == null || item.tagId === "" ? "" : String(item.tagId)
      tags.set(tag, (tags.get(tag) ?? 0) + item.amountCents)
    }
    const dates = records.map((item) => item.date).sort()
    return {
      id: key === "" ? null : key,
      cents: sum(records),
      count: records.length,
      firstDate: dates[0],
      lastDate: dates[dates.length - 1],
      tags: [...tags.entries()].map(([tag, cents]) => ({ tagId: tag === "" ? null : tag, cents })).sort((a, b) => b.cents - a.cents || String(a.tagId).localeCompare(String(b.tagId))),
    }
  }).sort((a, b) => b.cents - a.cents || String(a.id).localeCompare(String(b.id)))
}
