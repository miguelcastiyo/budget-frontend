"use client"

import { useCallback, useEffect, useState } from "react"
import { useSnackbar } from "@/components/common/snackbar"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { getLocalDateKey } from "@/lib/date-filters"
import type { AssistantSnapshotContext, RenderedAssistantSnapshot } from "@/lib/privacy/encrypted-authority/assistant-snapshot"
import { useResetOnOpen } from "@/hooks/use-reset-on-open"
import { snapshotContextDates, snapshotFileName, snapshotPeriodDates, type SnapshotCover } from "../_lib/assistant-snapshot"

const COULDNT_COPY = "Couldn’t copy. Download it as a file instead."

/**
 * Copy for AI. The snapshot is built again whenever a choice changes, so Copy can write it to the
 * clipboard inside the tap itself: Safari only allows that during the user's gesture, not after an await.
 */
export function useAssistantSnapshot() {
  const authority = useFinancialAuthority()
  const snackbar = useSnackbar()
  const [open, setOpen] = useState(false)
  const [cover, setCover] = useState<SnapshotCover>("6m")
  const [contextId, setContextId] = useState("")
  const [includeTransactions, setIncludeTransactions] = useState(true)
  const [includeNotes, setIncludeNotes] = useState(false)
  const [contexts, setContexts] = useState<AssistantSnapshotContext[] | null>(null)
  // Each opening builds afresh, so nothing imported since the last one is missed.
  const [generation, setGeneration] = useState(0)
  // The last snapshot built, for the request it was built for: one built for other choices is never shown.
  const [built, setBuilt] = useState<{ key: string; value: RenderedAssistantSnapshot | null; error: string | null } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  // Every opening starts from the defaults: notes off above all, since they can name people.
  useResetOnOpen(open, generation, () => {
    setCover("6m")
    setContextId("")
    setIncludeTransactions(true)
    setIncludeNotes(false)
    setContexts(null)
    setActionError(null)
  })

  const today = getLocalDateKey()
  const contextList = contexts ?? []
  const usableContexts = contextList.filter((item) => item.count > 0)
  const selectedContext = contextList.find((item) => item.id === contextId) ?? usableContexts[0]
  const dates = cover === "context" ? snapshotContextDates(selectedContext) : snapshotPeriodDates(cover, today)
  const request = "error" in dates ? null : { from: dates.from, to: dates.to, contextId: cover === "context" ? selectedContext?.id ?? null : null, includeTransactions, includeNotes }
  const requestJson = request ? JSON.stringify(request) : null
  const requestKey = requestJson ? `${generation}:${requestJson}` : null
  const current = built !== null && built.key === requestKey ? built : null
  const result = current?.value ?? null
  const { isUnlocked, getAssistantSnapshot, getAssistantSnapshotContexts } = authority

  useEffect(() => {
    if (!open || !isUnlocked) return
    let live = true
    void getAssistantSnapshotContexts().then(
      (items) => { if (live) setContexts(items) },
      () => { if (live) setContexts([]) },
    )
    return () => { live = false }
  }, [open, isUnlocked, generation, getAssistantSnapshotContexts])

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

  const openSheet = useCallback(() => { setGeneration((value) => value + 1); setOpen(true) }, [])

  const copy = () => {
    if (!result) return
    setActionError(null)
    if (typeof navigator === "undefined" || !navigator.clipboard) { setActionError(COULDNT_COPY); return }
    // Called synchronously in the tap; see the note above.
    navigator.clipboard.writeText(result.markdown).then(() => {
      setOpen(false)
      snackbar.show({ text: "Copied. Paste it into your assistant" })
    }, () => setActionError(COULDNT_COPY))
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

  const choose = <T,>(set: (value: T) => void) => (value: T) => { set(value); setActionError(null) }

  return {
    open,
    setOpen,
    openSheet,
    cover,
    setCover: choose(setCover),
    // Context is offered once there's a context with something in it.
    hasContexts: usableContexts.length > 0,
    contexts: contextList,
    contextId: selectedContext?.id ?? "",
    setContextId: choose(setContextId),
    dates: "error" in dates ? null : dates,
    includeTransactions,
    setIncludeTransactions: choose(setIncludeTransactions),
    includeNotes,
    setIncludeNotes: choose(setIncludeNotes),
    result,
    // Building only while there's something valid to build; otherwise the spinner would never stop.
    building: requestJson !== null && current === null,
    error: current?.error ?? actionError ?? ("error" in dates && contexts !== null ? dates.error : null),
    copy,
    download,
  }
}

export type AssistantSnapshotState = ReturnType<typeof useAssistantSnapshot>
