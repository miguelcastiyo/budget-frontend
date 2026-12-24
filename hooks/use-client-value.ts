"use client"

import { useSyncExternalStore } from "react"

const noSubscription = () => () => {}

/**
 * A value only the browser has (navigator, localStorage, sessionStorage), without a hydration mismatch:
 * `serverValue` in the server render and during hydration, then `read()` on every render after. Nothing
 * re-renders when the value changes, so use it for values that don't change or that a render reads again
 * anyway. `read` must return a primitive or the same object each time.
 */
export function useClientValue<T>(read: () => T, serverValue: T): T {
  return useSyncExternalStore(noSubscription, read, () => serverValue)
}
