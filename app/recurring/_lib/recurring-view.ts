import type { Category, DetectedSubscriptionItem, RecurringBillingType, RecurringCharge, RecurringExpense } from "@/lib/domain/financial/app-types"
import { getCurrentMonthKey, getLocalDateKey } from "@/lib/date-filters"
import { formatMoneyCents, parseMoneyCents } from "@/lib/domain/financial/money"
import { EMPTY_SPLIT_DRAFT, halfShareCents, splitDraftShare, type SplitDraft } from "@/lib/domain/financial/split"
import { getRecurringOccurrenceStatus, getVersionForMonth, groupRecurringRulesBySeries } from "./recurring-series"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

/** Whole dollars, with cents only when there are any: $1,725, $11.99. */
export function money(valueCents: number): string {
  const value = valueCents / 100
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value)
}

export function monthName(month: string): string {
  return MONTHS[Number(month.slice(5, 7)) - 1] ?? month
}

export function ordinal(day: number): string {
  const tens = day % 100
  if (tens >= 11 && tens <= 13) return `${day}th`
  return `${day}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"}`
}

export const cents = (value: string | null | undefined) => { try { return parseMoneyCents(value ?? "0") } catch { return 0 } }

export function addMonths(month: string, amount: number): string {
  const [year, monthNumber] = month.split("-").map(Number)
  const date = new Date(year, monthNumber - 1 + amount, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
}

/** "January", or "January 2028" when it isn't this year or next January. */
export function monthLabel(month: string, current: string): string {
  const sameYear = month.slice(0, 4) === current.slice(0, 4)
  const nextJanuary = month === addMonths(current, 1)
  return sameYear || nextJanuary ? monthName(month) : `${monthName(month)} ${month.slice(0, 4)}`
}

/** "Dec 27" */
export function shortDate(date: string): string {
  return `${monthName(date.slice(0, 7)).slice(0, 3)} ${Number(date.slice(8, 10))}`
}

/** The charge date in `month` for a billing rule: the day, or the month's last day when it is shorter. */
export function chargeDate(billing: { billing_type: RecurringBillingType; billing_day: number | null }, month: string): string {
  const [year, monthNumber] = month.split("-").map(Number)
  const lastDay = new Date(year, monthNumber, 0).getDate()
  const day = billing.billing_type === "last_day" ? lastDay : Math.min(Math.max(billing.billing_day ?? 1, 1), lastDay)
  return `${month}-${String(day).padStart(2, "0")}`
}

/** The version after `month`: a scheduled change, a scheduled pause, or the month it resumes. */
export function laterVersion(versions: RecurringExpense[], month: string): RecurringExpense | null {
  return versions.find((item) => item.starts_month > month) ?? null
}

/** "on the 27th", or "on the last day". */
export function billingDayLabel(item: Pick<RecurringExpense, "billing_type" | "billing_day">): string {
  return item.billing_type === "last_day" ? "on the last day" : `on the ${ordinal(item.billing_day ?? 1)}`
}

/** One line on what a scheduled change does, for the row: "Goes up to $1,800 in January". */
export function changeLine(current: RecurringExpense, next: RecurringExpense): string {
  const when = `in ${monthName(next.starts_month)}`
  if (current.is_active && !next.is_active) return `Pauses ${when}`
  if (!current.is_active && next.is_active) return `Starts again ${when}`
  const from = cents(current.amount)
  const to = cents(next.amount)
  if (to > from) return `Goes up to ${money(to)} ${when}`
  if (to < from) return `Goes down to ${money(to)} ${when}`
  if (next.billing_type !== current.billing_type || next.billing_day !== current.billing_day) return `Moves to ${billingDayLabel(next).replace("on ", "")} ${when}`
  return `Changes ${when}`
}

export type RowStatus = "upcoming" | "due" | "logged" | "paused" | "ended" | "later"

export interface RecurringRowView {
  seriesId: string
  /** The version that applies this month (for ended series, the last one). */
  item: RecurringExpense
  name: string
  amountCents: number
  category: Category
  /** The charge this row is about: this month's, or for an item not started yet, its first. */
  date: string
  /** "DEC" and "27" for the date tile. */
  tileMonth: string
  tileDay: string
  /** "Housing · Debit" */
  meta: string
  status: RowStatus
  /** A scheduled change, in words; null when none. */
  change: string | null
}

export interface RecurringMonthView {
  month: string
  /** Active items' amounts this month, by category. */
  monthlyCents: number
  byCategory: Record<Category, number>
  activeCount: number
  paidCents: number
  toComeCents: number
  /** Not logged yet this month, by due date. */
  comingUp: RecurringRowView[]
  /** Logged this month, by due date. */
  logged: RecurringRowView[]
  /** Items whose first month is later, soonest first. */
  later: RecurringRowView[]
  /** Paused items, then items that have ended. */
  inactive: RecurringRowView[]
}

function rowFor(seriesId: string, item: RecurringExpense, status: RowStatus, change: string | null): RecurringRowView {
  const date = status === "later" ? chargeDate(item, item.starts_month) : item.projected_date_for_month
  return {
    seriesId,
    item,
    name: item.expense,
    amountCents: cents(item.amount),
    category: item.category,
    date,
    tileMonth: monthName(date.slice(0, 7)).slice(0, 3).toUpperCase(),
    tileDay: String(Number(date.slice(8, 10))),
    meta: [item.tag.name, item.card?.name].filter(Boolean).join(" · "),
    status,
    change,
  }
}

const byDate = (a: RecurringRowView, b: RecurringRowView) => a.item.projected_date_for_month.localeCompare(b.item.projected_date_for_month) || a.name.localeCompare(b.name)

/**
 * The Recurring page for one month: what repeats costs every month, what is still coming,
 * what has logged, and what is paused or has ended. `items` are all versions of every series.
 */
export function recurringMonthView(items: RecurringExpense[], month = getCurrentMonthKey(), today = new Date()): RecurringMonthView {
  const view: RecurringMonthView = { month, monthlyCents: 0, byCategory: { needs: 0, wants: 0, savings: 0 }, activeCount: 0, paidCents: 0, toComeCents: 0, comingUp: [], logged: [], later: [], inactive: [] }
  const todayKey = getLocalDateKey(today)
  const paused: RecurringRowView[] = []
  const ended: RecurringRowView[] = []

  groupRecurringRulesBySeries(items).forEach((versions, seriesId) => {
    const current = getVersionForMonth(versions, month)
    if (!current) {
      const first = versions[0]
      const last = versions[versions.length - 1]
      if (first && first.starts_month > month) {
        if (first.is_active) view.later.push(rowFor(seriesId, first, "later", null))
      } else if (last?.ends_month && last.ends_month < month) {
        ended.push(rowFor(seriesId, last, "ended", null))
      }
      return
    }
    if (!current.is_active) {
      const next = laterVersion(versions, month)
      paused.push(rowFor(seriesId, current, "paused", next ? changeLine(current, next) : null))
      return
    }
    const next = laterVersion(versions, month)
    const occurrence = getRecurringOccurrenceStatus(current, month, today)
    const change = next ? changeLine(current, next) : current.ends_month === month ? `Ends after ${monthName(month)}` : null
    const row = rowFor(seriesId, current, occurrence === "logged" ? "logged" : current.projected_date_for_month < todayKey ? "due" : "upcoming", change)
    view.activeCount += 1
    view.monthlyCents += row.amountCents
    view.byCategory[row.category] += row.amountCents
    if (row.status === "logged") {
      view.paidCents += row.amountCents
      view.logged.push(row)
    } else {
      view.toComeCents += row.amountCents
      view.comingUp.push(row)
    }
  })

  view.comingUp.sort(byDate)
  view.logged.sort(byDate)
  view.later.sort((a, b) => a.item.starts_month.localeCompare(b.item.starts_month) || a.name.localeCompare(b.name))
  view.inactive = [...paused.sort(byDate), ...ended.sort((a, b) => (b.item.ends_month ?? "").localeCompare(a.item.ends_month ?? "") || a.name.localeCompare(b.name))]
  return view
}

/** "Phone, Gym, Roth IRA and 4 more" */
export function namesLine(rows: RecurringRowView[], shown = 3): string {
  const names = rows.map((row) => row.name)
  if (names.length <= shown) return names.join(", ")
  return `${names.slice(0, shown).join(", ")} and ${names.length - shown} more`
}

/** "In 4 days", "Tomorrow", "Today", or nothing past a week. */
export function soonLabel(date: string, today = new Date()): string | null {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const [y, m, d] = date.split("-").map(Number)
  const days = Math.round((new Date(y, m - 1, d).getTime() - start.getTime()) / 86400000)
  if (days < 0 || days > 7) return null
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`
}

// ---------------------------------------------------------------------------
// Detail

export interface PriceStep {
  /** "From January 2027", "Oct 2026 – now", "Apr – Sep 2026" */
  label: string
  amountCents: number
  /** Change from the step before, in percent; null for the first. */
  changePercent: number | null
}

export interface SeriesDetail {
  seriesId: string
  /** The version that applies this month; for a series not started yet, its first; for an ended one, its last. */
  current: RecurringExpense
  /** A scheduled change, pause or resume. */
  next: RecurringExpense | null
  status: RowStatus
  /** The next charge, or null while paused or after it ends. */
  nextCharge: { date: string; amountCents: number } | null
  started: string
  /** Newest first; empty when the price never changed. */
  priceHistory: PriceStep[]
  /** The last three logged charges, newest first. */
  logged: { transactionId: string; date: string; amountCents: number }[]
  /** True when every version starts after this month. */
  notStarted: boolean
}

const monthShort = (month: string) => monthName(month).slice(0, 3)

function stepLabel(start: string, end: string | null, month: string): string {
  if (start > month) return `From ${monthName(start)} ${start.slice(0, 4)}`
  if (end === null || end >= month) return `${monthShort(start)} ${start.slice(0, 4)} – now`
  if (start === end) return `${monthShort(start)} ${start.slice(0, 4)}`
  return start.slice(0, 4) === end.slice(0, 4)
    ? `${monthShort(start)} – ${monthShort(end)} ${end.slice(0, 4)}`
    : `${monthShort(start)} ${start.slice(0, 4)} – ${monthShort(end)} ${end.slice(0, 4)}`
}

/** The prices a series has had: active versions in a row at the same amount count as one step. */
export function priceHistory(versions: RecurringExpense[], month: string): PriceStep[] {
  const steps: { start: string; end: string | null; amountCents: number }[] = []
  for (const version of versions.filter((item) => item.is_active)) {
    const amount = cents(version.amount)
    const last = steps[steps.length - 1]
    if (last && last.amountCents === amount) last.end = version.ends_month
    else steps.push({ start: version.starts_month, end: version.ends_month, amountCents: amount })
  }
  if (steps.length < 2) return []
  return steps
    .map((step, index) => ({
      label: stepLabel(step.start, step.end, month),
      amountCents: step.amountCents,
      changePercent: index === 0 || steps[index - 1].amountCents === 0 ? null : Math.round(((step.amountCents - steps[index - 1].amountCents) / steps[index - 1].amountCents) * 100),
    }))
    .reverse()
}

export function seriesDetail(versions: RecurringExpense[], charges: RecurringCharge[], month = getCurrentMonthKey(), today = new Date()): SeriesDetail | null {
  if (versions.length === 0) return null
  const ordered = [...versions].sort((a, b) => a.starts_month.localeCompare(b.starts_month) || a.id.localeCompare(b.id))
  const view = recurringMonthView(ordered, month, today)
  const row = [...view.comingUp, ...view.logged, ...view.later, ...view.inactive][0]
  const current = row?.item ?? ordered[ordered.length - 1]
  const status: RowStatus = row?.status ?? "ended"
  const next = laterVersion(ordered, month)
  const ids = new Set(ordered.map((item) => item.id))

  let nextCharge: SeriesDetail["nextCharge"] = null
  if (status === "upcoming" || status === "due") {
    nextCharge = { date: current.projected_date_for_month, amountCents: cents(current.amount) }
  } else if (status === "later") {
    nextCharge = { date: chargeDate(current, current.starts_month), amountCents: cents(current.amount) }
  } else if (status === "logged" || status === "paused") {
    const following = addMonths(month, 1)
    const rule = getVersionForMonth(ordered, following)
    if (rule?.is_active) nextCharge = { date: chargeDate(rule, following), amountCents: cents(rule.amount) }
  }

  return {
    seriesId: current.series_id,
    current,
    next,
    status,
    nextCharge,
    started: ordered[0].starts_month,
    priceHistory: priceHistory(ordered, month),
    logged: charges.filter((charge) => ids.has(charge.recurring_expense_id)).slice(0, 3).map((charge) => ({ transactionId: charge.transaction_id, date: charge.date, amountCents: cents(charge.amount) })),
    notStarted: ordered[0].starts_month > month,
  }
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

/** "Today", "Tomorrow", "Sunday, in 16 days", or "Jan 27" more than six weeks out. */
export function nextChargeLabel(date: string, today = new Date()): string {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const [y, m, d] = date.split("-").map(Number)
  const target = new Date(y, m - 1, d)
  const days = Math.round((target.getTime() - start.getTime()) / 86400000)
  if (days === 0) return "Today"
  if (days === 1) return "Tomorrow"
  if (days < 0 || days > 42) return shortDate(date)
  return `${WEEKDAYS[target.getDay()]}, in ${days} days`
}

/** "+4%" or "−12%" */
export function percentLabel(value: number): string {
  return value > 0 ? `+${value}%` : value < 0 ? `−${Math.abs(value)}%` : "0%"
}

// ---------------------------------------------------------------------------
// Edit and New

export type StartChoice = "this" | "next" | "later"

export interface EditValues {
  expense: string
  amount: string
  category: Category
  tag_id: string
  card_id: string
  billing_type: RecurringBillingType
  billing_day: number | null
  /** Split: `amount` then holds what you pay, and your share comes from here. */
  split: SplitDraft
}

/** A rule's split as the sheets edit it. */
export function splitDraftFrom(item: Pick<RecurringExpense, "amount" | "split">): SplitDraft {
  if (!item.split) return EMPTY_SPLIT_DRAFT
  const half = parseMoneyCents(item.amount) === halfShareCents(parseMoneyCents(item.split.total))
  return { on: true, shareMode: half ? "half" : "other", otherShare: half ? "" : item.amount, rest: item.split.settle === "settled" ? "settled" : item.split.paid_back_each_month ? "each_month" : "owed" }
}

export function editValuesFrom(item: RecurringExpense): EditValues {
  return { expense: item.expense, amount: item.split ? item.split.total : item.amount, category: item.category, tag_id: item.tag.id, card_id: item.card?.id ?? "", billing_type: item.billing_type, billing_day: item.billing_type === "last_day" ? null : item.billing_day ?? 1, split: splitDraftFrom(item) }
}

const otherCents = (value: string) => { const amount = cents(value); return amount > 0 ? amount : null }

/** What a sheet saves for an amount and split: the share as `amount`, and `split` (null to clear it). */
export function recurringAmountInput(amount: string, split: SplitDraft, wasSplit: boolean): { amountCents: number; error: string | null; input: { amount: string; split?: { total: string; settle: "owed" | "settled"; paid_back_each_month: boolean } | null } } {
  const totalCents = cents(amount)
  const share = splitDraftShare(split, totalCents, otherCents)
  if (!share.active || share.shareCents == null) return { amountCents: share.active ? 0 : totalCents, error: share.error, input: { amount: formatMoneyCents(Math.max(totalCents, 0)), ...(wasSplit && !split.on ? { split: null } : {}) } }
  return {
    amountCents: share.shareCents,
    error: share.error,
    input: { amount: formatMoneyCents(share.shareCents), split: { total: formatMoneyCents(totalCents), settle: split.rest === "settled" ? "settled" : "owed", paid_back_each_month: split.rest === "each_month" } },
  }
}

/** True when the values differ from the item's. */
export function hasEditChanges(item: RecurringExpense, values: EditValues): boolean {
  const before = editValuesFrom(item)
  const now = recurringAmountInput(values.amount, values.split, Boolean(item.split)).input
  const was = recurringAmountInput(before.amount, before.split, Boolean(item.split)).input
  return values.expense.trim() !== before.expense
    || cents(values.amount) !== cents(before.amount)
    || JSON.stringify(now) !== JSON.stringify(was)
    || values.category !== before.category
    || values.tag_id !== before.tag_id
    || (values.card_id || "") !== (before.card_id || "")
    || values.billing_type !== before.billing_type
    || (values.billing_type === "day_of_month" && values.billing_day !== before.billing_day)
}

/** The month a change starts for a Starting choice. */
export function startMonthFor(choice: StartChoice, month: string, laterMonth: string): string {
  return choice === "this" ? month : choice === "next" ? addMonths(month, 1) : laterMonth
}

/** "Repeats" row text: "Monthly on the 27th", or "Monthly on the last day". */
export function repeatsLabel(billing: { billing_type: RecurringBillingType; billing_day: number | null }): string {
  return `Monthly ${billingDayLabel(billing)}`
}

/** What the change does, month by month: "Dec 27 · $1,725", then "Jan 27 onward · $1,800". */
export function editPreview(item: RecurringExpense, values: EditValues, startMonth: string, month: string): { label: string; amountCents: number }[] {
  const next = { label: `${shortDate(chargeDate(values, startMonth))} onward`, amountCents: cents(values.amount) }
  if (startMonth <= month) return [next]
  const lines = [{ label: shortDate(chargeDate(item, month)), amountCents: cents(item.amount) }]
  if (startMonth > addMonths(month, 1)) lines[0].label = `${shortDate(chargeDate(item, month))} – ${shortDate(chargeDate(item, addMonths(startMonth, -1)))}`
  return [...lines, next]
}

/** "Save · from January" */
export function saveLabel(startMonth: string, month: string): string {
  return `Save · from ${monthLabel(startMonth, month)}`
}

/** New: the first charge defaults to next month when this month's day has passed, so a bill already paid isn't counted twice. */
export function defaultFirstCharge(billing: { billing_type: RecurringBillingType; billing_day: number | null }, today = new Date()): "this" | "next" {
  return chargeDate(billing, getCurrentMonthKey(today)) < getLocalDateKey(today) ? "next" : "this"
}

/** "Add · $96 every month", or "Add" before there is an amount. */
export function addLabel(amount: string): string {
  const value = cents(amount)
  return value > 0 ? `Add · ${money(value)} every month` : "Add"
}

/** The Overview row: "$3,096 a month · 2 coming up this week". */
export function overviewLine(view: RecurringMonthView, today = new Date()): string | null {
  if (view.activeCount === 0) return null
  const soon = view.comingUp.filter((row) => soonLabel(row.item.projected_date_for_month, today) !== null).length
  return `${money(view.monthlyCents)} a month · ${soon === 0 ? "nothing due this week" : `${soon} coming up this week`}`
}

/** A suggestion's line: "$38 on the 9th · 4 months in a row". */
export function suggestionLine(item: Pick<DetectedSubscriptionItem, "amount" | "billing_day" | "months">): string {
  return `${money(cents(item.amount))} on the ${ordinal(item.billing_day)} · ${item.months} months in a row`
}
