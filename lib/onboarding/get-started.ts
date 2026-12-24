/**
 * Overview's Get started card for a new account: four first steps, each
 * marked done from the person's own records in the unlocked Vault (the server
 * can't see them, so it can't say).
 */

import { addMonths } from "@/lib/month-labels"
import type { BudgetSettingsRecord, TransactionRecord } from "@/lib/domain/financial/types"

export type GetStartedKey = "budget" | "purchase" | "recurring" | "import"

export interface GetStartedItem {
  key: GetStartedKey
  done: boolean
}

/** The parts of the Vault's state the card reads. */
export interface GetStartedRecords {
  transactions: Pick<TransactionRecord, "source" | "isDeleted">[]
  pendingTransactions: unknown[]
  budgets: Pick<BudgetSettingsRecord, "effectiveMonth">[]
  recurringRules: unknown[]
  importRuns: Array<{ status?: unknown }>
}

export const GET_STARTED_ORDER: GetStartedKey[] = ["budget", "purchase", "recurring", "import"]

export function getStartedItems(records: GetStartedRecords): GetStartedItem[] {
  const live = records.transactions.filter((transaction) => !transaction.isDeleted)
  const done: Record<GetStartedKey, boolean> = {
    budget: records.budgets.length > 0,
    // Something they logged themselves: by hand, or captured for Review.
    purchase: live.some((transaction) => transaction.source === "manual") || records.pendingTransactions.length > 0,
    recurring: records.recurringRules.length > 0,
    import: records.importRuns.some((run) => run.status === "completed" || run.status === "partial") || live.some((transaction) => transaction.source === "import"),
  }
  return GET_STARTED_ORDER.map((key) => ({ key, done: done[key] }))
}

/**
 * Whether to show the card. Only to a new account by its own records: its
 * first budget starts this month or last month, or it has none yet. Someone
 * who has budgeted here for a while never sees it, even with a step left.
 * Hidden once dismissed, and once every step is done.
 */
export function showGetStarted(input: { items: GetStartedItem[]; budgets: Pick<BudgetSettingsRecord, "effectiveMonth">[]; dismissed: boolean; currentMonth: string }): boolean {
  if (input.dismissed || input.items.every((item) => item.done)) return false
  const firstBudget = input.budgets.reduce<string | null>((first, budget) => (first === null || budget.effectiveMonth < first ? budget.effectiveMonth : first), null)
  return firstBudget === null || firstBudget >= addMonths(input.currentMonth, -1)
}
