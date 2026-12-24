// Quick Unlock errors where the passkey answers without a PRF output. At unlock this browser already
// gave one when Quick Unlock was turned on, so the message must not send the person to another
// browser; when turning it on, a browser without PRF support is the likely cause.
const assert = require("node:assert/strict")
const { webcrypto } = require("node:crypto")
require("./ts-loader.cjs")

class FakePublicKeyCredential {
  constructor(extensionResults) { this.extensionResults = extensionResults; this.id = "cred"; this.type = "public-key"; this.rawId = new Uint8Array([1, 2, 3]).buffer }
  getClientExtensionResults() { return this.extensionResults }
}
globalThis.PublicKeyCredential = FakePublicKeyCredential
globalThis.window = { isSecureContext: true, crypto: webcrypto }
let browserCredential = null
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { credentials: { get: async () => browserCredential, create: async () => browserCredential } } })

const { enrollQuickUnlock, unlockWithQuickUnlockKeys } = require("../lib/privacy/quick-unlock.ts")
const { quickUnlockErrorMessage } = require("../lib/privacy/quick-unlock-ui.ts")

const calls = []
const api = {
  getQuickUnlockAssertionOptions: async () => ({ challenge_id: "1", challenge: "AAAA", allowCredentials: [{ id: "AQID", type: "public-key" }], extensions: { prf: { evalByCredential: { AQID: { first: "AAAA" } } } } }),
  completeQuickUnlockAssertion: async () => { calls.push("completeAssertion"); return { wrapped_vault_key: "" } },
  getQuickUnlockRegistrationOptions: async () => ({ challenge_id: "2", challenge: "AAAA", user: { id: "AQID" } }),
  completeQuickUnlockRegistration: async () => { calls.push("completeRegistration"); return {} },
}

;(async () => {
  // Unlock: Face ID succeeds, no PRF output.
  browserCredential = new FakePublicKeyCredential({})
  const unlockError = await unlockWithQuickUnlockKeys(api).then(() => null, (error) => error)
  assert.ok(unlockError, "unlock without a PRF output must fail")
  assert.equal(unlockError.name, "QUICK_UNLOCK_PRF_MISSING")
  assert.deepEqual(calls, [], "unlock without a PRF output must not complete the assertion")

  const unlockMessage = quickUnlockErrorMessage(unlockError)
  assert.doesNotMatch(unlockMessage, /Safari|browser|installed/i, "unlock message must not send the person to another browser")
  assert.match(unlockMessage, /Vault passphrase/, "unlock message must point to the passphrase")

  // Turning on: the browser gives no PRF output.
  browserCredential = new FakePublicKeyCredential({ prf: { enabled: false } })
  const vaultKey = await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])
  const enrollError = await enrollQuickUnlock(api, vaultKey).then(() => null, (error) => error)
  assert.ok(enrollError, "turning on without a PRF output must fail")
  assert.equal(enrollError.name, "QUICK_UNLOCK_PRF_UNAVAILABLE")
  assert.deepEqual(calls, [], "turning on without a PRF output must not complete registration")
  assert.match(quickUnlockErrorMessage(enrollError), /Safari or the installed Budget app/, "turning on keeps the browser advice")

  console.log("Quick Unlock error contract passed: 9/9 checks")
})().catch((error) => { console.error(error); process.exit(1) })
