// The copyable Vault key that turning Quick Unlock on needs: kept when Quick Unlock is turned off,
// and restored with the passphrase without disturbing an open Vault.
const assert = require("node:assert/strict")
const { webcrypto } = require("node:crypto")
require("./ts-loader.cjs")

// vault-crypto needs a secure browser context; Node's Web Crypto stands in for it.
globalThis.window = { isSecureContext: true, crypto: webcrypto }
const { createVault, unlockWithPassphraseKeys } = require("../lib/privacy/vault-crypto.ts")
const { VaultManager } = require("../lib/privacy/vault-manager.ts")
const { turnOffQuickUnlock } = require("../lib/privacy/quick-unlock-turn-off.ts")

const PASSPHRASE = "lantern orchard velvet 2026 quiet"
const exportRaw = async (key) => Buffer.from(await webcrypto.subtle.exportKey("raw", key)).toString("base64url")

/** Records each step turnOffQuickUnlock takes. */
function steps({ needsCopy, copy = Promise.resolve("copy"), keep = () => {}, disable = Promise.resolve() }) {
  const log = []
  return {
    log,
    run: () => turnOffQuickUnlock({
      needsCopy,
      getCopy: () => { log.push("ask"); return copy },
      keepCopy: (key) => { log.push(`keep:${key}`); keep(key) },
      disable: () => { log.push("disable"); return disable },
    }),
  }
}

;(async () => {
  // Turning off: ask only when there's no copy, keep what Quick Unlock returns, then turn off.
  let s = steps({ needsCopy: false })
  await s.run()
  assert.deepEqual(s.log, ["disable"], "a copy in memory (or no Quick Unlock to ask): turn off straight away")

  s = steps({ needsCopy: true })
  await s.run()
  assert.deepEqual(s.log, ["ask", "keep:copy", "disable"], "asks once, keeps the copy, then turns off")

  const cancelled = Object.assign(new Error("cancelled"), { name: "NotAllowedError" })
  s = steps({ needsCopy: true, copy: Promise.reject(cancelled) })
  await s.run()
  assert.deepEqual(s.log, ["ask", "disable"], "a cancelled prompt still turns Quick Unlock off")

  s = steps({ needsCopy: true, keep: () => { throw new Error("ENCRYPTED_AUTHORITY_LOCKED") } })
  await s.run()
  assert.deepEqual(s.log, ["ask", "keep:copy", "disable"], "a Vault that locked during the prompt still turns off")

  s = steps({ needsCopy: true, disable: Promise.reject(new Error("RECENT_AUTH_REQUIRED")) })
  await assert.rejects(s.run(), /RECENT_AUTH_REQUIRED/, "a refused turn-off reaches the caller, which confirms the sign-in and retries")
  assert.deepEqual(s.log, ["ask", "keep:copy", "disable"], "the copy is kept first, so the retry doesn't ask again")

  // The Vault manager: a Vault reopened from unlock grace (or Quick Unlock) holds only its working key.
  const vault = await createVault(PASSPHRASE)
  const raw = await exportRaw(vault.quickUnlockWrapKey)
  const { runtimeKey } = await unlockWithPassphraseKeys(PASSPHRASE, vault.payload)
  const manager = new VaultManager()
  await manager.installRuntimeKey(runtimeKey)
  assert.equal(manager.getQuickUnlockWrapKey(), null)

  // The passphrase gets the copy back; a wrong one leaves the Vault open, unlike unlockWithPassphrase.
  await assert.rejects(manager.restoreWrapKeyWithPassphrase("not the vault passphrase", vault.payload), /VAULT_UNLOCK_FAILED/)
  await assert.rejects(manager.restoreWrapKeyWithPassphrase("short", vault.payload), /at least 12 characters/)
  assert.equal(manager.getState(), "unlocked", "a wrong passphrase leaves the Vault open")
  assert.equal(manager.getRuntimeKey(), runtimeKey, "and keeps its working key")
  assert.equal(manager.getQuickUnlockWrapKey(), null)
  await manager.restoreWrapKeyWithPassphrase(PASSPHRASE, vault.payload)
  assert.equal(await exportRaw(manager.getQuickUnlockWrapKey()), raw, "the copy is the Vault key")
  assert.equal(manager.getRuntimeKey(), runtimeKey, "the working key doesn't change")

  // keepWrapKey takes only a copyable key, and only while the Vault is open; locking drops it.
  const fresh = new VaultManager()
  await fresh.installRuntimeKey(runtimeKey)
  assert.throws(() => fresh.keepWrapKey(runtimeKey), /VAULT_WRAP_KEY_NOT_EXTRACTABLE/)
  fresh.keepWrapKey(vault.quickUnlockWrapKey)
  assert.equal(fresh.getQuickUnlockWrapKey(), vault.quickUnlockWrapKey)
  fresh.lock()
  assert.equal(fresh.getQuickUnlockWrapKey(), null, "locking drops the copy")
  assert.throws(() => fresh.keepWrapKey(vault.quickUnlockWrapKey), /ENCRYPTED_AUTHORITY_LOCKED/)
  await assert.rejects(fresh.restoreWrapKeyWithPassphrase(PASSPHRASE, vault.payload), /ENCRYPTED_AUTHORITY_LOCKED/, "a locked Vault can't skip unlocking")

  console.log("Vault key confirmation checks passed")
})().catch((error) => { console.error(error); process.exit(1) })
