import type { UnlockGraceGrant } from "@/lib/api/vault"
import { base64UrlToBytes, bytesToBase64Url } from "./encoding"

/**
 * Vault unlock grace: a split key that lets a reloaded page reopen the Vault
 * without Quick Unlock for a short time after a real unlock.
 *
 * - The server issues a per-session `grace_key` and decides, with its own clock,
 *   whether it will hand it out again (idle timeout and maximum age).
 * - The device stores only the Vault key wrapped with `grace_key`. It never
 *   stores `grace_key`, and the server never receives the wrapped Vault key.
 *
 * Neither half alone recovers the Vault key.
 */

export const UNLOCK_GRACE_ACTIVITY_INTERVAL_MS = 60_000

export interface StoredUnlockGrace {
  account_id: string
  vault_id: string
  grace_id: string
  wrapped_vault_key: string
}

export interface UnlockGraceApi {
  createUnlockGrace: () => Promise<UnlockGraceGrant>
  redeemUnlockGrace: (graceId: string) => Promise<UnlockGraceGrant>
}

export interface RedeemedUnlockGrace {
  graceId: string
  vaultId: string
  runtimeKey: CryptoKey
  /** How long the server keeps the grace while the device is idle. */
  idleTimeoutSeconds: number
}

const GRACE_KEY_BYTES = 32
const vaultKeyAlgorithm = { name: "AES-GCM", length: 256 } as const

async function importGraceKey(graceKey: string): Promise<CryptoKey> {
  const bytes = base64UrlToBytes(graceKey)
  if (bytes.length !== GRACE_KEY_BYTES) throw new Error("UNLOCK_GRACE_KEY_INVALID")
  return crypto.subtle.importKey("raw", bytes, "AES-KW", false, ["wrapKey", "unwrapKey"])
}

/** Wraps an extractable Vault key with the server's grace key. Keep the extractable key no longer than this call. */
export async function wrapVaultKeyForGrace(extractableVaultKey: CryptoKey, graceKey: string): Promise<string> {
  const wrapped = await crypto.subtle.wrapKey("raw", extractableVaultKey, await importGraceKey(graceKey), "AES-KW")
  return bytesToBase64Url(new Uint8Array(wrapped))
}

/** Unwraps the stored Vault key as a non-extractable runtime key. */
export async function unwrapVaultKeyFromGrace(wrappedVaultKey: string, graceKey: string): Promise<CryptoKey> {
  try {
    return await crypto.subtle.unwrapKey("raw", base64UrlToBytes(wrappedVaultKey), await importGraceKey(graceKey), "AES-KW", vaultKeyAlgorithm, false, ["encrypt", "decrypt"])
  } catch {
    throw new Error("UNLOCK_GRACE_UNWRAP_FAILED")
  }
}

// One slot per device: a grace belongs to the signed-in account, and an account
// switch or sign-out removes it.
const DB_NAME = "budget-vault"
const STORE_NAME = "unlock-grace"
const SLOT = "current"

function openGraceDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => { request.result.createObjectStore(STORE_NAME) }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function withGraceStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest, fallback: T): Promise<T> {
  const db = await openGraceDatabase()
  if (!db) return fallback
  try {
    return await new Promise<T>((resolve) => {
      const transaction = db.transaction(STORE_NAME, mode)
      const request = run(transaction.objectStore(STORE_NAME))
      transaction.oncomplete = () => resolve((request.result as T) ?? fallback)
      transaction.onerror = () => resolve(fallback)
      transaction.onabort = () => resolve(fallback)
    })
  } catch {
    return fallback
  } finally {
    db.close()
  }
}

function isStoredUnlockGrace(value: unknown): value is StoredUnlockGrace {
  if (!value || typeof value !== "object") return false
  const record = value as Record<string, unknown>
  return ["account_id", "vault_id", "grace_id", "wrapped_vault_key"].every((key) => typeof record[key] === "string" && record[key] !== "")
}

export async function readStoredUnlockGrace(): Promise<StoredUnlockGrace | null> {
  const value = await withGraceStore<unknown>("readonly", (store) => store.get(SLOT), null)
  return isStoredUnlockGrace(value) ? value : null
}

async function writeStoredUnlockGrace(record: StoredUnlockGrace): Promise<void> {
  await withGraceStore("readwrite", (store) => store.put(record, SLOT), undefined)
}

/** Removes the device half. With `graceId`, only if the stored grace is still that one. */
export async function clearStoredUnlockGrace(graceId?: string): Promise<void> {
  if (graceId !== undefined) {
    const stored = await readStoredUnlockGrace()
    if (stored && stored.grace_id !== graceId) return
  }
  await withGraceStore("readwrite", (store) => store.delete(SLOT), undefined)
}

/**
 * After a real unlock: obtain a grace key, wrap the Vault key with it, and store
 * only the wrapped copy. Returns the grace id and the server's idle timeout. Throws when the server has the
 * feature disabled (`UNLOCK_GRACE_UNAVAILABLE`) or any step fails.
 */
export async function establishUnlockGrace(api: UnlockGraceApi, owner: { accountId: string; vaultId: string }, extractableVaultKey: CryptoKey): Promise<{ graceId: string; idleTimeoutSeconds: number }> {
  const grant = await api.createUnlockGrace()
  const wrapped = await wrapVaultKeyForGrace(extractableVaultKey, grant.grace_key)
  await writeStoredUnlockGrace({ account_id: owner.accountId, vault_id: owner.vaultId, grace_id: grant.grace_id, wrapped_vault_key: wrapped })
  return { graceId: grant.grace_id, idleTimeoutSeconds: grant.idle_timeout_seconds }
}

/**
 * On page load: reopen the Vault from the stored grace if the server still
 * honours it. Any failure removes the stored grace and returns null so the
 * normal lock screen shows. `loadVaultId` runs only when a grace is stored.
 */
export async function redeemStoredUnlockGrace(api: UnlockGraceApi, accountId: string, loadVaultId: () => Promise<string>): Promise<RedeemedUnlockGrace | null> {
  const stored = await readStoredUnlockGrace()
  if (!stored) return null
  try {
    if (stored.account_id !== accountId) throw new Error("UNLOCK_GRACE_ACCOUNT_MISMATCH")
    const vaultId = await loadVaultId()
    if (stored.vault_id !== vaultId) throw new Error("UNLOCK_GRACE_VAULT_MISMATCH")
    const grant = await api.redeemUnlockGrace(stored.grace_id)
    if (grant.grace_id !== stored.grace_id) throw new Error("UNLOCK_GRACE_MISMATCH")
    const runtimeKey = await unwrapVaultKeyFromGrace(stored.wrapped_vault_key, grant.grace_key)
    return { graceId: stored.grace_id, vaultId, runtimeKey, idleTimeoutSeconds: grant.idle_timeout_seconds }
  } catch {
    await clearStoredUnlockGrace(stored.grace_id)
    return null
  }
}
