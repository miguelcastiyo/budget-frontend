"use client"

import { useEffect, useMemo, useState } from "react"
import { Check, Copy, Download, Printer, WalletCards } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RecentAuthDialog } from "@/components/auth/recent-auth-dialog"
import { ApiError } from "@/lib/api/client"
import { bytesToBase64Url } from "@/lib/privacy/encoding"
import { recoveryKeyFromSecret } from "@/lib/privacy/recovery-key"
import { RECOVERY_KIT_FILENAME, RECOVERY_KIT_TEXT, buildRecoveryKitPdf, recoveryKeyRows } from "@/lib/privacy/recovery-kit"
import { createVault, type CreatedVault } from "@/lib/privacy/vault-crypto"
import { OnboardingHeading, OnboardingProgressHeader, OnboardingScreen, PRIMARY_ACTION, SECONDARY_ACTION } from "./onboarding-shell"

type SaveMethod = "download" | "print" | "copy"

const SAVED: Record<SaveMethod, { title: string; detail: string }> = {
  download: { title: "Kit saved", detail: RECOVERY_KIT_FILENAME },
  print: { title: "Kit sent to print", detail: RECOVERY_KIT_TEXT.title },
  copy: { title: "Key copied", detail: "Paste it somewhere safe, like a password manager" },
}

/**
 * Nobody types this passphrase: it only exists so the Vault has a passphrase
 * wrapper until the person picks Quick Unlock (it then stays unknown) or sets
 * their own on the next screen.
 */
function placeholderPassphrase(): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(24)))
}

/** Phones and tablets save files through the share sheet ("Save to Files", Drive and so on). */
function prefersShareSheet(): boolean {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod|Android/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

function formatKitDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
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
  const [saved, setSaved] = useState<SaveMethod | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [recentAuthOpen, setRecentAuthOpen] = useState(false)
  const date = useMemo(() => formatKitDate(new Date()), [])
  const recoveryKey = created ? recoveryKeyFromSecret(created.recoverySecret) : null
  const rows = recoveryKey ? recoveryKeyRows(recoveryKey) : null

  useEffect(() => {
    let active = true
    createVault(placeholderPassphrase())
      .then((vault) => { if (active) setCreated(vault) })
      .catch(() => { if (active) setError("This browser couldn't create your secure key. Update it or try another browser.") })
    return () => { active = false }
  }, [])

  const save = async (method: SaveMethod) => {
    if (!recoveryKey) return
    setError("")
    if (method === "copy") {
      try { await navigator.clipboard.writeText(recoveryKey) } catch { setError("Couldn't copy here. Download or print the kit instead."); return }
    } else if (method === "print") {
      window.print()
    } else {
      const file = new File([buildRecoveryKitPdf({ recoveryKey, email, date }) as Uint8Array<ArrayBuffer>], RECOVERY_KIT_FILENAME, { type: "application/pdf" })
      let shared = false
      if (prefersShareSheet() && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: RECOVERY_KIT_TEXT.title }); shared = true }
        catch (cause) { if (cause instanceof DOMException && cause.name === "AbortError") return }
      }
      if (!shared) {
        const url = URL.createObjectURL(file)
        const link = document.createElement("a")
        link.href = url
        link.download = RECOVERY_KIT_FILENAME
        document.body.append(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    }
    setSaved(method)
  }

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
      : <>
          <Button type="button" className={PRIMARY_ACTION} disabled={!created} onClick={() => void save("download")}><Download className="size-[18px]" aria-hidden="true" />Download kit</Button>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className={SECONDARY_ACTION} disabled={!created} onClick={() => void save("print")}><Printer className="size-4" aria-hidden="true" />Print</Button>
            <Button type="button" variant="outline" className={SECONDARY_ACTION} disabled={!created} onClick={() => void save("copy")}><Copy className="size-4" aria-hidden="true" />Copy key</Button>
          </div>
        </>}>
      <OnboardingProgressHeader step={1} onBack={busy ? undefined : onBack} />
      <OnboardingHeading title="Save your recovery kit">You’ll only need it to open your budget on a new device. Keep it somewhere safe.</OnboardingHeading>
      <section aria-label="Recovery kit" className="overflow-hidden rounded-2xl bg-card shadow-sm">
        <div className="h-1.5 bg-primary" />
        <div className="flex flex-col gap-3.5 px-[18px] pt-4 pb-[18px]">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-[9px] bg-primary text-primary-foreground"><WalletCards className="size-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">{RECOVERY_KIT_TEXT.title}</span>
              <span className="mt-px block truncate text-xs text-muted-foreground">{email} · {date}</span>
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-muted-foreground">{RECOVERY_KIT_TEXT.keyLabel}</span>
            {rows
              ? <p aria-label="Recovery key" data-recovery-key={recoveryKey} className="grid select-all grid-cols-4 gap-1.5 text-center font-mono text-base font-semibold tracking-wider tabular-nums">
                  {rows.flat().map((group, index) => <span key={index} className="rounded-lg bg-background py-[7px]">{group}<span className="sr-only">{index < rows.flat().length - 1 ? "-" : ""}</span></span>)}
                </p>
              : <div role="status" aria-label="Making your recovery key" className="grid grid-cols-4 gap-1.5">{Array.from({ length: 13 }, (_, index) => <span key={index} className="h-[38px] animate-pulse rounded-lg bg-background" />)}</div>}
          </div>
          <p className="text-xs leading-4 text-muted-foreground">Keep this private. You can make a new kit anytime in Privacy &amp; Vault.</p>
        </div>
      </section>
      {saved && (
        <div role="status" className="flex items-center gap-3 rounded-[14px] bg-primary/15 py-2.5 pr-1.5 pl-3.5">
          <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-[15px]" strokeWidth={3} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{SAVED[saved].title}</span>
            <span className="mt-px block truncate text-xs text-muted-foreground">{SAVED[saved].detail}</span>
          </span>
          <button type="button" className="h-11 shrink-0 px-2.5 text-sm font-semibold" disabled={busy} onClick={() => void save(saved)}>Save again</button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </OnboardingScreen>
    {recoveryKey && rows && <PrintableKit email={email} date={date} rows={rows} />}
    <RecentAuthDialog open={recentAuthOpen} onOpenChange={setRecentAuthOpen} onSuccess={retryAfterRecentAuth} onFallback={onSignInAgain} title="Confirm your sign-in" description="Finishing setup needs a recent sign-in." />
  </>
}

/** Only shows when printing: the kit on a plain page. */
function PrintableKit({ email, date, rows }: { email: string; date: string; rows: string[][] }) {
  return (
    <div aria-hidden="true" className="hidden bg-white p-12 text-black print:block">
      <h1 className="text-3xl font-bold">{RECOVERY_KIT_TEXT.title}</h1>
      <p className="mt-2 text-sm text-neutral-600">{email} · {date}</p>
      <p className="mt-10 text-sm font-semibold">{RECOVERY_KIT_TEXT.keyLabel}</p>
      <div className="mt-3 space-y-3 font-mono text-2xl font-bold tracking-widest">{rows.map((row, index) => <p key={index}>{row.join("  ")}</p>)}</div>
      <div className="mt-10 max-w-xl space-y-3 text-sm">
        <p>{RECOVERY_KIT_TEXT.use}</p>
        <p>{RECOVERY_KIT_TEXT.how}</p>
        <p>{RECOVERY_KIT_TEXT.keep}</p>
      </div>
    </div>
  )
}
