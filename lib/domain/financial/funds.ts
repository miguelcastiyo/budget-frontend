import { formatMoneyCents } from "./money"

export type FundStatus = "active" | "archived"
export type FundEntrySource = "manual" | "starting_balance" | "transaction" | "month_closeout" | "correction" | "transfer"
export interface Fund { id: string; name: string; fundType: string; goalAmountCents: number | null; status: FundStatus; sortOrder: number }
export interface FundLedgerEntry { id: string; fundId: string; entryType: string; direction: "in" | "out"; amountCents: number; sourceType: FundEntrySource; sourceTransactionId: string | null; sourceCloseoutId: string | null; sourceCloseoutAllocationId?: string | null; entryDate: string; isVoided: boolean; isDeleted: boolean }

export function activeLedgerEntries(entries: FundLedgerEntry[], fundId: string): FundLedgerEntry[] { return entries.filter((entry) => entry.fundId === fundId && !entry.isVoided && !entry.isDeleted) }
export function ledgerBalance(entries: FundLedgerEntry[], fundId: string): number { return activeLedgerEntries(entries, fundId).reduce((total, entry) => total + (entry.direction === "in" ? entry.amountCents : -entry.amountCents), 0) }
export function sourceBreakdown(entries: FundLedgerEntry[], fundId: string): Record<FundEntrySource, string> {
  const result: Record<FundEntrySource, number> = { month_closeout: 0, transaction: 0, manual: 0, starting_balance: 0, correction: 0, transfer: 0 }
  for (const entry of activeLedgerEntries(entries, fundId)) result[entry.sourceType in result ? entry.sourceType : "manual"] += entry.direction === "in" ? entry.amountCents : -entry.amountCents
  return Object.fromEntries(Object.entries(result).map(([key, value]) => [key, formatMoneyCents(value)])) as Record<FundEntrySource, string>
}
export function goalState(fund: Fund, entries: FundLedgerEntry[]) { const balance = ledgerBalance(entries, fund.id); const goal = fund.goalAmountCents; return { balance, balanceText: formatMoneyCents(balance), remaining: goal === null ? null : formatMoneyCents(Math.max(0, goal - balance)), percentFunded: goal === null || goal === 0 ? null : formatMoneyCents(Math.round((balance * 10000) / goal)), isGoalMet: goal !== null && balance >= goal, status: fund.status } }
export function archiveFund(fund: Fund): Fund { return { ...fund, status: "archived" } }
export function restoreFund(fund: Fund): Fund { return { ...fund, status: "active" } }
export function canReceiveEntry(fund: Fund): boolean { return fund.status === "active" }
export function orderedFunds(funds: Fund[]): Fund[] { return [...funds].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "en-US") || a.id.localeCompare(b.id)) }

/**
 * Where a fund's money came from and went: everything put in (any source, a move from another fund
 * included) and what it paid for purchases.
 */
export function fundFlows(entries: FundLedgerEntry[], fundId: string): { savedInCents: number; purchasesPaidCents: number } {
  let savedInCents = 0
  let purchasesPaidCents = 0
  for (const entry of activeLedgerEntries(entries, fundId)) {
    if (entry.direction === "in") savedInCents += entry.amountCents
    else if (entry.sourceType === "transaction") purchasesPaidCents += entry.amountCents
  }
  return { savedInCents, purchasesPaidCents }
}

/**
 * A goal fund is spent, used for what it was saved for, once what was put in reached the goal and it has
 * paid for purchases. It is then no longer behind on its goal, and the money left can be moved on.
 */
export function isFundSpent(goalCents: number | null, flows: { savedInCents: number; purchasesPaidCents: number }): boolean {
  return goalCents !== null && goalCents > 0 && flows.savedInCents >= goalCents && flows.purchasesPaidCents > 0
}

export type FundPaceStatus = "open_ended" | "no_target" | "reached" | "on_track" | "behind" | "spent"
export interface FundPaceInput {
  balanceCents: number
  goalCents: number | null
  /** YYYY-MM */
  targetMonth: string | null
  /** Date of the fund's first entry (YYYY-MM-DD); the pace line starts at the 1st of that month. */
  startDate: string | null
  /** YYYY-MM-DD */
  today: string
  /** What goes in each month (the plan for this month); 0 when nothing is planned. */
  monthlyCents: number
  /** Saved to its goal and then used (`isFundSpent`). */
  spent?: boolean
}
export interface FundPace {
  status: FundPaceStatus
  /** Where the balance should be at the start of this month, on a straight line from the 1st of the first entry's month to the goal at the end of the target month. Checking at month starts means no one is behind in their first month, and the check moves once a month, like saving does. */
  expectedCents: number | null
  /** How far below the line the balance is, in whole dollars (cents value). 0 unless behind. */
  gapCents: number
  /** Months left including this one; null without a target month. */
  monthsLeft: number | null
  /** (goal − balance) ÷ months left, rounded up to a dollar. */
  neededPerMonthCents: number | null
  /** The month the goal is reached at `monthlyCents` a month, counting this month as the first. */
  finishMonth: string | null
}

const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1
const monthFromIndex = (index: number) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`
const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86400000
const roundUpToDollar = (cents: number) => Math.ceil(cents / 100) * 100

export function fundPace(input: FundPaceInput): FundPace {
  const { balanceCents, goalCents, targetMonth, startDate, today, monthlyCents } = input
  const base: FundPace = { status: "open_ended", expectedCents: null, gapCents: 0, monthsLeft: null, neededPerMonthCents: null, finishMonth: null }
  if (goalCents === null || goalCents <= 0) return base
  if (input.spent) return { ...base, status: "spent" }
  const remaining = goalCents - balanceCents
  if (remaining <= 0) return { ...base, status: "reached" }
  const thisMonth = monthIndex(today)
  const finishMonth = monthlyCents > 0 ? monthFromIndex(thisMonth + Math.ceil(remaining / monthlyCents) - 1) : null
  if (!targetMonth) return { ...base, status: "no_target", finishMonth }
  const monthsLeft = Math.max(monthIndex(targetMonth) - thisMonth + 1, 0)
  const neededPerMonthCents = monthsLeft > 0 ? roundUpToDollar(remaining / monthsLeft) : null
  const start = dayNumber(`${(startDate ?? today).slice(0, 7)}-01`)
  const end = dayNumber(`${monthFromIndex(monthIndex(targetMonth) + 1)}-01`)
  const now = dayNumber(`${today.slice(0, 7)}-01`)
  const share = end <= start || now >= end ? 1 : Math.max(0, (now - start) / (end - start))
  const expectedCents = Math.round(goalCents * share)
  const gap = expectedCents - balanceCents
  // Within a dollar of the line counts as on track.
  const behind = gap >= 100
  return { status: behind ? "behind" : "on_track", expectedCents, gapCents: behind ? roundUpToDollar(gap) : 0, monthsLeft, neededPerMonthCents, finishMonth }
}
