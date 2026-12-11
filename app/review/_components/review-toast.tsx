"use client"

import { Check, Trash2 } from "lucide-react"
import type { ReviewToast as Toast } from "../_hooks/use-review-queue"
import { money } from "./review-format"

interface Props {
  toast: Toast
  busy: boolean
  undoDisabled: boolean
  onUndo: () => void
}

/**
 * "Filed Coffee · $6.50 · Undo", under the actions so it never covers them. It stays until the
 * next filing or delete replaces it.
 */
export function ReviewToast({ toast, busy, undoDisabled, onUndo }: Props) {
  const amount = toast.amountCents === null ? "" : ` · ${money(toast.amountCents)}`
  return (
    <div className="flex justify-center pt-1">
      <div role="status" className="flex h-[52px] w-full max-w-md items-center gap-2.5 rounded-2xl bg-foreground pl-4 pr-1.5 text-background shadow-[0_10px_24px_rgb(31_35_39/0.25)] motion-safe:animate-[review-enter_180ms_ease-out]">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          {toast.kind === "filed" ? <Check className="size-3.5" strokeWidth={2.8} aria-hidden="true" /> : <Trash2 className="size-3.5" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm tabular-nums">
          <span className="font-semibold">{toast.kind === "filed" ? "Filed" : "Deleted"}</span> {toast.description}{amount}
        </span>
        <button type="button" onClick={onUndo} disabled={busy || undoDisabled} className="h-11 shrink-0 rounded-xl px-3.5 text-sm font-semibold text-[#C9D8BE] disabled:opacity-50 dark:text-primary">Undo</button>
      </div>
    </div>
  )
}
