import type { PendingTransaction } from "@/lib/domain/financial/pending-transactions"
import { createEncryptedRecordId } from "../encrypted-records/crypto"
import { requireEncryptedAuthority, type EncryptedOperationDependencies } from "./authority-adapters"
import { pendingData } from "./pending-lifecycle"
import type { PreparedSourceBatch } from "./authority"

/**
 * Deleting a pending capture from Review, and putting it back (Undo). Both are one-record
 * batches guarded by the authority's "discard" and "restore" scopes, which follow the Review
 * recovery switch like finalize. A prepared batch is kept by the caller so an uncertain
 * submit can be retried with the same idempotency keys.
 */
export async function prepareDiscardPending(deps: EncryptedOperationDependencies, pendingId: string): Promise<{ batch: PreparedSourceBatch; pending: PendingTransaction }> {
  const authority = requireEncryptedAuthority(deps)
  await authority.bootstrap()
  const record = authority.store.get(pendingId)
  const pending = authority.getState().pendingTransactions.find((item) => item.id === pendingId)
  if (!record || record.family !== "pending_transaction" || !pending) throw new Error("PENDING_TRANSACTION_NOT_FOUND")
  const batch = await authority.preparePendingDiscard(pendingId, record.envelope.record_revision)
  return { batch, pending: Object.freeze({ ...pending }) }
}

/** Recreates a deleted capture under a new record ID, keeping what was captured and when. */
export async function prepareRestorePending(deps: EncryptedOperationDependencies, pending: PendingTransaction): Promise<{ batch: PreparedSourceBatch; restoredId: string }> {
  const authority = requireEncryptedAuthority(deps)
  const restored = { ...pending, id: createEncryptedRecordId() }
  const batch = await authority.preparePendingRestore({ creates: [{ id: restored.id, family: "pending_transaction", data: pendingData(restored) }], updates: [], tombstones: [] })
  return { batch, restoredId: restored.id }
}

export function submitPendingBatch(deps: EncryptedOperationDependencies, batch: PreparedSourceBatch): Promise<unknown> {
  return requireEncryptedAuthority(deps).submitPreparedSourceDiff(batch)
}
