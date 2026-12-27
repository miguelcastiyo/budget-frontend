import { VAULT_CRYPTO_PROFILE } from "./crypto-profile"
import { base64UrlToBytes, bytesToBase64Url } from "./encoding"
import { recoverySecretCandidates } from "./recovery-key"

export interface VaultInitializationPayload {
  crypto_profile_version: 1
  passphrase_wrap: {
    kdf: "PBKDF2"
    kdf_hash: "SHA-256"
    iterations: number
    salt: string
    wrap_algorithm: "AES-KW"
    wrapped_vault_key: string
  }
  recovery_wrap: {
    wrap_algorithm: "AES-KW"
    wrapped_vault_key: string
  }
}

export interface CreatedVault {
  payload: VaultInitializationPayload
  recoverySecret: string
  runtimeKey: CryptoKey
  /**
   * A memory-only extractable copy used for an explicit wrapper operation
   * (for example Quick Unlock enrollment). The operational runtime key stays
   * non-extractable and this copy is never persisted.
   */
  quickUnlockWrapKey: CryptoKey
}

export interface VaultUnlockKeys {
  runtimeKey: CryptoKey
  quickUnlockWrapKey: CryptoKey
}

const vaultKeyAlgorithm = { name: "AES-GCM", length: 256 } as const
const wrapAlgorithm = { name: "AES-KW", length: 256 } as const

function cryptoApi(): Crypto {
  if (typeof window === "undefined" || !window.isSecureContext || !window.crypto?.subtle) {
    throw new Error("A secure browser Web Crypto context is required")
  }
  return window.crypto
}

/** The two rules a new passphrase must meet, checked separately so a form can show each one. */
export function newPassphraseChecks(passphrase: string): { longEnough: boolean; notCommon: boolean } {
  const normalized = passphrase.trim().toLowerCase().replace(/\s+/g, "")
  return {
    longEnough: normalized.length >= 12,
    notCommon: normalized.length > 0 && !/^(.)\1+$/.test(normalized) && !/^(password|qwerty|budget|123456|letmein)+$/.test(normalized),
  }
}

export function validateNewPassphrase(passphrase: string): string | null {
  const checks = newPassphraseChecks(passphrase)
  if (!checks.longEnough) return "Use at least 12 characters for your Vault passphrase."
  if (!checks.notCommon) return "Choose a longer, unique Vault passphrase that is not a common word or pattern."
  return null
}

function requireNewPassphrase(passphrase: string) {
  const error = validateNewPassphrase(passphrase)
  if (error) throw new Error("VAULT_PASSPHRASE_TOO_WEAK")
}

function requireUnlockPassphrase(passphrase: string) {
  if (passphrase.trim().length < 12) throw new Error("Passphrase must be at least 12 characters")
}

async function derivePassphraseKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const crypto = cryptoApi()
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, material, wrapAlgorithm, false, ["wrapKey", "unwrapKey"])
}

/**
 * The iteration count a Vault was wrapped with, from its stored metadata. The server supplies it, so it must be in
 * the range the backend accepts: a low count is refused rather than used, and a huge one can't freeze the browser.
 */
function storedIterations(metadata: VaultInitializationPayload): number {
  const { iterations } = metadata.passphrase_wrap
  if (!Number.isSafeInteger(iterations) || iterations < VAULT_CRYPTO_PROFILE.passphraseKdfIterations || iterations > VAULT_CRYPTO_PROFILE.passphraseKdfMaxIterations) {
    throw new Error("VAULT_KDF_UNSUPPORTED")
  }
  return iterations
}

async function unwrapVaultKey(wrapped: Uint8Array, wrappingKey: CryptoKey, extractable: boolean): Promise<CryptoKey> {
  return cryptoApi().subtle.unwrapKey(
    "raw",
    wrapped,
    wrappingKey,
    "AES-KW",
    vaultKeyAlgorithm,
    extractable,
    ["encrypt", "decrypt"]
  )
}

export async function createVault(passphrase: string): Promise<CreatedVault> {
  requireNewPassphrase(passphrase)
  const crypto = cryptoApi()
  const salt = crypto.getRandomValues(new Uint8Array(VAULT_CRYPTO_PROFILE.saltBytes))
  const recoveryBytes = crypto.getRandomValues(new Uint8Array(VAULT_CRYPTO_PROFILE.recoverySecretBytes))
  const vaultKey = await crypto.subtle.generateKey(vaultKeyAlgorithm, true, ["encrypt", "decrypt"])
  const passphraseKey = await derivePassphraseKey(passphrase, salt, VAULT_CRYPTO_PROFILE.passphraseKdfIterations)
  const recoveryKey = await crypto.subtle.importKey("raw", recoveryBytes, wrapAlgorithm, false, ["wrapKey", "unwrapKey"])
  const [passphraseWrapped, recoveryWrapped] = await Promise.all([
    crypto.subtle.wrapKey("raw", vaultKey, passphraseKey, "AES-KW"),
    crypto.subtle.wrapKey("raw", vaultKey, recoveryKey, "AES-KW"),
  ])
  const runtimeKey = await unwrapVaultKey(new Uint8Array(passphraseWrapped), passphraseKey, false)
  return {
    payload: {
      crypto_profile_version: 1,
      passphrase_wrap: {
        kdf: "PBKDF2",
        kdf_hash: "SHA-256",
        iterations: VAULT_CRYPTO_PROFILE.passphraseKdfIterations,
        salt: bytesToBase64Url(salt),
        wrap_algorithm: "AES-KW",
        wrapped_vault_key: bytesToBase64Url(new Uint8Array(passphraseWrapped)),
      },
      recovery_wrap: { wrap_algorithm: "AES-KW", wrapped_vault_key: bytesToBase64Url(new Uint8Array(recoveryWrapped)) },
    },
    recoverySecret: bytesToBase64Url(recoveryBytes),
    runtimeKey,
    quickUnlockWrapKey: vaultKey,
  }
}

export async function unlockWithPassphraseKeys(passphrase: string, metadata: VaultInitializationPayload): Promise<VaultUnlockKeys> {
  requireUnlockPassphrase(passphrase)
  const iterations = storedIterations(metadata)
  try {
    const key = await derivePassphraseKey(passphrase, base64UrlToBytes(metadata.passphrase_wrap.salt), iterations)
    const wrapped = base64UrlToBytes(metadata.passphrase_wrap.wrapped_vault_key)
    const [runtimeKey, quickUnlockWrapKey] = await Promise.all([
      unwrapVaultKey(wrapped, key, false),
      unwrapVaultKey(wrapped, key, true),
    ])
    return { runtimeKey, quickUnlockWrapKey }
  } catch {
    throw new Error("VAULT_UNLOCK_FAILED")
  }
}

export async function unlockWithPassphrase(passphrase: string, metadata: VaultInitializationPayload): Promise<CryptoKey> {
  return (await unlockWithPassphraseKeys(passphrase, metadata)).runtimeKey
}

/**
 * Unlocks with what someone entered as their recovery key: the key as shown today, the raw secret, or a
 * code copied by hand from an older display (see `recoverySecretCandidates`). Each reading is tried
 * against the recovery wrapper, whose integrity check rejects a wrong one.
 */
export async function unlockWithRecoverySecretKeys(recoveryInput: string, metadata: VaultInitializationPayload): Promise<VaultUnlockKeys> {
  const wrapped = base64UrlToBytes(metadata.recovery_wrap.wrapped_vault_key)
  for (const recoveryBytes of recoverySecretCandidates(recoveryInput)) {
    if (recoveryBytes.length !== VAULT_CRYPTO_PROFILE.recoverySecretBytes) continue
    try {
      const key = await cryptoApi().subtle.importKey("raw", recoveryBytes, wrapAlgorithm, false, ["wrapKey", "unwrapKey"])
      const runtimeKey = await unwrapVaultKey(wrapped, key, false)
      const quickUnlockWrapKey = await unwrapVaultKey(wrapped, key, true)
      return { runtimeKey, quickUnlockWrapKey }
    } catch {
      // Not this reading: try the next one.
    }
  }
  throw new Error("VAULT_RECOVERY_FAILED")
}

export async function unlockWithRecoverySecret(recoverySecret: string, metadata: VaultInitializationPayload): Promise<CryptoKey> {
  return (await unlockWithRecoverySecretKeys(recoverySecret, metadata)).runtimeKey
}

export async function createPassphraseWrapper(runtimeKey: CryptoKey, passphrase: string): Promise<VaultInitializationPayload["passphrase_wrap"]> {
  requireNewPassphrase(passphrase)
  const salt = cryptoApi().getRandomValues(new Uint8Array(VAULT_CRYPTO_PROFILE.saltBytes))
  const wrappingKey = await derivePassphraseKey(passphrase, salt, VAULT_CRYPTO_PROFILE.passphraseKdfIterations)
  const wrapped = await cryptoApi().subtle.wrapKey("raw", runtimeKey, wrappingKey, "AES-KW")
  return { kdf: "PBKDF2", kdf_hash: "SHA-256", iterations: VAULT_CRYPTO_PROFILE.passphraseKdfIterations, salt: bytesToBase64Url(salt), wrap_algorithm: "AES-KW", wrapped_vault_key: bytesToBase64Url(new Uint8Array(wrapped)) }
}

export async function createRecoveryWrapper(runtimeKey: CryptoKey, recoverySecret: string): Promise<VaultInitializationPayload["recovery_wrap"]> {
  const bytes = base64UrlToBytes(recoverySecret)
  if (bytes.length !== VAULT_CRYPTO_PROFILE.recoverySecretBytes) throw new Error("invalid recovery secret")
  const key = await cryptoApi().subtle.importKey("raw", bytes, wrapAlgorithm, false, ["wrapKey"])
  const wrapped = await cryptoApi().subtle.wrapKey("raw", runtimeKey, key, "AES-KW")
  return { wrap_algorithm: "AES-KW", wrapped_vault_key: bytesToBase64Url(new Uint8Array(wrapped)) }
}

export function generateRecoverySecret(): string {
  return bytesToBase64Url(cryptoApi().getRandomValues(new Uint8Array(VAULT_CRYPTO_PROFILE.recoverySecretBytes)))
}
