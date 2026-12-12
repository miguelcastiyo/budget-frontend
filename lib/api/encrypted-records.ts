import type { ApiClientCore } from "./core"
import type { EncryptedRecordEnvelope } from "../privacy/encrypted-records/types"

export interface EncryptedRecordBatchRequest {
  idempotency_key: string
  creates: Array<{ envelope: EncryptedRecordEnvelope; idempotency_key: string }>
  updates: Array<{ envelope: EncryptedRecordEnvelope; expected_revision: number; idempotency_key: string }>
  tombstones: Array<{ record_id: string; expected_revision: number; idempotency_key: string }>
}

export interface EncryptedRecordBatchResponse { records: EncryptedRecordEnvelope[]; idempotent: boolean }

export function createEncryptedRecordsApi(core: ApiClientCore) {
  return {
    batchEncryptedRecords: (payload: EncryptedRecordBatchRequest) => core.request<EncryptedRecordBatchResponse>("/me/encrypted-records/batch", { method: "POST", body: JSON.stringify(payload) }),
  }
}
