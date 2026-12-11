"use client"

import { useRef, useState } from "react"
import { LockKeyhole } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { VaultRecoveryPanel } from "./vault-recovery-panel"
import { useFinancialAuthority } from "./financial-authority-provider"
import { QUICK_UNLOCK_MISSING_HINT, isQuickUnlockCancellation, quickUnlockErrorMessage } from "@/lib/privacy/quick-unlock-ui"

export function VaultLockedView() {
  const authority = useFinancialAuthority()
  const [passphraseOpen, setPassphraseOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [quickHint, setQuickHint] = useState(false)
  const quickButtonRef = useRef<HTMLButtonElement>(null)
  const quickAvailable = authority.quickUnlockCapability === "supported" && authority.quickUnlockStatus === "enrolled"

  async function quickUnlock() {
    if (busy) return
    setBusy(true); setMessage(""); setQuickHint(false)
    try { await authority.unlockWithQuickUnlock() }
    catch (error) {
      // Browsers report "no passkey for this site on this device" the same way as a cancel, so a
      // cancel gets a gentle pointer to re-enabling Quick Unlock instead of an error.
      if (isQuickUnlockCancellation(error)) setQuickHint(true)
      else setMessage(quickUnlockErrorMessage(error))
      requestAnimationFrame(() => quickButtonRef.current?.focus())
    }
    finally { setBusy(false) }
  }

  return <div className="min-h-screen bg-background pb-mobile-nav">
    <main className="mx-auto flex min-h-[calc(100svh-5rem)] max-w-lg items-center px-5 py-8">
      <Card className="w-full space-y-5 p-6 text-center shadow-sm" data-testid="encrypted-vault-locked-boundary">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground"><LockKeyhole className="size-6" aria-hidden="true" /></div>
        <div><h1 className="text-lg font-semibold">{authority.isVaultSetupRequired ? "Vault setup required" : "Your Vault is locked"}</h1><p className="mt-2 text-sm text-muted-foreground">{authority.isVaultSetupRequired ? "Create your Vault to protect and use your financial data." : "Unlock to view and update your financial data."}</p></div>
        {message && <p role="status" className="text-sm text-destructive">{message}</p>}
        {quickHint && <p role="status" className="text-sm text-muted-foreground">{QUICK_UNLOCK_MISSING_HINT}</p>}
        {!authority.isVaultSetupRequired && quickAvailable && <Button ref={quickButtonRef} type="button" className="min-h-11 w-full" disabled={busy} onClick={() => void quickUnlock()}>{busy ? "Unlocking…" : "Quick Unlock"}</Button>}
        {authority.isVaultSetupRequired ? <Button asChild className="min-h-11 w-full"><Link href="/settings/vault">Set up your Vault</Link></Button> : <button type="button" className="min-h-11 px-3 text-sm font-medium text-muted-foreground underline underline-offset-4" onClick={() => setPassphraseOpen(true)}>Use Vault passphrase</button>}
      </Card>
    </main>
    <ResponsiveDialog open={passphraseOpen} onOpenChange={setPassphraseOpen} title="Unlock your Vault" description="Use your Vault passphrase to continue." mobileSize="compact" preventInitialFocus bodyClassName="px-4 py-5 sm:px-6"><VaultRecoveryPanel flow="unlock" onComplete={() => setPassphraseOpen(false)} /></ResponsiveDialog>
  </div>
}
