import { FinancialDomainError } from "./errors"
import { monthKey } from "./clock"
import { recurringRuleFromRaw, type RecurringRule } from "./recurring"
import { recurringVersionOverlaps } from "./recurring-timeline"
import type { RehydratedFinancialState } from "@/lib/privacy/encrypted-authority/rehydrate"

const fail = (field: string, message: string): never => { throw new FinancialDomainError("VALIDATION_FAILED", message, [{ field, message }]) }

export function validateRecurringRule(rule: RecurringRule, state?: RehydratedFinancialState): void {
  if (!rule.expense.trim()) fail("expense", "Expense is required")
  if (!Number.isSafeInteger(rule.amountCents) || rule.amountCents <= 0) fail("amount", "Amount must be greater than zero")
  if (!["needs", "wants", "savings"].includes(rule.category)) fail("category", "Category is invalid")
  if (rule.splitTotalCents != null && rule.amountCents > rule.splitTotalCents) fail("amount", "your share can't be more than what you pay")
  monthKey(rule.startsMonth)
  if (rule.endsMonth !== null) {
    monthKey(rule.endsMonth)
    if (rule.endsMonth < rule.startsMonth) fail("ends_month", "End month must be on or after start month")
  }
  if (rule.billingType === "day_of_month" && (!Number.isInteger(rule.billingDay) || (rule.billingDay as number) < 1 || (rule.billingDay as number) > 31)) fail("billing_day", "Billing day must be between 1 and 31")
  if (rule.billingType !== "day_of_month" && rule.billingType !== "last_day") fail("billing_type", "Billing type is invalid")
  if (state) {
    const sameId = (left: string, right: string) => left === right || (Number.isFinite(Number(left)) && Number.isFinite(Number(right)) && Number(left) === Number(right))
    if (!rule.tagId || !state.tags.some((tag) => sameId(tag.id, rule.tagId as string) && !tag.isDeleted)) fail("tag_id", "An active tag is required")
    if (rule.cardId && !state.cards.some((card) => sameId(card.id, rule.cardId as string) && !card.isDeleted)) fail("card_id", "Card is unavailable")
    const overlaps = recurringVersionOverlaps(state.recurringRules.map((raw) => recurringRuleFromRaw(raw, rule.startsMonth)).filter((item) => item.id !== rule.id).concat(rule))
    if (overlaps.some((item) => item.seriesId === rule.seriesId)) throw new FinancialDomainError("RECURRING_VERSION_CONFLICT", "Recurring versions overlap")
  }
}
