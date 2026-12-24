"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useAuth } from "@/components/auth/auth-provider"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { oldSplitsWaiting } from "@/lib/domain/financial/split"

const dismissedKey = (userId: string) => `budget.old-splits-dismissed:${userId}`

/**
 * Old splits (marked Split before shares) still needing a share: how many to bring up and a way to dismiss
 * them, which holds until there are more than when they were dismissed. Read again whenever `reloadKey` changes.
 */
export function useOldSplits(enabled: boolean, reloadKey: unknown = null) {
  const financialAuthority = useFinancialAuthority()
  const { profile } = useAuth()
  const userId = profile?.id ?? ""
  const [count, setCount] = useState(0)
  // Bumped on dismiss, so the stored count is read again.
  const [dismissals, setDismissals] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let current = true
    financialAuthority.getOldSplits().then((items) => { if (current) setCount(items.length) }).catch(() => { if (current) setCount(0) })
    return () => { current = false }
  }, [enabled, financialAuthority, reloadKey])

  const dismissedAt = useMemo(() => {
    void dismissals
    if (!userId || typeof window === "undefined") return null
    const stored = Number(window.localStorage.getItem(dismissedKey(userId)))
    return Number.isFinite(stored) && stored > 0 ? stored : null
  }, [dismissals, userId])

  const dismiss = useCallback(() => {
    if (!userId) return
    window.localStorage.setItem(dismissedKey(userId), String(count))
    setDismissals((value) => value + 1)
  }, [count, userId])

  return { waiting: enabled ? oldSplitsWaiting(count, dismissedAt) : 0, dismiss }
}
