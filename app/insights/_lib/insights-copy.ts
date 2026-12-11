// Words for the Insights headline. Amounts are in dollars as the API gives them.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

const short = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`

/** "Dec 1–11", "Oct 1 – Dec 11", or "Nov 28, 2025 – Jan 3, 2026". */
export function dateWindowLabel(from: string, to: string): string {
  if (from.slice(0, 7) === to.slice(0, 7)) return from === to ? short(from) : `${short(from)}–${Number(to.slice(8, 10))}`
  if (from.slice(0, 4) === to.slice(0, 4)) return `${short(from)} – ${short(to)}`
  return `${short(from)}, ${from.slice(0, 4)} – ${short(to)}, ${to.slice(0, 4)}`
}

export function headlineLabel(input: { from: string; to: string; through: string | null; status: "current" | "past" | "upcoming"; singleMonth: boolean }): string {
  if (input.status === "current" && input.through) return `Spent so far, ${dateWindowLabel(input.from, input.through)}`
  if (input.singleMonth) return `Spent in ${MONTH_NAMES[Number(input.from.slice(5, 7)) - 1]}`
  return `Spent, ${dateWindowLabel(input.from, input.to)}`
}

// Within this much of usual reads as "about your usual": 5%, and at least $5.
export function closeToUsual(spent: number, usual: number): boolean {
  return Math.abs(spent - usual) <= Math.max(5, usual * 0.05)
}

export type UsualComparison = { kind: "same" } | { kind: "less" | "more"; amount: number }

export function compareWithUsual(spent: number, usual: number): UsualComparison {
  if (closeToUsual(spent, usual)) return { kind: "same" }
  return { kind: spent < usual ? "less" : "more", amount: Math.abs(spent - usual) }
}

/** "Usual is your average for the same days (1–11) of the last 3 months." */
export function usualExplanation(input: { throughDay: number | null; months: number }): string {
  if (input.throughDay == null) return input.months === 1 ? "Usual is what you spent the month before." : `Usual is your average month over the ${input.months} months before.`
  const days = input.throughDay === 1 ? "day 1" : `the same days (1–${input.throughDay})`
  return input.months === 1 ? `Usual is what you spent on ${days} of last month.` : `Usual is your average for ${days} of the last ${input.months} months.`
}

/** "6 transactions · usually 3". */
export function changeDetail(count: number, usualCount: number, status: "current" | "past" | "upcoming"): string {
  const transactions = `${count} transaction${count === 1 ? "" : "s"}`
  if (usualCount === 0) return `${transactions} · new this month`
  if (count === 0) return status === "current" ? `None so far · usually ${usualCount}` : `None · usually ${usualCount}`
  return `${transactions} · usually ${usualCount}`
}
