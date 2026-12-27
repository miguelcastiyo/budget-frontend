export type MoneyCents = number

const MONEY_PATTERN = /^-?\d+(?:\.\d{1,2})?$/

export function parseMoneyCents(value: string | number): MoneyCents {
  const text = typeof value === "number" ? value.toFixed(2) : value.trim().replace(/,/g, "")
  if (!MONEY_PATTERN.test(text)) throw new Error("VALIDATION_FAILED")
  const negative = text.startsWith("-")
  const unsigned = negative ? text.slice(1) : text
  const [whole, fraction = ""] = unsigned.split(".")
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"))
  if (!Number.isSafeInteger(cents)) throw new Error("VALIDATION_FAILED")
  return negative ? -cents : cents
}

/** Strict form/input parser. Returns null instead of throwing for UI fields. */
export function tryParseMoneyCents(value: string | number | null | undefined): MoneyCents | null {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return null
  try { return parseMoneyCents(value) } catch { return null }
}

/**
 * An amount from a stored record, in cents, or null when there is none that can be read. The app writes whole
 * cents (`amount_cents`); records copied from the old server hold dollars instead (`amount: "12.50"`). Pass both
 * fields: cents are only ever read as cents and dollars as dollars, and dollars count when cents are missing.
 */
export function storedMoneyCents(cents: unknown, dollars?: unknown): MoneyCents | null {
  const stored = typeof cents === "number" || (typeof cents === "string" && cents.trim() !== "") ? Math.round(Number(cents)) : NaN
  if (Number.isSafeInteger(stored)) return stored
  if (typeof dollars !== "number" && typeof dollars !== "string") return null
  const parsed = tryParseMoneyCents(dollars)
  if (parsed !== null) return parsed
  // More than two decimals ("12.3450"): rounded to the nearest cent.
  const long = /^(-?)(\d+)\.(\d{2})(\d)\d*$/.exec(String(dollars).trim())
  if (!long) return null
  const size = Number(long[2]) * 100 + Number(long[3]) + (Number(long[4]) >= 5 ? 1 : 0)
  return Number.isSafeInteger(size) ? (long[1] ? -size : size) : null
}

/** A stored amount in cents, or 0 when it is missing or unreadable: for totals and comparisons, not for forms. */
export function centsOrZero(value: string | number | null | undefined): MoneyCents {
  return tryParseMoneyCents(value) ?? 0
}

/**
 * Whether the last comma isn't followed by exactly three digits. Commas only group thousands ("1,250", "1,250.00"),
 * so "12,50" must be refused: dropping its comma would make it 1250.
 */
export function hasMisplacedComma(value: string): boolean {
  return /,(?!\d{3}(?:\.|$))[^,]*$/.test(value)
}

/**
 * Money a person typed into a plain text field: "$1,250.50", " 12 ", "12.5", ".5", "12.". `$`, commas and
 * spaces are ignored; at most two decimals; no sign. Empty or anything else ("12.345", "12,50", "1.2.3",
 * "-5", "abc") is null, so the field can say the amount isn't valid instead of reading it as $0. Use it for
 * every typed amount; `AmountInput` only ever produces text this accepts.
 */
export function parseTypedMoneyCents(value: string | null | undefined): MoneyCents | null {
  const compact = String(value ?? "").replace(/[$\s]/g, "")
  if (hasMisplacedComma(compact)) return null
  const text = compact.replace(/,/g, "")
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(text)) return null
  return tryParseMoneyCents(text.startsWith(".") ? `0${text}` : text.replace(/\.$/, ""))
}

/** The hint under a typed amount that doesn't parse. */
export const TYPED_MONEY_HINT = "Enter an amount like 25 or 25.50."

/** Permissive parser for display-only API and legacy values. */
export function parseDisplayMoney(value: string | number | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value ?? "").replace(/[$,]/g, ""))
  return Number.isFinite(parsed) ? parsed : 0
}

/** Permissive display parser in cents: `parseDisplayMoney` rounded to the nearest cent. */
export function parseDisplayMoneyCents(value: string | number | null | undefined): MoneyCents {
  return Math.round(parseDisplayMoney(value) * 100)
}

export function formatMoneyCents(cents: MoneyCents): string {
  if (!Number.isSafeInteger(cents)) throw new Error("VALIDATION_FAILED")
  const negative = cents < 0
  const absolute = Math.abs(cents)
  return `${negative ? "-" : ""}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`
}

export function roundHalfUp(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator <= 0) throw new Error("VALIDATION_FAILED")
  const sign = numerator < 0 ? -1 : 1
  const absolute = Math.abs(numerator)
  return sign * Math.floor((absolute * 2 + denominator) / (2 * denominator))
}

export function allocateByPercent(incomeCents: MoneyCents, percentHundredths: number[]): MoneyCents[] {
  if (percentHundredths.length === 0) return []
  const values = percentHundredths.map((percent) => roundHalfUp(incomeCents * percent, 10000))
  const remainder = incomeCents - values.reduce((sum, value) => sum + value, 0)
  values[values.length - 1] += remainder
  return values
}
