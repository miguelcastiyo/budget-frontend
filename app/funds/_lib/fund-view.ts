// Pure helpers for the Funds screens: money parsing, how a fund is presented and grouped,
// entry labels, the balance breakdown, and the form state for the fund and entry dialogs.
import type { CreateFundEntryRequest, FundBudgetTracking, FundDetail, FundEntry, FundEntryDirection, FundEntryType, FundListItem } from "@/lib/api/types"
import { toIsoDate } from "@/lib/date-filters"

export type FundsFilter = "active" | "archived"
export type FundActionMode = "create" | "edit"
export type EntryActionMode = "create" | "edit"
export type EntryIntent = "add" | "use"
export type FundPresentationState = "open_ended" | "not_started" | "in_progress" | "goal_reached"

export interface FundGroup {
  key: string
  label: string
  funds: FundListItem[]
}

export const fundFilterOptions: Array<{ value: FundsFilter; label: string }> = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
]

export const budgetTrackingOptions: Array<{ value: FundBudgetTracking; label: string; helper: string }> = [
  {
    value: "fund_only",
    label: "Fund only",
    helper: "Moves money in the fund ledger without adding budget spend.",
  },
  {
    value: "create_transaction",
    label: "Create savings transaction",
    helper: "Adds the fund entry and creates a real savings transaction.",
  },
  {
    value: "link_existing_transaction",
    label: "Link existing savings transaction",
    helper: "Attach this fund contribution to a transaction you already entered.",
  },
]

export const NO_CARD_SELECT_VALUE = "__none__"
export const monthPickerMonths = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

export function parseAmount(value: string | null | undefined): number {
  const amount = Number.parseFloat(value ?? "")
  return Number.isFinite(amount) ? amount : 0
}

export function moneyToCents(value: string | number | null | undefined): number {
  const normalized = String(value ?? "0").trim().replace(/[$,]/g, "")
  const match = normalized.match(/^(-)?(\d+)(?:\.(\d{0,2})\d*)?$/)

  if (!match) {
    return 0
  }

  const sign = match[1] ? -1 : 1
  const dollars = Number.parseInt(match[2] ?? "0", 10)
  const cents = Number.parseInt((match[3] ?? "").padEnd(2, "0"), 10)

  return sign * (dollars * 100 + cents)
}

export function numberLabel(value: number, singular: string, plural = `${singular}s`): string {
  return `${value} ${value === 1 ? singular : plural}`
}

export function stateCountLabel(value: number, singular: string, plural = `${singular}s`): string | null {
  return value > 0 ? numberLabel(value, singular, plural) : null
}

export function getFundPresentationState(fund: FundListItem): FundPresentationState {
  if (fund.goal_amount === null) {
    return "open_ended"
  }

  const balanceCents = moneyToCents(fund.current_balance)
  const goalCents = moneyToCents(fund.goal_amount)

  if (balanceCents <= 0) {
    return "not_started"
  }

  if (balanceCents >= goalCents) {
    return "goal_reached"
  }

  return "in_progress"
}

export function sortWorkingFunds(funds: FundListItem[]): FundListItem[] {
  return funds
    .map((fund, index) => ({ fund, index }))
    .sort((left, right) => {
      const leftTarget = left.fund.target_month
      const rightTarget = right.fund.target_month

      if (leftTarget && rightTarget && leftTarget !== rightTarget) {
        return leftTarget.localeCompare(rightTarget)
      }

      if (leftTarget && !rightTarget) {
        return -1
      }

      if (!leftTarget && rightTarget) {
        return 1
      }

      return left.index - right.index
    })
    .map(({ fund }) => fund)
}

export function groupActiveFunds(funds: FundListItem[]): FundGroup[] {
  const workingTowardGoals: FundListItem[] = []
  const openEnded: FundListItem[] = []
  const goalsReached: FundListItem[] = []

  funds.forEach((fund) => {
    const state = getFundPresentationState(fund)

    if (state === "open_ended") {
      openEnded.push(fund)
    } else if (state === "goal_reached") {
      goalsReached.push(fund)
    } else {
      workingTowardGoals.push(fund)
    }
  })

  return [
    { key: "in_progress", label: "In progress", funds: sortWorkingFunds(workingTowardGoals) },
    { key: "open_ended", label: "Open-ended", funds: openEnded },
    { key: "goal_reached", label: "Goals reached", funds: goalsReached },
  ].filter((group) => group.funds.length > 0)
}

export function activeFundStateSummary(funds: FundListItem[]): string {
  const counts = funds.reduce(
    (result, fund) => {
      const state = getFundPresentationState(fund)

      if (state === "open_ended") {
        result.openEnded += 1
      } else if (state === "goal_reached") {
        result.goalsReached += 1
      } else {
        result.inProgress += 1
      }

      return result
    },
    { inProgress: 0, openEnded: 0, goalsReached: 0 }
  )
  const labels = [
    stateCountLabel(counts.inProgress, "in progress", "in progress"),
    stateCountLabel(counts.openEnded, "ongoing", "ongoing"),
    stateCountLabel(counts.goalsReached, "goal reached", "goals reached"),
  ].filter((label): label is string => Boolean(label))

  return labels.length > 0 ? labels.join(" · ") : "0 active"
}

export function entryTypeLabel(entry: FundEntry): string {
  if (entry.source_type === "month_closeout") {
    return "Month closeout"
  }
  if (entry.source_type === "transaction") {
    return entry.direction === "in" ? "Savings transaction" : "Transaction-linked use"
  }
  if (entry.entry_type === "starting_balance") {
    return "Starting balance"
  }
  if (entry.entry_type === "adjustment") {
    return "Adjustment"
  }
  return entry.direction === "in" ? "Added money" : "Used money"
}

export function fundProgressWidth(percent: string | null): string {
  const numeric = parseAmount(percent)
  return `${Math.max(0, Math.min(numeric, 100))}%`
}

export function hasPositiveAmount(value: string | number | null | undefined): boolean {
  return parseAmount(String(value ?? "")) > 0
}

export function canEditEntry(entry: FundEntry): boolean {
  return entry.source_type === "manual" || entry.source_type === "starting_balance" || entry.source_type === "correction"
}

export function buildBalanceBreakdownRows(fund: FundDetail, entries: FundEntry[]) {
  const manualContributionTotal = entries
    .filter((entry) => entry.source_type === "manual" && entry.direction === "in")
    .reduce((sum, entry) => sum + parseAmount(entry.amount), 0)
  const linkedContributionTotal = parseAmount(fund.source_breakdown.transaction)
  const contributionTotal = manualContributionTotal + linkedContributionTotal
  const withdrawalTotal = entries
    .filter((entry) => entry.direction === "out")
    .reduce((sum, entry) => sum + parseAmount(entry.amount), 0)

  return [
    { label: "Starting balance", amount: parseAmount(fund.source_breakdown.starting_balance) },
    { label: "Contributions", amount: contributionTotal },
    { label: "Withdrawals", amount: -withdrawalTotal },
    { label: "Month closeouts", amount: parseAmount(fund.source_breakdown.month_closeout) },
    { label: "Corrections", amount: parseAmount(fund.source_breakdown.correction) },
  ].filter((row) => row.amount !== 0)
}

export function buildEntryPayload(values: EntryFormState, intent: EntryIntent): CreateFundEntryRequest {
  const isOutflow = intent === "use"
  const entryType: FundEntryType = isOutflow ? "withdrawal" : values.entry_type
  const direction: FundEntryDirection = isOutflow ? "out" : "in"

  return {
    entry_date: values.entry_date,
    entry_type: entryType,
    direction,
    amount: values.amount,
    source_type: values.source_type,
    note: values.note.trim() || null,
    budget_tracking: isOutflow ? "fund_only" : values.budget_tracking,
    transaction_id: values.budget_tracking === "link_existing_transaction" ? values.transaction_id || null : null,
    transaction:
      values.budget_tracking === "create_transaction"
        ? {
            expense: values.transaction_expense.trim(),
            tag_id: values.transaction_tag_id,
            card_id: values.transaction_card_id || null,
            notes: values.transaction_notes.trim() || null,
          }
        : null,
  }
}

export interface FundFormState {
  name: string
  goal_amount: string
  target_month: string
  notes: string
  starting_balance: string
}

export interface EntryFormState {
  entry_date: string
  entry_type: FundEntryType
  amount: string
  source_type: "manual" | "transaction" | "starting_balance" | "correction"
  note: string
  budget_tracking: FundBudgetTracking
  transaction_id: string
  transaction_expense: string
  transaction_tag_id: string
  transaction_card_id: string
  transaction_notes: string
}

export function getDefaultFundFormState(): FundFormState {
  return {
    name: "",
    goal_amount: "",
    target_month: "",
    notes: "",
    starting_balance: "",
  }
}

export function getFundFormState(fund?: FundListItem | FundDetail | null): FundFormState {
  if (!fund) {
    return getDefaultFundFormState()
  }

  return {
    name: fund.name,
    goal_amount: fund.goal_amount ?? "",
    target_month: fund.target_month ?? "",
    notes: fund.notes ?? "",
    starting_balance: "",
  }
}

export function getEntryFormState(entry?: FundEntry | null, intent: EntryIntent = "add"): EntryFormState {
  return {
    entry_date: entry?.entry_date ?? toIsoDate(new Date()),
    entry_type: entry?.entry_type ?? (intent === "use" ? "withdrawal" : "contribution"),
    amount: entry?.amount ?? "",
    source_type:
      entry?.source_type === "month_closeout"
        ? "manual"
        : (entry?.source_type ?? (intent === "use" ? "manual" : "manual")),
    note: entry?.note ?? "",
    budget_tracking: "fund_only",
    transaction_id: "",
    transaction_expense: "",
    transaction_tag_id: "",
    transaction_card_id: "",
    transaction_notes: "",
  }
}
