import { base64UrlToBytes, bytesToBase64Url } from "./encoding"
const wrapAlgorithm = { name: "AES-KW", length: 256 } as const
const vaultKeyAlgorithm = { name: "AES-GCM", length: 256 } as const

export interface QuickUnlockCapability {
  supported: boolean
  secureContext: boolean
}

export function quickUnlockCapability(): QuickUnlockCapability {
  const secureContext = typeof window !== "undefined" && window.isSecureContext
  return { supported: secureContext && typeof PublicKeyCredential !== "undefined" && typeof navigator.credentials?.create === "function" && typeof navigator.credentials?.get === "function", secureContext }
}

export async function resolveQuickUnlockCapability(): Promise<boolean> {
  const basic = quickUnlockCapability()
  if (!basic.supported || typeof window === "undefined") return false

  const credentialApi = window.PublicKeyCredential as typeof PublicKeyCredential & {
    getClientCapabilities?: () => Promise<Record<string, boolean>>
    isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean>
  }

  if (typeof credentialApi.isUserVerifyingPlatformAuthenticatorAvailable === "function" &&
      !(await credentialApi.isUserVerifyingPlatformAuthenticatorAvailable())) {
    return false
  }

  if (typeof credentialApi.getClientCapabilities === "function") {
    const capabilities = await credentialApi.getClientCapabilities()
    if (capabilities.prf === false) return false
  }

  return true
}

export function createPrfInput(): Uint8Array {
  if (!quickUnlockCapability().secureContext) throw new Error("QUICK_UNLOCK_UNSUPPORTED")
  return crypto.getRandomValues(new Uint8Array(32))
}

export function extractPrfResult(credential: Credential): ArrayBuffer | null {
  const result = (credential as PublicKeyCredential).getClientExtensionResults?.() as { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } } | undefined
  // WebAuthn only reports `enabled` during registration. Authentication
  // responses may omit it and return `results` directly.
  if (!result?.prf || result.prf.enabled === false) return null
  const first = result.prf.results?.first
  if (!first) return null
  if (first instanceof ArrayBuffer) return first
  if (typeof first === "object" && typeof (first as { byteLength?: unknown }).byteLength === "number") {
    const view = first as unknown as ArrayBufferView
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice().buffer as ArrayBuffer
  }
  return null
}

export function serializeRegistrationCredential(credential: PublicKeyCredential): Record<string, unknown> {
  const response = credential.response as AuthenticatorAttestationResponse
  return { id: credential.id, type: credential.type, rawId: bytesToBase64Url(new Uint8Array(credential.rawId)), response: { clientDataJSON: bytesToBase64Url(new Uint8Array(response.clientDataJSON)), attestationObject: bytesToBase64Url(new Uint8Array(response.attestationObject)), transports: response.getTransports?.() ?? [] } }
}

export function serializeAssertionCredential(credential: PublicKeyCredential): Record<string, unknown> {
  const response = credential.response as AuthenticatorAssertionResponse
  return { id: credential.id, type: credential.type, rawId: bytesToBase64Url(new Uint8Array(credential.rawId)), response: { clientDataJSON: bytesToBase64Url(new Uint8Array(response.clientDataJSON)), authenticatorData: bytesToBase64Url(new Uint8Array(response.authenticatorData)), signature: bytesToBase64Url(new Uint8Array(response.signature)), userHandle: response.userHandle ? bytesToBase64Url(new Uint8Array(response.userHandle)) : null } }
}

/**
 * Quick Unlock is enrolled per device: its passkey lives in this device's built-in authenticator
 * (Touch ID, Face ID, Windows Hello), never on a phone or security key. The WebAuthn `hints` value
 * "client-device" asks the browser to lead with that authenticator; browsers that do not know
 * `hints` ignore it.
 */
export const QUICK_UNLOCK_HINTS = ["client-device"] as const
/** Unlock may only use the authenticator built into this device, so a phone (QR code) is never offered. */
export const QUICK_UNLOCK_TRANSPORTS = ["internal"] as const

// The server's WebAuthn options as JSON: binary values arrive as base64url text, and other fields
// pass through to the browser unchanged.
type PrfInputsJson = { first?: string; second?: string }
type ExtensionsJson = { prf?: { eval?: PrfInputsJson; evalByCredential?: Record<string, PrfInputsJson> }; [name: string]: unknown }
type CredentialDescriptorJson = { id: string; type?: string; transports?: string[] }
export type QuickUnlockRegistrationOptionsJson = { challenge_id?: string; challenge: string; user: { id: string; [field: string]: unknown }; excludeCredentials?: CredentialDescriptorJson[]; extensions?: ExtensionsJson; [field: string]: unknown }
export type QuickUnlockAssertionOptionsJson = { challenge_id?: string; challenge: string; allowCredentials?: CredentialDescriptorJson[]; extensions?: ExtensionsJson; [field: string]: unknown }

export function registrationOptionsForBrowser(options: QuickUnlockRegistrationOptionsJson): PublicKeyCredentialCreationOptions {
  return { ...options, hints: [...QUICK_UNLOCK_HINTS], challenge: base64UrlToBytes(options.challenge), user: { ...options.user, id: base64UrlToBytes(options.user.id) }, excludeCredentials: (options.excludeCredentials ?? []).map((item) => ({ ...item, id: base64UrlToBytes(item.id) })), extensions: browserPrfExtensions(options.extensions) } as unknown as PublicKeyCredentialCreationOptions
}

export function assertionOptionsForBrowser(options: QuickUnlockAssertionOptionsJson): PublicKeyCredentialRequestOptions {
  return { ...options, hints: [...QUICK_UNLOCK_HINTS], challenge: base64UrlToBytes(options.challenge), allowCredentials: (options.allowCredentials ?? []).map((item) => ({ ...item, id: base64UrlToBytes(item.id), transports: [...QUICK_UNLOCK_TRANSPORTS] })), extensions: browserPrfExtensions(options.extensions) } as unknown as PublicKeyCredentialRequestOptions
}

function browserPrfExtensions(extensions: ExtensionsJson | undefined): Record<string, unknown> | undefined {
  if (!extensions?.prf) return extensions
  const convertInputs = (inputs: PrfInputsJson | undefined) => inputs ? { ...inputs, ...(inputs.first ? { first: base64UrlToBytes(inputs.first) } : {}), ...(inputs.second ? { second: base64UrlToBytes(inputs.second) } : {}) } : inputs
  const prf = extensions.prf
  return { ...extensions, prf: { ...prf, ...(prf.eval ? { eval: convertInputs(prf.eval) } : {}), ...(prf.evalByCredential ? { evalByCredential: Object.fromEntries(Object.entries(prf.evalByCredential).map(([id, inputs]) => [id, convertInputs(inputs)])) } : {}) } }
}

export function quickUnlockRegistrationCredentialOptions(options: QuickUnlockRegistrationOptionsJson): CredentialCreationOptions {
  return { publicKey: registrationOptionsForBrowser(options) }
}

export function quickUnlockAssertionCredentialOptions(options: QuickUnlockAssertionOptionsJson): CredentialRequestOptions {
  return { publicKey: assertionOptionsForBrowser(options) }
}

export async function deriveQuickUnlockKey(prfOutput: ArrayBuffer): Promise<CryptoKey> {
  if (prfOutput.byteLength !== 32) throw new Error("QUICK_UNLOCK_PRF_INVALID")
  return crypto.subtle.importKey("raw", prfOutput, wrapAlgorithm, false, ["wrapKey", "unwrapKey"])
}

export async function wrapVaultKeyForQuickUnlock(wrappingVaultKey: CryptoKey, prfOutput: ArrayBuffer): Promise<string> {
  const key = await deriveQuickUnlockKey(prfOutput)
  const wrapped = await crypto.subtle.wrapKey("raw", wrappingVaultKey, key, "AES-KW")
  return bytesToBase64Url(new Uint8Array(wrapped))
}

export async function unwrapVaultKeyWithQuickUnlock(wrapped: string, prfOutput: ArrayBuffer, extractable = false): Promise<CryptoKey> {
  try {
    const key = await deriveQuickUnlockKey(prfOutput)
    return await crypto.subtle.unwrapKey("raw", base64UrlToBytes(wrapped), key, "AES-KW", vaultKeyAlgorithm, extractable, ["encrypt", "decrypt"])
  } catch {
    throw new Error("QUICK_UNLOCK_UNWRAP_FAILED")
  }
}

export async function assertLocalQuickUnlockWrapProof(wrappingVaultKey: CryptoKey, prfOutput: ArrayBuffer): Promise<void> {
  const wrapped = await wrapVaultKeyForQuickUnlock(wrappingVaultKey, prfOutput)
  await unwrapVaultKeyWithQuickUnlock(wrapped, prfOutput)
}

type QuickUnlockApi = {
  getQuickUnlockRegistrationOptions: (prfInput: string) => Promise<QuickUnlockRegistrationOptionsJson>
  completeQuickUnlockRegistration: (payload: Record<string, unknown>) => Promise<Record<string, unknown>>
  getQuickUnlockAssertionOptions: () => Promise<QuickUnlockAssertionOptionsJson>
  completeQuickUnlockAssertion: (payload: Record<string, unknown>) => Promise<{ wrapped_vault_key: string }>
}

export async function enrollQuickUnlock(api: QuickUnlockApi, wrappingVaultKey: CryptoKey): Promise<Record<string, unknown>> {
  const prfInput = createPrfInput()
  const options = await api.getQuickUnlockRegistrationOptions(bytesToBase64Url(prfInput))
  const credential = await navigator.credentials.create(quickUnlockRegistrationCredentialOptions(options))
  if (!(credential instanceof PublicKeyCredential)) throw new Error("QUICK_UNLOCK_REGISTRATION_FAILED")
  const prfOutput = extractPrfResult(credential)
  if (!prfOutput) {
    const error = new Error("QUICK_UNLOCK_PRF_UNAVAILABLE")
    error.name = "QUICK_UNLOCK_PRF_UNAVAILABLE"
    throw error
  }
  const payload: Record<string, unknown> = { challenge_id: options.challenge_id, prf_input: bytesToBase64Url(prfInput), credential: serializeRegistrationCredential(credential) }
  await assertLocalQuickUnlockWrapProof(wrappingVaultKey, prfOutput)
  payload.wrapped_vault_key = await wrapVaultKeyForQuickUnlock(wrappingVaultKey, prfOutput)
  return api.completeQuickUnlockRegistration(payload)
}

export async function unlockWithQuickUnlock(api: QuickUnlockApi, runtimeVaultKey?: CryptoKey): Promise<CryptoKey> {
  return (await unlockWithQuickUnlockKeys(api, runtimeVaultKey)).runtimeKey
}

/**
 * Quick Unlock that also returns a one-time extractable copy of the Vault key,
 * for wrapping it for unlock grace. Callers must drop `extractableKey` as soon
 * as that wrap is done; only `runtimeKey` may be kept.
 */
export async function unlockWithQuickUnlockKeys(api: QuickUnlockApi, runtimeVaultKey?: CryptoKey): Promise<{ runtimeKey: CryptoKey; extractableKey: CryptoKey }> {
  const options = await api.getQuickUnlockAssertionOptions()
  const credential = await navigator.credentials.get(quickUnlockAssertionCredentialOptions(options))
  if (!(credential instanceof PublicKeyCredential)) throw new Error("QUICK_UNLOCK_ASSERTION_FAILED")
  const prfOutput = extractPrfResult(credential)
  if (!prfOutput) {
    // Face ID or Touch ID worked, but no PRF output came back. This browser already returned one when
    // Quick Unlock was turned on, so switching browsers won't help: the cause is usually the
    // server's PRF inputs not matching this passkey. The passphrase still opens the Vault.
    const error = new Error("QUICK_UNLOCK_PRF_MISSING")
    error.name = "QUICK_UNLOCK_PRF_MISSING"
    throw error
  }
  const assertionPayload: Record<string, unknown> = { challenge_id: options.challenge_id, credential: serializeAssertionCredential(credential) }
  if (runtimeVaultKey) assertionPayload.wrapped_vault_key = await wrapVaultKeyForQuickUnlock(runtimeVaultKey, prfOutput)
  const result = await api.completeQuickUnlockAssertion(assertionPayload)
  const [runtimeKey, extractableKey] = await Promise.all([
    unwrapVaultKeyWithQuickUnlock(result.wrapped_vault_key, prfOutput),
    unwrapVaultKeyWithQuickUnlock(result.wrapped_vault_key, prfOutput, true),
  ])
  return { runtimeKey, extractableKey }
}
