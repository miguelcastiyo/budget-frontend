"use client"

import { useEffect, useState } from "react"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { FinancialDomainError } from "@/lib/domain/financial/errors"
import type { BudgetSettingsResolvedResponse, RecurringExpensesResponse } from "@/lib/domain/financial/app-types"
import { budgetSummary, countSummary, lastImportSummary, recurringSummary } from "@/lib/domain/financial/settings-summary"

export interface SettingsSummary {
  budget: string | null
  recurring: string | null
  tags: string | null
  contexts: string | null
  cards: string | null
  lastImport: string | null
}

const EMPTY: SettingsSummary = { budget: null, recurring: null, tags: null, contexts: null, cards: null, lastImport: null }

function settled<T>(result: PromiseSettledResult<T>, format: (value: T) => string | null): string | null {
  return result.status === "fulfilled" ? format(result.value) : null
}

/**
 * Reads the values shown beside the Settings rows from the unlocked Vault. Nothing is read
 * while the Vault is locked, and no backend call is made. A failed read leaves its row blank.
 */
export function useSettingsSummary(): SettingsSummary {
  const authority = useFinancialAuthority()
  const unlocked = authority.authority !== null
  const [summary, setSummary] = useState<SettingsSummary>(EMPTY)

  useEffect(() => {
    if (!unlocked) return
    let cancelled = false
    const month = getCurrentMonthKey()
    // Each read is wrapped so one that throws synchronously still only blanks its own row.
    const read = <T,>(operation: () => Promise<T> | T) => Promise.resolve().then(operation)
    void Promise.allSettled([
      read(() => authority.getBudgetResolution(month) as Promise<BudgetSettingsResolvedResponse>),
      read(() => authority.getRecurringExpenses(month) as Promise<RecurringExpensesResponse>),
      read(() => authority.getTags()),
      read(() => authority.getContexts()),
      read(() => authority.getCards()),
      read(() => authority.getDataRuns(20)),
    ]).then(([budget, recurring, tags, contexts, cards, runs]) => {
      if (cancelled) return
      setSummary({
        budget: budget.status === "fulfilled"
          ? budgetSummary(budget.value.settings)
          : budget.reason instanceof FinancialDomainError && budget.reason.code === "REFERENCE_NOT_FOUND" ? "Not set" : null,
        recurring: settled(recurring, recurringSummary),
        tags: settled(tags, (items) => countSummary(items.length)),
        contexts: settled(contexts, (response) => countSummary(response.items.length)),
        cards: settled(cards, (items) => countSummary(items.length)),
        lastImport: settled(runs, (items) => lastImportSummary(items)),
      })
    })
    return () => { cancelled = true }
  }, [authority, unlocked])

  return unlocked ? summary : EMPTY
}
