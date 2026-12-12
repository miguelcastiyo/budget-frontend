import { formatCurrencyCents } from "@/lib/formatters"
import { formatMonthValue } from "@/lib/date-filters"
import { parseDisplayMoneyCents } from "@/lib/domain/financial/money"
import type { MonthCloseoutAllocation, MonthCloseoutAllocationType, MonthCloseoutComputed, MonthCloseoutResultType } from "@/lib/domain/financial/app-types"

export type CloseoutOutcome = "under" | "over" | "on_plan"
export type CloseoutDecision = "savings" | "buffer" | "split" | null
export interface CloseoutFooterState {
  helperText: string
  buttonText: string
  disabled: boolean
}

export interface CloseoutReceiptRow {
  category: "needs" | "wants" | "savings"
  label: string
  plannedCents: number
  actualCents: number
  differenceCents: number
}

export function getCloseoutOutcome(resultType: MonthCloseoutResultType): CloseoutOutcome {
  switch (resultType) {
    case "surplus":
      return "under"
    case "deficit":
      return "over"
    case "balanced":
    default:
      return "on_plan"
  }
}

export function getReceiptRows(computed: MonthCloseoutComputed): CloseoutReceiptRow[] {
  return [
    createReceiptRow("needs", computed.planned.needs, computed.actual.needs),
    createReceiptRow("wants", computed.planned.wants, computed.actual.wants),
    createReceiptRow("savings", computed.planned.savings, computed.actual.savings),
  ]
}

function createReceiptRow(
  category: CloseoutReceiptRow["category"],
  planned: string,
  actual: string
): CloseoutReceiptRow {
  const label = category.charAt(0).toUpperCase() + category.slice(1)
  const plannedCents = parseDisplayMoneyCents(planned)
  const actualCents = parseDisplayMoneyCents(actual)

  return {
    category,
    label,
    plannedCents,
    actualCents,
    differenceCents: plannedCents - actualCents,
  }
}

export function getDefaultAllocationLabel(type: MonthCloseoutAllocationType): string {
  switch (type) {
    case "fund":
      return "Fund contribution"
    case "savings":
      return "Savings"
    case "buffer":
      return "Buffer"
    case "debt":
      return "Debt payment"
    case "investment":
      return "Investment"
    case "rollover":
      return "Rollover"
    case "covered_by_buffer":
      return "Covered by buffer"
    case "ignored":
      return "Ignored"
    case "other":
    default:
      return "Allocation"
  }
}

export function getAllocationTypeLabel(type: MonthCloseoutAllocationType): string {
  switch (type) {
    case "fund":
      return "Fund"
    case "savings":
      return "Savings"
    case "investment":
      return "Investment"
    case "debt":
      return "Debt"
    case "rollover":
      return "Rollover"
    case "buffer":
      return "Buffer"
    case "covered_by_buffer":
      return "Covered by buffer"
    case "ignored":
      return "Ignored"
    case "other":
    default:
      return "Other"
  }
}

export function getAllocationCardTitle(type: MonthCloseoutAllocationType, label?: string | null): string {
  if (label?.trim()) {
    return label.trim()
  }

  switch (type) {
    case "fund":
      return "Fund contribution"
    case "savings":
      return "Savings deposit"
    case "buffer":
      return "Month buffer"
    case "debt":
      return "Debt payment"
    case "investment":
      return "Investment deposit"
    case "rollover":
      return "Next month rollover"
    case "covered_by_buffer":
      return "Buffer coverage"
    case "ignored":
      return "Ignored amount"
    case "other":
    default:
      return "Allocation"
  }
}

export function inferCloseoutDecision(
  allocations: Pick<MonthCloseoutAllocation, "allocation_type" | "amount">[] | null | undefined,
  availableCents: number,
  unallocatedCents = 0
): CloseoutDecision {
  if (availableCents > 0 && unallocatedCents === availableCents && (!allocations || allocations.length === 0)) {
    return "buffer"
  }

  if (!allocations?.length) {
    return null
  }

  // "Add to savings": the whole amount to one fund. Older closeouts recorded it as a "savings" label.
  if (allocations.length === 1 && (allocations[0].allocation_type === "fund" || allocations[0].allocation_type === "savings")) {
    const amountCents = parseDisplayMoneyCents(allocations[0].amount)
    if (availableCents > 0 && amountCents === availableCents) {
      return "savings"
    }
  }

  return "split"
}

export function buildFooterStatus({
  outcome,
  availableCents,
  allocatedCents,
}: {
  outcome: CloseoutOutcome
  availableCents: number
  allocatedCents: number
}): string {
  if (outcome !== "under" || availableCents <= 0) {
    return "Ready to close"
  }

  const remainingCents = Math.max(availableCents - allocatedCents, 0)
  if (allocatedCents <= 0) {
    return `${formatCurrencyCents(availableCents)} ready to place`
  }
  if (remainingCents > 0) {
    return `${formatCurrencyCents(remainingCents)} left to place`
  }

  return `${formatCurrencyCents(availableCents)} assigned`
}

export function buildFooterState({
  monthLabel,
  outcome,
  decision,
  availableCents,
  allocatedCents,
  isSubmitting,
  hasError,
}: {
  monthLabel: string
  outcome: CloseoutOutcome
  decision: CloseoutDecision
  availableCents: number
  allocatedCents: number
  isSubmitting: boolean
  hasError: boolean
}): CloseoutFooterState {
  if (isSubmitting) {
    return {
      helperText: "Saving closeout...",
      buttonText: "Closing...",
      disabled: true,
    }
  }

  if (hasError) {
    return {
      helperText: `Could not close ${monthLabel}`,
      buttonText: "Try again",
      disabled: false,
    }
  }

  if (outcome === "on_plan") {
    return {
      helperText: `${monthLabel} landed on plan`,
      buttonText: `Close ${monthLabel}`,
      disabled: false,
    }
  }

  if (outcome === "over") {
    return {
      helperText: `${formatCurrencyCents(availableCents)} over plan`,
      buttonText: `Close ${monthLabel}`,
      disabled: false,
    }
  }

  const remainingCents = Math.max(availableCents - allocatedCents, 0)
  if (allocatedCents > availableCents) {
    return {
      helperText: `${formatCurrencyCents(allocatedCents - availableCents)} over assigned`,
      buttonText: "Fix allocation",
      disabled: true,
    }
  }

  if (decision === null) {
    return {
      helperText: `Choose where the ${formatCurrencyCents(availableCents)} should go`,
      buttonText: "Choose an option",
      disabled: true,
    }
  }

  if (decision === "buffer") {
    return {
      helperText: `${formatCurrencyCents(availableCents)} kept as buffer`,
      buttonText: "Close with buffer",
      disabled: false,
    }
  }

  if (decision === "savings") {
    return {
      helperText: `${formatCurrencyCents(availableCents)} assigned to savings`,
      buttonText: `Close ${monthLabel}`,
      disabled: false,
    }
  }

  if (allocatedCents <= 0) {
    return {
      helperText: "Add an amount or choose buffer",
      buttonText: `Close ${monthLabel}`,
      disabled: true,
    }
  }

  if (remainingCents > 0) {
    return {
      helperText: `${formatCurrencyCents(allocatedCents)} assigned · ${formatCurrencyCents(remainingCents)} buffer`,
      buttonText: `Close ${monthLabel}`,
      disabled: false,
    }
  }

  return {
    helperText: `${formatCurrencyCents(availableCents)} assigned`,
    buttonText: `Close ${monthLabel}`,
    disabled: false,
  }
}

export function buildClosedSummary({
  monthLabel,
  outcome,
  varianceCents,
  allocatedCents,
  unallocatedCents,
  allocations,
}: {
  monthLabel: string
  outcome: CloseoutOutcome
  varianceCents: number
  allocatedCents: number
  unallocatedCents: number
  allocations: (Pick<MonthCloseoutAllocation, "allocation_type"> & { fund_name?: string | null; target_month?: string | null; category?: string | null })[]
}): {
  title: string
  amountLine: string
  detailLine: string
} {
  const title = `${monthLabel} is closed`

  if (outcome === "under") {
    if (allocatedCents > 0) {
      if (allocations.length === 1 && allocations[0].allocation_type === "rollover" && allocations[0].category && allocations[0].target_month) {
        const target = formatMonthValue(allocations[0].target_month, { month: "long" }) ?? allocations[0].target_month
        const category = allocations[0].category
        return {
          title,
          amountLine: `${formatCurrencyCents(allocatedCents)} rolled into ${target}'s ${category[0].toUpperCase()}${category.slice(1)}`,
          detailLine: "You finished the month under plan.",
        }
      }

      if (allocations.length === 1) {
        return {
          title,
          amountLine: `${formatCurrencyCents(allocatedCents)} moved to ${allocations[0].fund_name?.trim() || getAllocationTypeLabel(allocations[0].allocation_type).toLowerCase()}`,
          detailLine: "You finished the month under plan.",
        }
      }

      return {
        title,
        amountLine: `${formatCurrencyCents(allocatedCents)} assigned`,
        detailLine: "You finished the month under plan.",
      }
    }

    return {
      title,
      amountLine: unallocatedCents > 0 ? `${formatCurrencyCents(unallocatedCents)} kept as buffer` : "No extra money was assigned",
      detailLine: "You finished the month under plan.",
    }
  }

  if (outcome === "over") {
    return {
      title,
      amountLine: `${formatCurrencyCents(varianceCents)} over plan recorded`,
      detailLine: "This month finished over plan.",
    }
  }

  return {
    title,
    amountLine: "Month landed on plan",
    detailLine: "Everything closed exactly on budget.",
  }
}

/** A closeout write lost a race: the month or its budget changed on another device since it was read. */
export function isCloseoutConflict(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { status?: unknown }).status === 409
}

export function closeoutConflictMessage(monthLabel: string): string {
  return `${monthLabel} was changed on another device. This now shows the latest; check it and try again.`
}

/** Under each allocation in the closeout tray: what that choice does with the money, plainly. */
export function getAllocationTypeEffect(type: MonthCloseoutAllocationType, rollover?: { targetMonthLabel: string; category: string }): string {
  switch (type) {
    case "fund":
      return "Adds this to the fund's balance."
    case "buffer":
      return "Stays unassigned in your accounts."
    case "rollover":
      return rollover?.category
        ? `Adds this to ${rollover.targetMonthLabel}'s ${rollover.category[0].toUpperCase()}${rollover.category.slice(1)} budget.`
        : "Adds this to next month's budget."
    default:
      return "Recorded on the closeout only. No money moves between funds."
  }
}

/** The fund "Add to savings" starts on: the last fund picked on this device if still active, else the first active one. */
export function defaultCloseoutFundId(activeFundIds: string[], lastFundId: string): string {
  return activeFundIds.includes(lastFundId) ? lastFundId : activeFundIds[0] ?? ""
}
