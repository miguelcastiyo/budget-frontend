"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { RecentAuthDialog } from "@/components/auth/recent-auth-dialog"
import { PrintableRecoveryKit, RecoveryKitCard, RecoveryKitSaveButtons, RecoveryKitSaved, useRecoveryKit } from "@/components/privacy/recovery-kit-panel"
import { ApiError } from "@/lib/api/client"
import { bytesToBase64Url } from "@/lib/privacy/encoding"
import { recoveryKeyFromSecret } from "@/lib/privacy/recovery-key"
import { createVault, type CreatedVault } from "@/lib/privacy/vault-crypto"
import { OnboardingHeading, OnboardingProgressHeader, OnboardingScreen, PRIMARY_ACTION, SECONDARY_ACTION } from "./onboarding-shell"

/**
 * Nobody types this passphrase: it only exists so the Vault has a passphrase
 * wrapper until the person picks Quick Unlock (it then stays unknown) or sets
 * their own on the next screen.
 */
function placeholderPassphrase(): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(24)))
}

function errorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.error.code : ""
  if (code === "RECENT_AUTH_REQUIRED") return "Please confirm your sign-in to finish."
  return "We couldn't finish setting up. Nothing was saved yet, so you can try again."
}

/**
 * Screen 3: make a Vault on this device and show its recovery key as a kit to
 * save. Nothing reaches the server until Continue, so a kit from a visit that
 * didn't finish was never valid.
 */
export function RecoveryKitStep({ email, onBack, onStore, onSignInAgain }: { email: string; onBack: () => void; onStore: (created: CreatedVault) => Promise<void>; onSignInAgain: () => void }) {
  const [created, setCreated] = useState<CreatedVault | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [recentAuthOpen, setRecentAuthOpen] = useState(false)
  const recoveryKey = created ? recoveryKeyFromSecret(created.recoverySecret) : null
  const kit = useRecoveryKit(recoveryKey, email)
  const saved = kit.saved

  useEffect(() => {
    let active = true
    createVault(placeholderPassphrase())
      .then((vault) => { if (active) setCreated(vault) })
      .catch(() => { if (active) setError("This browser couldn't create your secure key. Update it or try another browser.") })
    return () => { active = false }
  }, [])

  const store = async () => {
    if (!created || busy) return
    setBusy(true); setError("")
    try { await onStore(created) }
    catch (cause) {
      if (cause instanceof ApiError && cause.error.code === "RECENT_AUTH_REQUIRED") setRecentAuthOpen(true)
      setError(errorMessage(cause))
    } finally { setBusy(false) }
  }

  const retryAfterRecentAuth = async () => {
    if (!created) return
    await onStore(created)
  }

  return <>
    <OnboardingScreen testId="onboarding-kit" actions={saved
      ? <Button type="button" className={PRIMARY_ACTION} disabled={busy} onClick={() => void store()}>{busy ? "Finishing…" : "Continue"}</Button>
      : <RecoveryKitSaveButtons disabled={!created} onSave={(method) => void kit.save(method)} primaryClassName={PRIMARY_ACTION} secondaryClassName={SECONDARY_ACTION} />}>
      <OnboardingProgressHeader step={1} onBack={busy ? undefined : onBack} />
      <OnboardingHeading title="Save your recovery kit">You’ll only need it to open your budget on a new device. Keep it somewhere safe.</OnboardingHeading>
      <RecoveryKitCard recoveryKey={recoveryKey} email={email} date={kit.date} />
      {saved && <RecoveryKitSaved method={saved} disabled={busy} onSaveAgain={() => void kit.save(saved)} />}
      {(error || kit.error) && <p role="alert" className="text-sm text-destructive">{error || kit.error}</p>}
    </OnboardingScreen>
    <PrintableRecoveryKit recoveryKey={recoveryKey} email={email} date={kit.date} />
    <RecentAuthDialog open={recentAuthOpen} onOpenChange={setRecentAuthOpen} onSuccess={retryAfterRecentAuth} onFallback={onSignInAgain} title="Confirm your sign-in" description="Finishing setup needs a recent sign-in." />
  </>
}
