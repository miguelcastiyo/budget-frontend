import type { EncryptedRecordBatchRequest, EncryptedRecordBatchResponse } from "../../api/encrypted-records"
import type { EncryptedRecordEnvelope } from "../encrypted-records/types"

export interface EncryptedMutationGatewayApi { batchEncryptedRecords(payload: EncryptedRecordBatchRequest): Promise<EncryptedRecordBatchResponse> }
export interface EncryptedMutationPlan { creates: Array<{ envelope: EncryptedRecordEnvelope; idempotency_key: string }>; updates: Array<{ envelope: EncryptedRecordEnvelope; expected_revision: number; idempotency_key: string }>; tombstones: Array<{ record_id: string; expected_revision: number; idempotency_key: string }> }
