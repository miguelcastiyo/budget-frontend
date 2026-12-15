"use client"

import { Check, Inbox } from "lucide-react"
import { Amount } from "@/components/privacy/amount"
import { cn } from "@/lib/utils"

export interface AddedMessage {
  /** Changes with every message, so a new one restarts the timer. */
  key: number
  kind: "added" | "review" | "removed" | "undo-failed"
  /** "Blue Bottle · $12.50": amounts go through Amount, so Hide amounts hides them. */
  text: string
  canUndo: boolean
}

/**
 * After saving from the shared sheet: "Added Blue Bottle · $12.50" with Undo, above the nav on a
 * phone. It is a status message, so screen readers read it without moving focus.
 */
export function TransactionAddedSnackbar({ message, onUndo, undoing }: { message: AddedMessage | null; onUndo: () => void; undoing: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 z-40 flex justify-center bottom-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom,0px)+0.75rem)] lg:bottom-6"
    >
      {message && (
        <div
          key={message.key}
          data-testid="transaction-snackbar"
          className={cn(
            "pointer-events-auto flex min-h-[3.25rem] w-full max-w-md items-center gap-2.5 rounded-2xl bg-foreground py-1.5 pl-4 pr-1.5 text-background shadow-lg",
            "animate-in fade-in slide-in-from-bottom-2 duration-200"
          )}
        >
          {message.kind === "review" ? <Inbox className="size-[18px] shrink-0 opacity-80" aria-hidden="true" /> : <Check className="size-[18px] shrink-0 opacity-80" aria-hidden="true" />}
          <span className="min-w-0 flex-1 truncate text-[15px]">
            {message.kind === "added" && "Added "}
            {message.kind === "removed" && "Removed "}
            <Amount>{message.text}</Amount>
          </span>
          {message.canUndo && (
            <button type="button" onClick={onUndo} disabled={undoing} className="h-10 shrink-0 cursor-pointer rounded-xl px-3 text-[15px] font-semibold text-background/90 hover:bg-background/10 disabled:opacity-60">
              {undoing ? "Undoing…" : "Undo"}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
