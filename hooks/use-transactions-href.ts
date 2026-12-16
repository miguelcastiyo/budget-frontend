"use client"

import { useSyncExternalStore } from "react"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { hasTransactionViewState } from "@/lib/transaction-view-state"

const noSubscription = () => () => {}

/**
 * Where the Transactions tab leads: back to the saved list view when this tab has one, else to
 * the current month. Read from session storage on each render; the server render uses the plain
 * path, and React swaps in the stored answer right after hydration.
 */
export function useTransactionsHref(userId: string | undefined): string {
  return useSyncExternalStore(
    noSubscription,
    () => hasTransactionViewState(userId ?? "") ? "/transactions?resume=1" : `/transactions?month=${getCurrentMonthKey()}`,
    () => "/transactions",
  )
}
