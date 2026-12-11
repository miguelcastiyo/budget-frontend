// The Insights range control: a period length (one month, 3 or 6 months, or a
// calendar year) that ends at an anchor month, stepped back and forward by its
// own length. It never steps past the period that holds today.

export type InsightsPeriodKind = "month" | "3m" | "6m" | "year"

export interface InsightsPeriod {
  kind: InsightsPeriodKind
  // YYYY-MM: the last month of the period (December for a year).
  end: string
}

export const insightsPeriodKinds: { kind: InsightsPeriodKind; label: string }[] = [
  { kind: "month", label: "Month" },
  { kind: "3m", label: "3M" },
  { kind: "6m", label: "6M" },
  { kind: "year", label: "Year" },
]

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

function monthIndex(month: string): number {
  const [year, number] = month.split("-").map(Number)
  return year * 12 + number - 1
}

function monthFromIndex(index: number): string {
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`
}

function lastDay(month: string): string {
  const [year, number] = month.split("-").map(Number)
  return `${month}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, "0")}`
}

function length(kind: InsightsPeriodKind): number {
  return kind === "month" ? 1 : kind === "3m" ? 3 : kind === "6m" ? 6 : 12
}

// The period of this kind that holds today.
export function currentInsightsPeriod(kind: InsightsPeriodKind, today: string): InsightsPeriod {
  return { kind, end: kind === "year" ? `${today.slice(0, 4)}-12` : today.slice(0, 7) }
}

// Switching length keeps the period ending where it ends now, within the year
// for Year.
export function switchInsightsPeriod(period: InsightsPeriod, kind: InsightsPeriodKind, today: string): InsightsPeriod {
  if (kind === "year") return { kind, end: `${period.end.slice(0, 4)}-12` }
  if (period.kind === "year") {
    const current = today.slice(0, 7)
    return { kind, end: period.end.slice(0, 4) === current.slice(0, 4) ? current : period.end }
  }
  return { kind, end: period.end }
}

export function insightsPeriodRange(period: InsightsPeriod): { date_from: string; date_to: string } {
  const first = monthFromIndex(monthIndex(period.end) - length(period.kind) + 1)
  return { date_from: `${first}-01`, date_to: lastDay(period.end) }
}

export function stepInsightsPeriod(period: InsightsPeriod, direction: -1 | 1): InsightsPeriod {
  return { kind: period.kind, end: monthFromIndex(monthIndex(period.end) + direction * length(period.kind)) }
}

export function canStepInsightsPeriodForward(period: InsightsPeriod, today: string): boolean {
  return insightsPeriodRange(period).date_to < today
}

export function insightsPeriodLabel(period: InsightsPeriod): string {
  const { date_from: from } = insightsPeriodRange(period)
  const endYear = period.end.slice(0, 4)
  const endMonth = Number(period.end.slice(5, 7)) - 1
  if (period.kind === "year") return endYear
  if (period.kind === "month") return `${MONTH_NAMES[endMonth]} ${endYear}`
  const startYear = from.slice(0, 4)
  const startMonth = MONTHS[Number(from.slice(5, 7)) - 1]
  return startYear === endYear ? `${startMonth} – ${MONTHS[endMonth]} ${endYear}` : `${startMonth} ${startYear} – ${MONTHS[endMonth]} ${endYear}`
}
