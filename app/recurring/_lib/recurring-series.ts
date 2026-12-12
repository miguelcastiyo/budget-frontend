"use client"

import type { RecurringExpense } from "@/lib/domain/financial/app-types"
import { getCurrentMonthKey, getLocalDateKey } from "@/lib/date-filters"
import { getCommitmentDisplayStatus, type CommitmentDisplayStatus } from "./recurring-status"

export type CommitmentOccurrenceStatus = CommitmentDisplayStatus

export function isMonthWithinRecurringWindow(rule: RecurringExpense, selectedMonth: string): boolean {
  if (rule.starts_month > selectedMonth) {
    return false
  }

  return rule.ends_month === null || rule.ends_month >= selectedMonth
}

export function getRecurringOccurrenceStatus(
  rule: RecurringExpense,
  selectedMonth: string,
  today = new Date()
): CommitmentOccurrenceStatus {
  if (rule.generated_for_month) {
    return "logged"
  }

  const normalizedMonth = selectedMonth.slice(0, 7)
  const currentMonth = getCurrentMonthKey(today)
  if (normalizedMonth < currentMonth) {
    return "due"
  }
  if (normalizedMonth > currentMonth) {
    return "upcoming"
  }

  return getCommitmentDisplayStatus(rule, getLocalDateKey(today))
}

export function groupRecurringRulesBySeries(items: RecurringExpense[]): Map<string, RecurringExpense[]> {
  const grouped = new Map<string, RecurringExpense[]>()

  items.forEach((item) => {
    const existing = grouped.get(item.series_id) ?? []
    existing.push(item)
    grouped.set(item.series_id, existing)
  })

  grouped.forEach((seriesItems, key) => {
    grouped.set(
      key,
      [...seriesItems].sort((first, second) => {
        const monthCompare = first.starts_month.localeCompare(second.starts_month)
        if (monthCompare !== 0) {
          return monthCompare
        }

        return first.id.localeCompare(second.id)
      })
    )
  })

  return grouped
}

export function getVersionForMonth(
  seriesItems: RecurringExpense[],
  selectedMonth: string
): RecurringExpense | null {
  const ordered = [...seriesItems].sort((first, second) => first.starts_month.localeCompare(second.starts_month) || first.id.localeCompare(second.id))
  const started = ordered.filter((item) => item.starts_month <= selectedMonth)
  const current = started[started.length - 1] ?? null
  if (!current || !isMonthWithinRecurringWindow(current, selectedMonth)) {
    return null
  }

  return current
}

export function getNextScheduledVersion(
  seriesItems: RecurringExpense[],
  selectedMonth: string
): RecurringExpense | null {
  return seriesItems.find((item) => item.is_active && item.starts_month > selectedMonth) ?? null
}

export function hasFutureScheduledChange(
  seriesItems: RecurringExpense[],
  selectedMonth: string
): boolean {
  return getNextScheduledVersion(seriesItems, selectedMonth) !== null
}
