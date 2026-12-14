// Split purchases. A split purchase keeps what you paid (`splitTotalCents`) beside your share, which is
// the record's `amountCents`: every budget, Insights and context count reads the share and needs no change.
// The rest is owed to you until it is paid back, or settled from the start. Pure; money in cents.
import { formatCurrencyCents } from "@/lib/formatters"
import { FinancialDomainError } from "./errors"
import { formatMoneyCents } from "./money"
import type { TransactionSplit } from "./app-types"

export type SplitSettle = "owed" | "settled"
export type SplitState = "none" | "legacy" | "owed" | "settled"

export interface SplitFields {
  amountCents: number
  isSplit: boolean
  splitTotalCents?: number | null
  splitSettle?: SplitSettle | null
  splitPaidBackCents?: number | null
  splitPaidBackOn?: string | null
  splitLegacyChecked?: boolean
}

/** A split as a command sets it: what you paid, and whether the rest is owed or settled. */
export interface SplitInput { totalCents: number; settle: SplitSettle }

const invalid = (field: string, message: string) => new FinancialDomainError("VALIDATION_FAILED", "Request validation failed", [{ field, message }])

/** Your half of what you paid: you take the odd cent. */
export function halfShareCents(totalCents: number): number {
  return totalCents - Math.floor(totalCents / 2)
}

/** What is still owed to you: what you paid, less your share and what came back. */
export function owedCents(record: SplitFields): number {
  if (!record.splitTotalCents || record.splitSettle !== "owed") return 0
  return Math.max(record.splitTotalCents - record.amountCents - (record.splitPaidBackCents ?? 0), 0)
}

/**
 * none: not split. legacy: marked Split before splits had a share. owed: some of it is still owed to you.
 * settled: nothing is owed, either from the start or once it was all paid back.
 */
export function splitState(record: SplitFields): SplitState {
  if (record.splitTotalCents == null) return record.isSplit ? "legacy" : "none"
  return owedCents(record) > 0 ? "owed" : "settled"
}

/** The money that actually moved for the purchase: what you paid when it is split, else the amount. */
export function cashCents(record: { amountCents: number; splitTotalCents?: number | null }): number {
  return record.splitTotalCents ?? record.amountCents
}

/** Checks a split against its share. Throws the domain's validation error. */
export function validateSplit(shareCents: number, split: SplitInput, paidBackCents = 0): void {
  if (!Number.isSafeInteger(split.totalCents) || split.totalCents <= 0) throw invalid("split.total", "must be greater than 0")
  if (split.settle !== "owed" && split.settle !== "settled") throw invalid("split.settle", "must be owed or settled")
  if (shareCents > split.totalCents) throw invalid("amount", "your share can't be more than what you paid")
  if (paidBackCents > split.totalCents - shareCents) throw invalid("split.total", "is less than what was already paid back")
}

/** The split fields for a record, from a command's split: null clears them, undefined keeps the current ones. */
export function splitFields(shareCents: number, split: SplitInput | null | undefined, current: Partial<SplitFields> = {}): Pick<SplitFields, "splitTotalCents" | "splitSettle" | "splitPaidBackCents" | "splitPaidBackOn"> {
  if (split === null) return { splitTotalCents: null, splitSettle: null, splitPaidBackCents: null, splitPaidBackOn: null }
  if (split === undefined) {
    if (current.splitTotalCents != null) validateSplit(shareCents, { totalCents: current.splitTotalCents, settle: current.splitSettle ?? "settled" }, current.splitPaidBackCents ?? 0)
    return { splitTotalCents: current.splitTotalCents ?? null, splitSettle: current.splitSettle ?? null, splitPaidBackCents: current.splitPaidBackCents ?? null, splitPaidBackOn: current.splitPaidBackOn ?? null }
  }
  const paidBack = current.splitPaidBackCents ?? 0
  validateSplit(shareCents, split, paidBack)
  return { splitTotalCents: split.totalCents, splitSettle: split.settle, splitPaidBackCents: paidBack || null, splitPaidBackOn: paidBack ? current.splitPaidBackOn ?? null : null }
}

/** The split after `cents` came back on `date`. Throws when nothing is owed or it's more than is owed. */
export function markPaidBack<T extends SplitFields>(record: T, cents: number, date: string): T {
  const owed = owedCents(record)
  if (owed <= 0) throw invalid("split", "nothing is owed on this purchase")
  if (!Number.isSafeInteger(cents) || cents <= 0) throw invalid("amount", "must be greater than 0")
  if (cents > owed) throw invalid("amount", `can't be more than the ${formatCurrencyCents(owed)} owed`)
  return { ...record, splitPaidBackCents: (record.splitPaidBackCents ?? 0) + cents, splitPaidBackOn: date }
}

/** Whole days from `from` to `to` (YYYY-MM-DD), never negative. */
export function daysBetween(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)
  return Number.isFinite(ms) ? Math.max(Math.round(ms / 86_400_000), 0) : 0
}

function shortDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number)
  if (!year || !month || !day) return date
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
}

export type SplitChip = { tone: "owed" | "done"; text: string } | null

/** The row's chip: "Owed $456.20" while waiting, "Paid back Oct 9" once it came back, none otherwise. */
export function splitChip(record: SplitFields): SplitChip {
  const state = splitState(record)
  if (state === "owed") return { tone: "owed", text: `Owed ${formatCurrencyCents(owedCents(record))}` }
  if (state === "settled" && record.splitPaidBackOn) return { tone: "done", text: `Paid back ${shortDate(record.splitPaidBackOn)}` }
  return null
}

/** The line under a split row's amount: "of $912.40". */
export function splitOfLine(record: SplitFields): string | null {
  return record.splitTotalCents ? `of ${formatCurrencyCents(record.splitTotalCents)}` : null
}

/** "Waiting · 14 days" for the detail. */
export function waitingText(date: string, today: string): string {
  const days = daysBetween(date, today)
  return days === 0 ? "Waiting · today" : `Waiting · ${days} ${days === 1 ? "day" : "days"}`
}

export interface OwedSummary { totalCents: number; count: number; oldestDays: number }

/** Everything owed to you, across months. */
export function owedSummary(records: Array<SplitFields & { date: string; isDeleted?: boolean }>, today: string): OwedSummary {
  let totalCents = 0
  let count = 0
  let oldest: string | null = null
  for (const record of records) {
    if (record.isDeleted) continue
    const owed = owedCents(record)
    if (owed <= 0) continue
    totalCents += owed
    count++
    if (!oldest || record.date < oldest) oldest = record.date
  }
  return { totalCents, count, oldestDays: oldest ? daysBetween(oldest, today) : 0 }
}

/** "3 splits waiting · oldest 27 days". */
export function owedSummaryLine(summary: OwedSummary): string {
  const splits = `${summary.count} ${summary.count === 1 ? "split" : "splits"} waiting`
  return summary.count > 1 ? `${splits} · oldest ${summary.oldestDays} ${summary.oldestDays === 1 ? "day" : "days"}` : splits
}

/** The Add sheet's line under the split: what counts and what's owed. */
export function splitSummaryLine(shareCents: number, totalCents: number, settle: SplitSettle, monthName: string): string {
  const owed = Math.max(totalCents - shareCents, 0)
  const counts = `Your ${formatCurrencyCents(shareCents)} share counts toward ${monthName}.`
  return settle === "owed" && owed > 0 ? `${counts} ${formatCurrencyCents(owed)} is owed to you.` : counts
}

/** The split as the screens read it, or null when the purchase is not split. */
export function splitView(record: SplitFields): TransactionSplit | null {
  const state = splitState(record)
  if (state === "none") return null
  if (state === "legacy") return { status: "legacy", total: "", owed: "0.00", paid_back: "0.00", paid_back_on: null, settle: null, legacy_checked: record.splitLegacyChecked === true }
  return {
    status: state,
    total: formatMoneyCents(record.splitTotalCents ?? 0),
    owed: formatMoneyCents(owedCents(record)),
    paid_back: formatMoneyCents(record.splitPaidBackCents ?? 0),
    paid_back_on: record.splitPaidBackOn ?? null,
    settle: record.splitSettle ?? "settled",
  }
}

/** What "The rest" can be: owed, settled, or (a recurring bill) paid back on each charge. */
export type SplitRest = SplitSettle | "each_month"

/** A split as a form holds it before saving. */
export interface SplitDraft {
  on: boolean
  /** Half of what you paid, another amount, or not picked yet (a Split from before shares). */
  shareMode: "half" | "other" | "unset"
  /** Other amount, as typed (normalized money or ""). */
  otherShare: string
  rest: SplitRest
}

export const EMPTY_SPLIT_DRAFT: SplitDraft = { on: false, shareMode: "half", otherShare: "", rest: "owed" }

/** Your share from a draft and what you paid: null while it can't be worked out, with the error to show. */
export function splitDraftShare(draft: SplitDraft, totalCents: number, parseOther: (value: string) => number | null): { active: boolean; shareCents: number | null; error: string | null } {
  const active = draft.on && draft.shareMode !== "unset"
  if (!active) return { active, shareCents: null, error: null }
  const shareCents = draft.shareMode === "half" ? (totalCents > 0 ? halfShareCents(totalCents) : null) : parseOther(draft.otherShare)
  const error = draft.shareMode === "other" && totalCents > 0 && shareCents != null && shareCents > totalCents ? "Your share can’t be more than what you paid." : null
  return { active, shareCents, error }
}

/** The Recurring sheets' line under the split. */
export function recurringSplitSummaryLine(shareCents: number, totalCents: number, rest: SplitRest): string {
  const owed = Math.max(totalCents - shareCents, 0)
  const counts = `Your ${formatCurrencyCents(shareCents)} share counts each month.`
  if (owed === 0 || rest === "settled") return counts
  return rest === "each_month" ? `${counts} The other ${formatCurrencyCents(owed)} is marked paid back on each charge.` : `${counts} ${formatCurrencyCents(owed)} is owed to you each month.`
}

/** An old split (marked Split before shares) that still needs its share picked. */
export function needsShare(record: SplitFields): boolean {
  return splitState(record) === "legacy" && record.splitLegacyChecked !== true
}

/** "12 old splits need a share". */
export function oldSplitsLine(count: number): string {
  return `${count} old ${count === 1 ? "split needs" : "splits need"} a share`
}
