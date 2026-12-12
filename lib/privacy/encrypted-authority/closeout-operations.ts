import type { MonthCloseoutResponse } from "@/lib/domain/financial/app-types"
import { encryptedCloseout } from "./derived"
import { commitEncryptedCloseout, keepEncryptedCloseout, reopenEncryptedCloseout, type CloseoutPayload } from "./closeout-mutation"
import { requireEncryptedAuthority, type EncryptedOperationDependencies } from "./authority-adapters"

export function getEncryptedMonthCloseout(deps: EncryptedOperationDependencies, month: string): MonthCloseoutResponse {
  return encryptedCloseout(requireEncryptedAuthority(deps).getState(), month)
}

export async function closeEncryptedMonth(deps: EncryptedOperationDependencies, month: string, payload: CloseoutPayload): Promise<MonthCloseoutResponse> {
  return commitEncryptedCloseout(requireEncryptedAuthority(deps), month, payload)
}

/** Changes a closed month's allocations and note; its result, amounts and closed date stay as closed. */
export async function updateEncryptedMonthCloseout(deps: EncryptedOperationDependencies, month: string, payload: CloseoutPayload): Promise<MonthCloseoutResponse> {
  return commitEncryptedCloseout(requireEncryptedAuthority(deps), month, payload, { keepSnapshot: true })
}

export async function reopenEncryptedMonth(deps: EncryptedOperationDependencies, month: string): Promise<MonthCloseoutResponse> {
  return reopenEncryptedCloseout(requireEncryptedAuthority(deps), month)
}

/** Keeps a closed month's closeout after it changed: clears "Changed since closing" until it changes again. */
export async function keepEncryptedMonthCloseout(deps: EncryptedOperationDependencies, month: string): Promise<MonthCloseoutResponse> {
  return keepEncryptedCloseout(requireEncryptedAuthority(deps), month)
}
