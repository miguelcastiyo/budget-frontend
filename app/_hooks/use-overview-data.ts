"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ApiError } from "@/lib/api/client"
import type { FundListItem, MonthCloseoutResponse, MonthOverviewResponse, RecurringExpense, RecurringExpensesResponse, Transaction } from "@/lib/domain/financial/app-types"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { addMonths } from "@/lib/month-labels"

export interface OverviewData {
  overview: MonthOverviewResponse | null
  closeout: MonthCloseoutResponse | null
  /** Closeout of the month before, loaded only while the current month is shown (for the To do card). */
  previousCloseout: MonthCloseoutResponse | null
  funds: FundListItem[] | null
  /** All recurring rules, read for the current month (for the Recurring row). */
  recurring: RecurringExpense[] | null
  isLoading: boolean
  error: string | null
  recurringFailed: boolean
  reload: () => Promise<void>
  setCloseout: (closeout: MonthCloseoutResponse) => void
  replaceRecentTransaction: (transaction: Transaction) => void
}

/**
 * Loads one month for Overview. The month overview is the primary read and decides the
 * error state; closeouts and funds are secondary and only drop their own section when
 * they fail.
 */
export function useOverviewData(month: string): OverviewData {
  const authority = useFinancialAuthority()
  const [overview, setOverview] = useState<MonthOverviewResponse | null>(null)
  const [closeout, setCloseoutState] = useState<MonthCloseoutResponse | null>(null)
  const [previousCloseout, setPreviousCloseout] = useState<MonthCloseoutResponse | null>(null)
  const [funds, setFunds] = useState<FundListItem[] | null>(null)
  const [recurring, setRecurring] = useState<RecurringExpense[] | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [recurringFailed, setRecurringFailed] = useState(false)
  const requestRef = useRef(0)

  const reload = useCallback(async () => {
    if (authority.isLoading) return
    const requestId = ++requestRef.current
    setIsLoading(true)
    setError(null)
    const isCurrentMonth = month === getCurrentMonthKey()

    try {
      const overviewRequest = authority.materializeRecurring(month).then(async (result) => ({
        overview: await authority.getMonthOverview(month),
        recurringFailed: result.status === "failed",
      }))
      const [overviewResult, closeoutResult, previousResult, fundsResult, recurringResult] = await Promise.allSettled([
        overviewRequest,
        authority.getMonthCloseout(month),
        isCurrentMonth ? authority.getMonthCloseout(addMonths(month, -1)) : Promise.resolve(null),
        authority.getFunds({ status: "active" }),
        // After this month's materialization, so its logged charges count.
        overviewRequest.then(() => authority.getRecurringExpenses(getCurrentMonthKey()) as Promise<RecurringExpensesResponse>),
      ])
      if (requestId !== requestRef.current) return
      if (overviewResult.status === "rejected") throw overviewResult.reason

      setOverview(overviewResult.value.overview)
      setRecurringFailed(overviewResult.value.recurringFailed)
      setCloseoutState(closeoutResult.status === "fulfilled" ? closeoutResult.value ?? null : null)
      setPreviousCloseout(previousResult.status === "fulfilled" ? previousResult.value ?? null : null)
      setFunds(fundsResult.status === "fulfilled" ? fundsResult.value.items : null)
      setRecurring(recurringResult.status === "fulfilled" ? recurringResult.value.items : null)
    } catch (err) {
      if (requestId !== requestRef.current) return
      setError(err instanceof ApiError ? err.error.message : "Unable to load this month")
    } finally {
      if (requestId === requestRef.current) setIsLoading(false)
    }
  }, [authority, month])

  useEffect(() => {
    void reload()
  }, [reload])

  const replaceRecentTransaction = useCallback((transaction: Transaction) => {
    setOverview((current) => current
      ? { ...current, recent_transactions: current.recent_transactions.map((item) => item.id === transaction.id ? transaction : item) }
      : current)
  }, [])

  return {
    overview,
    closeout,
    previousCloseout,
    funds,
    recurring,
    isLoading,
    error,
    recurringFailed,
    reload,
    setCloseout: setCloseoutState,
    replaceRecentTransaction,
  }
}
