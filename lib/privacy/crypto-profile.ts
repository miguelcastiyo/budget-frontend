export const VAULT_CRYPTO_PROFILE = {
  version: 1,
  vaultKeyAlgorithm: "AES-GCM",
  vaultKeyLength: 256,
  passphraseKdf: "PBKDF2",
  passphraseKdfHash: "SHA-256",
  /** What new wrappers use, and the fewest an existing one may have. */
  passphraseKdfIterations: 600_000,
  /** The most the backend stores (`VaultService`). */
  passphraseKdfMaxIterations: 5_000_000,
  passphraseWrapAlgorithm: "AES-KW",
  saltBytes: 32,
  recoverySecretBytes: 32,
  ivBytes: 12,
} as const
