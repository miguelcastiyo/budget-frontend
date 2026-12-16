"use client"

import { useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { RecoveryCodeCeremony } from "./recovery-code-ceremony"
import { useFinancialAuthority } from "./financial-authority-provider"
import { validateNewPassphrase } from "@/lib/privacy/vault-crypto"

export type VaultFlow = "unlock" | "recovery" | "change-passphrase" | "replace-recovery"

export const VAULT_FLOW_TITLES: Record<VaultFlow, string> = {
  unlock: "Unlock your Vault",
  recovery: "Recover your Vault",
  "change-passphrase": "Change passphrase",
  "replace-recovery": "Replace recovery code",
}

/** What the snackbar says once a flow is done. Unlocking needs no message: the screen changes. */
export const VAULT_FLOW_DONE: Record<VaultFlow, string | null> = {
  unlock: null,
  recovery: "Vault restored. Your new passphrase is ready.",
  "change-passphrase": "Passphrase changed",
  "replace-recovery": "Recovery code replaced",
}

const FORM_ID = "vault-flow-form"
const FOOTER_BUTTON = "h-12 w-full rounded-full text-base font-semibold"
const LINK = "block text-sm text-muted-foreground underline underline-offset-4"

function friendlyUnlockError(error: unknown) {
  const code = error instanceof Error ? error.message.split(":")[0] : ""
  if (code === "ENCRYPTED_RECORD_DECRYPT_FAILED") return "We couldn't restore one encrypted record. Your Vault remains locked."
  if (code === "ENCRYPTED_RECORD_REHYDRATION_FAILED") return "We couldn't restore your encrypted records. Your Vault remains locked."
  if (error instanceof Error && (error.message.includes("unsupported_family:") || code === "ENCRYPTED_RECORD_SCHEMA_UNSUPPORTED")) return "This version of Budget cannot read an encrypted record. Update and reload the app; if installed, close and reopen it or open Budget in Safari. Your Vault remains locked."
  if (code === "ENCRYPTED_RECORD_PAYLOAD_INVALID") return "An encrypted record is invalid. Your Vault remains locked."
  return "We couldn't unlock your Vault. Check your passphrase and try again."
}

function Field({ id, label, ...input }: { id: string; label: string } & React.ComponentProps<typeof Input>) {
  return <div className="space-y-1.5"><label htmlFor={id} className="text-sm font-medium">{label}</label><Input id={id} className="h-12 rounded-xl" {...input} /></div>
}

/**
 * The Vault tray: unlock, recover with the recovery code, change the passphrase or replace the recovery
 * code. Like every tray, its main button is pinned at the bottom. `onComplete` gets the flow that finished;
 * `onFlowChange` lets unlock offer "Forgot passphrase?".
 */
export function VaultFlowDialog({ flow, onOpenChange, onComplete, onFlowChange }: {
  flow: VaultFlow | null
  onOpenChange: (open: boolean) => void
  onComplete: (flow: VaultFlow) => void
  onFlowChange?: (flow: VaultFlow) => void
}) {
  const authority = useFinancialAuthority()
  const [passphrase, setPassphrase] = useState("")
  const [currentPassphrase, setCurrentPassphrase] = useState("")
  const [recoverySecret, setRecoverySecret] = useState("")
  const [newPassphrase, setNewPassphrase] = useState("")
  const [confirmPassphrase, setConfirmPassphrase] = useState("")
  const [recoveryStep, setRecoveryStep] = useState<"code" | "passphrase">("code")
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [newRecoveryCode, setNewRecoveryCode] = useState<string | null>(null)
  // Every open, and every switch to another flow, starts clean. Closing keeps the last flow on screen
  // while the tray slides away, instead of flipping to the unlock form.
  const [shown, setShown] = useState<{ flow: VaultFlow | null; open: boolean }>({ flow, open: flow !== null })
  if (flow !== null && (flow !== shown.flow || !shown.open)) {
    setShown({ flow, open: true })
    setPassphrase(""); setCurrentPassphrase(""); setRecoverySecret(""); setNewPassphrase(""); setConfirmPassphrase("")
    setRecoveryStep("code"); setStatus(null); setNewRecoveryCode(null)
  } else if (flow === null && shown.open) {
    setShown({ flow: shown.flow, open: false })
  }

  const current = flow ?? shown.flow ?? "unlock"
  const run = async (action: () => Promise<void>, complete = true) => {
    setBusy(true); setStatus(null)
    try { await action(); if (complete) onComplete(current) }
    catch (error) { setStatus(error instanceof Error && error.message === "VAULT_PASSPHRASE_TOO_WEAK" ? "Choose a longer, unique Vault passphrase that is not a common word or pattern." : current === "unlock" ? friendlyUnlockError(error) : "We couldn't complete that Vault change. Try again.") }
    finally { setBusy(false) }
  }
  const statusLine = status && <p role="alert" className="text-sm text-muted-foreground">{status}</p>
  const submitWith = (validate: boolean, action: () => Promise<void>) => (event: React.FormEvent) => {
    event.preventDefault()
    if (validate) { const passphraseError = validateNewPassphrase(newPassphrase); if (passphraseError) { setStatus(passphraseError); return } }
    void run(action)
  }

  let body: ReactNode
  let footer: ReactNode = null
  if (current === "unlock") {
    body = <form id={FORM_ID} className="space-y-4" onSubmit={submitWith(false, async () => { await authority.unlock(passphrase); setPassphrase("") })}>
      <Field id="vault-passphrase" label="Vault passphrase" type="password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} autoComplete="current-password" />
      {statusLine}
      {onFlowChange && <button type="button" className={LINK} onClick={() => onFlowChange("recovery")}>Forgot passphrase? Use your recovery code</button>}
    </form>
    footer = <Button type="submit" form={FORM_ID} className={FOOTER_BUTTON} disabled={!passphrase || busy}>{busy ? "Unlocking…" : "Unlock Vault"}</Button>
  } else if (current === "recovery" && recoveryStep === "code") {
    body = <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Use your recovery code to restore access, then choose a new Vault passphrase.</p>
      <Field id="vault-recovery-code" label="Recovery code" value={recoverySecret} onChange={(event) => setRecoverySecret(event.target.value)} autoComplete="off" />
      {statusLine}
      <button type="button" className={LINK} onClick={() => setStatus("If you lose both your Vault passphrase and recovery code, encrypted financial data cannot be recovered.")}>I don&apos;t have my recovery code</button>
    </div>
    footer = <Button type="button" className={FOOTER_BUTTON} disabled={!recoverySecret.trim()} onClick={() => { setStatus(null); setRecoveryStep("passphrase") }}>Continue</Button>
  } else if (current === "recovery") {
    body = <form id={FORM_ID} className="space-y-4" onSubmit={submitWith(true, async () => { await authority.unlockWithRecovery(recoverySecret, newPassphrase); setRecoverySecret(""); setNewPassphrase(""); setConfirmPassphrase("") })}>
      <p className="text-sm text-muted-foreground">Create a new passphrase for your Vault.</p>
      <Field id="recovery-new-passphrase" label="New Vault passphrase" type="password" value={newPassphrase} onChange={(event) => setNewPassphrase(event.target.value)} autoComplete="new-password" />
      <Field id="recovery-confirm-passphrase" label="Confirm new Vault passphrase" type="password" value={confirmPassphrase} onChange={(event) => setConfirmPassphrase(event.target.value)} autoComplete="new-password" />
      {statusLine}
      <button type="button" className={LINK} onClick={() => setRecoveryStep("code")}>Back to the recovery code</button>
    </form>
    footer = <Button type="submit" form={FORM_ID} className={FOOTER_BUTTON} disabled={!newPassphrase || newPassphrase !== confirmPassphrase || busy}>{busy ? "Restoring…" : "Restore Vault"}</Button>
  } else if (current === "change-passphrase") {
    body = <form id={FORM_ID} className="space-y-4" onSubmit={submitWith(true, async () => { await authority.unlock(currentPassphrase); await authority.changePassphrase(newPassphrase); setCurrentPassphrase(""); setNewPassphrase(""); setConfirmPassphrase("") })}>
      <p className="text-sm text-muted-foreground">Your encrypted financial data stays the same.</p>
      <Field id="current-vault-passphrase" label="Current Vault passphrase" type="password" value={currentPassphrase} onChange={(event) => setCurrentPassphrase(event.target.value)} autoComplete="current-password" />
      <Field id="new-vault-passphrase" label="New Vault passphrase" type="password" value={newPassphrase} onChange={(event) => setNewPassphrase(event.target.value)} autoComplete="new-password" />
      <Field id="confirm-vault-passphrase" label="Confirm new Vault passphrase" type="password" value={confirmPassphrase} onChange={(event) => setConfirmPassphrase(event.target.value)} autoComplete="new-password" />
      {statusLine}
    </form>
    footer = <Button type="submit" form={FORM_ID} className={FOOTER_BUTTON} disabled={!currentPassphrase || !newPassphrase || newPassphrase !== confirmPassphrase || busy}>{busy ? "Changing…" : "Change passphrase"}</Button>
  } else if (newRecoveryCode) {
    body = <RecoveryCodeCeremony code={newRecoveryCode} onConfirmed={() => { setNewRecoveryCode(null); onComplete(current) }} onCancel={() => setNewRecoveryCode(null)} />
  } else {
    body = <div className="space-y-4"><p className="text-sm text-muted-foreground">Create a replacement recovery code. Your current code stops working once it&apos;s replaced.</p>{statusLine}</div>
    footer = <Button type="button" className={FOOTER_BUTTON} disabled={busy} onClick={() => void run(async () => setNewRecoveryCode(await authority.rotateRecoverySecret()), false)}>{busy ? "Creating…" : "Create new recovery code"}</Button>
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
    </ResponsiveDialog>
  )
}
