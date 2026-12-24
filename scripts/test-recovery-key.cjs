// Recovery key: the format people see, type and copy, and unlocking with every form of it, including
// codes copied by hand from the old display (which dropped the secret's own "-" characters).
const assert = require("node:assert/strict")
const { webcrypto, randomBytes } = require("node:crypto")
require("./ts-loader.cjs")
const { recoveryKeyFromSecret, recoveryKeyEndsWith, recoverySecretCandidates, LEGACY_MAX_MISSING_DASHES } = require("../lib/privacy/recovery-key.ts")

// vault-crypto needs a secure browser context; Node's Web Crypto stands in for it.
globalThis.window = { isSecureContext: true, crypto: webcrypto }
const { unlockWithRecoverySecretKeys } = require("../lib/privacy/vault-crypto.ts")
const { VaultManager } = require("../lib/privacy/vault-manager.ts")

const toSecret = (bytes) => Buffer.from(bytes).toString("base64url")
const sameBytes = (a, b) => Buffer.from(a).equals(Buffer.from(b))
/** How the old ceremony showed a secret: its own "-" removed, then a dash between groups of four. */
const oldDisplay = (secret) => secret.replace(/-/g, "").match(/.{1,4}/g).join("-")
/** A random secret with exactly `dashes` "-" characters in it. */
function secretWithDashes(dashes) {
  for (;;) { const secret = randomBytes(32).toString("base64url"); if (secret.split("-").length - 1 === dashes) return secret }
}

// Format: 13 groups of four, base32 without look-alike letters.
const secret = secretWithDashes(2)
const key = recoveryKeyFromSecret(secret)
assert.match(key, /^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/, "13 groups of Crockford base32")
assert.equal(recoveryKeyFromSecret(secret), key, "the same secret always shows the same key")
assert.throws(() => recoveryKeyFromSecret(toSecret(randomBytes(16))), /invalid recovery secret/)

// Reading a key back: case, spaces, dashes and look-alike letters don't matter.
const first = (input) => recoverySecretCandidates(input).next().value
for (const typed of [key, key.toLowerCase(), key.replace(/-/g, " "), key.replace(/-/g, ""), ` ${key.toLowerCase().replace(/-/g, "  ")} `, key.replace(/0/g, "O").replace(/1/g, "l")]) {
  assert.ok(sameBytes(first(typed), Buffer.from(secret, "base64url")), `reads ${JSON.stringify(typed)}`)
}
assert.ok(sameBytes(first(secret), Buffer.from(secret, "base64url")), "the raw secret, as older versions copied it")
assert.equal([...recoverySecretCandidates("not a recovery key")].length, 0)
assert.equal([...recoverySecretCandidates("")].length, 0)

// The last-4 check reads the same forgiving way.
assert.equal(recoveryKeyEndsWith("ABCD-EF01", "f01"), true)
assert.equal(recoveryKeyEndsWith("ABCD-EF01", "EFOl"), true, "O reads as 0 and l as 1")
assert.equal(recoveryKeyEndsWith("ABCD-EF01", "EF02"), false)
assert.equal(recoveryKeyEndsWith("ABCD-EF01", ""), false)

// Old hand-copied codes: the true secret is among the readings, and the number of readings stays small.
for (let dashes = 0; dashes <= LEGACY_MAX_MISSING_DASHES; dashes++) {
  const legacy = secretWithDashes(dashes)
  const readings = [...recoverySecretCandidates(oldDisplay(legacy))].map(toSecret)
  assert.ok(readings.includes(legacy), `an old code that lost ${dashes} "-" is rescued`)
  assert.ok(readings.length <= 12341, `few readings for ${dashes} missing (got ${readings.length})`)
  assert.ok([...recoverySecretCandidates(oldDisplay(legacy).replace(/-/g, ""))].map(toSecret).includes(legacy), "also when typed without the dashes")
}
assert.ok(![...recoverySecretCandidates(oldDisplay(secretWithDashes(4)))].length, "past the limit there are no readings")

// Unlocking for real: a Vault key wrapped with the recovery secret, as setup does.
async function vaultFor(recoverySecret) {
  const subtle = webcrypto.subtle
  const vaultKey = await subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])
  const recoveryKey = await subtle.importKey("raw", Buffer.from(recoverySecret, "base64url"), { name: "AES-KW", length: 256 }, false, ["wrapKey"])
  const wrapped = await subtle.wrapKey("raw", vaultKey, recoveryKey, "AES-KW")
  const metadata = { crypto_profile_version: 1, passphrase_wrap: { kdf: "PBKDF2", kdf_hash: "SHA-256", iterations: 600000, salt: "", wrap_algorithm: "AES-KW", wrapped_vault_key: "" }, recovery_wrap: { wrap_algorithm: "AES-KW", wrapped_vault_key: Buffer.from(wrapped).toString("base64url") } }
  const raw = Buffer.from(await subtle.exportKey("raw", vaultKey)).toString("base64url")
  return { metadata, raw }
}
async function opensWith(vault, input) {
  const { quickUnlockWrapKey, runtimeKey } = await unlockWithRecoverySecretKeys(input, vault.metadata)
  assert.equal(runtimeKey.extractable, false, "the working key stays non-extractable")
  return Buffer.from(await webcrypto.subtle.exportKey("raw", quickUnlockWrapKey)).toString("base64url") === vault.raw
}

;(async () => {
  const vault = await vaultFor(secret)
  assert.ok(await opensWith(vault, recoveryKeyFromSecret(secret).toLowerCase()), "today's key, typed in lower case")
  assert.ok(await opensWith(vault, secret), "the raw secret, pasted")
  assert.ok(await opensWith(vault, oldDisplay(secret)), "an old code with two missing dashes")

  const worst = secretWithDashes(LEGACY_MAX_MISSING_DASHES)
  const started = Date.now()
  assert.ok(await opensWith(await vaultFor(worst), oldDisplay(worst)), "an old code at the limit")
  assert.ok(Date.now() - started < 5000, `the rescue stays quick (${Date.now() - started} ms)`)

  await assert.rejects(unlockWithRecoverySecretKeys(recoveryKeyFromSecret(toSecret(randomBytes(32))), vault.metadata), /VAULT_RECOVERY_FAILED/, "another key is refused")
  await assert.rejects(unlockWithRecoverySecretKeys("nonsense", vault.metadata), /VAULT_RECOVERY_FAILED/)

  // A Vault reopened from unlock grace holds only its working key; the recovery key gets the copyable one back.
  const manager = new VaultManager()
  const { runtimeKey } = await unlockWithRecoverySecretKeys(secret, vault.metadata)
  await manager.installRuntimeKey(runtimeKey)
  assert.equal(manager.getQuickUnlockWrapKey(), null)
  await assert.rejects(manager.restoreWrapKeyWithRecovery("nonsense", vault.metadata), /VAULT_RECOVERY_FAILED/)
  assert.equal(manager.getState(), "unlocked", "a wrong key leaves the Vault open")
  assert.equal(manager.getRuntimeKey(), runtimeKey)
  await manager.restoreWrapKeyWithRecovery(recoveryKeyFromSecret(secret), vault.metadata)
  assert.equal(Buffer.from(await webcrypto.subtle.exportKey("raw", manager.getQuickUnlockWrapKey())).toString("base64url"), vault.raw, "the copyable key is the Vault key")
  manager.lock()
  await assert.rejects(manager.restoreWrapKeyWithRecovery(secret, vault.metadata), /ENCRYPTED_AUTHORITY_LOCKED/, "a locked Vault can't skip unlocking")
  console.log("Recovery key checks passed")
})().catch((error) => { console.error(error); process.exit(1) })
