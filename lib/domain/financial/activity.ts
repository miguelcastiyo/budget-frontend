// Words, ranges and rows for the Activity page: the month summary, the filters and their chips, search
// results, Coming up and the detail sheet's links. Pure; dates are "YYYY-MM-DD", months "YYYY-MM".
import { formatDateValue, getMonthDateRange } from "@/lib/date-filters"
import { formatCurrency } from "@/lib/formatters"
import type { Category, SortOrder, TransactionFilters, TransactionGroupTotal, TransactionMark, TransactionSummary } from "./app-types"
import { parseDisplayMoneyCents } from "./money"
import { monthAndYear, monthInYear } from "@/lib/month-labels"

export type ActivityWhen = "month" | "last_30_days" | "this_year" | "all" | "custom"
export type SearchScope = "month" | "all"

export interface ActivityFilters {
  when: ActivityWhen
  /** Used when `when` is "custom". */
  custom: { from: string; to: string } | null
  /** Offered only with picked dates; every other range lists newest first. */
  sort: SortOrder
  categories: Category[]
  tagIds: string[]
  cardIds: string[]
  contextIds: string[]
  marks: TransactionMark[]
}

export const EMPTY_ACTIVITY_FILTERS: ActivityFilters = { when: "month", custom: null, sort: "date_desc", categories: [], tagIds: [], cardIds: [], contextIds: [], marks: [] }

export const CATEGORIES: Category[] = ["needs", "wants", "savings"]
export const CATEGORY_LABELS: Record<Category, string> = { needs: "Needs", wants: "Wants", savings: "Savings" }
export const MARKS: TransactionMark[] = ["split", "owed", "note", "recurring", "imported", "fund"]
export const MARK_LABELS: Record<TransactionMark, string> = { split: "Split", note: "Has a note", recurring: "Recurring", imported: "Imported", fund: "Paid from a fund", owed: "Owed to you" }

export interface ActivityReferences {
  tags: Array<{ id: string; name: string }>
  cards: Array<{ id: string; name: string }>
  contexts: Array<{ id: string; name: string }>
}

const cents = parseDisplayMoneyCents
const money = (value: string | number) => formatCurrency(value)

function shiftDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number)
  const shifted = new Date(Date.UTC(y, m - 1, d + days))
  return shifted.toISOString().slice(0, 10)
}

/** The dates a When choice covers; no bound means all time. */
export function activityRange(when: ActivityWhen, month: string, custom: ActivityFilters["custom"], today: string): { from?: string; to?: string } {
  if (when === "month") {
    const range = getMonthDateRange(month)
    return range ? { from: range.date_from, to: range.date_to } : {}
  }
  if (when === "last_30_days") return { from: shiftDays(today, -29), to: today }
  if (when === "this_year") return { from: `${today.slice(0, 4)}-01-01`, to: today }
  if (when === "custom" && custom) return { from: custom.from <= custom.to ? custom.from : custom.to, to: custom.from <= custom.to ? custom.to : custom.from }
  return {}
}

/** Searching the month can widen to all time; every other When keeps its own range. */
export function searchesAllTime(filters: ActivityFilters, query: string, scope: SearchScope): boolean {
  return query.trim() !== "" && filters.when === "month" && scope === "all"
}

export interface ActivityQuery {
  month: string
  filters: ActivityFilters
  query: string
  scope: SearchScope
  today: string
  pageSize?: number
}

/** The list's filters. Bills not logged yet stay out: they have their own Coming up row. */
export function activityTransactionFilters({ month, filters, query, scope, today, pageSize = 50 }: ActivityQuery): TransactionFilters {
  const range = searchesAllTime(filters, query, scope) ? {} : activityRange(filters.when, month, filters.custom, today)
  const result: TransactionFilters = { sort: filters.when === "custom" ? filters.sort : "date_desc", page_size: pageSize, projected: "exclude" }
  if (range.from && range.to) {
    result.date_from = range.from
    result.date_to = range.to
  }
  if (filters.categories.length) result.categories = filters.categories.join(",")
  if (filters.tagIds.length) result.tag_ids = filters.tagIds.join(",")
  if (filters.cardIds.length) result.card_ids = filters.cardIds.join(",")
  if (filters.contextIds.length) result.context_ids = filters.contextIds.join(",")
  if (filters.marks.length) result.marks = filters.marks.join(",")
  const q = query.trim()
  if (q) result.q = q
  return result
}

/** The month on its own: what the summary card and Coming up read. */
export function monthFilters(month: string, projected: "exclude" | "only"): TransactionFilters {
  const range = getMonthDateRange(month)
  return { date_from: range?.date_from, date_to: range?.date_to, projected, sort: projected === "only" ? "date_asc" : "date_desc", page_size: projected === "only" ? 100 : 1 }
}

/** How many filters are on, for the Filters button. A When other than the month counts as one. */
export function activeFilterCount(filters: ActivityFilters): number {
  return filters.categories.length + filters.tagIds.length + filters.cardIds.length + filters.contextIds.length + filters.marks.length + (filters.when === "month" ? 0 : 1)
}

export function hasActiveFilters(filters: ActivityFilters): boolean {
  return activeFilterCount(filters) > 0
}

export function whenLabel(when: ActivityWhen, month: string, custom: ActivityFilters["custom"], today: string): string {
  if (when === "month") return month === today.slice(0, 7) ? "This month" : monthAndYear(month)
  if (when === "last_30_days") return "Last 30 days"
  if (when === "this_year") return "This year"
  if (when === "all") return "All time"
  if (!custom) return "Pick dates…"
  const range = activityRange("custom", month, custom, today)
  return `${shortDate(range.from!)} – ${shortDate(range.to!)}`
}

/** "Dec 9". */
export function shortDate(date: string): string {
  return formatDateValue(date, { month: "short", day: "numeric" })
}

export interface FilterChip {
  key: string
  label: string
  category?: Category
}

/** One removable chip for each filter that is on, in the order of the sheet. */
export function filterChips(filters: ActivityFilters, references: ActivityReferences, month: string, today: string): FilterChip[] {
  const name = (list: Array<{ id: string; name: string }>, id: string) => list.find((item) => item.id === id)?.name ?? "Unknown"
  return [
    ...(filters.when === "month" ? [] : [{ key: "when", label: whenLabel(filters.when, month, filters.custom, today) }]),
    ...filters.categories.map((category) => ({ key: `category:${category}`, label: CATEGORY_LABELS[category], category })),
    ...filters.tagIds.map((id) => ({ key: `tag:${id}`, label: name(references.tags, id) })),
    ...filters.cardIds.map((id) => ({ key: `card:${id}`, label: name(references.cards, id) })),
    ...filters.contextIds.map((id) => ({ key: `context:${id}`, label: name(references.contexts, id) })),
    ...filters.marks.map((mark) => ({ key: `mark:${mark}`, label: MARK_LABELS[mark] })),
  ]
}

/** Turns off the filter behind a chip. */
export function removeFilterChip(filters: ActivityFilters, key: string): ActivityFilters {
  const split = key.indexOf(":")
  const kind = split < 0 ? key : key.slice(0, split)
  const value = split < 0 ? "" : key.slice(split + 1)
  if (kind === "when") return { ...filters, when: "month", custom: null, sort: "date_desc" }
  if (kind === "category") return { ...filters, categories: filters.categories.filter((item) => item !== value) }
  if (kind === "tag") return { ...filters, tagIds: filters.tagIds.filter((item) => item !== value) }
  if (kind === "card") return { ...filters, cardIds: filters.cardIds.filter((item) => item !== value) }
  if (kind === "context") return { ...filters, contextIds: filters.contextIds.filter((item) => item !== value) }
  if (kind === "mark") return { ...filters, marks: filters.marks.filter((item) => item !== value) }
  return filters
}

export function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

export interface PartRow {
  category: Category
  label: string
  spent: string
  /** The part's budget for the month, with any rollover; null without a plan. */
  budget: string | null
  /** The part's share of the month's spending, 0–100, for the bar. */
  share: number
}

/** Needs, Wants and Savings: what was logged against each budget. */
export function partRows(byCategory: TransactionGroupTotal[] | undefined, budgets: Partial<Record<Category, string>> | null): PartRow[] {
  const spent = (category: Category) => cents(byCategory?.find((item) => item.key === category)?.total)
  const total = CATEGORIES.reduce((sum, category) => sum + spent(category), 0)
  return CATEGORIES.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    spent: (spent(category) / 100).toFixed(2),
    budget: budgets?.[category] ?? null,
    share: total > 0 ? (spent(category) / total) * 100 : 0,
  }))
}

/** The month's whole budget: the parts' budgets added up, or null unless every part has one. */
export function budgetTotal(parts: PartRow[]): string | null {
  if (parts.length === 0 || parts.some((part) => part.budget === null)) return null
  return (parts.reduce((sum, part) => sum + cents(part.budget!), 0) / 100).toFixed(2)
}

/** Activity's title: the month ("December", "December 2025" in another year), or the range ("Last 30 days"). */
export function activityTitle(when: ActivityWhen, month: string, custom: ActivityFilters["custom"], today: string): string {
  return when === "month" ? monthInYear(month, today) : whenLabel(when, month, custom, today)
}

/** "23 transactions". */
export function countLabel(count: number): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? "transaction" : "transactions"}`
}

function rangeSuffix(when: ActivityWhen, month: string, custom: ActivityFilters["custom"], today: string): string {
  if (when === "month") return ` in ${monthInYear(month, today)}`
  if (when === "last_30_days") return " in the last 30 days"
  if (when === "this_year") return " this year"
  if (when === "all") return " across all time"
  return custom ? `, ${whenLabel("custom", month, custom, today)}` : ""
}

/** "Dining out in December": names the narrowest single filter that is on. */
export function filteredTitle(filters: ActivityFilters, references: ActivityReferences, month: string, today: string): string {
  const one = (ids: string[], list: Array<{ id: string; name: string }>) => (ids.length === 1 ? list.find((item) => item.id === ids[0])?.name ?? null : null)
  const subject = one(filters.tagIds, references.tags)
    ?? one(filters.contextIds, references.contexts)
    ?? one(filters.cardIds, references.cards)
    ?? (filters.categories.length === 1 ? CATEGORY_LABELS[filters.categories[0]] : null)
    ?? (filters.marks.length === 1 ? MARK_LABELS[filters.marks[0]] : null)
  const suffix = rangeSuffix(filters.when, month, filters.custom, today)
  if (subject) return `${subject}${suffix}`
  if (hasActiveFilters({ ...filters, when: "month" })) return `What you picked${suffix}`
  return `Spent${suffix}`
}

/**
 * "6 transactions · 39% of Wants this month". The share shows only for the month,
 * and only when everything that matched sits in one part.
 */
export function filteredLine(summary: Pick<TransactionSummary, "count" | "total_spent" | "by_category">, monthByCategory: TransactionGroupTotal[] | undefined, when: ActivityWhen): string {
  const parts = [countLabel(summary.count)]
  const categories = summary.by_category ?? []
  if (when === "month" && categories.length === 1) {
    const category = categories[0].key as Category
    const partSpent = cents(monthByCategory?.find((item) => item.key === category)?.total)
    if (partSpent > 0 && CATEGORY_LABELS[category]) {
      parts.push(`${Math.round((cents(summary.total_spent) / partSpent) * 100)}% of ${CATEGORY_LABELS[category]} this month`)
    }
  }
  return parts.join(" · ")
}

function monthsBetween(fromMonth: string, toMonth: string): number {
  const [fy, fm] = fromMonth.split("-").map(Number)
  const [ty, tm] = toMonth.split("-").map(Number)
  return (ty - fy) * 12 + (tm - fm)
}

/**
 * Search's answer to "how much do I spend on this?": "23 matches · $412.60", and across months
 * "since March 2025 · about $20 a month".
 */
export function searchLine(summary: Pick<TransactionSummary, "count" | "total_spent" | "first_date">, allTime: boolean, today: string): { lead: string; detail: string | null } {
  const lead = summary.count === 0 ? "0 matches" : `${summary.count.toLocaleString("en-US")} ${summary.count === 1 ? "match" : "matches"} · ${money(summary.total_spent)}`
  if (!allTime || !summary.first_date || summary.count === 0) return { lead, detail: null }
  const firstMonth = summary.first_date.slice(0, 7)
  const months = monthsBetween(firstMonth, today.slice(0, 7)) + 1
  if (months < 2) return { lead, detail: null }
  const perMonth = Math.round(cents(summary.total_spent) / months / 100)
  return { lead, detail: `since ${monthAndYear(firstMonth)} · about ${perMonth < 1 ? "under $1" : formatCurrency(perMonth).replace(/\.00$/, "")} a month` }
}

/** "Electric, Car payment, Rent and 3 more". */
export function comingUpLine(names: string[]): string {
  const unique = [...new Set(names)]
  if (unique.length <= 1) return unique[0] ?? ""
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`
  if (unique.length === 3) return `${unique[0]}, ${unique[1]} and ${unique[2]}`
  return `${unique.slice(0, 3).join(", ")} and ${unique.length - 3} more`
}

/** "Today · Fri, Dec 11", "Yesterday · Thu, Dec 10", "Wed, Dec 9". */
export function dayLabel(date: string, today: string): string {
  const label = formatDateValue(date, { weekday: "short", month: "short", day: "numeric" })
  if (date === today) return `Today · ${label}`
  if (date === shiftDays(today, -1)) return `Yesterday · ${label}`
  return label
}

/** "Show 6 · $265.30" on the filter sheet's button. */
export function showButtonLabel(count: number | null, total: string | null): string {
  if (count === null) return "Show results"
  if (count === 0) return "No matches"
  return `Show ${count.toLocaleString("en-US")} · ${money(total ?? "0")}`
}

/** "Logs on the 27th" or "Logs on the last day", for a recurring transaction's detail. */
export function recurringScheduleLine(rule: { billing_type: string; billing_day: number | null } | null | undefined): string {
  if (!rule) return "Recurring bill"
  if (rule.billing_type === "last_day" || !rule.billing_day) return "Logs on the last day"
  const day = rule.billing_day
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"
  return `Logs on the ${day}${suffix}`
}

/** "Dining out · 6 this month · $265.30". */
export function moreLikeThisLine(tagName: string, summary: Pick<TransactionSummary, "count" | "total_spent"> | null, month: string, today: string): string {
  if (!summary) return tagName
  const when = month === today.slice(0, 7) ? "this month" : `in ${monthInYear(month, today)}`
  return `${tagName} · ${summary.count} ${when} · ${money(summary.total_spent)}`
}

/** "Earlier in December · 14 more", or "14 more" outside one month. */
export function loadMoreLabel(remaining: number, month: string | null, today: string): string {
  return month ? `Earlier in ${monthInYear(month, today)} · ${remaining.toLocaleString("en-US")} more` : `${remaining.toLocaleString("en-US")} more`
}

/** The month's total for one day or month, from the summary's groups. */
export function groupTotal(groups: TransactionGroupTotal[] | undefined, key: string): TransactionGroupTotal | null {
  return groups?.find((item) => item.key === key) ?? null
}
