import { formatMoneyCents } from "./money"
import { ledgerBalance, type Fund, type FundLedgerEntry } from "./funds"

export interface SavingsAllocation { fundId: string; month: string; plannedAmountCents: number }
export interface SavingsPlan { id: string; month: string; savingsBudgetCents: number; allocations: SavingsAllocation[]; status: "active" | "completed" }
export function validateAllocations(plan: SavingsPlan): void { const total = plan.allocations.reduce((sum, item) => sum + item.plannedAmountCents, 0); if (total > plan.savingsBudgetCents) throw new Error("OVERALLOCATED") }
export function orderedAllocations(plan: SavingsPlan): SavingsAllocation[] { return [...plan.allocations].sort((a, b) => a.fundId.localeCompare(b.fundId) || a.month.localeCompare(b.month)) }
export function planSummary(plan: SavingsPlan, funds: Fund[], entries: FundLedgerEntry[]) { validateAllocations(plan); const planned = plan.allocations.reduce((sum, item) => sum + item.plannedAmountCents, 0); const fundStates = orderedAllocations(plan).map((allocation) => { const fund = funds.find((item) => item.id === allocation.fundId); const balance = ledgerBalance(entries, allocation.fundId); const goal = fund?.goalAmountCents ?? null; return { fundId: allocation.fundId, planned: formatMoneyCents(allocation.plannedAmountCents), balance: formatMoneyCents(balance), goal: goal === null ? null : formatMoneyCents(goal), goalMet: goal !== null && balance >= goal } }); return { planned: formatMoneyCents(planned), unassigned: formatMoneyCents(plan.savingsBudgetCents - planned), overallocated: false, funds: fundStates, status: plan.status } }

export interface SplitFund {
  id: string
  /** What the fund needs this month to stay on pace; null for funds without a goal and target month. */
  neededCents: number | null
}

/**
 * "Split it for me": cover each fund's monthly need in the given order (earliest target first)
 * until the budget runs out, then spread what is left evenly across all funds in whole dollars.
 */
export function splitSavings(budgetCents: number, funds: SplitFund[]): Record<string, number> {
  const result: Record<string, number> = Object.fromEntries(funds.map((fund) => [fund.id, 0]))
  let left = Math.max(0, budgetCents)
  for (const fund of funds) {
    if (!fund.neededCents || fund.neededCents <= 0) continue
    const amount = Math.min(fund.neededCents, left)
    result[fund.id] += amount
    left -= amount
  }
  if (funds.length === 0 || left <= 0) return result
  const dollars = Math.floor(left / 100)
  const share = Math.floor(dollars / funds.length)
  const extra = dollars - share * funds.length
  funds.forEach((fund, index) => { result[fund.id] += (share + (index < extra ? 1 : 0)) * 100 })
  return result
}
