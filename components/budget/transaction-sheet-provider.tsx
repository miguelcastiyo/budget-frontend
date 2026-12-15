"use client"

import { Suspense, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import type { Transaction } from "@/lib/domain/financial/app-types"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { TransactionEditorForm, type TransactionCreatedEvent } from "./transaction-editor-form"
import { useSnackbar } from "@/components/common/snackbar"
import { formatCurrency } from "@/lib/formatters"

type TransactionUpdatedHandler = (transaction: Transaction) => void

interface TransactionSheetContextValue {
  /** Open the New Transaction sheet over the current screen. */
  openCreate: () => void
  /** Open the editor for an existing transaction; `onUpdated` runs after a successful save. */
  openEdit: (transaction: Transaction, onUpdated?: TransactionUpdatedHandler) => void
  subscribeCreated: (listener: () => void) => () => void
  /** The transaction just added from the sheet, for a moment, so the list can show where it landed. */
  recentlyAddedId: string | null
}

const TransactionSheetContext = createContext<TransactionSheetContextValue | null>(null)

/** `?add=1` on any screen opens the New Transaction sheet, then drops the parameter. */
const ADD_QUERY_PARAM = "add"
/** How long the new row stays tinted. */
const HIGHLIGHT_MS = 2500
const LOCKED_ADD_HREF = `/transactions?${ADD_QUERY_PARAM}=1`

/**
 * Owns the one create sheet and the one edit sheet for the whole app, so Add
 * opens in place on every screen instead of navigating to Activity. The create
 * sheet stays mounted across navigation, so a typed draft survives moving
 * between screens.
 */
export function TransactionSheetProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const authority = useFinancialAuthority()
  const canEdit = Boolean(authority.authority)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const onUpdatedRef = useRef<TransactionUpdatedHandler | undefined>(undefined)
  const createdListeners = useRef(new Set<() => void>())

  const openCreate = useCallback(() => {
    // A locked Vault cannot write. Activity shows the unlock screen, then
    // opens the sheet once the Vault is unlocked.
    if (!canEdit) {
      router.push(LOCKED_ADD_HREF)
      return
    }
    setCreateOpen(true)
  }, [canEdit, router])

  const openEdit = useCallback((transaction: Transaction, onUpdated?: TransactionUpdatedHandler) => {
    onUpdatedRef.current = onUpdated
    setEditing(transaction)
  }, [])

  const subscribeCreated = useCallback((listener: () => void) => {
    createdListeners.current.add(listener)
    return () => { createdListeners.current.delete(listener) }
  }, [])

  const notifyCreated = useCallback(() => {
    for (const listener of createdListeners.current) listener()
  }, [])

  // After a save: "Added Blue Bottle · $12.50" with Undo in the shared snackbar, and the new row tinted for a moment.
  const snackbar = useSnackbar()
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null)
  const lastAdded = useRef<Transaction | null>(null)
  useEffect(() => {
    if (!recentlyAddedId) return
    const timeout = window.setTimeout(() => setRecentlyAddedId(null), HIGHLIGHT_MS)
    return () => window.clearTimeout(timeout)
  }, [recentlyAddedId])
  // A locked Vault can't undo, and nothing from before it locked should linger.
  const { dismiss } = snackbar
  useEffect(() => { if (!canEdit) { dismiss(); lastAdded.current = null } }, [canEdit, dismiss])

  const undo = useCallback(async () => {
    const transaction = lastAdded.current
    if (!transaction) return
    try {
      // A purchase a fund paid gives the money back to the fund, as if it never happened.
      await authority.deleteTransaction(transaction)
      lastAdded.current = null
      setRecentlyAddedId(null)
      notifyCreated()
      snackbar.show({ text: `Removed ${transaction.expense}` })
    } catch {
      snackbar.show({ text: "Couldn’t undo. Delete it from Activity.", icon: "error" })
    }
  }, [authority, notifyCreated, snackbar])

  const handleCreated = useCallback((event?: TransactionCreatedEvent) => {
    notifyCreated()
    if (!event) return
    if (event.kind === "review") { lastAdded.current = null; snackbar.show({ text: "Saved to Review", icon: "inbox" }); return }
    lastAdded.current = event.undoable ? event.transaction : null
    setRecentlyAddedId(event.transaction.id)
    snackbar.show({
      text: `Added ${event.transaction.expense} · ${formatCurrency(event.transaction.amount)}`,
      action: event.undoable ? { label: "Undo", pendingLabel: "Undoing…", run: undo } : undefined,
    })
  }, [notifyCreated, snackbar, undo])

  const value = useMemo(() => ({ openCreate, openEdit, subscribeCreated, recentlyAddedId }), [openCreate, openEdit, subscribeCreated, recentlyAddedId])

  return (
    <TransactionSheetContext.Provider value={value}>
      {children}
      {canEdit && (
        <>
          <Suspense fallback={null}>
            <AddQueryHandler onOpen={openCreate} />
          </Suspense>
          <TransactionEditorForm
            open={createOpen}
            onOpenChange={setCreateOpen}
            onTransactionCreated={handleCreated}
          />
          <TransactionEditorForm
            open={editing !== null}
            onOpenChange={(open) => {
              if (!open) setEditing(null)
            }}
            mode="edit"
            transaction={editing}
            onTransactionUpdated={(transaction) => {
              setEditing(null)
              onUpdatedRef.current?.(transaction)
            }}
          />
        </>
      )}
    </TransactionSheetContext.Provider>
  )
}

function AddQueryHandler({ onOpen }: { onOpen: () => void }) {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const shouldOpen = searchParams.get(ADD_QUERY_PARAM) === "1"

  useEffect(() => {
    if (!shouldOpen) return
    onOpen()
    const nextParams = new URLSearchParams(searchParams.toString())
    nextParams.delete(ADD_QUERY_PARAM)
    const nextQuery = nextParams.toString()
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false })
  }, [onOpen, pathname, router, searchParams, shouldOpen])

  return null
}

/** The id of the transaction just added from the sheet, for a couple of seconds; otherwise null. */
export function useRecentlyAddedTransactionId(): string | null {
  return useContext(TransactionSheetContext)?.recentlyAddedId ?? null
}

export function useTransactionSheet(): Pick<TransactionSheetContextValue, "openCreate" | "openEdit"> {
  const context = useContext(TransactionSheetContext)
  if (!context) throw new Error("useTransactionSheet must be used inside TransactionSheetProvider")
  return context
}

/** Runs `listener` after any transaction is created from the shared sheet. */
export function useTransactionCreated(listener: () => void) {
  const context = useContext(TransactionSheetContext)
  const listenerRef = useRef(listener)
  useEffect(() => { listenerRef.current = listener })
  const subscribe = context?.subscribeCreated
  useEffect(() => subscribe?.(() => listenerRef.current()), [subscribe])
}
