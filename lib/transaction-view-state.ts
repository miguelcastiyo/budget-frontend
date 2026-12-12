import { CATEGORIES, MARKS, type ActivityFilters, type ActivityWhen, type SearchScope } from "@/lib/domain/financial/activity"
import type { Category, TransactionMark } from "@/lib/domain/financial/app-types"

// Activity's last view in this tab, brought back only when the nav links with ?resume=1.
const storageKeyPrefix = "budget:transactions:view:v2:"
const whens: ActivityWhen[] = ["month", "last_30_days", "this_year", "all", "custom"]
const MONTH = /^\d{4}-\d{2}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

export interface TransactionViewState {
  month: string
  filters: ActivityFilters
  searchQuery: string
  searchScope: SearchScope
}

function getStorageKey(userId: string): string {
  return `${storageKeyPrefix}${encodeURIComponent(userId)}`
}

function getSessionStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null
  }

  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
}

function isFilters(value: unknown): value is ActivityFilters {
  if (!isRecord(value)) return false
  const custom = value.custom
  return (
    typeof value.when === "string" && whens.includes(value.when as ActivityWhen) &&
    (custom === null || (isRecord(custom) && typeof custom.from === "string" && DATE.test(custom.from) && typeof custom.to === "string" && DATE.test(custom.to))) &&
    (value.sort === "date_desc" || value.sort === "date_asc") &&
    isStringArray(value.categories) && value.categories.every((item) => CATEGORIES.includes(item as Category)) &&
    isStringArray(value.tagIds) &&
    isStringArray(value.cardIds) &&
    isStringArray(value.contextIds) &&
    isStringArray(value.marks) && value.marks.every((item) => MARKS.includes(item as TransactionMark))
  )
}

function isTransactionViewState(value: unknown): value is TransactionViewState {
  return (
    isRecord(value) &&
    typeof value.month === "string" && MONTH.test(value.month) &&
    isFilters(value.filters) &&
    typeof value.searchQuery === "string" &&
    (value.searchScope === "month" || value.searchScope === "all")
  )
}

export function readTransactionViewState(userId: string): TransactionViewState | null {
  const storage = getSessionStorage()
  if (!storage || !userId) {
    return null
  }

  try {
    const serialized = storage.getItem(getStorageKey(userId))
    if (!serialized) {
      return null
    }

    const parsed: unknown = JSON.parse(serialized)
    if (isTransactionViewState(parsed)) {
      return parsed
    }

    storage.removeItem(getStorageKey(userId))
  } catch {
    // Ignore inaccessible or malformed session state and start with defaults.
  }

  return null
}

export function hasTransactionViewState(userId: string): boolean {
  return readTransactionViewState(userId) !== null
}

export function writeTransactionViewState(userId: string, state: TransactionViewState): void {
  const storage = getSessionStorage()
  if (!storage || !userId) {
    return
  }

  try {
    storage.setItem(getStorageKey(userId), JSON.stringify(state))
  } catch {
    // Filter persistence is best-effort and must not interrupt the page.
  }
}

export function clearTransactionViewStates(): void {
  const storage = getSessionStorage()
  if (!storage) {
    return
  }

  try {
    const keysToRemove: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key?.startsWith(storageKeyPrefix)) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach((key) => storage.removeItem(key))
  } catch {
    // Cleanup is best-effort when browser storage is unavailable.
  }
}
