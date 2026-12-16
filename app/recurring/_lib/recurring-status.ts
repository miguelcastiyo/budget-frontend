"use client"

import { getLocalDateKey } from "@/lib/date-filters"
import type { RecurringExpense } from "@/lib/domain/financial/app-types"

export type CommitmentDisplayStatus = "upcoming" | "logged" | "due"

export function getCommitmentDisplayStatus(
  item: Pick<RecurringExpense, "projected_date_for_month" | "generated_for_month">,
  today = getLocalDateKey()
): CommitmentDisplayStatus {
  if (item.projected_date_for_month > today) {
    return "upcoming"
  }

  return item.generated_for_month ? "logged" : "due"
}
