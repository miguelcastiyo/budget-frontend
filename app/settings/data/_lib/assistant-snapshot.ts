// Copy for AI: the pure rules of the sheet on Settings > Import & export. Which dates a snapshot covers,
// its file name, and the size line. Checked by `npm run test:assistant-snapshot`.

import { monthDateRange } from "@/lib/domain/financial/clock"
import { monthsFrom } from "@/lib/domain/financial/insights-history"
import { addMonths } from "@/lib/month-labels"
import { pluralize } from "./import-export"

export type SnapshotScope = "all" | "context"
export type SnapshotRange = "3m" | "6m" | "year" | "custom"

/** The longest range a snapshot covers, so a paste stays a reasonable size. */
export const SNAPSHOT_MAX_MONTHS = 24

export const SNAPSHOT_SCOPES: Array<{ value: SnapshotScope; label: string }> = [
  { value: "all", label: "All spending" },
  { value: "context", label: "One context" },
]

export const SNAPSHOT_RANGES: Array<{ value: SnapshotRange; label: string }> = [
  { value: "3m", label: "3 months" },
  { value: "6m", label: "6 months" },
  { value: "year", label: "This year" },
  { value: "custom", label: "Pick dates" },
]

/**
 * The dates a range covers, or why it can't run yet. Presets end with this month, like the Insights
 * periods, so this month's upcoming bills show. `today` is a local YYYY-MM-DD.
 */
export function snapshotRangeDates(range: SnapshotRange, from: string, to: string, today: string): { from: string; to: string } | { error: string } {
  const month = today.slice(0, 7)
  const end = monthDateRange(month).to
  if (range === "3m") return { from: `${addMonths(month, -2)}-01`, to: end }
  if (range === "6m") return { from: `${addMonths(month, -5)}-01`, to: end }
  if (range === "year") return { from: `${today.slice(0, 4)}-01-01`, to: end }
  if (!from || !to) return { error: "Pick both dates." }
  if (from > to) return { error: "The first date needs to be on or before the second." }
  if (to > end) return { error: "The last date can’t be after this month." }
  if (monthsFrom(from, to).length > SNAPSHOT_MAX_MONTHS) return { error: `Pick ${SNAPSHOT_MAX_MONTHS} months or fewer.` }
  return { from, to }
}

/** A context's span, or why it can't be used: a context with no transactions has nothing to show. */
export function snapshotContextDates(context: { firstDate: string | null; lastDate: string | null } | undefined): { from: string; to: string } | { error: string } {
  if (!context) return { error: "Pick a context." }
  if (!context.firstDate || !context.lastDate) return { error: "This context has no transactions yet." }
  return { from: context.firstDate, to: context.lastDate }
}

export function snapshotFileName(today: string): string {
  return `budget-snapshot-${today}.md`
}

/** "412 transactions · about 48 KB", or "Summary only · about 6 KB". */
export function snapshotSizeLine(result: { transactionCount: number; bytes: number }, includeTransactions: boolean): string {
  const size = `about ${Math.max(1, Math.round(result.bytes / 1024))} KB`
  return includeTransactions ? `${pluralize(result.transactionCount, "transaction")} · ${size}` : `Summary only · ${size}`
}
