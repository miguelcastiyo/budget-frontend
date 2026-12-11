import type { EncryptedRecordSyncResponse } from "./types"

export interface EncryptedRecordSyncApi {
  sync(after?: string, limit?: number): Promise<EncryptedRecordSyncResponse>
}
