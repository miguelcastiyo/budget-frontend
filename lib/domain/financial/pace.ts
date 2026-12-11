import type { MoneyCents } from "./money"

/**
 * Month pace: how spending (or saving) so far compares with an even spread of the budget
 * across the month. "over" means more than an even spread by the end of today; for a
 * savings target that is good news, so callers choose the wording.
 */
export type PaceStatus = "on" | "over" | "under"

export interface PaceInput {
  budgetCents: MoneyCents
  actualCents: MoneyCents
  /** Days of the month counted as passed, including today. */
  elapsedDays: number
  daysInMonth: number
}

export interface PaceResult {
  /** What an even spread of the budget comes to by the end of today. */
  expectedCents: MoneyCents
  /** actual - expected: positive is over pace, negative is under. */
  deltaCents: MoneyCents
  status: PaceStatus
}

/** Within this much of the even spread counts as on pace: 2% of the budget, at least $1. */
export function paceToleranceCents(budgetCents: MoneyCents): MoneyCents {
  return Math.max(100, Math.round(budgetCents * 0.02))
}

/** Returns null when there is no pace to speak of: no budget, or a month that has not started or is over. */
export function monthPace(input: PaceInput): PaceResult | null {
  const { budgetCents, actualCents, elapsedDays, daysInMonth } = input
  if (!(budgetCents > 0) || !(daysInMonth > 0) || elapsedDays <= 0 || elapsedDays >= daysInMonth) return null
  const expectedCents = Math.round((budgetCents * elapsedDays) / daysInMonth)
  const deltaCents = actualCents - expectedCents
  const tolerance = paceToleranceCents(budgetCents)
  const status: PaceStatus = deltaCents > tolerance ? "over" : deltaCents < -tolerance ? "under" : "on"
  return { expectedCents, deltaCents, status }
}

/** What is left, spread evenly over the days remaining (today included). Null when nothing is left to spread. */
export function dailyAllowanceCents(leftCents: MoneyCents, daysRemaining: number): MoneyCents | null {
  if (!(leftCents > 0) || !(daysRemaining > 0)) return null
  return Math.floor(leftCents / daysRemaining)
}
