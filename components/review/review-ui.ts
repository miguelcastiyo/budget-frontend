import { ApiError } from "@/lib/api/core"

/** Review's wording for a failed pending-transaction save. */
export function message(error: unknown): string {
  const text = error instanceof ApiError ? `${error.status} ${error.error.code} ${error.message}` : error instanceof Error ? error.message : ""
  if (text.includes("PENDING_MONTH_CLOSED")) return "This month is closed. Reopen it before finalizing."
  if (text.includes("CONFLICT") || text.includes("409")) return "This item changed on another device. Sync and review it again."
  if (text.includes("VALIDATION") || text.includes("validation")) return "Check the amount, description, category, and active tag."
  return "Could not save. Check your connection or unlock your Vault, then try again."
}
