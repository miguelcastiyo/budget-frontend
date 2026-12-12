"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ApiError } from "@/lib/api/core"
import type { Card, Context, FundListItem, Tag } from "@/lib/domain/financial/app-types"
import { useAuth } from "@/components/auth/auth-provider"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { clearRememberedReview, getRememberedReview, rememberReview } from "@/components/review/review-recovery"
import { message } from "@/components/review/review-ui"
import { readLastFund, rememberLastFund } from "@/components/budget/transaction-fund-field"
import { tryParseMoneyCents } from "@/lib/domain/financial/money"
import type { PendingTransaction } from "@/lib/domain/financial/pending-transactions"
import type { EncryptedFinancialAuthority, PreparedSourceBatch } from "@/lib/privacy/encrypted-authority/authority"
import { prepareDiscardPending, prepareRestorePending, submitPendingBatch } from "@/lib/privacy/encrypted-authority/pending-discard"
import { PendingReviewSession, reconcilePendingFinalization } from "@/lib/privacy/encrypted-authority/pending-lifecycle"
import { isClosedCloseout } from "@/lib/privacy/encrypted-authority/pending-summary"
import { applySuggestion, draftFromPending, draftFundId, draftInput, editDraft, missingFields, pickSuggestion, sortQueue, type FiledItem, type ReviewDraft } from "../_lib/review-draft"

export interface ReviewReferences { tags: Tag[]; quickPickTags: Tag[]; cards: Card[]; contexts: Context[] }
type Prepared = Awaited<ReturnType<PendingReviewSession["prepareFinalization"]>>
export type ReviewToast =
  | { kind: "filed"; description: string; amountCents: number }
  | { kind: "deleted"; description: string; amountCents: number | null; pending: PendingTransaction }
export interface FiledEntry extends FiledItem { description: string }

const DEFINITE = /409|CONFLICT|VALIDATION|CLOSED|DISABLED|LOCKED|NOT_FOUND|INVALID/
function isDefinite(error: unknown) {
  return (error instanceof ApiError && error.status >= 400 && error.status < 500) || (error instanceof Error && DEFINITE.test(error.message))
}

/** Submits once more after a network-shaped failure, with the same batch and idempotency keys. */
async function submitWithRetry(submit: () => Promise<unknown>, onUncertain: () => void) {
  try { await submit() } catch (error) {
    if (isDefinite(error)) throw error
    onUncertain()
    await submit()
  }
}

/**
 * Everything the Review screen needs: the queue of pending captures, a draft per item for this
 * visit, suggestions from past entries, finalize and Undo (through PendingReviewSession, with its
 * uncertain-save retries and recovery), and delete with Undo.
 */
export function useReviewQueue() {
  const api = useFinancialAuthority()
  const { profile } = useAuth()
  const accountId = profile?.id ?? ""
  const authority = api.authority
  const authorityVersion = authority?.getVersion()
  const session = useMemo(() => (authority ? new PendingReviewSession({ authority, isAuthenticated: true }) : null), [authority])

  const [references, setReferences] = useState<ReviewReferences>({ tags: [], quickPickTags: [], cards: [], contexts: [] })
  const [referencesLoaded, setReferencesLoaded] = useState(false)
  const [funds, setFunds] = useState<FundListItem[]>([])
  const [rememberedFund, setRememberedFund] = useState("")
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({})
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filed, setFiled] = useState<FiledEntry[]>([])
  const [toast, setToast] = useState<ReviewToast | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const [recoveryId, setRecoveryId] = useState<string | null>(null)
  const [prepared, setPrepared] = useState<Prepared | null>(null)
  const [undoBatch, setUndoBatch] = useState<PreparedSourceBatch | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const inFlight = useRef(false)
  const finalizeUncertain = useRef(false)
  const undoUncertain = useRef(false)
  const revisions = useRef(new Map<string, number | undefined>())
  const discard = useRef<{ id: string; batch: PreparedSourceBatch; pending: PendingTransaction; uncertain: boolean } | null>(null)
  const restore = useRef<{ pending: PendingTransaction; batch: PreparedSourceBatch; restoredId: string; uncertain: boolean } | null>(null)
  const suggested = useRef(new Map<string, string>())

  const enabled = api.pendingCaptureEnabled || api.pendingGlobalCount > 0 || canUndo || Boolean(prepared) || Boolean(recoveryId)
  const loading = !authority || api.isLoading
  // `authorityVersion` changes whenever the encrypted state does.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const queue = useMemo(() => (authority ? sortQueue(authority.getState().pendingTransactions) : []), [authority, authorityVersion])
  const activeTagIds = useMemo(() => new Set(references.tags.map((tag) => tag.id)), [references.tags])

  // A new Vault session starts a new visit.
  useEffect(() => {
    setSkipped(new Set()); setFiled([]); setDrafts({}); setSelectedId(null); setToast(null); setCanUndo(false); setUndoBatch(null); setPrepared(null)
    undoUncertain.current = false; finalizeUncertain.current = false; discard.current = null; restore.current = null
    revisions.current.clear(); suggested.current.clear()
  }, [authority])

  const getReferences = api.getTransactionReferences
  useEffect(() => {
    if (!authority || !enabled) return
    let active = true
    void getReferences()
      .then((refs) => { if (active) { setReferences(refs); setReferencesLoaded(true) } })
      .catch(() => { if (active) setError("Could not load tags and account details.") })
    return () => { active = false }
  }, [authority, authorityVersion, enabled, getReferences])

  // Active funds, for Savings captures. Funds are optional: without them there is no Fund row.
  const getFunds = api.getFunds
  useEffect(() => {
    if (!authority || !enabled) return
    let active = true
    setRememberedFund(readLastFund())
    void getFunds({ status: "active" }).then((result) => { if (active) setFunds(result.items) }, () => { if (active) setFunds([]) })
    return () => { active = false }
  }, [authority, authorityVersion, enabled, getFunds])
  const activeFundIds = useMemo(() => new Set(funds.map((fund) => fund.id)), [funds])
  const fundFor = useCallback((draft: ReviewDraft) => draftFundId(draft, activeFundIds, rememberedFund), [activeFundIds, rememberedFund])

  useEffect(() => {
    if (!authority || !accountId) return
    const id = getRememberedReview(accountId)
    if (id) setRecoveryId(id)
  }, [authority, accountId])

  const draftFor = useCallback((item: PendingTransaction) => drafts[item.id] ?? draftFromPending(item), [drafts])

  // Remember each item's revision the first time it is shown, so finalize refuses a capture
  // that changed on another device in the meantime.
  useEffect(() => {
    for (const item of queue) {
      if (!revisions.current.has(item.id)) revisions.current.set(item.id, authority?.store.get(item.id)?.envelope.record_revision)
    }
  }, [queue, authority])

  // Fill each item from past entries with the same description, once per description.
  const getSuggestions = api.getTransactionSuggestions
  useEffect(() => {
    if (!referencesLoaded) return
    const todo = queue.map((item) => ({ item, draft: drafts[item.id] ?? draftFromPending(item) }))
      .filter(({ item, draft }) => draft.description.trim() && suggested.current.get(item.id) !== draft.description.trim())
    if (!todo.length) return
    let active = true
    const timer = window.setTimeout(() => {
      for (const { item, draft } of todo) {
        const description = draft.description.trim()
        suggested.current.set(item.id, description)
        void getSuggestions(description, 5).then((result) => {
          if (!active) return
          setDrafts((old) => {
            const current = old[item.id] ?? draftFromPending(item)
            if (current.description.trim() !== description) return old
            const next = applySuggestion(current, pickSuggestion(result.items, current.category), activeTagIds)
            return next === current ? old : { ...old, [item.id]: next }
          })
        }).catch(() => { /* Suggestions are optional. */ })
      }
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [queue, drafts, referencesLoaded, activeTagIds, getSuggestions])

  const visible = queue.filter((item) => !skipped.has(item.id))
  const pinned = prepared ? queue.find((item) => item.id === prepared.pending.id) : undefined
  const current = pinned ?? (selectedId ? queue.find((item) => item.id === selectedId) : undefined) ?? visible[0] ?? null
  const currentDraft = current ? draftFor(current) : null
  const closedMonths = useMemo(() => new Set((authority?.getState().closeouts ?? []).filter(isClosedCloseout).map((c) => String(c.month ?? "").slice(0, 7))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [authority, authorityVersion])
  const monthClosed = Boolean(currentDraft && closedMonths.has(currentDraft.date.slice(0, 7)))
  const reviewAvailable = api.pendingRecoveryEnabled || Boolean(prepared)
  const blocked = busy || Boolean(undoBatch) || Boolean(recoveryId) || !api.pendingRecoveryEnabled

  function updateDraft(item: PendingTransaction, patch: Parameters<typeof editDraft>[1]) {
    setDrafts((old) => ({ ...old, [item.id]: editDraft(old[item.id] ?? draftFromPending(item), patch) }))
  }

  function syncNow() {
    void api.syncFinancialState().catch(() => setError("Sync failed. Try again."))
  }

  async function finalize(): Promise<boolean> {
    if (!current || !currentDraft || !session || inFlight.current) return false
    if (missingFields(currentDraft, activeTagIds).length) return false
    inFlight.current = true; setBusy(true); setError("")
    const item = current
    try {
      let final = prepared && prepared.pending.id === item.id ? prepared : null
      if (!final) {
        const fundId = fundFor(currentDraft)
        final = await session.prepareFinalization(item.id, draftInput(currentDraft), revisions.current.get(item.id), fundId || null)
        if (currentDraft.category === "savings" && funds.length > 0) { rememberLastFund(fundId); setRememberedFund(fundId) }
        setPrepared(final)
        rememberReview(accountId, item.id)
      }
      const batch = final
      await submitWithRetry(() => session.finalizePendingTransaction(batch), () => { finalizeUncertain.current = true })
      finalizeUncertain.current = false
      clearRememberedReview(accountId, item.id)
      setPrepared(null)
      const amountCents = batch.pending.amountCents ?? tryParseMoneyCents(currentDraft.amount) ?? 0
      const description = batch.pending.description ?? currentDraft.description
      setFiled((old) => [...old, { category: batch.pending.category ?? "needs", amountCents, description }])
      setToast({ kind: "filed", description, amountCents })
      setCanUndo(true); setUndoBatch(null); undoUncertain.current = false
      setSelectedId(null); setNotice("")
      return true
    } catch (err) {
      if (!finalizeUncertain.current && isDefinite(err)) { setPrepared(null); clearRememberedReview(accountId, item.id) }
      setError(message(err))
      return false
    } finally { inFlight.current = false; setBusy(false) }
  }

  function skip() {
    if (!current || prepared) return
    const id = current.id
    setSkipped((old) => new Set([...old, id]))
    setSelectedId(null)
  }

  function open(id: string) {
    if (prepared) return
    setSkipped((old) => { if (!old.has(id)) return old; const next = new Set(old); next.delete(id); return next })
    setSelectedId(id)
  }

  function reviewSkipped() {
    setSkipped(new Set()); setSelectedId(null)
  }

  async function undoFiled() {
    if (!session || busy || inFlight.current) return
    inFlight.current = true; setBusy(true); setError("")
    try {
      const batch = undoBatch ?? await session.prepareUndo()
      setUndoBatch(batch)
      await session.undo(batch)
      undoUncertain.current = false; setUndoBatch(null); setCanUndo(false)
      setFiled((old) => old.slice(0, -1))
      setToast(null); setNotice("Returned to Review.")
    } catch (err) {
      const definite = isDefinite(err)
      if (definite && !undoUncertain.current) setUndoBatch(null)
      else if (!definite) undoUncertain.current = true
      setError(message(err))
    } finally { inFlight.current = false; setBusy(false) }
  }

  async function remove(item: PendingTransaction) {
    if (!authority || busy || inFlight.current || prepared) return
    inFlight.current = true; setBusy(true); setError("")
    const deps = { authority, isAuthenticated: true }
    try {
      let attempt = discard.current?.id === item.id ? discard.current : null
      if (!attempt) {
        const { batch, pending } = await prepareDiscardPending(deps, item.id)
        attempt = { id: item.id, batch, pending, uncertain: false }
        discard.current = attempt
      }
      const run = attempt
      await submitWithRetry(() => submitPendingBatch(deps, run.batch), () => { run.uncertain = true })
      discard.current = null
      setSkipped((old) => { const next = new Set(old); next.delete(item.id); return next })
      if (selectedId === item.id) setSelectedId(null)
      setToast({ kind: "deleted", description: run.pending.description ?? "Capture", amountCents: run.pending.amountCents, pending: run.pending })
      restore.current = null
    } catch (err) {
      if (discard.current && !discard.current.uncertain && isDefinite(err)) discard.current = null
      setError(message(err))
    } finally { inFlight.current = false; setBusy(false) }
  }

  async function undoDelete(pending: PendingTransaction) {
    if (!authority || busy || inFlight.current) return
    inFlight.current = true; setBusy(true); setError("")
    const deps = { authority, isAuthenticated: true }
    try {
      let attempt = restore.current?.pending === pending ? restore.current : null
      if (!attempt) {
        const { batch, restoredId } = await prepareRestorePending(deps, pending)
        attempt = { pending, batch, restoredId, uncertain: false }
        restore.current = attempt
      }
      const run = attempt
      await submitWithRetry(() => submitPendingBatch(deps, run.batch), () => { run.uncertain = true })
      restore.current = null
      const oldDraft = drafts[pending.id]
      if (oldDraft) setDrafts((old) => ({ ...old, [run.restoredId]: oldDraft }))
      setToast(null); setNotice("Returned to Review.")
    } catch (err) {
      if (restore.current && !restore.current.uncertain && isDefinite(err)) restore.current = null
      setError(message(err))
    } finally { inFlight.current = false; setBusy(false) }
  }

  async function checkRecovery() {
    if (!authority || !recoveryId || busy) return
    setBusy(true)
    try {
      const result = await reconcilePendingFinalization({ authority, isAuthenticated: true }, recoveryId)
      if (result === "finalized") { clearRememberedReview(accountId, recoveryId); setRecoveryId(null); setError(""); setNotice("The previous review was confirmed.") }
      else setError("The previous review outcome is still uncertain. Sync again before continuing.")
    } catch { setError("Unable to check the previous review. Sync again before continuing.") }
    finally { setBusy(false) }
  }

  async function reopenMonth() {
    if (!currentDraft || busy) return
    setBusy(true)
    try { await api.reopenMonth(currentDraft.date.slice(0, 7)) } catch (err) { setError(message(err)) } finally { setBusy(false) }
  }

  async function createTag(name: string, iconKey: string | null): Promise<Tag | null> {
    if (!current || busy || inFlight.current) return null
    inFlight.current = true; setBusy(true)
    const item = current
    try {
      const tag = await api.createTag({ name, icon_key: iconKey })
      setReferences((old) => ({ ...old, tags: [...old.tags.filter((existing) => existing.id !== tag.id), tag] }))
      updateDraft(item, { tagId: tag.id })
      return tag
    } catch (err) { setError(message(err)); return null } finally { inFlight.current = false; setBusy(false) }
  }

  return {
    authority: authority as EncryptedFinancialAuthority | null,
    enabled, loading, captureEnabled: api.pendingCaptureEnabled, recoveryEnabled: api.pendingRecoveryEnabled, pendingCount: api.pendingGlobalCount,
    queue, visible, skipped, current, currentDraft, draftFor, updateDraft, references, funds, fundFor, activeTagIds, closedMonths, monthClosed,
    filed, toast, dismissToast: () => setToast(null), error, notice, busy, blocked, reviewAvailable, prepared: Boolean(prepared), recoveryId, canUndo, undoBusy: Boolean(undoBatch),
    finalize, skip, open, reviewSkipped, undoFiled, remove, undoDelete, checkRecovery, reopenMonth, createTag, syncNow,
  }
}

export type ReviewQueue = ReturnType<typeof useReviewQueue>
