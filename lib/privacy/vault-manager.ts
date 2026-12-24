import type { VaultInitializationPayload } from "./vault-crypto"
import { createVault, unlockWithPassphraseKeys, unlockWithRecoverySecretKeys } from "./vault-crypto"

export type VaultManagerState = "locked" | "unlocking" | "unlocked" | "error"

export class VaultManager {
  private key: CryptoKey | null = null
  private quickUnlockWrapKey: CryptoKey | null = null
  private state: VaultManagerState = "locked"

  getState() { return this.state }
  getRuntimeKey() { return this.key }
  getQuickUnlockWrapKey() { return this.quickUnlockWrapKey }

  async initialize(passphrase: string, onCreated?: (result: Awaited<ReturnType<typeof createVault>>) => Promise<void> | void) {
    this.state = "unlocking"
    try {
      const result = await createVault(passphrase)
      this.key = result.runtimeKey
      this.quickUnlockWrapKey = result.quickUnlockWrapKey
      await onCreated?.(result)
      this.state = "unlocked"
      return result
    } catch (error) {
      this.lock()
      this.state = "error"
      throw error
    }
  }

  async unlockWithPassphrase(passphrase: string, metadata: VaultInitializationPayload) {
    this.state = "unlocking"
    try { const keys = await unlockWithPassphraseKeys(passphrase, metadata); this.key = keys.runtimeKey; this.quickUnlockWrapKey = keys.quickUnlockWrapKey; this.state = "unlocked"; return this.key }
    catch (error) { this.lock(); this.state = "error"; throw error }
  }

  async unlockWithRecoverySecret(secret: string, metadata: VaultInitializationPayload) {
    this.state = "unlocking"
    try { const keys = await unlockWithRecoverySecretKeys(secret, metadata); this.key = keys.runtimeKey; this.quickUnlockWrapKey = keys.quickUnlockWrapKey; this.state = "unlocked"; return this.key }
    catch (error) { this.lock(); this.state = "error"; throw error }
  }

  /**
   * With the Vault already open but no copyable key (reopened from unlock grace), gets that key back
   * from the recovery key, for wrapper changes. A wrong recovery key throws and leaves the Vault as it was.
   */
  async restoreWrapKeyWithRecovery(secret: string, metadata: VaultInitializationPayload) {
    if (this.state !== "unlocked" || !this.key) throw new Error("ENCRYPTED_AUTHORITY_LOCKED")
    const keys = await unlockWithRecoverySecretKeys(secret, metadata)
    this.quickUnlockWrapKey = keys.quickUnlockWrapKey
  }

  /**
   * The same with the Vault passphrase. Unlike `unlockWithPassphrase`, a wrong passphrase throws
   * `VAULT_UNLOCK_FAILED` and leaves the open Vault as it was instead of locking it.
   */
  async restoreWrapKeyWithPassphrase(passphrase: string, metadata: VaultInitializationPayload) {
    if (this.state !== "unlocked" || !this.key) throw new Error("ENCRYPTED_AUTHORITY_LOCKED")
    const keys = await unlockWithPassphraseKeys(passphrase, metadata)
    this.quickUnlockWrapKey = keys.quickUnlockWrapKey
  }

  /**
   * Keeps a copyable Vault key that Quick Unlock just unwrapped, until the Vault locks, as a passphrase
   * unlock does. Used only when Quick Unlock is turned off, so it can be turned on again without the passphrase.
   */
  keepWrapKey(extractableKey: CryptoKey) {
    if (this.state !== "unlocked" || !this.key) throw new Error("ENCRYPTED_AUTHORITY_LOCKED")
    if (!extractableKey.extractable) throw new Error("VAULT_WRAP_KEY_NOT_EXTRACTABLE")
    this.quickUnlockWrapKey = extractableKey
  }

  async installRuntimeKey(runtimeKey: CryptoKey) {
    this.state = "unlocking"
    try { this.key = runtimeKey; this.quickUnlockWrapKey = null; this.state = "unlocked"; return runtimeKey }
    catch (error) { this.lock(); this.state = "error"; throw error }
  }

  /** Holds the keys of a Vault this browser just created, so it is unlocked without asking for the passphrase again. */
  installCreatedKeys(runtimeKey: CryptoKey, quickUnlockWrapKey: CryptoKey) {
    this.key = runtimeKey
    this.quickUnlockWrapKey = quickUnlockWrapKey
    this.state = "unlocked"
    return runtimeKey
  }

  lock() { this.key = null; this.quickUnlockWrapKey = null; this.state = "locked" }
}
