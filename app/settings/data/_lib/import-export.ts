import Papa from "papaparse"
import type { Category, CsvImportField, CsvImportMapping, CsvImportTagStrategyEntry, DataRunItem, Tag } from "@/lib/domain/financial/app-types"
import type { CsvImportPlan, CsvRow } from "@/lib/domain/financial/csv"
import { normalizeCsvDate, parseCsvMoneyCents } from "@/lib/domain/financial/csv"

// Import & export, the pure part: reading the file, matching columns, the questions a file raises,
// the wording of the check and of past imports, and export ranges. The page and the sheets render these.

export type ImportStep = "columns" | "questions" | "check"
export const IMPORT_STEPS: Array<{ key: "file" | ImportStep; label: string }> = [
  { key: "file", label: "File" },
  { key: "columns", label: "Columns" },
  { key: "questions", label: "Questions" },
  { key: "check", label: "Check" },
]
export function importStepIndex(step: ImportStep): number {
  return IMPORT_STEPS.findIndex((item) => item.key === step)
}
export function previousImportStep(step: ImportStep): ImportStep | null {
  return step === "check" ? "questions" : step === "questions" ? "columns" : null
}

/** How Needs, Wants and Savings are decided: one for every row, the file's own column as-is, or a group per label in a column. */
export type CategorySetupMode = "value_map" | "default" | "exact_column"

/** Resolve category setup without treating a missing mapping as a default. */
export function resolveImportCategory(mode: CategorySetupMode, sourceValue: string | undefined, valueMap: Record<string, Category>, defaultCategory: Category): string | undefined {
  if (mode === "exact_column") return sourceValue
  const category = mode === "default" ? defaultCategory : sourceValue === undefined ? undefined : valueMap[sourceValue]
  return category === "needs" || category === "wants" || category === "savings" ? category : undefined
}

export const CATEGORY_OPTIONS: Array<{ value: Category; label: string }> = [
  { value: "needs", label: "Needs" },
  { value: "wants", label: "Wants" },
  { value: "savings", label: "Savings" },
]

// ---------- Reading the file ----------

export interface ParsedCsv { headers: string[]; rows: Record<string, string>[] }

/** A file whose quotation marks don't add up. Its message is written for the person importing. */
export class CsvFormatError extends Error {}

/**
 * Reads a comma-separated file. Quoted cells may hold commas, quotes ("") and line breaks; a quotation mark inside
 * an unquoted cell (12" PIZZA) is text. Blank lines and unnamed columns are dropped, and a repeated column name gets
 * a number, so both columns can be chosen. Misplaced or unclosed quotes throw `CsvFormatError`: reading on could
 * merge rows. The separator isn't guessed: files that use ";" often write 12,50 for 12.50, which amounts don't accept.
 */
export function parseCsvText(text: string): ParsedCsv {
  // One kind of line break, so a file that mixes them still splits into rows.
  const source = text.replace(/\r\n?/g, "\n")
  const { data, errors } = Papa.parse<string[]>(source, { delimiter: ",", newline: "\n", skipEmptyLines: "greedy" })
  const quoteError = errors.find((error) => error.type === "Quotes")
  if (quoteError) {
    const line = source.slice(0, quoteError.index ?? 0).split("\n").length
    throw new CsvFormatError(`Line ${line} has a quotation mark that’s missing or out of place. Fix it in the file, then choose it again.`)
  }
  const [headerRow = [], ...rows] = data
  const headers: string[] = []
  const namedColumns = headerRow.flatMap((value, index) => {
    const name = value.trim()
    if (!name) return []
    let header = name
    for (let copy = 2; headers.includes(header); copy += 1) header = `${name} (${copy})`
    headers.push(header)
    return [{ header, index }]
  })
  return { headers, rows: rows.map((values) => Object.fromEntries(namedColumns.map(({ header, index }) => [header, unescapeCsvCell(values[index] ?? "")]))) }
}

/**
 * Undoes `escapeCsvField`: the export puts a ' before a leading = + - or @ so a spreadsheet doesn't run the cell
 * as a formula. Taking it off again lets your own export (or a CSV an assistant wrote from it) import as itself.
 */
export function unescapeCsvCell(value: string): string {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value
}

/** The distinct non-blank values of a column with how often each appears, most common first. */
export function columnValues(rows: Record<string, string>[], header: string | undefined): Array<{ value: string; count: number }> {
  if (!header) return []
  const counts = new Map<string, number>()
  for (const row of rows) {
    const value = row[header]?.trim()
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
}

/** Dates like "11/28" that need a year to be read. */
export function yearlessDates(rows: Record<string, string>[], header: string | undefined): { count: number; example: string | null } {
  if (!header) return { count: 0, example: null }
  const matches = rows.map((row) => row[header]?.trim() ?? "").filter((value) => /^\d{1,2}\/\d{1,2}$/.test(value))
  return { count: matches.length, example: matches[0] ?? null }
}

// ---------- Matching columns ----------

/** The fields a column can fill, in the order the Columns step shows them. `category` is the budget group. */
export type ColumnField = Exclude<CsvImportField, "split_settle" | "split_paid_back_on">
export const MAIN_FIELDS: Array<{ key: ColumnField; label: string; required: boolean; hint?: string }> = [
  { key: "date", label: "Date", required: true },
  { key: "expense", label: "Description", required: true },
  { key: "amount", label: "Amount", required: true },
  { key: "tag", label: "Tag", required: true },
  { key: "card", label: "Card", required: false },
  { key: "notes", label: "Notes", required: false },
]
export const MORE_FIELDS: Array<{ key: ColumnField; label: string; required: boolean; hint?: string }> = [
  { key: "category", label: "Budget group", required: false, hint: "Needs, Wants or Savings, or labels you sort into them" },
  { key: "context", label: "Context", required: false, hint: "Trips, events and projects" },
  { key: "is_split", label: "Split", required: false, hint: "true or false" },
  { key: "split_total", label: "What you paid", required: false, hint: "Split purchases: Amount is then your share" },
  { key: "split_paid_back", label: "Paid back", required: false, hint: "Split purchases: what came back so far" },
]

const normalize = (header: string) => header.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

const SYNONYMS: Record<CsvImportField, string[]> = {
  date: ["date", "posting date", "posted date", "post date", "transaction date", "trans date", "txn date"],
  expense: ["expense", "description", "merchant", "payee", "name", "details", "transaction", "merchant name"],
  amount: ["amount", "debit", "amount usd", "value", "cost", "price"],
  category: ["budget group", "group", "budget category", "budget"],
  tag: ["tag", "tags", "spending tag"],
  card: ["card", "card name", "account", "account name"],
  context: ["context", "trip", "project", "event"],
  is_split: ["is split", "split"],
  notes: ["notes", "note", "memo", "comment", "comments"],
  split_total: ["split total", "what you paid", "total paid"],
  split_settle: ["split settle"],
  split_paid_back: ["split paid back", "paid back"],
  split_paid_back_on: ["split paid back on", "paid back on"],
}

const GROUP_WORDS = new Set(["needs", "wants", "savings", "debit"])
/** A column whose every value is Needs, Wants or Savings is the budget group as-is. */
export function isGroupColumn(rows: Record<string, string>[], header: string): boolean {
  const values = columnValues(rows, header)
  return values.length > 0 && values.every((item) => GROUP_WORDS.has(item.value.toLowerCase()))
}

/**
 * Match columns by name, using the names banks and spreadsheets use. A "Category" column is read by
 * what it holds: Needs, Wants or Savings make it the budget group as-is; anything else makes it the
 * tags (or, when the file also has a Tag column, labels to sort into Needs, Wants or Savings).
 */
export function suggestMapping(parsed: ParsedCsv): { mapping: CsvImportMapping; categoryMode: CategorySetupMode } {
  const byName = new Map(parsed.headers.map((header) => [normalize(header), header]))
  const mapping: CsvImportMapping = {}
  const taken = new Set<string>()
  const claim = (field: CsvImportField, header: string | undefined) => {
    if (!header || taken.has(header) || mapping[field]) return
    mapping[field] = header
    taken.add(header)
  }
  for (const field of Object.keys(SYNONYMS) as CsvImportField[]) {
    for (const name of SYNONYMS[field]) claim(field, byName.get(name))
  }
  const categoryHeader = byName.get("category") ?? byName.get("categories")
  if (categoryHeader && !taken.has(categoryHeader)) {
    if (isGroupColumn(parsed.rows, categoryHeader)) claim("category", categoryHeader)
    else if (!mapping.tag) claim("tag", categoryHeader)
    else claim("category", categoryHeader)
  }
  if (mapping.category && isGroupColumn(parsed.rows, mapping.category)) return { mapping, categoryMode: "exact_column" }
  return { mapping, categoryMode: mapping.category ? "value_map" : "default" }
}

export function missingRequired(mapping: CsvImportMapping): string[] {
  return MAIN_FIELDS.filter((field) => field.required && !mapping[field.key]).map((field) => field.label)
}
export function hasDuplicateColumn(mapping: CsvImportMapping): boolean {
  const used = Object.values(mapping).filter(Boolean)
  return new Set(used).size !== used.length
}

// ---------- Questions ----------

const WANT_WORDS = ["dining", "restaurant", "coffee", "entertainment", "shopping", "travel", "fun", "movie", "bar", "hobby", "misc"]
const SAVING_WORDS = ["saving", "invest", "reserve", "retirement"]
/** A first guess for a label; Needs when nothing hints otherwise. */
export function guessCategory(label: string): Category {
  const value = label.toLowerCase().trim()
  if (value.includes("need") || ["debt", "loan", "credit card payment"].some((word) => value.includes(word))) return "needs"
  if (value.includes("want") || WANT_WORDS.some((word) => value.includes(word))) return "wants"
  if (SAVING_WORDS.some((word) => value.includes(word))) return "savings"
  return "needs"
}
export function defaultCategoryMap(rows: Record<string, string>[], header: string): Record<string, Category> {
  return Object.fromEntries(columnValues(rows, header).map((item) => [item.value, guessCategory(item.value)]))
}
export function defaultTagValueMap(rows: Record<string, string>[], header: string | undefined, tags: Tag[]): Record<string, CsvImportTagStrategyEntry> {
  const byName = new Map(tags.map((tag) => [tag.name.trim().toLowerCase(), tag]))
  return Object.fromEntries(columnValues(rows, header).map((item) => {
    const existing = byName.get(item.value.toLowerCase())
    return [item.value, existing ? { mode: "existing", tag_id: existing.id } : { mode: "new", name: item.value }]
  }))
}

/** "3 match tags you have; 1 is new." */
export function tagMatchLine(valueMap: Record<string, CsvImportTagStrategyEntry>): string {
  const entries = Object.values(valueMap)
  const matched = entries.filter((entry) => entry.mode === "existing").length
  const fresh = entries.length - matched
  if (entries.length === 0) return "No labels in that column."
  if (fresh === 0) return entries.length === 1 ? "It matches a tag you have." : `All ${entries.length} match tags you have.`
  if (matched === 0) return fresh === 1 ? "It will be a new tag." : `All ${fresh} will be new tags.`
  return `${matched} ${matched === 1 ? "matches a tag" : "match tags"} you have; ${fresh} ${fresh === 1 ? "is" : "are"} new.`
}

/** "Groceries and Gas are Needs, the rest Wants" style summary of a label map. */
export function categoryMapLine(valueMap: Record<string, Category>): string {
  const groups = CATEGORY_OPTIONS.map((option) => ({ label: option.label, names: Object.keys(valueMap).filter((key) => valueMap[key] === option.value) })).filter((group) => group.names.length > 0)
  return groups.map((group) => `${group.label}: ${group.names.length > 3 ? `${group.names.slice(0, 3).join(", ")} and ${group.names.length - 3} more` : group.names.join(", ")}`).join(" · ")
}

// ---------- Building the rows ----------

export interface ImportChoices {
  mapping: CsvImportMapping
  categoryMode: CategorySetupMode
  categoryValueMap: Record<string, Category>
  defaultCategory: Category
  /** A card for every row, when the file has no card column. */
  cardForAll: string
}

export function csvRows(parsed: ParsedCsv, choices: ImportChoices): CsvRow[] {
  const { mapping } = choices
  const contextHeader = mapping.context ?? parsed.headers.find((header) => normalize(header) === "context")
  const cell = (item: Record<string, string>, header: string | undefined) => (header ? item[header] ?? "" : "")
  return parsed.rows.map((item, index) => ({
    row: index + 2,
    date: cell(item, mapping.date),
    expense: cell(item, mapping.expense),
    amount: cell(item, mapping.amount),
    externalCategory: resolveImportCategory(choices.categoryMode, mapping.category ? item[mapping.category] : undefined, choices.categoryValueMap, choices.defaultCategory),
    tag: cell(item, mapping.tag),
    card: mapping.card ? cell(item, mapping.card) : choices.cardForAll,
    context: cell(item, contextHeader),
    notes: cell(item, mapping.notes),
    isSplit: cell(item, mapping.is_split).trim().toLowerCase() === "true",
    splitTotal: cell(item, mapping.split_total),
    splitSettle: cell(item, mapping.split_settle),
    splitPaidBack: cell(item, mapping.split_paid_back),
    splitPaidBackOn: cell(item, mapping.split_paid_back_on),
  }))
}

const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100)
const shortDate = (iso: string, withYear = false) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) })

/** Why an amount can't be read, after "the amount". */
const unreadableAmount = (amount: string) => /^\D*\d[\d.]*,\d{1,2}$/.test(amount.trim()) ? `“${amount}” needs a period for cents, like 12.50` : `“${amount}” isn’t a number`

/** The first row as it will look in Activity, or what keeps it from coming in. */
export function firstRowPreview(row: CsvRow | undefined, year: number): { expense: string; meta: string; amount: string | null; problem: string | null } | null {
  if (!row) return null
  let date: string | null = null
  try { date = normalizeCsvDate(row.date, year) } catch { date = null }
  let cents: number | null = null
  try { cents = parseCsvMoneyCents(row.amount) } catch { cents = null }
  const meta = [date ? shortDate(date) : null, row.tag?.trim() || null, row.card?.trim() || null].filter(Boolean).join(" · ")
  const problem = !date ? `The date “${row.date}” can’t be read.` : cents === null ? `The amount ${unreadableAmount(row.amount)}.` : cents <= 0 ? "Amounts need to be more than $0." : null
  return { expense: row.expense.trim() || "No description", meta, amount: cents !== null && cents > 0 ? usd(cents) : null, problem }
}

// ---------- The check ----------

export interface CheckSummary {
  count: number
  totalCents: number
  firstDate: string | null
  lastDate: string | null
  groups: Array<{ category: Category; label: string; count: number; cents: number }>
  newTags: string[]
  newCards: string[]
  duplicates: number
  blankAmounts: number
  problems: number
}

export function checkSummary(plan: CsvImportPlan): CheckSummary {
  const dates = plan.accepted.map((item) => item.date).sort()
  return {
    count: plan.accepted.length,
    totalCents: plan.accepted.reduce((sum, item) => sum + item.amountCents, 0),
    firstDate: dates[0] ?? null,
    lastDate: dates[dates.length - 1] ?? null,
    groups: CATEGORY_OPTIONS.map((option) => {
      const items = plan.accepted.filter((item) => item.category === option.value)
      return { category: option.value, label: option.label, count: items.length, cents: items.reduce((sum, item) => sum + item.amountCents, 0) }
    }),
    newTags: plan.newTags,
    newCards: plan.newCards,
    duplicates: plan.duplicates.length,
    blankAmounts: plan.skippedBlankAmountRows,
    problems: plan.errors.length,
  }
}

/** "transactions will be added · $18,240.55 · Oct 28 to Nov 30" */
export function checkLine(summary: CheckSummary): string {
  const noun = summary.count === 1 ? "transaction will be added" : "transactions will be added"
  const range = summary.firstDate && summary.lastDate
    ? summary.firstDate === summary.lastDate ? shortDate(summary.firstDate, true) : `${shortDate(summary.firstDate, summary.firstDate.slice(0, 4) !== summary.lastDate.slice(0, 4))} to ${shortDate(summary.lastDate, true)}`
    : null
  return [noun, usd(summary.totalCents), range].filter(Boolean).join(" · ")
}

/** One row that can't come in, in plain words: "Row 88, “Venmo Kato”: the amount “TBD” isn’t a number." */
export function problemLine(error: { row: number; field: string; message: string }, row: CsvRow | undefined): string {
  const name = row?.expense.trim() ? `, “${row.expense.trim()}”` : ""
  const reason = error.field === "amount" && /decimal/.test(error.message) ? `the amount ${unreadableAmount(row?.amount ?? "")}`
    : error.field === "amount" && /greater than 0/.test(error.message) ? "the amount needs to be more than $0"
    : error.field === "expense" ? "the description is required"
    : error.field === "date" ? `the date “${row?.date ?? ""}” can’t be read`
    : error.field === "category" ? `“${row?.externalCategory ?? "this label"}” needs Needs, Wants or Savings`
    : error.field === "split_total" || error.field === "split_paid_back" ? `the split ${error.message.replace(/^your /, "")}`
    : error.message
  return `Row ${error.row}${name}: ${reason}.`
}

// ---------- Past imports and exports ----------

export type UndoState = "available" | "repair_first" | "too_old" | "undone" | "none"

export function undoState(item: DataRunItem): UndoState {
  if (item.type !== "import") return "none"
  if (item.is_rolled_back || item.rolled_back_at) return "undone"
  if (item.rollback_available) return "available"
  if (item.lineage_repair_status === "repairable_automatically") return "repair_first"
  if (item.rollback_unavailable_reason === "pre_rollback_feature") return "too_old"
  return "none"
}

const runDate = (value: string) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(date.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) })
}
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

export function runTitle(item: DataRunItem): string {
  if (item.type === "import") return item.source_filename || "CSV import"
  if (item.date_from && item.date_to) return `Exported ${shortDate(item.date_from, true)} to ${shortDate(item.date_to, true)}`
  return "Exported all time"
}

/** "Dec 3 · 412 added · 3 duplicates skipped", or what became of it. */
export function runLine(item: DataRunItem): string {
  const parts = item.created_at ? [runDate(item.created_at)] : []
  if (item.type === "export") {
    if (item.total_rows != null) parts.push(count(item.total_rows, "transaction"))
    return parts.join(" · ")
  }
  if (item.status === "failed") return [...parts, "didn’t finish"].join(" · ")
  if (undoState(item) === "undone" && !item.rolled_back_at?.trim()) return [...parts, "undone"].join(" · ")
  if (undoState(item) === "undone") return [...parts, `undone${item.rolled_back_at ? ` ${runDate(item.rolled_back_at)}` : ""}`, count(item.rolled_back_rows || item.imported_rows || 0, "removed", "removed")].join(" · ")
  parts.push(`${(item.imported_rows ?? 0).toLocaleString()} added`)
  if (item.duplicate_rows) parts.push(`${count(item.duplicate_rows, "duplicate")} skipped`)
  const leftOut = (item.invalid_rows ?? 0) + (item.skipped_rows ?? 0)
  if (leftOut) parts.push(`${leftOut.toLocaleString()} left out`)
  return parts.join(" · ")
}

export function importRunIdFromDataRun(item: DataRunItem): string | null {
  if (item.type !== "import") return null
  if (!item.id.startsWith("import_")) return item.id || null
  const id = item.id.slice("import_".length)
  return /^\d+$/.test(id) ? id : null
}

// ---------- Export ----------

export type ExportRange = "all" | "year" | "custom"

/** The dates an export covers, or why it can't run yet. `today` is a local YYYY-MM-DD. */
export function exportFilters(range: ExportRange, from: string, to: string, today: string): { filters: { date_from?: string; date_to?: string } } | { error: string } {
  if (range === "all") return { filters: {} }
  if (range === "year") return { filters: { date_from: `${today.slice(0, 4)}-01-01`, date_to: today } }
  if (!from || !to) return { error: "Pick both dates." }
  if (from > to) return { error: "The first date needs to be on or before the second." }
  return { filters: { date_from: from, date_to: to } }
}

export function exportFileName(filters: { date_from?: string; date_to?: string }): string {
  return filters.date_from && filters.date_to ? `transactions-${filters.date_from}-to-${filters.date_to}.csv` : "transactions.csv"
}

export function pluralize(n: number, singular: string, plural = `${singular}s`): string {
  return count(n, singular, plural)
}
