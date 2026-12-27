import { expect, test } from "@playwright/test"
import { validateNewPassphrase } from "../../lib/privacy/vault-crypto"
import { assertionOptionsForBrowser, extractPrfResult, registrationOptionsForBrowser } from "../../lib/privacy/quick-unlock"
import { quickUnlockErrorMessage } from "../../lib/privacy/quick-unlock-ui"
import { unwrapVaultKeyWithQuickUnlock, wrapVaultKeyForQuickUnlock } from "../../lib/privacy/quick-unlock"
import { unwrapVaultKeyFromGrace, wrapVaultKeyForGrace } from "../../lib/privacy/unlock-grace"
import { bytesToBase64Url } from "../../lib/privacy/encoding"
import { setupEncryptedFixture } from "./encrypted-fixture"

test("new Vault passphrases reject trivial weak patterns while allowing strong choices", () => {
  expect(validateNewPassphrase("123456123456")).toContain("unique")
  expect(validateNewPassphrase("passwordpassword")).toContain("unique")
  expect(validateNewPassphrase("A secure phrase 2026")).toBeNull()
})

test("Quick Unlock converts PRF extension inputs to browser byte arrays", () => {
  const first = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
  const registration = registrationOptionsForBrowser({ challenge: first, user: { id: first }, extensions: { prf: { eval: { first } } } })
  const assertion = assertionOptionsForBrowser({ challenge: first, allowCredentials: [], extensions: { prf: { evalByCredential: { credential: { first } } } } })
  expect(registration.extensions?.prf?.eval?.first).toBeInstanceOf(Uint8Array)
  expect(assertion.extensions?.prf?.evalByCredential?.credential?.first).toBeInstanceOf(Uint8Array)
})

test("Quick Unlock asks for this device's own authenticator, so no phone QR code is offered", () => {
  const id = "AQID"
  const registration = registrationOptionsForBrowser({ challenge: id, user: { id }, authenticatorSelection: { authenticatorAttachment: "platform" } }) as unknown as { hints: string[] }
  expect(registration.hints).toEqual(["client-device"])
  const assertion = assertionOptionsForBrowser({ challenge: id, allowCredentials: [{ type: "public-key", id, transports: ["hybrid", "internal"] }, { type: "public-key", id }] }) as unknown as { hints: string[]; allowCredentials: Array<{ transports: string[]; id: Uint8Array }> }
  expect(assertion.hints).toEqual(["client-device"])
  expect(assertion.allowCredentials.map((item) => item.transports)).toEqual([["internal"], ["internal"]])
  expect(Array.from(assertion.allowCredentials[0].id)).toEqual([1, 2, 3])
})

test("Quick Unlock accepts Safari-compatible PRF byte views", () => {
  const credential = { getClientExtensionResults: () => ({ prf: { enabled: true, results: { first: new Uint8Array(32) } } }) } as unknown as Credential
  expect(extractPrfResult(credential)?.byteLength).toBe(32)
})

test("Quick Unlock accepts authentication PRF results when Safari omits registration-only enabled", () => {
  const credential = { getClientExtensionResults: () => ({ prf: { results: { first: new Uint8Array(32) } } }) } as unknown as Credential
  expect(extractPrfResult(credential)?.byteLength).toBe(32)
})

test("Quick Unlock maps Safari DOMException names to actionable messages", () => {
  expect(quickUnlockErrorMessage(new DOMException("The operation is not supported", "NotSupportedError"))).toContain("could not create")
})

test("browser Web Crypto supports the Phase 2 synthetic Vault round trip and negative paths", async ({ page }) => {
  await page.goto("/")
  const result = await page.evaluate(async () => {
    const salt = crypto.getRandomValues(new Uint8Array(32))
    const recovery = crypto.getRandomValues(new Uint8Array(32))
    const vault = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])
    const material = await crypto.subtle.importKey("raw", new TextEncoder().encode("phase2-test-passphrase"), "PBKDF2", false, ["deriveKey"])
    const kek = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600_000, hash: "SHA-256" }, material, { name: "AES-KW", length: 256 }, false, ["wrapKey", "unwrapKey"])
    const recoveryKey = await crypto.subtle.importKey("raw", recovery, { name: "AES-KW", length: 256 }, false, ["wrapKey", "unwrapKey"])
    const wrapped = await crypto.subtle.wrapKey("raw", vault, kek, "AES-KW")
    const recoveryWrapped = await crypto.subtle.wrapKey("raw", vault, recoveryKey, "AES-KW")
    const runtime = await crypto.subtle.unwrapKey("raw", wrapped, kek, "AES-KW", { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const plaintext = new TextEncoder().encode(JSON.stringify({ marker: "phase2-synthetic", amount: "not-financial" }))
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, runtime, plaintext)
    const decoded = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, runtime, ciphertext)
    let wrongPassphraseRejected = false
    try {
      const wrongMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode("wrong-passphrase"), "PBKDF2", false, ["deriveKey"])
      const wrongKek = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600_000, hash: "SHA-256" }, wrongMaterial, { name: "AES-KW", length: 256 }, false, ["wrapKey", "unwrapKey"])
      await crypto.subtle.unwrapKey("raw", wrapped, wrongKek, "AES-KW", { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
    } catch { wrongPassphraseRejected = true }
    let tamperRejected = false
    try { const tampered = new Uint8Array(ciphertext); tampered[0] ^= 1; await crypto.subtle.decrypt({ name: "AES-GCM", iv }, runtime, tampered) } catch { tamperRejected = true }
    let exportRejected = false
    try { await crypto.subtle.exportKey("raw", runtime) } catch { exportRejected = true }
    return { wrappedLength: wrapped.byteLength, recoveryWrappedLength: recoveryWrapped.byteLength, decoded: new TextDecoder().decode(decoded), wrongPassphraseRejected, tamperRejected, exportRejected, ivLength: iv.byteLength }
  })
  expect(result.wrappedLength).toBe(40)
  expect(result.recoveryWrappedLength).toBe(40)
  expect(result.ivLength).toBe(12)
  expect(result.decoded).toContain("phase2-synthetic")
  expect(result.wrongPassphraseRejected).toBe(true)
  expect(result.tamperRejected).toBe(true)
  expect(result.exportRejected).toBe(true)
})

test("Quick Unlock derives a non-exportable PRF wrapper key and proves local Vault-key recovery", async ({ page }) => {
  await page.goto("/")
  const result = await page.evaluate(async () => {
    const vault = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])
    const prf = crypto.getRandomValues(new Uint8Array(32)).buffer
    const derived = await crypto.subtle.importKey("raw", prf, { name: "AES-KW", length: 256 }, false, ["wrapKey", "unwrapKey"])
    const wrapped = await crypto.subtle.wrapKey("raw", vault, derived, "AES-KW")
    await crypto.subtle.unwrapKey("raw", wrapped, derived, "AES-KW", { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
    let exportRejected = false
    try { await crypto.subtle.exportKey("raw", derived) } catch { exportRejected = true }
    return { exportRejected }
  })
  expect(result.exportRejected).toBe(true)
})

test("Quick Unlock wraps a temporary extractable copy while keeping the runtime Vault key non-extractable", async ({ page }) => {
  await page.goto("/")
  const result = await page.evaluate(async () => {
    const source = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])
    const wrapping = await crypto.subtle.generateKey({ name: "AES-KW", length: 256 }, false, ["wrapKey", "unwrapKey"])
    const wrapped = await crypto.subtle.wrapKey("raw", source, wrapping, "AES-KW")
    const runtime = await crypto.subtle.unwrapKey("raw", wrapped, wrapping, "AES-KW", { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
    const runtimeWrapRejected = await crypto.subtle.wrapKey("raw", runtime, wrapping, "AES-KW").then(() => false).catch(() => true)
    const temporaryWrapSucceeded = await crypto.subtle.wrapKey("raw", source, wrapping, "AES-KW").then(() => true).catch(() => false)
    return { runtimeExtractable: runtime.extractable, runtimeWrapRejected, temporaryWrapSucceeded }
  })
  expect(result.runtimeExtractable).toBe(false)
  expect(result.runtimeWrapRejected).toBe(true)
  expect(result.temporaryWrapSucceeded).toBe(true)
})

test("unlock grace round-trips the Vault key as a non-extractable runtime key", async () => {
  const vaultKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])
  const graceKey = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)))
  const wrapped = await wrapVaultKeyForGrace(vaultKey, graceKey)
  const runtime = await unwrapVaultKeyFromGrace(wrapped, graceKey)

  expect(runtime.extractable).toBe(false)
  expect(runtime.usages.sort()).toEqual(["decrypt", "encrypt"])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, vaultKey, new TextEncoder().encode("grace"))
  expect(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, runtime, ciphertext))).toBe("grace")
  // The stored half alone reveals nothing: it is neither the raw key nor the grace key.
  const raw = bytesToBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", vaultKey)))
  expect(wrapped).not.toContain(raw)
  expect(wrapped).not.toBe(graceKey)
})

test("unlock grace rejects a different grace key and malformed grace keys", async () => {
  const vaultKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])
  const wrapped = await wrapVaultKeyForGrace(vaultKey, bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32))))
  await expect(unwrapVaultKeyFromGrace(wrapped, bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32))))).rejects.toThrow("UNLOCK_GRACE_UNWRAP_FAILED")
  await expect(wrapVaultKeyForGrace(vaultKey, bytesToBase64Url(new Uint8Array(16)))).rejects.toThrow("UNLOCK_GRACE_KEY_INVALID")
})

test("Quick Unlock unwraps an extractable copy only when asked, for wrapping it for unlock grace", async () => {
  const vaultKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])
  const prf = crypto.getRandomValues(new Uint8Array(32)).buffer
  const wrapped = await wrapVaultKeyForQuickUnlock(vaultKey, prf)
  expect((await unwrapVaultKeyWithQuickUnlock(wrapped, prf)).extractable).toBe(false)
  const extractable = await unwrapVaultKeyWithQuickUnlock(wrapped, prf, true)
  expect(extractable.extractable).toBe(true)
  const graceKey = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)))
  expect((await unwrapVaultKeyFromGrace(await wrapVaultKeyForGrace(extractable, graceKey), graceKey)).extractable).toBe(false)
})

test("Quick Unlock on the lock screen asks for this device's authenticator and explains a missing passkey", async ({ page }) => {
  test.setTimeout(90000)
  // A device with a fingerprint sensor whose browser finds no passkey, which browsers report like a cancel.
  await page.addInitScript(() => {
    const api = window.PublicKeyCredential as unknown as Record<string, unknown>
    api.isUserVerifyingPlatformAuthenticatorAvailable = async () => true
    api.getClientCapabilities = async () => ({ prf: true })
    // On the prototype: WebKit can drop a function set on navigator.credentials itself, and the real one would run.
    CredentialsContainer.prototype.get = async (options?: CredentialRequestOptions) => {
      ;(window as unknown as { quickUnlockRequest: unknown }).quickUnlockRequest = options?.publicKey
      throw new DOMException("No passkey for this site on this device", "NotAllowedError")
    }
  })
  await setupEncryptedFixture(page, false)
  await page.route("**/api/v1/me/vault/quick-unlock", (route) => route.fulfill({ json: { status: "enrolled", quick_unlock_id: "quick-1", profile_version: 1 } }))
  await page.route("**/api/v1/me/vault/quick-unlock/assertion/options", (route) => route.fulfill({ json: { challenge_id: 1, challenge: "AQID", rpId: "127.0.0.1", userVerification: "required", allowCredentials: [{ type: "public-key", id: "BAUG", transports: ["hybrid", "internal"] }] } }))

  // A reload locks the Vault.
  await page.reload()
  // Named for the device: Windows Hello in Chromium's desktop profile, Touch ID in WebKit's (a Mac).
  await page.getByRole("button", { name: /^Unlock with (Windows Hello|Touch ID)$/ }).click()
  await expect(page.getByRole("status").filter({ hasText: /^No (Windows Hello|Touch ID) prompt\?/ })).toHaveText(/^No (Windows Hello|Touch ID) prompt\? It may need to be turned on again for this device\. Unlock with your passphrase or recovery kit, then go to Settings > Privacy & Vault > (Windows Hello|Touch ID)\.$/)
  const request = await page.evaluate(() => {
    const publicKey = (window as unknown as { quickUnlockRequest: { hints: string[]; allowCredentials: Array<{ transports: string[] }> } }).quickUnlockRequest
    return { hints: publicKey.hints, transports: publicKey.allowCredentials.map((item) => item.transports) }
  })
  expect(request).toEqual({ hints: ["client-device"], transports: [["internal"]] })
})
