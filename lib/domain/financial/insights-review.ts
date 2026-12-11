import { daysInMonth, monthDateRange, weekdayOfDate } from "./clock"
import { sameRecurringReference } from "./recurring"
import { filterTransactions } from "./transactions"
import type { TransactionRecord } from "./types"

// Insights review: what was really spent in a window, and how it compares with
// the same days of the months before. Definitions live in docs/insights.md.

export const USUAL_MONTHS = 3
// A tag only counts as "changed" when it moved by at least this much...
export const CHANGE_MIN_CENTS = 1000
// ...and by at least this share of its usual amount.
export const CHANGE_MIN_SHARE = 0.15
export const CHANGES_SHOWN = 3
export const NOTABLE_SHOWN = 5

export interface TagSpend { tagId: string | null; cents: number; count: number; usualCents: number | null; usualCount: number | null }
export interface TagChange { tagId: string | null; cents: number; usualCents: number; deltaCents: number; count: number; usualCount: number }
export interface InsightsReview {
  from: string
  to: string
  // The last day counted: today for a window that is still running.
  through: string | null
  status: "current" | "past" | "upcoming"
  spending: TransactionRecord[]
  spentCents: number
  count: number
  savingsCents: number
  upcomingCents: number
  usual: { cents: number; count: number; months: number; throughDay: number | null } | null
  tags: TagSpend[]
  changes: TagChange[]
  flexible: { cents: number; days: number; perDayCents: number; weekendCents: number; weekendDays: number }
  notable: TransactionRecord[]
}

const sum = (records: TransactionRecord[]) => records.reduce((total, item) => total + item.amountCents, 0)
const tagKey = (tagId: string | null) => tagId == null || tagId === "" ? "" : String(tagId)

export function addMonths(month: string, offset: number): string {
  const [year, number] = month.split("-").map(Number)
  const index = year * 12 + (number - 1) + offset
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`
}

function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1
}

// Real transactions plus the projected recurring bills that have no real
// transaction yet, so a bill that was already charged is counted once.
export function insightRecords(transactions: TransactionRecord[], projectedRecurring: TransactionRecord[], from: string, to: string): TransactionRecord[] {
  const actual = filterTransactions(transactions, { from, to, sort: "date_asc" })
  const charged = actual.filter((item) => item.source === "recurring")
  const projected = projectedRecurring.filter((item) => item.date >= from && item.date <= to && !charged.some((existing) => existing.date === item.date && sameRecurringReference(existing.recurringExpenseId, item.recurringExpenseId)))
  return [...actual, ...projected].sort((a, b) => a.date.localeCompare(b.date) || a.createdSequence - b.createdSequence || a.id.localeCompare(b.id))
}

// Spending: on or before today, not Savings.
export function spendingOf(records: TransactionRecord[], through: string | null): TransactionRecord[] {
  return through == null ? [] : records.filter((item) => item.date <= through && item.category !== "savings")
}

function byTag(records: TransactionRecord[]): Map<string, { cents: number; count: number }> {
  const result = new Map<string, { cents: number; count: number }>()
  for (const item of records) {
    const key = tagKey(item.tagId)
    const current = result.get(key) ?? { cents: 0, count: 0 }
    result.set(key, { cents: current.cents + item.amountCents, count: current.count + 1 })
  }
  return result
}

// The months that "usual" averages: the 3 before, cut to the same days of the
// month, skipping any month up to and including the month of the first transaction.
export function usualWindows(month: string, throughDay: number | null, firstDate: string | null, count = USUAL_MONTHS): { from: string; to: string }[] {
  if (firstDate == null) return []
  const firstMonth = firstDate.slice(0, 7)
  const windows: { from: string; to: string }[] = []
  for (let offset = 1; offset <= count; offset++) {
    const previous = addMonths(month, -offset)
    if (previous <= firstMonth) break
    const range = monthDateRange(previous)
    const lastDay = throughDay == null ? daysInMonth(previous) : Math.min(throughDay, daysInMonth(previous))
    windows.push({ from: range.from, to: `${previous}-${String(lastDay).padStart(2, "0")}` })
  }
  return windows
}

export function insightsReview(input: { transactions: TransactionRecord[]; projectedRecurring: TransactionRecord[]; from: string; to: string; today: string }): InsightsReview {
  const { from, to, today } = input
  const status = today < from ? "upcoming" : today > to ? "past" : "current"
  const through = status === "upcoming" ? null : status === "past" ? to : today
  const records = insightRecords(input.transactions, input.projectedRecurring, from, to)
  const spending = spendingOf(records, through)
  const savingsCents = through == null ? 0 : sum(records.filter((item) => item.date <= through && item.category === "savings"))
  const upcomingCents = sum(records.filter((item) => (through == null || item.date > through) && item.category !== "savings"))
  const spentCents = sum(spending)

  // Usual only applies to one whole calendar month.
  const month = from.slice(0, 7)
  const singleMonth = from === monthDateRange(month).from && to === monthDateRange(month).to
  const firstDate = filterTransactions(input.transactions, { sort: "date_asc" })[0]?.date ?? null
  const throughDay = status === "current" ? Number(today.slice(8, 10)) : null
  const windows = singleMonth && status !== "upcoming" ? usualWindows(month, throughDay, firstDate) : []
  const previous = windows.map((window) => spendingOf(insightRecords(input.transactions, input.projectedRecurring, window.from, window.to), window.to))
  const usual = windows.length === 0 ? null : {
    cents: Math.round(sum(previous.flat()) / windows.length),
    count: Math.round(previous.flat().length / windows.length),
    months: windows.length,
    throughDay,
  }

  const current = byTag(spending)
  const before = byTag(previous.flat())
  const tags: TagSpend[] = [...new Set([...current.keys(), ...(usual ? before.keys() : [])])].map((key) => {
    const now = current.get(key) ?? { cents: 0, count: 0 }
    const then = before.get(key) ?? { cents: 0, count: 0 }
    return { tagId: key === "" ? null : key, cents: now.cents, count: now.count, usualCents: usual ? Math.round(then.cents / windows.length) : null, usualCount: usual ? Math.round(then.count / windows.length) : null }
  }).filter((item) => item.cents > 0 || (item.usualCents ?? 0) > 0)
    .sort((a, b) => b.cents - a.cents || (b.usualCents ?? 0) - (a.usualCents ?? 0) || String(a.tagId).localeCompare(String(b.tagId)))

  const changes: TagChange[] = usual == null ? [] : tags
    .map((item) => ({ tagId: item.tagId, cents: item.cents, usualCents: item.usualCents ?? 0, deltaCents: item.cents - (item.usualCents ?? 0), count: item.count, usualCount: item.usualCount ?? 0 }))
    .filter((item) => Math.abs(item.deltaCents) >= CHANGE_MIN_CENTS && Math.abs(item.deltaCents) >= item.usualCents * CHANGE_MIN_SHARE)
    .sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents) || String(a.tagId).localeCompare(String(b.tagId)))
    .slice(0, CHANGES_SHOWN)

  const flexibleRecords = spending.filter((item) => item.source !== "recurring")
  const days = through == null ? 0 : dayCount(from, through)
  let weekendDays = 0
  for (let index = 0; index < days; index++) {
    const date = new Date(Date.parse(`${from}T00:00:00Z`) + index * 86400000).toISOString().slice(0, 10)
    if ([0, 6].includes(weekdayOfDate(date))) weekendDays++
  }
  const flexibleCents = sum(flexibleRecords)
  const flexible = {
    cents: flexibleCents,
    days,
    perDayCents: days === 0 ? 0 : Math.round(flexibleCents / days),
    weekendCents: sum(flexibleRecords.filter((item) => [0, 6].includes(weekdayOfDate(item.date)))),
    weekendDays,
  }

  const notable = [...flexibleRecords].sort((a, b) => b.amountCents - a.amountCents || b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).slice(0, NOTABLE_SHOWN)

  return { from, to, through, status, spending, spentCents, count: spending.length, savingsCents, upcomingCents, usual, tags, changes, flexible, notable }
}
