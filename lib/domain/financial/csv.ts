import { dateOnly } from "./clock"
import { duplicateFingerprint, createTransaction } from "./transactions"
import { formatMoneyCents, parseMoneyCents } from "./money"
import { markPaidBack } from "./split"
import { FinancialDomainError } from "./errors"
import type { TransactionRecord } from "./types"

export interface CsvRow { row: number; date: string; expense: string; amount: string; externalCategory?: string; tag?: string; context?: string; card?: string; isSplit?: boolean; notes?: string
  /** Split purchases: what you paid (`amount` is your share), owed or settled, and what came back. */
  splitTotal?: string; splitSettle?: string; splitPaidBack?: string; splitPaidBackOn?: string }
export interface CsvImportTaxonomyCreate { family: "taxonomy_tag" | "taxonomy_card" | "taxonomy_context"; id: string; name: string }
export interface CsvImportPlan { batchId: string; accepted: TransactionRecord[]; errors: { row: number; field: string; message: string }[]; skippedBlankAmountRows: number; duplicates: CsvRow[]; newTags: string[]; newCards: string[]; newContexts: string[]; taxonomyCreates: CsvImportTaxonomyCreate[] }

export function normalizeCsvDate(value: string, year: number): string {
  const trimmed = value.trim()
  const slashDate = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(trimmed)
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? trimmed
    : slashDate
      ? `${slashDate[3] ?? year}-${slashDate[1].padStart(2, "0")}-${slashDate[2].padStart(2, "0")}`
      : ""
  return dateOnly(normalized)
}
export function mapCategory(value: string | undefined): "needs" | "wants" | "savings" { const normalized = value?.trim().toLowerCase(); if (normalized === "debit" || normalized === "needs") return "needs"; if (normalized === "wants") return "wants"; if (normalized === "savings") return "savings"; throw new Error("INVALID_CATEGORY") }
export function planCsvImport(rows: CsvRow[], existing: TransactionRecord[], options: { year: number; userId: string; batchId: string; createRecordId?: () => string; tags?: Array<{ id: string; name: string }>; cards?: Array<{ id: string; name: string }>; contexts?: Array<{ id: string; name: string }>; tagValueMap?: Record<string, { mode?: "existing" | "new"; tag_id?: string; name?: string }> }): CsvImportPlan {
  const accepted: TransactionRecord[] = []; const errors: CsvImportPlan["errors"] = []; const duplicates: CsvRow[] = []; const newTags: string[] = []; const newCards: string[] = []; const newContexts: string[] = []; const taxonomyCreates: CsvImportPlan["taxonomyCreates"] = []
  const generatedTaxonomyIds = new Map<string, string>()
  const taxonomyId = (family: CsvImportTaxonomyCreate["family"], name: string) => {
    const key = `${family}:${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
    const existingId = generatedTaxonomyIds.get(key)
    if (existingId) return existingId
    const id = options.createRecordId?.() ?? `${options.batchId}:${key}`
    generatedTaxonomyIds.set(key, id)
    return id
  }
  const resolveTaxonomy = (family: CsvImportTaxonomyCreate["family"], value: string | undefined, existingItems: Array<{ id: string; name: string }> | undefined, onNew: (name: string) => void) => {
    const name = value?.trim() ?? ""
    if (!name) return null
    const existing = existingItems?.find((item) => item.name.trim().toLowerCase() === name.toLowerCase())
    if (existing) return existing.id
    const id = taxonomyId(family, name)
    if (!taxonomyCreates.some((item) => item.id === id)) { taxonomyCreates.push({ family, id, name }); onNew(name) }
    return id
  }
  for (const row of rows) {
    if (!row.amount.trim()) continue
    let date: string; let amountCents: number; let category: "needs" | "wants" | "savings"
    try { date = normalizeCsvDate(row.date, options.year) } catch { errors.push({ row: row.row, field: "date", message: "must be a valid date" }); continue }
    try { amountCents = parseMoneyCents(row.amount.trim().replace(/^\$\s*/, "")) } catch { errors.push({ row: row.row, field: "amount", message: "must be a decimal number" }); continue }
    try { category = mapCategory(row.externalCategory) } catch { errors.push({ row: row.row, field: "category", message: "Choose a valid Needs, Wants, or Savings category for this value" }); continue }
    if (amountCents <= 0) { errors.push({ row: row.row, field: "amount", message: "must be greater than 0" }); continue }
    const tagMapping = row.tag?.trim() ? options.tagValueMap?.[row.tag] : undefined
    const tagName = tagMapping?.mode === "new" ? tagMapping.name : row.tag
    const tagId = tagMapping?.mode === "existing" && tagMapping.tag_id ? tagMapping.tag_id : resolveTaxonomy("taxonomy_tag", tagName, options.tags, (name) => { if (!newTags.includes(name)) newTags.push(name) })
    const cardId = resolveTaxonomy("taxonomy_card", row.card, options.cards, (name) => { if (!newCards.includes(name)) newCards.push(name) })
    const contextId = resolveTaxonomy("taxonomy_context", row.context, options.contexts, (name) => { if (!newContexts.includes(name)) newContexts.push(name) })
    let candidate: TransactionRecord
    try { candidate = csvTransaction(row, { id: options.createRecordId?.() ?? `${options.batchId}:${row.row}`, userId: options.userId, date, amountCents, category, tagId, contextId, cardId }) } catch (error) {
      const detail = (error as { details?: Array<{ field: string; message: string }> }).details?.[0]
      errors.push({ row: row.row, field: detail?.field === "amount" || detail?.field === "split_paid_back" ? detail.field : "split_total", message: detail?.message ?? "is not a valid split" })
      continue
    }
    const stableTaxonomyValue = (id: string | null, name: string | undefined, items: Array<{ id: string; name: string }> | undefined) => {
      if (name?.trim()) return name.trim().toLocaleLowerCase()
      return items?.find((item) => item.id === id)?.name.trim().toLocaleLowerCase() ?? id
    }
    // A label mapped to one of your tags fingerprints as that tag's name, the way a transaction already here does.
    const fingerprintTagId = stableTaxonomyValue(tagId, tagMapping?.mode === "existing" && tagMapping.tag_id ? undefined : tagName, options.tags)
    const fingerprintCardId = stableTaxonomyValue(cardId, row.card, options.cards)
    const fingerprint = duplicateFingerprint({ date, amount: formatMoneyCents(amountCents), expense: row.expense, category, isSplit: candidate.isSplit, tagId: fingerprintTagId, cardId: fingerprintCardId })
    // Transactions already here hold tag and card IDs: compare them by name, like the file's rows.
    const existingFingerprint = (item: TransactionRecord) => duplicateFingerprint({ date: item.date, amount: formatMoneyCents(item.amountCents), expense: item.expense, category: item.category, isSplit: item.isSplit, tagId: stableTaxonomyValue(item.tagId, undefined, options.tags), cardId: stableTaxonomyValue(item.cardId, undefined, options.cards) })
    if (existing.concat(accepted).some((item) => item.importFingerprint === fingerprint || existingFingerprint(item) === fingerprint)) { duplicates.push(row); continue }
    accepted.push({ ...candidate, importFingerprint: fingerprint })
  }
  return { batchId: options.batchId, accepted, errors, skippedBlankAmountRows: rows.filter((row) => !row.amount.trim()).length, duplicates, newTags, newCards, newContexts, taxonomyCreates }
}
const money = (value: string | undefined) => { const text = value?.trim().replace(/^\$\s*/, "") ?? ""; return text ? parseMoneyCents(text) : null }

/** A row as a transaction: a split when it has what you paid, with what already came back. Throws on a bad split. */
function csvTransaction(row: CsvRow, fields: { id: string; userId: string; date: string; amountCents: number; category: "needs" | "wants" | "savings"; tagId: string | null; contextId: string | null; cardId: string | null }): TransactionRecord {
  const totalCents = money(row.splitTotal)
  const settle = row.splitSettle?.trim().toLowerCase() === "settled" ? "settled" : "owed"
  const record = createTransaction({ id: fields.id, userId: fields.userId, date: fields.date, expense: row.expense, amount: formatMoneyCents(fields.amountCents), category: fields.category, isSplit: row.isSplit || totalCents != null, notes: row.notes, source: "import", importFingerprint: null, tagId: fields.tagId, contextId: fields.contextId, cardId: fields.cardId, sequence: row.row, ...(totalCents != null ? { split: { totalCents, settle } } : {}) })
  const paidBackCents = totalCents != null && settle === "owed" ? money(row.splitPaidBack) : null
  if (!paidBackCents) return record
  const on = row.splitPaidBackOn?.trim() ? dateOnly(row.splitPaidBackOn.trim()) : fields.date
  try {
    return markPaidBack(record, paidBackCents, on)
  } catch (error) {
    const message = (error as { details?: Array<{ message: string }> }).details?.[0]?.message ?? "is not valid"
    throw new FinancialDomainError("VALIDATION_FAILED", "Request validation failed", [{ field: "split_paid_back", message }])
  }
}
export function escapeCsvField(value: string | null | undefined): string {
  const text = value ?? ""
  const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(safeText) ? `"${safeText.replace(/"/g, '""')}"` : safeText
}
export function exportTransactions(records: TransactionRecord[], options: { tagName?: (id: string | null) => string | null; cardName?: (id: string | null) => string | null; contextName?: (id: string | null) => string | null; createdAt: string; updatedAt: string }): string {
  const header = "date,expense,amount,category,is_split,tag,card,context,created_at,updated_at,notes,split_total,split_settle,split_paid_back,split_paid_back_on"
  const quote = (value: string) => `"${value.replace(/"/g, '""')}"`
  const exportExpense = (value: string) => /^[=+\-@]/.test(value) ? escapeCsvField(value) : quote(value)
  const rows = [...records].filter((record) => !record.isDeleted).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).map((record) => [record.date, exportExpense(record.expense), formatMoneyCents(record.amountCents), record.category, String(record.isSplit), escapeCsvField(options.tagName?.(record.tagId) ?? null), escapeCsvField(options.cardName?.(record.cardId) ?? null), escapeCsvField(options.contextName?.(record.contextId) ?? null), quote(options.createdAt), quote(options.updatedAt), escapeCsvField(record.notes), ...splitColumns(record)].join(","))
  return `${header}\n${rows.join("\n")}\n`
}

/** The split columns of an export row: what you paid, owed or settled, what came back and when. Blank when not split. */
function splitColumns(record: TransactionRecord): string[] {
  if (record.splitTotalCents == null) return ["", "", "", ""]
  return [formatMoneyCents(record.splitTotalCents), record.splitSettle ?? "settled", record.splitPaidBackCents ? formatMoneyCents(record.splitPaidBackCents) : "", record.splitPaidBackOn ?? ""]
}
