// Copy for AI: the pure rules of the sheet on Settings > Import & export. What a snapshot covers, the
// words under the choices, and the file name. Checked by `npm run test:assistant-snapshot`.

import { monthDateRange } from "@/lib/domain/financial/clock"
import { addMonths, monthAbbr } from "@/lib/month-labels"
import { pluralize } from "./import-export"

/** The periods match the Insights tabs (3M, 6M, Year); Context is one trip or event. */
export type SnapshotCover = "3m" | "6m" | "year" | "context"

export const SNAPSHOT_COVERS: Array<{ value: SnapshotCover; label: string }> = [
  { value: "3m", label: "3M" },
  { value: "6m", label: "6M" },
  { value: "year", label: "Year" },
  { value: "context", label: "Context" },
]

/**
 * The dates a period covers, the way Insights counts them: 3M and 6M end with this month, Year is this
 * calendar year. `today` is a local YYYY-MM-DD.
 */
export function snapshotPeriodDates(cover: Exclude<SnapshotCover, "context">, today: string): { from: string; to: string } {
  const month = today.slice(0, 7)
  if (cover === "year") return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` }
  return { from: `${addMonths(month, cover === "3m" ? -2 : -5)}-01`, to: monthDateRange(month).to }
}

/** A context's span, or why it can't be used: a context with no transactions has nothing to show. */
export function snapshotContextDates(context: { firstDate: string | null; lastDate: string | null } | undefined): { from: string; to: string } | { error: string } {
  if (!context) return { error: "Pick a context." }
  if (!context.firstDate || !context.lastDate) return { error: "This context has no transactions yet." }
  return { from: context.firstDate, to: context.lastDate }
}

/** "Jul 1 – Dec 31, 2026", "Nov 1, 2025 – Apr 30, 2026", or "Oct 10, 2026" for one day. */
export function snapshotDatesLabel(from: string, to: string): string {
  const day = (iso: string) => `${monthAbbr(iso.slice(0, 7))} ${Number(iso.slice(8, 10))}`
  if (from === to) return `${day(from)}, ${from.slice(0, 4)}`
  return from.slice(0, 4) === to.slice(0, 4) ? `${day(from)} – ${day(to)}, ${to.slice(0, 4)}` : `${day(from)}, ${from.slice(0, 4)} – ${day(to)}, ${to.slice(0, 4)}`
}

/** What the assistant gets, in one sentence, so nobody has to open the file to find out. */
export function snapshotContentsLine(cover: SnapshotCover, includeTransactions: boolean, transactionCount: number): string {
  const parts = cover === "context" ? ["its total", "spending by tag", "funds"] : ["monthly budgets", "spending by tag", "bills", "funds"]
  if (includeTransactions) parts.push(pluralize(transactionCount, "transaction"))
  const last = parts.pop()
  return `Includes ${parts.length ? `${parts.join(", ")} and ${last}` : last}`
}

/** "about 48 KB", to follow the contents line. */
export function snapshotSizeLabel(bytes: number): string {
  return `about ${Math.max(1, Math.round(bytes / 1024))} KB`
}

export function snapshotFileName(today: string): string {
  return `budget-snapshot-${today}.md`
}
