// Short values shown beside each row of the Settings hub. Pure: the page reads the
// unlocked Vault and passes the results in; a row whose read failed gets null.
import { formatSavingsCurrency } from "@/lib/formatters"
import type { BudgetSettings, DataRunItem, RecurringExpensesResponse } from "./app-types"

function percentLabel(value: string | null | undefined): string | null {
  if (value == null || value === "") return null
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  return String(Math.round(num * 100) / 100)
}

export interface BudgetSplitLike {
  monthly_income: string
  allocation_mode: BudgetSettings["allocation_mode"]
  needs_percent?: string | null
  wants_percent?: string | null
  savings_percent?: string | null
}

/** "$9,100 · 50/30/20" in percent mode, "$9,100" in amount mode. */
export function budgetSummary(settings: BudgetSplitLike): string {
  const income = formatSavingsCurrency(settings.monthly_income)
  if (settings.allocation_mode !== "percent") return income
  const parts = [settings.needs_percent, settings.wants_percent, settings.savings_percent].map(percentLabel)
  if (parts.some((part) => part === null)) return income
  return `${income} · ${parts.join("/")}`
}

/** "13 · $3,096/mo"; "None" with no recurring items this month. */
export function recurringSummary(response: Pick<RecurringExpensesResponse, "items_count" | "committed_total">): string {
  if (!response.items_count) return "None"
  return `${response.items_count} · ${formatSavingsCurrency(response.committed_total)}/mo`
}

export function countSummary(count: number): string {
  return count === 0 ? "None" : String(count)
}

/** "Last import Dec 3", with the year when it isn't this year; null with no imports. */
export function lastImportSummary(runs: Pick<DataRunItem, "type" | "status" | "created_at">[], now = new Date()): string | null {
  const latest = runs
    .filter((run) => run.type === "import" && run.status !== "failed" && run.created_at)
    .map((run) => new Date(run.created_at))
    .filter((date) => !Number.isNaN(date.getTime()))
    .sort((a, b) => b.getTime() - a.getTime())[0]
  if (!latest) return null
  const sameYear = latest.getFullYear() === now.getFullYear()
  const label = latest.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" })
  return `Last import ${label}`
}
