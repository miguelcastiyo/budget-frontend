import type { Category, RecurringBillingType, Transaction } from "@/lib/domain/financial/app-types"
import { formatCurrencyCents } from "@/lib/formatters"
import { parseMoneyCents } from "@/lib/domain/financial/money"

/** What a save from the New Transaction sheet made: a transaction (Undo can remove it), or a capture saved to Review. */
export type TransactionCreatedEvent = { kind: "added"; transaction: Transaction; undoable: boolean } | { kind: "review" }

export interface AddTransactionSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** After a save; no event when Review was synced and the capture was found there. */
  onTransactionCreated?: (event?: TransactionCreatedEvent) => void
  onTransactionUpdated?: (transaction: Transaction) => void
  mode?: "create" | "edit"
  transaction?: Transaction | null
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
  savedAmount = normalizedAmount,
  split = false,
}: {
  isEditMode: boolean
  isSubmitting: boolean
  recurringEditScope: RecurringEditScope
  normalizedAmount: string | null
  expense: string
  tagId: string
  /** What the record will count: your share for a split. Defaults to the amount. */
  savedAmount?: string | null
  split?: boolean
}): string {
  if (isSubmitting) return recurringEditScope === "future" ? "Applying..." : isEditMode ? "Saving..." : "Adding..."
  const missing = missingField({ normalizedAmount, expense, tagId })
  if (missing === "amount") return "Enter amount"
  if (missing === "description") return "Add description"
  if (missing === "tag") return "Choose tag"
  if (isEditMode) return recurringEditScope === "future" ? "Save and apply to future" : "Save Changes"
  // New: the button says what will be added ("Add · $12.50", or "Add · $6.25 your share").
  const amount = savedAmount ?? normalizedAmount
  return amount ? `Add · ${formatCurrencyCents(parseMoneyCents(amount))}${split ? " your share" : ""}` : "Add Transaction"
}

/** The Date row's value: Today, Yesterday, or the weekday and date ("Fri, Dec 12", with the year when it isn't this year). */
export function dateRowLabel(date: string, today: string): string {
  if (date === today) return "Today"
  const [year, month, day] = date.split("-").map(Number)
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number)
  const value = new Date(year, month - 1, day)
  const yesterday = new Date(todayYear, todayMonth - 1, todayDay - 1)
  if (value.getTime() === yesterday.getTime()) return "Yesterday"
  const weekday = value.toLocaleDateString("en-US", { weekday: "short" })
  const monthDay = value.toLocaleDateString("en-US", { month: "short", day: "numeric" })
  return year === todayYear ? `${weekday}, ${monthDay}` : `${monthDay}, ${year}`
}

/**
 * The category after picking a tag: the tag's usual one, unless the person picked a category
 * themselves on this visit (then it stays). A tag never used keeps the current category.
 */
export function categoryForTag(tagId: string, tagCategories: Record<string, Category>, current: Category, categoryPicked: boolean): Category {
  if (categoryPicked) return current
  return tagCategories[tagId] ?? current
}

export type MissingTransactionField = "amount" | "description" | "tag"

/** The first required field still empty, in the order the form asks for them. */
export function missingField({ normalizedAmount, expense, tagId }: { normalizedAmount: string | null; expense: string; tagId: string }): MissingTransactionField | null {
  if (!normalizedAmount) return "amount"
  if (!expense.trim()) return "description"
  if (!tagId) return "tag"
  return null
}
