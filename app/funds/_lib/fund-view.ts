// Pure helpers for the Funds dialogs: amount parsing, ordering goals by target month,
// which entries can be edited, and the form state and payloads for the fund and entry dialogs.
import type { CreateFundEntryRequest, FundDetail, FundEntry, FundEntryType, FundListItem } from "@/lib/domain/financial/app-types"
import { toIsoDate } from "@/lib/date-filters"

export type FundActionMode = "create" | "edit"
export type EntryActionMode = "create" | "edit"
export type EntryIntent = "add" | "use"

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

export function canEditEntry(entry: FundEntry): boolean {
  return entry.source_type === "manual" || entry.source_type === "starting_balance" || entry.source_type === "correction"
}

/** Entries with a menu: the editable ones, and moves between funds, which can only be deleted (both sides go). */
export function canDeleteEntry(entry: FundEntry): boolean {
  return canEditEntry(entry) || entry.source_type === "transfer"
}

/** The Savings transaction Add money logs when it counts in the budget. */
export function addMoneyPayload(values: EntryFormState, fundName: string, tagId: string): CreateFundEntryRequest {
  return {
    entry_date: values.entry_date,
    entry_type: "contribution",
    direction: "in",
    amount: values.amount,
    source_type: "manual",
    note: values.note.trim() || null,
    budget_tracking: "create_transaction",
    transaction_id: null,
    transaction: { expense: `${fundName} transfer`, tag_id: tagId, card_id: null, notes: values.note.trim() || null },
  }
}

/** Linking a Savings transaction already logged: its amount and date become the entry's. */
export function linkPayload(values: EntryFormState): CreateFundEntryRequest {
  return {
    entry_date: values.entry_date,
    entry_type: "contribution",
    direction: "in",
    amount: values.amount,
    source_type: "manual",
    note: values.note.trim() || null,
    budget_tracking: "link_existing_transaction",
    transaction_id: values.transaction_id,
    transaction: null,
  }
}

/**
 * The tag to preselect: the one on the most recent transaction in these categories whose tag
 * still exists. For Savings with no history, a tag named like "Savings", else none.
 */
export function lastTagFor(transactions: Array<{ date: string; category: string; tagId: string | null; isDeleted?: boolean }>, categories: string[], tags: Array<{ id: string; name: string }>): string | null {
  const known = new Set(tags.map((tag) => tag.id))
  const recent = transactions
    .filter((item) => !item.isDeleted && categories.includes(item.category) && item.tagId && known.has(item.tagId))
    .sort((a, b) => b.date.localeCompare(a.date))[0]
  if (recent?.tagId) return recent.tagId
  if (categories.includes("savings")) return tags.find((tag) => /saving/i.test(tag.name))?.id ?? null
  return null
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
  note: string
  /** Add money: log a Savings transaction. Use money: log the spending. On by default. */
  counted: boolean
  /** Use money: what the money was for (the spending transaction's description). */
  description: string
  category: "needs" | "wants"
  tag_id: string
  /** Add money: the Savings transaction to link instead of logging a new one. */
  transaction_id: string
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
    note: entry?.note ?? "",
    counted: true,
    description: "",
    category: "needs",
    tag_id: "",
    transaction_id: "",
  }
}
