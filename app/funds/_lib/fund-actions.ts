import { ApiError } from "@/lib/api/client"
import type { FundDetail, FundEntry, FundListItem } from "@/lib/domain/financial/app-types"
import type { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"

export async function handleArchiveRestore(
  fund: FundListItem | FundDetail,
  action: "archive" | "restore",
  onDone: () => void | Promise<void>,
  setError: (value: string | null) => void,
  financialAuthority?: ReturnType<typeof useFinancialAuthority>
) {
  try {
    setError(null)
    if (!financialAuthority) throw new Error("ENCRYPTED_AUTHORITY_REQUIRED")
    await financialAuthority.setFundStatus(fund.id, action === "archive" ? "archived" : "active")
    await onDone()
  } catch (err) {
    if (err instanceof ApiError) {
      setError(err.error.message)
    } else {
      setError(`Unable to ${action} fund`)
    }
  }
}

export async function handleDeleteEntry(
  fundId: string,
  entry: FundEntry | null,
  onDone: () => void | Promise<void>,
  clearTarget: (entry: FundEntry | null) => void,
  setError: (value: string | null) => void,
  deleteEntry: (fundId: string, entry: FundEntry) => Promise<void> = async () => { throw new Error("ENCRYPTED_AUTHORITY_REQUIRED") }
) {
  if (!entry) {
    return
  }

  try {
    setError(null)
    await deleteEntry(fundId, entry)
    clearTarget(null)
    await onDone()
  } catch (err) {
    if (err instanceof ApiError) {
      setError(err.error.message)
    } else {
      setError("Unable to delete entry")
    }
  }
}
