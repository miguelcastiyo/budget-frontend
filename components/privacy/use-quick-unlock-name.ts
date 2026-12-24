"use client"

import { useMemo, useSyncExternalStore } from "react"
import { quickUnlockName, type QuickUnlockName } from "@/lib/onboarding/flow"

const noSubscription = () => () => {}

/** What Quick Unlock is called on this device: "Face ID", "Touch ID" and so on. "Quick Unlock" before hydration. */
export function useQuickUnlockName(): QuickUnlockName {
  const userAgent = useSyncExternalStore(noSubscription, () => navigator.userAgent, () => "")
  const maxTouchPoints = useSyncExternalStore(noSubscription, () => navigator.maxTouchPoints, () => 0)
  return useMemo(() => quickUnlockName({ userAgent, maxTouchPoints }), [userAgent, maxTouchPoints])
}
