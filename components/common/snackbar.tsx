"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Check, CircleAlert, Inbox } from "lucide-react"
import { Amount } from "@/components/privacy/amount"
import { cn } from "@/lib/utils"

/** How long a message stays. An action that is running keeps it up until it finishes. */
export const SNACKBAR_MS = 6000

export interface SnackbarMessage {
  /** "Added Blue Bottle · $12.50", "Budget saved". Amounts go through Amount, so Hide amounts hides them. */
  text: string
  icon?: "check" | "inbox" | "error"
  /** One button at the right, such as Undo. `run` may show the next message itself. */
  action?: { label: string; pendingLabel: string; run: () => Promise<void> | void }
}

interface Shown extends SnackbarMessage {
  /** Changes with every message, so a new one restarts the timer. */
  key: number
}

interface SnackbarContextValue {
  show: (message: SnackbarMessage) => void
  dismiss: () => void
}

const NOOP: SnackbarContextValue = { show: () => {}, dismiss: () => {} }
const SnackbarContext = createContext<SnackbarContextValue | null>(null)

/** Say what just happened, in the one bar above the nav: `useSnackbar().show({ text: "Budget saved" })`. */
export function useSnackbar(): SnackbarContextValue {
  return useContext(SnackbarContext) ?? NOOP
}

/**
 * Owns the app's one snackbar. A save that closes its tray says what happened here, so every
 * screen confirms the same way. It is a status message: screen readers read it without moving focus.
 */
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Shown | null>(null)
  const [pending, setPending] = useState(false)
  const keyRef = useRef(0)
  const show = useCallback((next: SnackbarMessage) => setMessage({ ...next, key: ++keyRef.current }), [])
  const dismiss = useCallback(() => setMessage(null), [])

  useEffect(() => {
    if (!message || pending) return
    const timeout = window.setTimeout(() => setMessage(null), SNACKBAR_MS)
    return () => window.clearTimeout(timeout)
  }, [message, pending])

  const runAction = useCallback(async () => {
    const current = message
    if (!current?.action || pending) return
    setPending(true)
    try {
      await current.action.run()
    } finally {
      setPending(false)
      // Gone once done, unless the action showed a message of its own.
      setMessage((shown) => (shown?.key === current.key ? null : shown))
    }
  }, [message, pending])

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss])

  return (
    <SnackbarContext.Provider value={value}>
      {children}
      <Snackbar message={message} pending={pending} onAction={() => void runAction()} />
    </SnackbarContext.Provider>
  )
}

function Snackbar({ message, pending, onAction }: { message: Shown | null; pending: boolean; onAction: () => void }) {
  const Icon = message?.icon === "inbox" ? Inbox : message?.icon === "error" ? CircleAlert : Check
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 z-40 flex justify-center bottom-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom,0px)+0.75rem)] lg:bottom-6"
    >
      {message && (
        <div
          key={message.key}
          data-testid="snackbar"
          className={cn(
            "pointer-events-auto flex min-h-[3.25rem] w-full max-w-md items-center gap-2.5 rounded-2xl bg-foreground py-1.5 pl-4 pr-1.5 text-background shadow-lg",
            "animate-in fade-in slide-in-from-bottom-2 duration-200",
          )}
        >
          <Icon className="size-[18px] shrink-0 opacity-80" aria-hidden="true" />
          <span className="min-w-0 flex-1 py-2 text-[15px] leading-5"><Amount>{message.text}</Amount></span>
          {message.action ? (
            <button type="button" onClick={onAction} disabled={pending} className="h-10 shrink-0 cursor-pointer rounded-xl px-3 text-[15px] font-semibold text-background/90 hover:bg-background/10 disabled:opacity-60">
              {pending ? message.action.pendingLabel : message.action.label}
            </button>
          ) : <span className="w-2.5 shrink-0" aria-hidden="true" />}
        </div>
      )}
    </div>
  )
}
