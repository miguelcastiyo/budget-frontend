"use client"

import { useCallback, useEffect, useState } from "react"
import { useSnackbar } from "@/components/common/snackbar"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { getLocalDateKey } from "@/lib/date-filters"
import type { AssistantSnapshotContext, RenderedAssistantSnapshot } from "@/lib/privacy/encrypted-authority/assistant-snapshot"
import { snapshotContextDates, snapshotFileName, snapshotRangeDates, type SnapshotRange, type SnapshotScope } from "../_lib/assistant-snapshot"
import { pluralize } from "../_lib/import-export"

/**
 * Copy for AI. The snapshot is built again whenever a choice changes, so Copy can write it to the
 * clipboard inside the tap itself: Safari only allows that during the user's gesture, not after an await.
 */
export function useAssistantSnapshot() {
  const authority = useFinancialAuthority()
  const snackbar = useSnackbar()
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<SnapshotScope>("all")
  const [range, setRange] = useState<SnapshotRange>("6m")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [contextId, setContextId] = useState("")
  const [includeTransactions, setIncludeTransactions] = useState(true)
  const [includeNotes, setIncludeNotes] = useState(false)
  const [contexts, setContexts] = useState<AssistantSnapshotContext[]>([])
  // Each opening builds afresh, so nothing imported since the last one is missed.
  const [generation, setGeneration] = useState(0)
  // The last snapshot built, for the request it was built for: one built for other choices is never shown.
  const [built, setBuilt] = useState<{ key: string; value: RenderedAssistantSnapshot | null; error: string | null } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const today = getLocalDateKey()
  const selectedContext = contexts.find((item) => item.id === contextId)
  const dates = scope === "context" ? snapshotContextDates(selectedContext) : snapshotRangeDates(range, from, to, today)
  const request = "error" in dates ? null : { from: dates.from, to: dates.to, contextId: scope === "context" ? contextId : null, includeTransactions, includeNotes }
  const requestJson = request ? JSON.stringify(request) : null
  const requestKey = requestJson ? `${generation}:${requestJson}` : null
  const current = built !== null && built.key === requestKey ? built : null
  const result = current?.value ?? null
  const error = current?.error ?? null
  const { isUnlocked, getAssistantSnapshot, getAssistantSnapshotContexts } = authority

  useEffect(() => {
    if (!open || !isUnlocked) return
    let live = true
    void getAssistantSnapshotContexts().then((items) => {
      if (!live) return
      setContexts(items)
      setContextId((current) => current || (items.find((item) => item.count > 0)?.id ?? ""))
    }, () => { if (live) setContexts([]) })
    return () => { live = false }
  }, [open, isUnlocked, getAssistantSnapshotContexts])

  useEffect(() => {
    if (!open || !isUnlocked || !requestJson) return
    const key = `${generation}:${requestJson}`
    let live = true
    void getAssistantSnapshot(JSON.parse(requestJson)).then(
      (value) => { if (live) setBuilt({ key, value, error: null }) },
      () => { if (live) setBuilt({ key, value: null, error: "We couldn’t put the snapshot together. Try again." }) },
    )
    return () => { live = false }
  }, [open, isUnlocked, generation, requestJson, getAssistantSnapshot])

  const openSheet = useCallback(() => { setActionError(null); setGeneration((value) => value + 1); setOpen(true) }, [])

  const copy = () => {
    if (!result) return
    setActionError(null)
    if (typeof navigator === "undefined" || !navigator.clipboard) { setActionError("Couldn’t copy. Use Download instead."); return }
    // Called synchronously in the tap; see the note above.
    navigator.clipboard.writeText(result.markdown).then(() => {
      setOpen(false)
      snackbar.show({ text: includeTransactions ? `Copied snapshot · ${pluralize(result.transactionCount, "transaction")}` : "Copied snapshot" })
    }, () => setActionError("Couldn’t copy. Use Download instead."))
  }

  const download = () => {
    if (!result) return
    setActionError(null)
    const url = URL.createObjectURL(new Blob([result.markdown], { type: "text/markdown" }))
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = snapshotFileName(today)
    anchor.click()
    URL.revokeObjectURL(url)
    setOpen(false)
    snackbar.show({ text: "Downloaded snapshot" })
  }

  return {
    open,
    setOpen,
    openSheet,
    scope,
    setScope: (value: SnapshotScope) => { setScope(value); setActionError(null) },
    range,
    setRange: (value: SnapshotRange) => { setRange(value); setActionError(null) },
    from,
    setFrom,
    to,
    setTo,
    contexts,
    contextId,
    setContextId,
    includeTransactions,
    setIncludeTransactions,
    includeNotes,
    setIncludeNotes,
    result,
    // Dates are only worth complaining about once both are picked.
    error: error ?? actionError ?? ("error" in dates && (scope === "context" ? contexts.length > 0 : range !== "custom" || (from && to)) ? dates.error : null),
    copy,
    download,
  }
}

export type AssistantSnapshotState = ReturnType<typeof useAssistantSnapshot>
