// Moving everything that points at one tag, context or card to another (or to none) before it goes.
// Pure: it reads source records and returns the records to rewrite, so the caller can commit the rewrite
// and the tombstone as one write.
import type { SourceRecord } from "./transaction-fund-diff"

export type TaxonomyKind = "tag" | "context" | "card"

/** The record families that can point at a tag, context or card. Every version of a recurring bill is one record. */
export const REFERENCING_FAMILIES = ["transaction", "recurring_series", "pending_transaction"] as const

const KEYS: Record<TaxonomyKind, { canonical: string; aliases: string[] }> = {
  tag: { canonical: "tag_id", aliases: ["tagId", "tag"] },
  context: { canonical: "context_id", aliases: ["contextId", "context"] },
  card: { canonical: "card_id", aliases: ["cardId", "card"] },
}

export function taxonomyFamily(kind: TaxonomyKind): "taxonomy_tag" | "taxonomy_context" | "taxonomy_card" {
  return `taxonomy_${kind}`
}

function sameId(left: unknown, right: string): boolean {
  if (left === null || left === undefined || left === "") return false
  const value = typeof left === "object" ? (left as Record<string, unknown>).id : left
  if (value === null || value === undefined || typeof value === "object") return false
  const text = String(value)
  if (text === right) return true
  return Number.isFinite(Number(text)) && Number.isFinite(Number(right)) && Number(text) === Number(right)
}

/** The id a record points at, read the way rehydration reads it: the first key that is set wins. */
function pointedValue(data: Record<string, unknown>, kind: TaxonomyKind): unknown {
  const { canonical, aliases } = KEYS[kind]
  for (const key of [canonical, ...aliases]) {
    const value = data[key]
    if (value !== null && value !== undefined && value !== "") return value
  }
  return null
}

/** Whether a record points at `id`. Deleted records are left alone. */
export function pointsAt(record: SourceRecord, kind: TaxonomyKind, id: string): boolean {
  if (!(REFERENCING_FAMILIES as readonly string[]).includes(record.family)) return false
  if (record.data.is_deleted === true) return false
  return sameId(pointedValue(record.data, kind), id)
}

/**
 * Every record that points at `fromId`, rewritten to point at `toId`, or at nothing when `toId` is null.
 * The rewrite writes the canonical key and drops the older spellings, so nothing reads the old id afterwards.
 */
export function rewriteReferences(records: Iterable<SourceRecord>, kind: TaxonomyKind, fromId: string, toId: string | null): SourceRecord[] {
  const { canonical, aliases } = KEYS[kind]
  const updates: SourceRecord[] = []
  for (const record of records) {
    if (!pointsAt(record, kind, fromId)) continue
    const data: Record<string, unknown> = { ...record.data, [canonical]: toId }
    for (const alias of aliases) delete data[alias]
    updates.push({ id: record.id, family: record.family, data })
  }
  return updates
}

