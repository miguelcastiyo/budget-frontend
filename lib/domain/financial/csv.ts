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
  const accepted: TransactionRecord[] = []
  const errors: CsvImportPlan["errors"] = []
  const duplicates: CsvRow[] = []
  const created = new Map<string, CsvImportTaxonomyCreate>()
  const normalizeName = (name: string) => name.trim().toLowerCase()
  const indexTaxonomy = (items: Array<{ id: string; name: string }> = []) => {
    const byName = new Map<string, string>()
    const byId = new Map<string, string>()
    for (const { id, name } of items) {
      const key = normalizeName(name)
      if (!byName.has(key)) byName.set(key, id)
      if (!byId.has(id)) byId.set(id, name.trim().toLocaleLowerCase())
    }
    return { byName, byId }
  }
  const tags = indexTaxonomy(options.tags)
  const cards = indexTaxonomy(options.cards)
  const contexts = indexTaxonomy(options.contexts)

  // Retain saved fingerprints for previous imports, and compare current labels for manually entered
  // transactions and imports whose taxonomy was renamed. A deleted transaction is available to import again.
  const fingerprints = new Set<string>()
  for (const item of existing) {
    if (item.isDeleted) continue
    if (item.importFingerprint) fingerprints.add(item.importFingerprint)
    if (!Number.isSafeInteger(item.amountCents)) continue
    fingerprints.add(duplicateFingerprint({
      date: item.date, amount: formatMoneyCents(item.amountCents), expense: item.expense,
      category: item.category, isSplit: item.isSplit,
      tagId: item.tagId === null ? null : tags.byId.get(item.tagId) ?? item.tagId,
      cardId: item.cardId === null ? null : cards.byId.get(item.cardId) ?? item.cardId,
    }))
  }

  const resolveTaxonomy = (family: CsvImportTaxonomyCreate["family"], value: string | undefined, byName: Map<string, string>) => {
    const name = value?.trim() ?? ""
    if (!name) return null
    const normalized = normalizeName(name)
    const key = `${family}:${normalized}`
    const previous = byName.get(normalized) ?? created.get(key)?.id
    if (previous) return previous
    const id = options.createRecordId?.() ?? `${options.batchId}:${key}`
    created.set(key, { family, id, name })
    return id
  }

  let skippedBlankAmountRows = 0
  for (const row of rows) {
    if (!row.amount.trim()) {
      skippedBlankAmountRows += 1
      continue
    }
    let date: string; let amountCents: number; let category: "needs" | "wants" | "savings"
    try { date = normalizeCsvDate(row.date, options.year) } catch { errors.push({ row: row.row, field: "date", message: "must be a valid date" }); continue }
    try { amountCents = parseCsvMoneyCents(row.amount) } catch { errors.push({ row: row.row, field: "amount", message: "must be a decimal number" }); continue }
    try { category = mapCategory(row.externalCategory) } catch { errors.push({ row: row.row, field: "category", message: "Choose a valid Needs, Wants, or Savings category for this value" }); continue }
    if (amountCents <= 0) { errors.push({ row: row.row, field: "amount", message: "must be greater than 0" }); continue }

    const tagMapping = row.tag?.trim() ? options.tagValueMap?.[row.tag.trim()] : undefined
    const mappedTagId = tagMapping?.mode === "existing" ? tagMapping.tag_id : undefined
    const tagName = tagMapping?.mode === "new" ? tagMapping.name : row.tag
    let candidate: TransactionRecord
    try {
      candidate = csvTransaction(row, {
        id: options.createRecordId?.() ?? `${options.batchId}:${row.row}`, userId: options.userId, date, amountCents, category,
      })
    } catch (error) {
      const detail = (error as { details?: Array<{ field: string; message: string }> }).details?.[0]
      const field = detail?.field
      errors.push({
        row: row.row,
        field: field === "expense" || field === "amount" || field === "split_paid_back" ? field : "split_total",
        message: detail?.message ?? "is not a valid split",
      })
      continue
    }

    const fingerprint = duplicateFingerprint({
      date, amount: formatMoneyCents(amountCents), expense: row.expense, category, isSplit: candidate.isSplit,
      tagId: mappedTagId ? tags.byId.get(mappedTagId) ?? mappedTagId : tagName?.trim().toLocaleLowerCase() || null,
      cardId: row.card?.trim().toLocaleLowerCase() || null,
    })
    if (fingerprints.has(fingerprint)) {
      duplicates.push(row)
      continue
    }

    fingerprints.add(fingerprint)
    accepted.push({
      ...candidate,
      tagId: mappedTagId || resolveTaxonomy("taxonomy_tag", tagName, tags.byName),
      cardId: resolveTaxonomy("taxonomy_card", row.card, cards.byName),
      contextId: resolveTaxonomy("taxonomy_context", row.context, contexts.byName),
      importFingerprint: fingerprint,
    })
  }

  const taxonomyCreates = [...created.values()]
  return {
    batchId: options.batchId, accepted, errors, skippedBlankAmountRows, duplicates, taxonomyCreates,
    newTags: taxonomyCreates.filter((item) => item.family === "taxonomy_tag").map((item) => item.name),
    newCards: taxonomyCreates.filter((item) => item.family === "taxonomy_card").map((item) => item.name),
    newContexts: taxonomyCreates.filter((item) => item.family === "taxonomy_context").map((item) => item.name),
  }
}

const money = (value: string | undefined) => value?.trim() ? parseCsvMoneyCents(value) : null

/**
 * An amount in a file. Commas only group thousands, so the last one needs three digits after it: "1,250" and
 * "1,250.00" are read, but "12,50" throws, because dropping its comma would make it 1250.
 */
export function parseCsvMoneyCents(value: string): number {
  if (/,(?!\d{3}(?:\.|$))[^,]*$/.test(value.trim())) throw new Error("VALIDATION_FAILED")
  return parseMoneyCents(value.trim().replace(/^\$\s*/, ""))
}

/** A row as a transaction: a split when it has what you paid, with what already came back. Throws on a bad split. */
function csvTransaction(row: CsvRow, fields: { id: string; userId: string; date: string; amountCents: number; category: "needs" | "wants" | "savings" }): TransactionRecord {
  const totalCents = money(row.splitTotal)
  const settle = row.splitSettle?.trim().toLowerCase() === "settled" ? "settled" : "owed"
  const record = createTransaction({ id: fields.id, userId: fields.userId, date: fields.date, expense: row.expense, amount: formatMoneyCents(fields.amountCents), category: fields.category, isSplit: row.isSplit || totalCents != null, notes: row.notes, source: "import", importFingerprint: null, sequence: row.row, ...(totalCents != null ? { split: { totalCents, settle } } : {}) })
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
/** The header of a transactions CSV export, which import reads back. The assistant snapshot asks for it too. */
export const TRANSACTIONS_CSV_HEADER = "date,expense,amount,category,is_split,tag,card,context,created_at,updated_at,notes,split_total,split_settle,split_paid_back,split_paid_back_on"

export function exportTransactions(records: TransactionRecord[], options: { tagName?: (id: string | null) => string | null; cardName?: (id: string | null) => string | null; contextName?: (id: string | null) => string | null; createdAt: string; updatedAt: string }): string {
  const quote = (value: string) => `"${value.replace(/"/g, '""')}"`
  const exportExpense = (value: string) => /^[=+\-@]/.test(value) ? escapeCsvField(value) : quote(value)
  const rows = [...records].filter((record) => !record.isDeleted).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).map((record) => [record.date, exportExpense(record.expense), formatMoneyCents(record.amountCents), record.category, String(record.isSplit), escapeCsvField(options.tagName?.(record.tagId) ?? null), escapeCsvField(options.cardName?.(record.cardId) ?? null), escapeCsvField(options.contextName?.(record.contextId) ?? null), quote(options.createdAt), quote(options.updatedAt), escapeCsvField(record.notes), ...splitColumns(record)].join(","))
  return `${TRANSACTIONS_CSV_HEADER}\n${rows.join("\n")}\n`
}

/** The split columns of an export row: what you paid, owed or settled, what came back and when. Blank when not split. */
function splitColumns(record: TransactionRecord): string[] {
  if (record.splitTotalCents == null) return ["", "", "", ""]
  return [formatMoneyCents(record.splitTotalCents), record.splitSettle ?? "settled", record.splitPaidBackCents ? formatMoneyCents(record.splitPaidBackCents) : "", record.splitPaidBackOn ?? ""]
}
