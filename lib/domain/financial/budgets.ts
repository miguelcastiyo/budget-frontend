import { monthKey } from "./clock"
import { FinancialDomainError } from "./errors"
import { allocateByPercent, formatMoneyCents } from "./money"
import type { BudgetSettingsRecord } from "./types"

export function validateBudget(settings: BudgetSettingsRecord): void {
  if (settings.monthlyIncomeCents <= 0) throw new FinancialDomainError("VALIDATION_FAILED")
  if (settings.allocationMode === "percent") {
    const total = (settings.needsPercentHundredths ?? 0) + (settings.wantsPercentHundredths ?? 0) + (settings.savingsPercentHundredths ?? 0)
    if (total !== 10000) throw new FinancialDomainError("VALIDATION_FAILED", "Request validation failed", [{ field: "allocation_mode", message: "percent values must total 100.00" }])
  } else {
    const total = (settings.needsAmountCents ?? 0) + (settings.wantsAmountCents ?? 0) + (settings.savingsAmountCents ?? 0)
    if (total !== settings.monthlyIncomeCents) throw new FinancialDomainError("VALIDATION_FAILED", "Request validation failed", [{ field: "allocation_mode", message: "amount values must total monthly_income" }])
  }
}

export function resolvedBudget(settings: BudgetSettingsRecord[], requestedMonth: string): { requestedMonth: string; resolvedEffectiveMonth: string; isExactMatch: boolean; settings: BudgetSettingsRecord } {
  const month = monthKey(requestedMonth); const candidates = settings.filter((item) => item.effectiveMonth <= month).sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth) || b.id.localeCompare(a.id))
  const resolved = candidates[0]; if (!resolved) throw new FinancialDomainError("REFERENCE_NOT_FOUND")
  return { requestedMonth: month, resolvedEffectiveMonth: resolved.effectiveMonth, isExactMatch: resolved.effectiveMonth === month, settings: resolved }
}

export function resolvedAmounts(settings: BudgetSettingsRecord): { needs: string; wants: string; savings: string } {
  validateBudget(settings)
  if (settings.allocationMode === "amount") return { needs: formatMoneyCents(settings.needsAmountCents ?? 0), wants: formatMoneyCents(settings.wantsAmountCents ?? 0), savings: formatMoneyCents(settings.savingsAmountCents ?? 0) }
  const [needs, wants, savings] = allocateByPercent(settings.monthlyIncomeCents, [settings.needsPercentHundredths ?? 0, settings.wantsPercentHundredths ?? 0, settings.savingsPercentHundredths ?? 0])
  return { needs: formatMoneyCents(needs), wants: formatMoneyCents(wants), savings: formatMoneyCents(savings) }
}
