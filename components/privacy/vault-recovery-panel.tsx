"use client"

import { useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { useAuth } from "@/components/auth/auth-provider"
import { PrintableRecoveryKit, RecoveryKitCard, RecoveryKitSaveButtons, RecoveryKitSaved, useRecoveryKit } from "./recovery-kit-panel"
import { useFinancialAuthority } from "./financial-authority-provider"
import { useQuickUnlockName } from "./use-quick-unlock-name"
import { isQuickUnlockCancellation, quickUnlockErrorMessage } from "@/lib/privacy/quick-unlock-ui"
import { recoveryKeyFromSecret } from "@/lib/privacy/recovery-key"
import { generateRecoverySecret, validateNewPassphrase } from "@/lib/privacy/vault-crypto"

export type VaultFlow = "unlock" | "recovery" | "change-passphrase" | "new-kit"

export const VAULT_FLOW_TITLES: Record<VaultFlow, string> = {
  unlock: "Unlock your Vault",
  recovery: "Recover your Vault",
  "change-passphrase": "Change passphrase",
  "new-kit": "Make a new kit",
}

/** What the snackbar says once a flow is done. Unlocking needs no message: the screen changes. */
export const VAULT_FLOW_DONE: Record<VaultFlow, string | null> = {
  unlock: null,
  recovery: "Vault restored. Your new passphrase is ready.",
  "change-passphrase": "Passphrase changed",
  "new-kit": "New recovery kit saved",
}

const FORM_ID = "vault-flow-form"
const FOOTER_BUTTON = "h-12 w-full rounded-full text-base font-semibold"
const LINK = "block text-sm text-muted-foreground underline underline-offset-4"

/** The stored passphrase settings are outside what this version accepts: retyping the passphrase can't help. */
const VAULT_KDF_UNSUPPORTED = "This version of Budget can't read the passphrase settings of your Vault. Update and reload the app, or use your recovery key."

function friendlyUnlockError(error: unknown) {
  const code = error instanceof Error ? error.message.split(":")[0] : ""
  if (code === "ENCRYPTED_RECORD_DECRYPT_FAILED") return "We couldn't restore one encrypted record. Your Vault remains locked."
  if (code === "ENCRYPTED_RECORD_REHYDRATION_FAILED") return "We couldn't restore your encrypted records. Your Vault remains locked."
  if (error instanceof Error && (error.message.includes("unsupported_family:") || code === "ENCRYPTED_RECORD_SCHEMA_UNSUPPORTED")) return "This version of Budget cannot read an encrypted record. Update and reload the app; if installed, close and reopen it or open Budget in Safari. Your Vault remains locked."
  if (code === "ENCRYPTED_RECORD_PAYLOAD_INVALID") return "An encrypted record is invalid. Your Vault remains locked."
  if (code === "VAULT_KDF_UNSUPPORTED") return VAULT_KDF_UNSUPPORTED
  return "We couldn't unlock your Vault. Check your passphrase and try again."
}

const PASSPHRASE_MISMATCH = "That passphrase didn't match. Check it and try again."
/** A wrong current passphrase, or one too short to be the Vault passphrase. */
function isPassphraseMismatch(error: unknown) {
  return error instanceof Error && (error.message === "VAULT_UNLOCK_FAILED" || error.message.startsWith("Passphrase must be at least"))
}

export function Field({ id, label, ...input }: { id: string; label: string } & React.ComponentProps<typeof Input>) {
  return <div className="space-y-1.5"><label htmlFor={id} className="text-sm font-medium">{label}</label><Input id={id} className="h-12 rounded-xl" {...input} /></div>
}

/**
 * The Vault tray: unlock, recover with the recovery key, change the passphrase or make a new recovery
 * kit. Like every tray, its main button is pinned at the bottom. `onComplete` gets the flow that finished;
 * `onFlowChange` lets unlock offer "Forgot passphrase?".
 */
export function VaultFlowDialog({ flow, onOpenChange, onComplete, onFlowChange }: {
  flow: VaultFlow | null
  onOpenChange: (open: boolean) => void
  onComplete: (flow: VaultFlow) => void
  onFlowChange?: (flow: VaultFlow) => void
}) {
  const authority = useFinancialAuthority()
  const { profile } = useAuth()
  const email = profile?.email ?? ""
  const quickName = useQuickUnlockName()
  const quickAvailable = authority.quickUnlockCapability === "supported" && authority.quickUnlockStatus === "enrolled"
  const [passphrase, setPassphrase] = useState("")
  const [currentPassphrase, setCurrentPassphrase] = useState("")
  const [recoverySecret, setRecoverySecret] = useState("")
  const [newPassphrase, setNewPassphrase] = useState("")
  const [confirmPassphrase, setConfirmPassphrase] = useState("")
  const [recoveryStep, setRecoveryStep] = useState<"code" | "passphrase">("code")
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Change passphrase: confirm with the current passphrase, or with Quick Unlock where it's on.
  const [confirmWithPassphrase, setConfirmWithPassphrase] = useState(false)
  // New kit: the key is made here and reaches the server only on "Use this kit".
  const [kitSecret, setKitSecret] = useState<string | null>(null)
  const [kitNeedsPassphrase, setKitNeedsPassphrase] = useState(false)
  // Every open, and every switch to another flow, starts clean. Closing keeps the last flow on screen
  // while the tray slides away, instead of flipping to the unlock form.
  const [shown, setShown] = useState<{ flow: VaultFlow | null; open: boolean }>({ flow, open: flow !== null })
  if (flow !== null && (flow !== shown.flow || !shown.open)) {
    setShown({ flow, open: true })
    setPassphrase(""); setCurrentPassphrase(""); setRecoverySecret(""); setNewPassphrase(""); setConfirmPassphrase("")
    setRecoveryStep("code"); setStatus(null); setConfirmWithPassphrase(false); setKitNeedsPassphrase(false)
    setKitSecret(flow === "new-kit" ? generateRecoverySecret() : null)
  } else if (flow === null && shown.open) {
    setShown({ flow: shown.flow, open: false })
  }

  const current = flow ?? shown.flow ?? "unlock"
  const kitKey = current === "new-kit" && kitSecret ? recoveryKeyFromSecret(kitSecret) : null
  const kit = useRecoveryKit(kitKey, email)

  /**
   * Checks the current passphrase before a change. An open Vault only gets its copyable key back, so a
   * wrong passphrase leaves it open (`unlock` would lock it); a locked Vault is unlocked by it.
   */
  const confirmCurrentPassphrase = (value: string) => authority.isUnlocked ? authority.confirmWithPassphrase(value) : authority.unlock(value)

  const changeError = (error: unknown) => {
    if (error instanceof Error && error.message === "VAULT_PASSPHRASE_TOO_WEAK") return "Choose a longer, unique Vault passphrase that is not a common word or pattern."
    if (current === "unlock") return friendlyUnlockError(error)
    if (isPassphraseMismatch(error)) return PASSPHRASE_MISMATCH
    if (error instanceof Error && error.message === "VAULT_KDF_UNSUPPORTED") return VAULT_KDF_UNSUPPORTED
    if (error instanceof Error && error.message === "VAULT_RECOVERY_FAILED") return "That recovery key didn't open your Vault. Check it, or use your newest kit."
    if (isQuickUnlockCancellation(error)) return `${quickName.title} didn't finish. Try again.`
    if (current === "new-kit") return "We couldn't save the new kit. Your current kit still works."
    if (error instanceof Error && error.message === "VAULT_PASSPHRASE_UNLOCK_REQUIRED") return quickUnlockErrorMessage(error)
    return "We couldn't complete that Vault change. Try again."
  }
  const run = async (action: () => Promise<void>, complete = true) => {
    setBusy(true); setStatus(null)
    try { await action(); if (complete) onComplete(current) }
    catch (error) { setStatus(changeError(error)) }
    finally { setBusy(false) }
  }
  const statusLine = status && <p role="alert" className="text-sm text-muted-foreground">{status}</p>
  const submitWith = (validate: boolean, action: () => Promise<void>) => (event: React.FormEvent) => {
    event.preventDefault()
    if (validate) { const passphraseError = validateNewPassphrase(newPassphrase); if (passphraseError) { setStatus(passphraseError); return } }
    void run(action)
  }
  const commitKit = (unlockFirst: boolean) => {
    if (!kitSecret) return
    setBusy(true); setStatus(null)
    void (async () => {
      try {
        if (unlockFirst) await confirmCurrentPassphrase(passphrase)
        await authority.replaceRecoverySecret(kitSecret)
        setPassphrase("")
        onComplete(current)
      } catch (error) {
        // A locked Vault, or Quick Unlock without a way to confirm it again: the Vault passphrase confirms the change.
        if (!unlockFirst && error instanceof Error && ["VAULT_PASSPHRASE_UNLOCK_REQUIRED", "ENCRYPTED_AUTHORITY_LOCKED"].includes(error.message)) setKitNeedsPassphrase(true)
        else setStatus(isPassphraseMismatch(error) ? PASSPHRASE_MISMATCH : unlockFirst && !(error instanceof Error && error.message.startsWith("ENCRYPTED_AUTHORITY")) ? friendlyUnlockError(error) : changeError(error))
      } finally { setBusy(false) }
    })()
  }

  let body: ReactNode
  let footer: ReactNode = null
  if (current === "unlock") {
    body = <form id={FORM_ID} className="space-y-4" onSubmit={submitWith(false, async () => { await authority.unlock(passphrase); setPassphrase("") })}>
      <Field id="vault-passphrase" label="Vault passphrase" type="password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} autoComplete="current-password" />
      {statusLine}
      {onFlowChange && <button type="button" className={LINK} onClick={() => onFlowChange("recovery")}>Forgot passphrase? Use your recovery kit</button>}
    </form>
    footer = <Button type="submit" form={FORM_ID} className={FOOTER_BUTTON} disabled={!passphrase || busy}>{busy ? "Unlocking…" : "Unlock Vault"}</Button>
  } else if (current === "recovery" && recoveryStep === "code") {
    body = <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Enter the key from your recovery kit, then choose a new Vault passphrase.</p>
      <Field id="vault-recovery-code" label="Recovery key" value={recoverySecret} onChange={(event) => setRecoverySecret(event.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      {statusLine}
      <button type="button" className={LINK} onClick={() => setStatus("Without your Vault passphrase or recovery kit, your encrypted financial data can't be recovered.")}>I don&apos;t have my recovery kit</button>
    </div>
    // Distinct keys: Continue must not turn into the submit button while its own click is still running.
    footer = <Button key="recovery-continue" type="button" className={FOOTER_BUTTON} disabled={!recoverySecret.trim()} onClick={() => { setStatus(null); setRecoveryStep("passphrase") }}>Continue</Button>
  } else if (current === "recovery") {
    body = <form id={FORM_ID} className="space-y-4" onSubmit={submitWith(true, async () => { await authority.unlockWithRecovery(recoverySecret, newPassphrase); setRecoverySecret(""); setNewPassphrase(""); setConfirmPassphrase("") })}>
      <p className="text-sm text-muted-foreground">Create a new passphrase for your Vault.</p>
      <Field id="recovery-new-passphrase" label="New Vault passphrase" type="password" value={newPassphrase} onChange={(event) => setNewPassphrase(event.target.value)} autoComplete="new-password" />
      <Field id="recovery-confirm-passphrase" label="Confirm new Vault passphrase" type="password" value={confirmPassphrase} onChange={(event) => setConfirmPassphrase(event.target.value)} autoComplete="new-password" />
      {statusLine}
      <button type="button" className={LINK} onClick={() => setRecoveryStep("code")}>Back to the recovery key</button>
    </form>
    footer = <Button key="recovery-restore" type="submit" form={FORM_ID} className={FOOTER_BUTTON} disabled={!newPassphrase || newPassphrase !== confirmPassphrase || busy}>{busy ? "Restoring…" : "Restore Vault"}</Button>
  } else if (current === "change-passphrase") {
    const withQuickUnlock = quickAvailable && !confirmWithPassphrase
    body = <form id={FORM_ID} className="space-y-4" onSubmit={submitWith(true, async () => {
      if (withQuickUnlock) await authority.changePassphrase(newPassphrase, { confirmWithQuickUnlock: true })
      else { await confirmCurrentPassphrase(currentPassphrase); await authority.changePassphrase(newPassphrase) }
      setCurrentPassphrase(""); setNewPassphrase(""); setConfirmPassphrase("")
    })}>
      <p className="text-sm text-muted-foreground">{withQuickUnlock ? `You'll confirm with ${quickName.inline}. Your encrypted financial data stays the same.` : "Your encrypted financial data stays the same."}</p>
      {!withQuickUnlock && <Field id="current-vault-passphrase" label="Current Vault passphrase" type="password" value={currentPassphrase} onChange={(event) => setCurrentPassphrase(event.target.value)} autoComplete="current-password" />}
      <Field id="new-vault-passphrase" label="New Vault passphrase" type="password" value={newPassphrase} onChange={(event) => setNewPassphrase(event.target.value)} autoComplete="new-password" />
      <Field id="confirm-vault-passphrase" label="Confirm new Vault passphrase" type="password" value={confirmPassphrase} onChange={(event) => setConfirmPassphrase(event.target.value)} autoComplete="new-password" />
      {statusLine}
      {quickAvailable && <button type="button" className={LINK} onClick={() => { setStatus(null); setConfirmWithPassphrase(!confirmWithPassphrase) }}>{withQuickUnlock ? "Use your current passphrase instead" : `Use ${quickName.inline} instead`}</button>}
    </form>
    footer = <Button type="submit" form={FORM_ID} className={FOOTER_BUTTON} disabled={(!withQuickUnlock && !currentPassphrase) || !newPassphrase || newPassphrase !== confirmPassphrase || busy}>{busy ? "Changing…" : "Change passphrase"}</Button>
  } else if (kitNeedsPassphrase) {
    body = <form id={FORM_ID} className="space-y-4" onSubmit={(event) => { event.preventDefault(); commitKit(true) }}>
      <p className="text-sm text-muted-foreground">Enter your Vault passphrase to switch to the new kit.</p>
      <Field id="vault-passphrase" label="Vault passphrase" type="password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} autoComplete="current-password" />
      {statusLine}
    </form>
    footer = <Button key="kit-passphrase" type="submit" form={FORM_ID} className={FOOTER_BUTTON} disabled={!passphrase || busy}>{busy ? "Saving…" : "Use this kit"}</Button>
  } else {
    body = <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Save it, then use it. Your current kit stops working once you do.</p>
      <RecoveryKitCard recoveryKey={kitKey} email={email} date={kit.date} className="border border-border/70" />
      {kit.saved && <RecoveryKitSaved method={kit.saved} disabled={busy} onSaveAgain={() => void kit.save(kit.saved!)} />}
      {kit.error && <p role="alert" className="text-sm text-destructive">{kit.error}</p>}
      {statusLine}
    </div>
    footer = kit.saved
      ? <Button key="kit-use" type="button" className={FOOTER_BUTTON} disabled={busy} onClick={() => commitKit(false)}>{busy ? "Saving…" : "Use this kit"}</Button>
      : <div className="space-y-2"><RecoveryKitSaveButtons disabled={!kitKey} onSave={(method) => void kit.save(method)} primaryClassName={FOOTER_BUTTON} secondaryClassName="h-11 w-full rounded-full text-sm font-semibold" /></div>
  }

  return (
    <ResponsiveDialog
      open={flow !== null}
      onOpenChange={onOpenChange}
      title={VAULT_FLOW_TITLES[current]}
      description={current === "unlock" ? "Use your Vault passphrase to continue." : undefined}
      mobileSize="compact"
      preventInitialFocus
      footer={footer}
    >
      {body}
      {current === "new-kit" && flow !== null && <PrintableRecoveryKit recoveryKey={kitKey} email={email} date={kit.date} />}
    </ResponsiveDialog>
  )
}
