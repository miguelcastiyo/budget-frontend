// What the Funds screens say about a fund: pace status, the one-line summary,
// and how each activity entry reads. Pure, so the fast check can cover it.
import type { FundEntry, FundListItem } from "@/lib/domain/financial/app-types"
import { fundPace, type FundPace } from "@/lib/domain/financial/funds"
import { parseMoneyCents } from "@/lib/domain/financial/money"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

export function monthLong(month: string): string {
  return `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`
}
export function monthName(month: string): string {
  return MONTHS[Number(month.slice(5, 7)) - 1] ?? month
}
export function monthShort(month: string): string {
  return `${monthName(month).slice(0, 3)} ${month.slice(0, 4)}`
}
export function dayLabel(date: string): string {
  return `${monthName(date.slice(0, 7)).slice(0, 3)} ${Number(date.slice(8, 10))}`
}

/** Whole dollars, cents only when there are any: $1,500 or $12.50. */
export function money(cents: number): string {
  const value = cents / 100
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value)
}

export const cents = (value: string | number | null | undefined) => (value == null || value === "" ? 0 : parseMoneyCents(String(value)))

export interface FundRowView {
  balanceCents: number
  goalCents: number | null
  pace: FundPace
  /** 0–100 */
  percent: number
  /** 0–100, where the balance should be by now; null without a pace line. */
  markerPercent: number | null
  /** Left-hand detail line, e.g. "$300 a month" or "Sep 2027 · needs $310 a month". */
  meta: string
  /** Right-hand status, e.g. "On track · Jun 2027" or "Behind $250"; empty when there is none. */
  status: string
  behind: boolean
  /** Saved to its goal and used (`isFundSpent`). */
  spent: boolean
  /** What was put in and what it paid for purchases. */
  savedCents: number
  paidCents: number
  /** "Japan 2026", or "3 purchases" when they don't share a context. */
  paidFor: string
}

export function fundRowView(fund: FundListItem, plannedCents: number, today: string): FundRowView {
  const balanceCents = cents(fund.current_balance)
  const goalCents = fund.goal_amount == null ? null : cents(fund.goal_amount)
  const spent = fund.is_spent === true
  const savedCents = cents(fund.saved_in_amount)
  const paidCents = cents(fund.purchases_paid_amount)
  const count = fund.purchases_paid_count ?? 0
  const paidFor = fund.purchases_context || `${count} ${count === 1 ? "purchase" : "purchases"}`
  const pace = fundPace({ balanceCents, goalCents, targetMonth: fund.target_month, startDate: fund.first_entry_date ?? null, today, monthlyCents: plannedCents, spent })
  // A spent fund's bar shows how much of what was saved went to what it was for.
  const percent = spent ? (savedCents > 0 ? Math.max(0, Math.min(100, Math.round((paidCents / savedCents) * 100))) : 100)
    : goalCents ? Math.max(0, Math.min(100, Math.round((balanceCents / goalCents) * 100))) : 0
  // No mark at the very start of the line: it would only sit on the bar's edge.
  const markerPercent = goalCents && pace.expectedCents && pace.status !== "reached" && !spent ? Math.min(100, Math.round((pace.expectedCents / goalCents) * 100)) : null
  const planned = plannedCents > 0 ? `${money(plannedCents)} a month` : ""
  const target = fund.target_month ? monthShort(fund.target_month) : ""
  let meta = planned
  let status = ""
  if (pace.status === "spent") {
    meta = `Paid ${money(paidCents)} for ${paidFor}`
    status = "Spent as planned"
  } else if (pace.status === "reached") {
    status = "Reached"
  } else if (pace.status === "on_track") {
    meta = planned || (pace.neededPerMonthCents ? `${money(pace.neededPerMonthCents)} a month` : "")
    status = `On track · ${target}`
  } else if (pace.status === "behind") {
    meta = [target, pace.neededPerMonthCents ? `needs ${money(pace.neededPerMonthCents)} a month` : "target month passed"].filter(Boolean).join(" · ")
    status = `Behind ${money(pace.gapCents)}`
  } else if (pace.status === "no_target") {
    meta = planned || "No target month"
    if (pace.finishMonth) status = `Reach it ${monthShort(pace.finishMonth)}`
  } else {
    meta = planned || (fund.entries_count === 0 ? "Nothing yet" : "")
  }
  return { balanceCents, goalCents, pace, percent, markerPercent, meta, status, behind: pace.status === "behind", spent, savedCents, paidCents, paidFor }
}

/** The one-line summary under a goal on the fund page. */
export function fundSummary(view: FundRowView, plannedCents: number, targetMonth: string | null): string {
  const { pace, goalCents, balanceCents } = view
  if (goalCents == null) return ""
  const goal = money(goalCents)
  if (pace.status === "spent") return `Saved ${money(view.savedCents)} of ${goal} · paid ${money(view.paidCents)} for ${view.paidFor}`
  if (pace.status === "reached") return `You reached your ${goal} goal.`
  if (plannedCents > 0 && pace.finishMonth) return `At ${money(plannedCents)} a month you reach ${goal} in ${monthLong(pace.finishMonth)}.`
  if (targetMonth && pace.neededPerMonthCents) return `Save ${money(pace.neededPerMonthCents)} a month to reach ${goal} by ${monthLong(targetMonth)}.`
  if (targetMonth) return `The target month has passed. ${money(goalCents - balanceCents)} to go.`
  return `${money(goalCents - balanceCents)} to go. Plan a monthly amount to see when you reach it.`
}

export interface EntryView {
  title: string
  meta: string
  /** Signed cents: positive added, negative used. */
  amountCents: number
  /** Tied to a transaction. */
  linked: boolean
}

export function entryView(entry: FundEntry): EntryView {
  const sign = entry.direction === "out" ? -1 : 1
  const amountCents = sign * cents(entry.amount)
  const date = entry.entry_date ? dayLabel(entry.entry_date) : ""
  const note = entry.note?.trim() || ""
  const meta = (text: string) => [date, text].filter(Boolean).join(" · ")
  if (entry.source_type === "transfer") {
    const other = entry.transfer_fund_name?.trim() || "another fund"
    return { title: sign > 0 ? `Moved from ${other}` : `Moved to ${other}`, meta: meta("between funds"), amountCents, linked: false }
  }
  if (entry.source_type === "starting_balance") return { title: "Starting balance", meta: date, amountCents, linked: false }
  if (entry.source_type === "month_closeout") {
    return { title: entry.source_month ? `${monthName(entry.source_month)} leftover` : "Month leftover", meta: meta(entry.source_month ? `from closing ${monthName(entry.source_month)}` : "from a month closeout"), amountCents, linked: false }
  }
  if (entry.source_type === "transaction") {
    const title = entry.transaction_expense?.trim() || note || (sign > 0 ? "Savings transaction" : "Paid from this fund")
    return { title, meta: meta(sign > 0 ? "Savings transaction" : "not in the budget"), amountCents, linked: true }
  }
  if (entry.entry_type === "adjustment" || entry.source_type === "correction") return { title: note || "Correction", meta: date, amountCents, linked: false }
  return { title: note || (sign > 0 ? "Added money" : "Used money"), meta: meta("fund only"), amountCents, linked: false }
}

export type ActivityRow =
  | { kind: "entry"; entry: FundEntry }
  | { kind: "context"; key: string; title: string; meta: string; amountCents: number; href: string }

/**
 * The fund's activity, newest first, with purchases it paid that share a context folded into one row
 * ("Japan 2026 · 18 purchases"), placed where its newest purchase would be.
 */
export function activityRows(entries: FundEntry[]): ActivityRow[] {
  const sorted = sortEntries(entries)
  const groups = new Map<string, FundEntry[]>()
  for (const entry of sorted) {
    const context = entry.direction === "out" && entry.source_type === "transaction" ? entry.transaction_context : null
    if (context) groups.set(context.id, [...(groups.get(context.id) ?? []), entry])
  }
  const rows: ActivityRow[] = []
  const placed = new Set<string>()
  for (const entry of sorted) {
    const context = entry.direction === "out" && entry.source_type === "transaction" ? entry.transaction_context : null
    const group = context ? groups.get(context.id) ?? [] : []
    if (!context || group.length < 2) { rows.push({ kind: "entry", entry }); continue }
    if (placed.has(context.id)) continue
    placed.add(context.id)
    const dates = group.map((item) => item.transaction_date || item.entry_date).filter(Boolean).sort()
    const span = dates.length === 0 ? "" : dates[0] === dates[dates.length - 1] ? dayLabel(dates[0]) : `${dayLabel(dates[0])} – ${dayLabel(dates[dates.length - 1])}`
    const total = group.reduce((sum, item) => sum + cents(item.amount), 0)
    rows.push({
      kind: "context",
      key: `context:${context.id}`,
      title: context.name,
      meta: [span, `${group.length} purchases`, "not in the budget"].filter(Boolean).join(" · "),
      amountCents: -total,
      href: `/transactions?context_id=${encodeURIComponent(context.id)}&when=all`,
    })
  }
  return rows
}

/** Newest first; same-day entries keep their recorded order. */
export function sortEntries(entries: FundEntry[]): FundEntry[] {
  return entries.map((entry, index) => ({ entry, index })).sort((a, b) => b.entry.entry_date.localeCompare(a.entry.entry_date) || b.index - a.index).map(({ entry }) => entry)
}

/**
 * Money added to a fund during a month, from any source except the starting balance (money set aside before
 * the fund existed) and moves from another fund (saved already, in that fund).
 */
export function addedInMonth(entries: FundEntry[], month: string): number {
  return entries.filter((entry) => entry.direction === "in" && entry.source_type !== "starting_balance" && entry.source_type !== "transfer" && entry.entry_date.startsWith(month)).reduce((sum, entry) => sum + cents(entry.amount), 0)
}

export const QUICK_START_FUNDS = ["Emergency fund", "Trip", "Car repairs"]

// --- When the trip's done -------------------------------------------------------------------

/** The fund's state for "Not yet": the card comes back when what it paid or holds changes. */
export function doneKey(fund: Pick<FundListItem, "purchases_paid_amount" | "current_balance">): string {
  return `${fund.purchases_paid_amount ?? "0.00"}:${fund.current_balance}`
}

/** Whether "The trip’s done" shows: an active, spent fund whose "Not yet" was for another state. */
export function showDoneCard(fund: FundListItem): boolean {
  return fund.status === "active" && fund.is_spent === true && fund.done_dismissed_key !== doneKey(fund)
}

export function doneCardText(name: string, balanceCents: number): string {
  return balanceCents > 0
    ? `Move the ${money(balanceCents)} left to another fund, then archive ${name}. It stays in your history.`
    : `Nothing’s left in ${name}. Archive it to tidy up your funds. It stays in your history.`
}

/** The lines under the Move sheet: both balances after the move. */
export function moveEffect(fromName: string, fromCents: number, toName: string, toCents: number, amountCents: number): [string, string] {
  return [`${fromName} goes to ${money(fromCents - amountCents)}`, `${toName} goes up to ${money(toCents + amountCents)}`]
}

export function moveButtonLabel(amountCents: number, toName: string | null): string {
  return amountCents > 0 && toName ? `Move ${money(amountCents)} to ${toName}` : "Move money"
}

/** The archive question when money is left in the fund. */
export function archiveQuestionCopy(name: string, balanceCents: number, totalAfterCents: number) {
  return {
    intro: `${money(balanceCents)} is still in ${name}. What should happen to it?`,
    move: { label: "Move it to another fund first", body: `Pick the fund next, then ${name} is archived.`, effect: "Opens Move money" },
    keep: { label: `Archive with ${money(balanceCents)} in it`, body: "The money stays with the fund and leaves Total in funds. Restore the fund to use it again.", effect: `Total in funds goes down to ${money(totalAfterCents)}` },
  }
}
