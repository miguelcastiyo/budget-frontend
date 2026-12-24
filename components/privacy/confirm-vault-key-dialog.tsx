"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { ApiError } from "@/lib/api/client"
import { useFinancialAuthority } from "./financial-authority-provider"
import { Field } from "./vault-recovery-panel"

const FORM_ID = "confirm-vault-key-form"

function confirmError(error: unknown, method: "passphrase" | "recovery") {
  if (error instanceof Error && error.message === "ENCRYPTED_AUTHORITY_LOCKED") return "Your Vault locked. Unlock it, then try again."
  if (error instanceof ApiError) return "We couldn't check that. Try again."
  if (method === "recovery") return "That recovery key didn't open your Vault. Check it, or use your newest kit."
  // A wrong passphrase, or one too short to be the Vault passphrase.
  return "That passphrase didn't match. Try again, or use your recovery kit."
}

/**
 * Asks for the Vault passphrase, or the recovery key, while the Vault is already open but holds no
 * copyable Vault key (after a Quick Unlock or an unlock grace reopen), for a change that needs one,
 * such as turning Quick Unlock on. A wrong entry leaves the Vault open. `purpose` finishes the
 * sentence "Enter your Vault passphrase to …".
 */
export function ConfirmVaultKeyDialog({ open, onOpenChange, onConfirmed, title, purpose }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirmed: () => void
  title: string
  purpose: string
}) {
  const authority = useFinancialAuthority()
  const [method, setMethod] = useState<"passphrase" | "recovery">("passphrase")
  const [value, setValue] = useState("")
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Every open starts clean, with the passphrase.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) { setMethod("passphrase"); setValue(""); setStatus(null); setBusy(false) }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!value.trim() || busy) return
    setBusy(true); setStatus(null)
    try {
      if (method === "passphrase") await authority.confirmWithPassphrase(value)
      else await authority.confirmWithRecoveryKey(value)
      setValue("")
      onConfirmed()
    } catch (error) {
      setStatus(confirmError(error, method))
    } finally { setBusy(false) }
  }
  const switchMethod = () => { setMethod(method === "passphrase" ? "recovery" : "passphrase"); setValue(""); setStatus(null) }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => { if (!busy) onOpenChange(next) }}
      title={title}
      mobileSize="compact"
      preventInitialFocus
      closeDisabled={busy}
      footer={<Button type="submit" form={FORM_ID} className="h-12 w-full rounded-full text-base font-semibold" disabled={!value.trim() || busy}>{busy ? "Checking…" : "Continue"}</Button>}
    >
      <form id={FORM_ID} className="space-y-4" onSubmit={(event) => void submit(event)}>
        <p className="text-sm text-muted-foreground">
          {method === "passphrase" ? `Enter your Vault passphrase to ${purpose}.` : `Enter the key from your recovery kit to ${purpose}.`}
        </p>
        {method === "passphrase"
          ? <Field key="passphrase" id="confirm-vault-passphrase" label="Vault passphrase" type="password" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="current-password" disabled={busy} />
          : <Field key="recovery" id="confirm-vault-recovery-key" label="Recovery key" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={busy} />}
        {status && <p role="alert" className="text-sm text-destructive">{status}</p>}
        <button type="button" className="block text-sm text-muted-foreground underline underline-offset-4" disabled={busy} onClick={switchMethod}>
          {method === "passphrase" ? "Use your recovery kit instead" : "Use your passphrase instead"}
        </button>
      </form>
    </ResponsiveDialog>
  )
}
