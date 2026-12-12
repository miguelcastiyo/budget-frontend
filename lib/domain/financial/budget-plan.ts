// Words and rows for the Budget page: the Changes list, the next-change line, the Starts
// choices in the edit sheet, and the income-sources line. Pure; months are "YYYY-MM".
import { compareMonthKeys, formatMonthLabel, getNextMonthKey, getPreviousMonthKey } from "@/lib/date-filters"
import { formatSavingsCurrency } from "@/lib/formatters"
import type { BudgetSettings, BudgetSettingsVersionItem } from "./app-types"
import { budgetSummary } from "./settings-summary"

export type BudgetVersionLike = Pick<
  BudgetSettingsVersionItem,
  "applies_from_month" | "applies_until_month" | "monthly_income" | "allocation_mode" | "needs_percent" | "wants_percent" | "savings_percent" | "resolved_amounts"
>

const month = (value: string) => value.slice(0, 7)
const fromOf = (version: BudgetVersionLike) => month(version.applies_from_month)
const untilOf = (version: BudgetVersionLike) => (version.applies_until_month ? month(version.applies_until_month) : null)
const cents = (value: string | null | undefined) => Math.round(Number(String(value ?? "0").replace(/,/g, "")) * 100) || 0

/** "December 2026". */
export function longMonth(value: string): string {
  return formatMonthLabel(value) ?? value
}

/** "December" when `value` is in the same year as `relativeTo`, else "January 2027". */
export function shortMonth(value: string, relativeTo: string): string {
  if (value.slice(0, 4) !== relativeTo.slice(0, 4)) return longMonth(value)
  return longMonth(value).replace(/\s+\d{4}$/, "")
}

function contains(version: BudgetVersionLike, value: string): boolean {
  const until = untilOf(version)
  return compareMonthKeys(fromOf(version), value) <= 0 && (until === null || compareMonthKeys(value, until) < 0)
}

function sorted(versions: BudgetVersionLike[]): BudgetVersionLike[] {
  return [...versions].sort((a, b) => compareMonthKeys(fromOf(a), fromOf(b)))
}

/** The plan that applies in `value`, if any. */
export function versionFor(versions: BudgetVersionLike[], value: string): BudgetVersionLike | null {
  return sorted(versions).filter((version) => contains(version, value)).at(-1) ?? null
}

/** "$9,100 · 50/30/20", or "$9,100 · $4,550 / $2,730 / $1,820" when split by amount. */
export function planLine(version: BudgetVersionLike): string {
  if (version.allocation_mode === "percent") return budgetSummary(version)
  const { needs, wants, savings } = version.resolved_amounts
  return `${formatSavingsCurrency(version.monthly_income)} · ${[needs, wants, savings].map(formatSavingsCurrency).join(" / ")}`
}

/** "October – December 2026", "Since October 2026", "From January 2027", "March 2026". */
export function rangeLabel(version: BudgetVersionLike, currentMonth: string): string {
  const from = fromOf(version)
  const until = untilOf(version)
  if (until === null) return compareMonthKeys(from, currentMonth) <= 0 ? `Since ${longMonth(from)}` : `From ${longMonth(from)}`
  const last = getPreviousMonthKey(until)
  if (last === from) return longMonth(from)
  return `${shortMonth(from, last)} – ${longMonth(last)}`
}

export interface ChangeRow {
  month: string
  label: string
  plan: string
  tag: "This month" | "Showing" | "Scheduled" | null
}

/** Every plan, newest first, marking the one shown and those that start after this month. */
export function changeRows(versions: BudgetVersionLike[], viewedMonth: string, currentMonth: string): ChangeRow[] {
  return sorted(versions).reverse().map((version) => {
    const from = fromOf(version)
    const tag = compareMonthKeys(from, currentMonth) > 0
      ? "Scheduled"
      : contains(version, viewedMonth)
        ? (viewedMonth === currentMonth ? "This month" : "Showing")
        : null
    return { month: from, label: rangeLabel(version, currentMonth), plan: planLine(version), tag }
  })
}

/** The warning line for the next change after `viewedMonth`: "Goes up to $9,400 in January". */
export function nextChangeLine(versions: BudgetVersionLike[], viewedMonth: string): string | null {
  const next = sorted(versions).find((version) => compareMonthKeys(fromOf(version), viewedMonth) > 0)
  if (!next) return null
  const when = shortMonth(fromOf(next), viewedMonth)
  const current = versionFor(versions, viewedMonth)
  if (!current) return `Your plan starts in ${when}`
  const before = cents(current.monthly_income)
  const after = cents(next.monthly_income)
  if (after > before) return `Goes up to ${formatSavingsCurrency(next.monthly_income)} in ${when}`
  if (after < before) return `Goes down to ${formatSavingsCurrency(next.monthly_income)} in ${when}`
  if (planLine(current) !== planLine(next)) return `Split changes in ${when}`
  return `Changes in ${when}`
}

export interface StartOption {
  month: string
  label: string
  description: string
  /** A plan already starts in this month, so saving updates it. */
  replacesExact: boolean
}

/**
 * Where a saved change can start: the month shown and the month after it, never more than
 * one month past `currentMonth`. Each choice says what happens to the plans around it.
 */
export function startOptions(versions: BudgetVersionLike[], viewedMonth: string, currentMonth: string): StartOption[] {
  const months = [viewedMonth]
  const following = getNextMonthKey(viewedMonth)
  if (compareMonthKeys(following, getNextMonthKey(currentMonth)) <= 0) months.push(following)
  const ordered = sorted(versions)
  return months.map((start) => {
    const name = (value: string) => shortMonth(value, start)
    const exact = ordered.find((version) => fromOf(version) === start) ?? null
    const covering = exact ? null : versionFor(ordered, start)
    const after = ordered.find((version) => compareMonthKeys(fromOf(version), start) > 0) ?? null
    const parts: string[] = []
    if (exact) {
      parts.push(compareMonthKeys(start, currentMonth) > 0
        ? `Replaces the change you scheduled for ${name(start)}.`
        : `Updates the plan that starts in ${name(start)}.`)
    } else if (covering) {
      parts.push(`Replaces your ${name(fromOf(covering))} plan from ${name(start)}.`)
    } else {
      parts.push(after ? `Your plan from ${name(start)} until ${name(fromOf(after))}.` : "Your first plan.")
    }
    if (start !== viewedMonth) {
      parts.push(versionFor(ordered, viewedMonth)
        ? `${name(viewedMonth)} keeps its current plan.`
        : `${name(viewedMonth)} stays without a plan.`)
    }
    if (after && (exact || covering)) parts.push(`Your ${name(fromOf(after))} change still happens.`)
    return { month: start, label: longMonth(start), description: parts.join(" "), replacesExact: exact !== null }
  })
}

export function saveLabel(startMonth: string): string {
  return `Save · starts ${longMonth(startMonth)}`
}

type IncomeLike = Pick<
  BudgetSettings,
  "income_source_type" | "primary_monthly_income" | "primary_hourly_rate" | "primary_weekly_hours" | "side_income_type" | "side_income_label" | "side_monthly_income" | "side_hourly_rate" | "side_weekly_hours"
>

const hours = (value: string | null) => String(Number(value ?? 0))

/** "Take-home $8,400 · Freelance $700", or "$42/hr × 40 hrs a week". */
export function incomeSourcesLine(settings: IncomeLike): string {
  const parts = [settings.income_source_type === "hourly"
    ? `${formatSavingsCurrency(settings.primary_hourly_rate ?? "0")}/hr × ${hours(settings.primary_weekly_hours)} hrs a week`
    : `Take-home ${formatSavingsCurrency(settings.primary_monthly_income ?? "0")}`]
  const label = settings.side_income_label?.trim() || "Extra income"
  if (settings.side_income_type === "monthly") parts.push(`${label} ${formatSavingsCurrency(settings.side_monthly_income ?? "0")}`)
  if (settings.side_income_type === "hourly") parts.push(`${label} ${formatSavingsCurrency(settings.side_hourly_rate ?? "0")}/hr × ${hours(settings.side_weekly_hours)} hrs`)
  return parts.join(" · ")
}

/** "$2,721 of it is recurring bills"; null when nothing recurring falls in the category. */
export function recurringShareLine(category: "needs" | "wants" | "savings", amountCents: number): string | null {
  if (amountCents <= 0) return null
  return `${formatSavingsCurrency(amountCents / 100)} of it is recurring ${category === "savings" ? "transfers" : "bills"}`
}
