"use client"

import { Suspense, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import type { Transaction } from "@/lib/api/types"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { TransactionEditorForm } from "./transaction-editor-form"

type TransactionUpdatedHandler = (transaction: Transaction) => void
export interface OpenCreateOptions { capture?: boolean }

interface TransactionSheetContextValue {
  /** Open the New Transaction sheet over the current screen; `capture` opens it on Quick Add. */
  openCreate: (options?: OpenCreateOptions) => void
  /** Open the editor for an existing transaction; `onUpdated` runs after a successful save. */
  openEdit: (transaction: Transaction, onUpdated?: TransactionUpdatedHandler) => void
  subscribeCreated: (listener: () => void) => () => void
}

const TransactionSheetContext = createContext<TransactionSheetContextValue | null>(null)

/** `?add=1` on any screen opens the New Transaction sheet, then drops the parameter. */
const ADD_QUERY_PARAM = "add"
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
  const [createCapture, setCreateCapture] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const onUpdatedRef = useRef<TransactionUpdatedHandler | undefined>(undefined)
  const createdListeners = useRef(new Set<() => void>())

  const openCreate = useCallback((options?: OpenCreateOptions) => {
    // A locked Vault cannot write. Activity shows the unlock screen, then
    // opens the sheet once the Vault is unlocked.
    if (!canEdit) {
      router.push(LOCKED_ADD_HREF)
      return
    }
    // Event handlers may pass a click event here, so only an explicit `capture: true` counts.
    setCreateCapture(options?.capture === true)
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

  const value = useMemo(() => ({ openCreate, openEdit, subscribeCreated }), [openCreate, openEdit, subscribeCreated])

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
            initialCapture={createCapture}
            onTransactionCreated={notifyCreated}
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
