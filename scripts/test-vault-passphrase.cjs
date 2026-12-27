// Unlocking with the passphrase uses the iteration count stored with the Vault, within the range the backend accepts.
const assert = require("node:assert/strict")
const { webcrypto } = require("node:crypto")
require("./ts-loader.cjs")

// vault-crypto needs a secure browser context; Node's Web Crypto stands in for it.
globalThis.window = { isSecureContext: true, crypto: webcrypto }
const { createPassphraseWrapper, createVault, unlockWithPassphraseKeys } = require("../lib/privacy/vault-crypto.ts")

const PASSPHRASE = "a long test passphrase"
const { subtle } = webcrypto
const base64Url = (bytes) => Buffer.from(bytes).toString("base64url")
const rawKey = async (key) => base64Url(await subtle.exportKey("raw", key))

/** `vaultKey` wrapped independently of the app's code, with any iteration count. */
async function wrapWith(vaultKey, iterations) {
  const salt = webcrypto.getRandomValues(new Uint8Array(32))
  const material = await subtle.importKey("raw", new TextEncoder().encode(PASSPHRASE), "PBKDF2", false, ["deriveKey"])
  const key = await subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, material, { name: "AES-KW", length: 256 }, false, ["wrapKey"])
  return { kdf: "PBKDF2", kdf_hash: "SHA-256", iterations, salt: base64Url(salt), wrap_algorithm: "AES-KW", wrapped_vault_key: base64Url(await subtle.wrapKey("raw", vaultKey, key, "AES-KW")) }
}

;(async () => {
  const vault = await createVault(PASSPHRASE)
  const vaultKey = vault.quickUnlockWrapKey
  const expected = await rawKey(vaultKey)
  const withWrap = (passphrase_wrap) => ({ ...vault.payload, passphrase_wrap })
  const opens = async (metadata, why) => {
    const keys = await unlockWithPassphraseKeys(PASSPHRASE, metadata)
    assert.equal(keys.runtimeKey.extractable, false, "the working key stays non-extractable")
    assert.equal(await rawKey(keys.quickUnlockWrapKey), expected, why)
  }

  // New Vaults and changed passphrases store 600,000 and open again.
  assert.equal(vault.payload.passphrase_wrap.iterations, 600_000)
  await opens(vault.payload, "a new Vault")
  const changed = await createPassphraseWrapper(vaultKey, PASSPHRASE)
  assert.equal(changed.iterations, 600_000)
  await opens(withWrap(changed), "a changed passphrase")

  // Other stored counts, up to the limit.
  const stronger = await wrapWith(vaultKey, 1_000_000)
  await opens(withWrap(stronger), "a Vault wrapped with 1,000,000 iterations")
  await opens(withWrap(await wrapWith(vaultKey, 5_000_000)), "the most the backend accepts")
  await assert.rejects(unlockWithPassphraseKeys("another long passphrase", withWrap(stronger)), /^Error: VAULT_UNLOCK_FAILED$/, "a wrong passphrase")
  await assert.rejects(unlockWithPassphraseKeys(PASSPHRASE, withWrap({ ...stronger, iterations: 600_000 })), /^Error: VAULT_UNLOCK_FAILED$/, "a count that isn't the one it was wrapped with")

  // Outside the range the count is refused, even when the passphrase and wrapper are right.
  await assert.rejects(unlockWithPassphraseKeys(PASSPHRASE, withWrap(await wrapWith(vaultKey, 599_999))), /^Error: VAULT_KDF_UNSUPPORTED$/)
  for (const iterations of [0, -600_000, 1, 5_000_001, 600_000.5, NaN, Infinity, "600000", null, undefined]) {
    await assert.rejects(unlockWithPassphraseKeys(PASSPHRASE, withWrap({ ...vault.payload.passphrase_wrap, iterations })), /^Error: VAULT_KDF_UNSUPPORTED$/, `refuses ${iterations}`)
  }
  console.log("Vault passphrase checks passed")
})().catch((error) => { console.error(error); process.exit(1) })
