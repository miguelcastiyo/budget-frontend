"use client"

import { useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { Check, Copy, Download, Printer, WalletCards } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RECOVERY_KIT_FILENAME, RECOVERY_KIT_TEXT, buildRecoveryKitPdf, recoveryKeyRows } from "@/lib/privacy/recovery-kit"
import { cn } from "@/lib/utils"

/**
 * The recovery kit as the setup flow and Privacy & Vault show it: the kit card,
 * the three ways to save it (download, print, copy), the "Kit saved" line, and
 * the plain page that prints.
 */

export type KitSaveMethod = "download" | "print" | "copy"

const SAVED: Record<KitSaveMethod, { title: string; detail: string }> = {
  download: { title: "Kit saved", detail: RECOVERY_KIT_FILENAME },
  print: { title: "Kit sent to print", detail: RECOVERY_KIT_TEXT.title },
  copy: { title: "Key copied", detail: "Paste it somewhere safe, like a password manager" },
}

/** Phones and tablets save files through the share sheet, which offers Files, Drive and so on. */
function prefersShareSheet(): boolean {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod|Android/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

function formatKitDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

/** Saving the kit: which way this key was saved last (null until then), and any error to show. A new key starts unsaved. */
export function useRecoveryKit(recoveryKey: string | null, email: string) {
  const date = useMemo(() => formatKitDate(new Date()), [])
  const [savedFor, setSavedFor] = useState<{ key: string; method: KitSaveMethod } | null>(null)
  const [errorFor, setErrorFor] = useState<{ key: string; message: string } | null>(null)
  const saved = recoveryKey && savedFor?.key === recoveryKey ? savedFor.method : null
  const error = recoveryKey && errorFor?.key === recoveryKey ? errorFor.message : ""
  const setError = (message: string) => setErrorFor(recoveryKey && message ? { key: recoveryKey, message } : null)
  const setSaved = (method: KitSaveMethod) => { if (recoveryKey) setSavedFor({ key: recoveryKey, method }) }

  const save = async (method: KitSaveMethod) => {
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

  return { date, saved, error, save }
}

/** The kit card. With no key yet, the key area pulses while it's made. */
export function RecoveryKitCard({ recoveryKey, email, date, className }: { recoveryKey: string | null; email: string; date: string; className?: string }) {
  const groups = recoveryKey ? recoveryKeyRows(recoveryKey).flat() : null
  return (
    <section aria-label="Recovery kit" className={cn("overflow-hidden rounded-2xl bg-card shadow-sm", className)}>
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
          {groups
            ? <p aria-label="Recovery key" data-recovery-key={recoveryKey} className="grid select-all grid-cols-4 gap-1.5 text-center font-mono text-base font-semibold tracking-wider tabular-nums">
                {groups.map((group, index) => <span key={index} className="rounded-lg bg-background py-[7px]">{group}<span className="sr-only">{index < groups.length - 1 ? "-" : ""}</span></span>)}
              </p>
            : <div role="status" aria-label="Making your recovery key" className="grid grid-cols-4 gap-1.5">{Array.from({ length: 13 }, (_, index) => <span key={index} className="h-[38px] animate-pulse rounded-lg bg-background" />)}</div>}
        </div>
        <p className="text-xs leading-4 text-muted-foreground">Keep this private. You can make a new kit anytime in Privacy &amp; Vault.</p>
      </div>
    </section>
  )
}

/** Download kit, then Print and Copy key side by side. */
export function RecoveryKitSaveButtons({ disabled, onSave, primaryClassName, secondaryClassName }: { disabled: boolean; onSave: (method: KitSaveMethod) => void; primaryClassName: string; secondaryClassName: string }) {
  return <>
    <Button type="button" className={primaryClassName} disabled={disabled} onClick={() => onSave("download")}><Download className="size-[18px]" aria-hidden="true" />Download kit</Button>
    <div className="grid grid-cols-2 gap-2">
      <Button type="button" variant="outline" className={secondaryClassName} disabled={disabled} onClick={() => onSave("print")}><Printer className="size-4" aria-hidden="true" />Print</Button>
      <Button type="button" variant="outline" className={secondaryClassName} disabled={disabled} onClick={() => onSave("copy")}><Copy className="size-4" aria-hidden="true" />Copy key</Button>
    </div>
  </>
}

/** "Kit saved" (or printed, or copied), with Save again, which repeats the same way. */
export function RecoveryKitSaved({ method, disabled, onSaveAgain }: { method: KitSaveMethod; disabled?: boolean; onSaveAgain: () => void }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-[14px] bg-primary/15 py-2.5 pr-1.5 pl-3.5">
      <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-[15px]" strokeWidth={3} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{SAVED[method].title}</span>
        <span className="mt-px block truncate text-xs text-muted-foreground">{SAVED[method].detail}</span>
      </span>
      <button type="button" className="h-11 shrink-0 px-2.5 text-sm font-semibold" disabled={disabled} onClick={onSaveAgain}>Save again</button>
    </div>
  )
}

/**
 * The kit on a plain page, for Print. Rendered at the end of <body>; while it's there, a print
 * rule in globals.css hides everything else, so it prints alone from a page or from a tray.
 */
export function PrintableRecoveryKit({ recoveryKey, email, date }: { recoveryKey: string | null; email: string; date: string }) {
  if (!recoveryKey || typeof document === "undefined") return null
  return createPortal(
    <div aria-hidden="true" className="recovery-kit-print hidden bg-white p-12 text-black print:block">
      <h1 className="text-3xl font-bold">{RECOVERY_KIT_TEXT.title}</h1>
      <p className="mt-2 text-sm text-neutral-600">{email} · {date}</p>
      <p className="mt-10 text-sm font-semibold">{RECOVERY_KIT_TEXT.keyLabel}</p>
      <div className="mt-3 space-y-3 font-mono text-2xl font-bold tracking-widest">{recoveryKeyRows(recoveryKey).map((row, index) => <p key={index}>{row.join("  ")}</p>)}</div>
      <div className="mt-10 max-w-xl space-y-3 text-sm">
        <p>{RECOVERY_KIT_TEXT.use}</p>
        <p>{RECOVERY_KIT_TEXT.how}</p>
        <p>{RECOVERY_KIT_TEXT.keep}</p>
      </div>
    </div>,
    document.body,
  )
}
