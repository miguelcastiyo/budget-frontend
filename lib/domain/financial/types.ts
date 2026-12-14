import type { MoneyCents } from "./money"

export type FinancialCategory = "needs" | "wants" | "savings"
export type TransactionSource = "manual" | "recurring" | "import"

export interface TransactionRecord {
  id: string; userId: string; date: string; expense: string; amountCents: MoneyCents; category: FinancialCategory
  isSplit: boolean; notes: string | null; source: TransactionSource; recurringExpenseId: string | null
  importFingerprint: string | null; tagId: string | null; contextId: string | null; cardId: string | null
  isDeleted: boolean; createdSequence: number
  /** What a fund paid for this purchase (its linked withdrawals), and which fund. Set while loading the Vault. */
  fundPaidCents?: number; fundPaidFundId?: string | null
  /** A split purchase: what you paid (amountCents is your share), whether the rest is owed or settled, and what came back. */
  splitTotalCents?: number | null; splitSettle?: "owed" | "settled" | null; splitPaidBackCents?: number | null; splitPaidBackOn?: string | null
  /** An old split (Split with no share) the person confirmed is already their share. */
  splitLegacyChecked?: boolean
}

export interface TaxonomyRecord {
  id: string; userId: string; name: string; iconKey: string | null; isFavorite: boolean; isDeleted: boolean; createdSequence: number
}

export interface BudgetSettingsRecord {
  id: string; userId: string; effectiveMonth: string; monthlyIncomeCents: MoneyCents
  incomeSourceType: "monthly" | "hourly"; primaryMonthlyIncomeCents: MoneyCents | null; primaryHourlyRateCents: MoneyCents | null; primaryWeeklyHoursHundredths: number | null
  sideIncomeType: "none" | "monthly" | "hourly"; sideMonthlyIncomeCents: MoneyCents | null; sideHourlyRateCents: MoneyCents | null; sideWeeklyHoursHundredths: number | null
  allocationMode: "percent" | "amount"; needsPercentHundredths: number | null; wantsPercentHundredths: number | null; savingsPercentHundredths: number | null
  needsAmountCents: MoneyCents | null; wantsAmountCents: MoneyCents | null; savingsAmountCents: MoneyCents | null
}

export interface FinancialState { transactions: TransactionRecord[]; tags: TaxonomyRecord[]; contexts: TaxonomyRecord[]; cards: TaxonomyRecord[]; budgets: BudgetSettingsRecord[] }
