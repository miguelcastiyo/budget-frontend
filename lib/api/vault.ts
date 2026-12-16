import type { VaultMetadata } from "./types"
import type { ApiClientCore } from "./core"
import type { QuickUnlockAssertionOptionsJson, QuickUnlockRegistrationOptionsJson } from "../privacy/quick-unlock"
import type { VaultInitializationPayload } from "../privacy/vault-crypto"

/** Server half of the unlock-grace split key. `grace_key` is 32 bytes, Base64URL without padding. */
export interface UnlockGraceGrant {
  grace_id: string
  grace_key: string
  idle_timeout_seconds: number
  expires_at: string
}

// Unlock-grace calls are best-effort background work: failures fall back to the
// normal lock screen, so they never raise the global error dialog.
const quiet = { suppressGlobalError: true } as const

export function createVaultApi(core: ApiClientCore) {
  return {
    getVault: () => core.request<VaultMetadata>("/me/vault"),
    initializeVault: (payload: VaultInitializationPayload) => core.request<VaultMetadata>("/me/vault", { method: "POST", body: JSON.stringify(payload) }),
    replacePassphraseWrapper: (passphrase_wrap: VaultInitializationPayload["passphrase_wrap"]) => core.request<VaultMetadata>("/me/vault/passphrase", { method: "PUT", body: JSON.stringify({ passphrase_wrap }) }),
    replaceRecoveryWrapper: (recovery_wrap: VaultInitializationPayload["recovery_wrap"]) => core.request<VaultMetadata>("/me/vault/recovery", { method: "PUT", body: JSON.stringify({ recovery_wrap }) }),
    getQuickUnlockRegistrationOptions: (prf_input: string) => core.request<QuickUnlockRegistrationOptionsJson>("/me/vault/quick-unlock/registration/options", { method: "POST", body: JSON.stringify({ prf_input }) }),
    completeQuickUnlockRegistration: (payload: Record<string, unknown>) => core.request<Record<string, unknown>>("/me/vault/quick-unlock/registration/complete", { method: "POST", body: JSON.stringify(payload) }),
    getQuickUnlockAssertionOptions: () => core.request<QuickUnlockAssertionOptionsJson>("/me/vault/quick-unlock/assertion/options", { method: "POST", body: "{}" }),
    getQuickUnlockStatus: () => core.request<{ status: "enrolled" | "not_enrolled"; quick_unlock_id: string | null; profile_version: 1 }>("/me/vault/quick-unlock"),
    completeQuickUnlockAssertion: (payload: Record<string, unknown>) => core.request<{ wrapped_vault_key: string }>("/me/vault/quick-unlock/assertion/complete", { method: "POST", body: JSON.stringify(payload) }),
    revokeQuickUnlock: (quickUnlockId: string) => core.request<void>(`/me/vault/quick-unlock/${encodeURIComponent(quickUnlockId)}`, { method: "DELETE" }),
    createUnlockGrace: () => core.request<UnlockGraceGrant>("/me/vault/unlock-grace", { method: "POST", body: "{}", ...quiet }),
    redeemUnlockGrace: (graceId: string) => core.request<UnlockGraceGrant>(`/me/vault/unlock-grace/${encodeURIComponent(graceId)}/redeem`, { method: "POST", body: "{}", ...quiet }),
    sendUnlockGraceActivity: (graceId: string) => core.request<void>(`/me/vault/unlock-grace/${encodeURIComponent(graceId)}/activity`, { method: "POST", body: "{}", ...quiet }),
    deleteUnlockGrace: () => core.request<void>("/me/vault/unlock-grace", { method: "DELETE", ...quiet }),
  }
}
