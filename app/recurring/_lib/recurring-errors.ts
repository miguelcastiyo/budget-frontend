import { ApiError } from "@/lib/api/client"
import { FinancialDomainError } from "@/lib/domain/financial/errors"

/** A message for a failed recurring command, from the domain error code where there is one. */
export function formatRecurringCommandError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return formatApiErrorMessage(error)
  }

  if (error instanceof Error && error.message === "ENCRYPTED_RECORD_NOT_FOUND") {
    return "This item is no longer available. Refresh and try again."
  }

  if (!(error instanceof FinancialDomainError)) {
    return fallback
  }

  const detail = error.details.map((entry) => entry.message).filter(Boolean).join(" ")
  switch (error.code) {
    case "VALIDATION_FAILED":
      return detail || error.message || "Check the details and try again."
    case "RECURRING_EFFECTIVE_MONTH_ALREADY_MATERIALIZED":
      return "That month’s charge has already logged. Choose a later month."
    case "RECURRING_EFFECTIVE_MONTH_IN_PAST":
      return "Choose a later month. Months already logged never change."
    case "RECURRING_NO_OP_CHANGE":
      return "Nothing changed yet. Change the amount, day, name, category, tag or card first."
    case "RECURRING_VERSION_ALREADY_MATERIALIZED":
      return "This month’s charge has already logged. Start the change next month instead."
    case "RECURRING_CHANGE_ALREADY_SCHEDULED":
      return "A change is already scheduled. Undo it before making another."
    case "RECURRING_SCHEDULE_ALREADY_MATERIALIZED":
      return "This change has already logged and can’t be undone."
    case "RECURRING_SCHEDULE_MUST_BE_CANCELED":
      return "Undo the scheduled change first."
    case "RECURRING_VERSION_CONFLICT":
      return "That would overlap another version of this item. Undo the scheduled change first."
    default:
      return error.message && error.message !== error.code ? error.message : fallback
  }
}

/** The API error's message, with its first detail when it has one. */
export function formatApiErrorMessage(error: ApiError): string {
  const detail = error.error.details?.[0]
  if (!detail?.message) {
    return error.error.message
  }

  return `${error.error.message} ${detail.message}`
}
