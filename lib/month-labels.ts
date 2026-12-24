// Month and day words from "2026-12" and "2026-12-03" strings. They read the digits, never a Date,
// so no time zone can move a day. Each feature names these its own way; this is the one copy.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

/** "December" from "2026-12" (or "2026-12-03"). */
export function monthName(month: string): string {
  return MONTHS[Number(month.slice(5, 7)) - 1] ?? month
}

/** "Dec" from "2026-12". */
export function monthAbbr(month: string): string {
  return MONTHS[Number(month.slice(5, 7)) - 1]?.slice(0, 3) ?? month
}

/** "December 2026" from "2026-12". */
export function monthAndYear(month: string): string {
  return `${monthName(month)} ${month.slice(0, 4)}`
}

/** "Dec 2026" from "2026-12". */
export function monthAbbrAndYear(month: string): string {
  return `${monthAbbr(month)} ${month.slice(0, 4)}`
}

/** "December" when `month` falls in the year of `relativeTo`, else "December 2025". */
export function monthInYear(month: string, relativeTo: string): string {
  return month.slice(0, 4) === relativeTo.slice(0, 4) ? monthName(month) : monthAndYear(month)
}

/** "Dec 3" from "2026-12-03". */
export function dayShort(date: string): string {
  return `${monthAbbr(date)} ${Number(date.slice(8, 10))}`
}

/** "2027-02" from "2026-12" and 2. */
export function addMonths(month: string, offset: number): string {
  const [year, number] = month.split("-").map(Number)
  const index = year * 12 + (number - 1) + offset
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`
}

/** Whole months from `from` to `to`: 3 from "2026-11" to "2027-02", negative when `to` is earlier. Days are ignored. */
export function monthsBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = from.split("-").map(Number)
  const [toYear, toMonth] = to.split("-").map(Number)
  return (toYear - fromYear) * 12 + (toMonth - fromMonth)
}

/** "1st", "2nd", "11th", "23rd". */
export function ordinal(day: number): string {
  const tens = day % 100
  if (tens >= 11 && tens <= 13) return `${day}th`
  return `${day}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"}`
}
