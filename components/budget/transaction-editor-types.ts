import type { Category, RecurringBillingType, Transaction } from "@/lib/domain/financial/app-types"

export interface AddTransactionSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onTransactionCreated?: () => void
  onTransactionUpdated?: (transaction: Transaction) => void
  mode?: "create" | "edit"
  transaction?: Transaction | null
  initialCapture?: boolean
}

export type RecurringEditScope = "transaction" | "future"

export const CATEGORY_CONFIG = {
  needs: { label: "Needs", selectedClassName: "bg-needs/15" },
  wants: { label: "Wants", selectedClassName: "bg-wants/15" },
  savings: { label: "Savings", selectedClassName: "bg-savings/15" },
} as const satisfies Record<Category, { label: string; selectedClassName: string }>

export function normalizeAmount(value: string): string | null {
  const parsed = Number.parseFloat(value.trim())
  return Number.isFinite(parsed) && parsed >= 0 ? parsed.toFixed(2) : null
}

export function hasRecurringSchedule(
  enabled: boolean,
  billingType: RecurringBillingType,
  billingDay: string,
): boolean {
  if (!enabled || billingType === "last_day") return true
  const day = Number.parseInt(billingDay || "0", 10)
  return Number.isInteger(day) && day >= 1 && day <= 31
}

export function submitLabel({
  isEditMode,
  isSubmitting,
  recurringEditScope,
  normalizedAmount,
  expense,
  tagId,
}: {
  isEditMode: boolean
  isSubmitting: boolean
  recurringEditScope: RecurringEditScope
  normalizedAmount: string | null
  expense: string
  tagId: string
}): string {
  if (isSubmitting) return recurringEditScope === "future" ? "Applying..." : isEditMode ? "Saving..." : "Adding..."
  const missing = missingField({ normalizedAmount, expense, tagId })
  if (missing === "amount") return "Enter amount"
  if (missing === "description") return "Add description"
  if (missing === "tag") return "Choose tag"
  return isEditMode
    ? recurringEditScope === "future" ? "Save and apply to future" : "Save Changes"
    : "Add Transaction"
}

export type MissingTransactionField = "amount" | "description" | "tag"

/** The first required field still empty, in the order the form asks for them. */
export function missingField({ normalizedAmount, expense, tagId }: { normalizedAmount: string | null; expense: string; tagId: string }): MissingTransactionField | null {
  if (!normalizedAmount) return "amount"
  if (!expense.trim()) return "description"
  if (!tagId) return "tag"
  return null
}
