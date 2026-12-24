"use client"

import { useMemo } from "react"
import { useClientValue } from "@/hooks/use-client-value"
import { quickUnlockName, type QuickUnlockName } from "@/lib/onboarding/flow"

/** What Quick Unlock is called on this device: "Face ID", "Touch ID" and so on. "Quick Unlock" before hydration. */
export function useQuickUnlockName(): QuickUnlockName {
  const userAgent = useClientValue(() => navigator.userAgent, "")
  const maxTouchPoints = useClientValue(() => navigator.maxTouchPoints, 0)
  return useMemo(() => quickUnlockName({ userAgent, maxTouchPoints }), [userAgent, maxTouchPoints])
}
