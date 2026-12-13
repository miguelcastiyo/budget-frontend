import type { Card, Context, Tag } from "@/lib/domain/financial/app-types"
import { createEncryptedRecordId } from "../encrypted-records/crypto"
import { requireEncryptedAuthority, type EncryptedOperationDependencies } from "./authority-adapters"
import { resolveRecord } from "./authority-adapters"
import type { EncryptedFinancialAuthority } from "./authority"
import { canonicalRecordFamily } from "../encrypted-records/adapters"
import { boolValue } from "./rehydrate"
import { visibleTransactions } from "@/lib/domain/financial/transactions"
import { rewriteReferences, taxonomyFamily, type TaxonomyKind } from "@/lib/domain/financial/taxonomy-merge"
import { taxonomyUsage, type TaxonomyUsageMap } from "@/lib/domain/financial/taxonomy-usage"

export function getEncryptedContexts(deps: EncryptedOperationDependencies): { items: Context[] } {
  const authority = requireEncryptedAuthority(deps)
  return { items: authority.getState().contexts.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name, icon_key: item.iconKey })) }
}

export function getEncryptedTags(deps: EncryptedOperationDependencies): Tag[] {
  const authority = requireEncryptedAuthority(deps)
  return authority.getState().tags.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name, icon_key: item.iconKey }))
}

export function getEncryptedCards(deps: EncryptedOperationDependencies): Card[] {
  const authority = requireEncryptedAuthority(deps)
  return authority.getState().cards.filter((item) => !item.isDeleted).map((item) => ({ id: item.id, name: item.name, is_favorite: item.isFavorite }))
}

export async function createEncryptedTag(deps: EncryptedOperationDependencies, input: { name: string; icon_key?: string | null }): Promise<Tag> {
  const authority = requireEncryptedAuthority(deps)
  const id = createEncryptedRecordId()
  await authority.createSource("taxonomy_tag", "taxonomy_tag_v1", id, { id, name: input.name, icon_key: input.icon_key ?? null, is_deleted: false })
  return { id, name: input.name, icon_key: input.icon_key ?? null }
}

export async function createEncryptedCard(deps: EncryptedOperationDependencies, input: { name: string }): Promise<Card> {
  const authority = requireEncryptedAuthority(deps)
  const id = createEncryptedRecordId()
  await authority.createSource("taxonomy_card", "taxonomy_card_v1", id, { id, name: input.name, is_favorite: false, is_deleted: false })
  return { id, name: input.name, is_favorite: false }
}

export async function createEncryptedContext(deps: EncryptedOperationDependencies, input: { name: string; icon_key?: string | null }): Promise<Context> {
  const authority = requireEncryptedAuthority(deps)
  const id = createEncryptedRecordId()
  await authority.createSource("taxonomy_context", "taxonomy_context_v1", id, { id, name: input.name, icon_key: input.icon_key ?? null, is_deleted: false })
  return { id, name: input.name, icon_key: input.icon_key ?? null }
}

export async function updateEncryptedTag(authority: EncryptedFinancialAuthority, id: string, input: { name: string; icon_key: string | null }): Promise<Tag> {
  const record = resolveRecord(authority, "taxonomy_tag", id)
  if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  await authority.update(record.envelope.record_id, { ...record.data, ...input })
  return { id, ...input }
}

export async function deleteEncryptedTag(authority: EncryptedFinancialAuthority, id: string): Promise<void> {
  const record = resolveRecord(authority, "taxonomy_tag", id)
  if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  await authority.commitSourceDiff({ creates: [], updates: [], tombstones: [{ id: record.envelope.record_id, family: record.family, data: record.data }] })
}

export async function updateEncryptedCard(authority: EncryptedFinancialAuthority, id: string, input: { name?: string; is_favorite?: boolean }): Promise<Card> {
  const record = resolveRecord(authority, "taxonomy_card", id)
  if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  // One default at a time. Cards copied from the old server store it as 1 or "1", which still
  // reads as default, so those are cleared too. One write: never two defaults, never a half change.
  const others = input.is_favorite
    ? authority.store.values().filter((item) => item.family === "taxonomy_card" && item.envelope.record_id !== record.envelope.record_id && boolValue(item.data.is_favorite))
    : []
  await authority.commitSourceDiff({
    creates: [],
    updates: [
      ...others.map((other) => ({ id: other.envelope.record_id, family: other.family, data: { ...other.data, is_favorite: false } })),
      { id: record.envelope.record_id, family: record.family, data: { ...record.data, ...input } },
    ],
    tombstones: [],
  })
  return { id, name: String(input.name ?? record.data.name ?? ""), is_favorite: input.is_favorite ?? boolValue(record.data.is_favorite) }
}

export async function deleteEncryptedCard(authority: EncryptedFinancialAuthority, id: string): Promise<void> {
  const record = resolveRecord(authority, "taxonomy_card", id)
  if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  await authority.commitSourceDiff({ creates: [], updates: [], tombstones: [{ id: record.envelope.record_id, family: record.family, data: record.data }] })
}

export async function updateEncryptedContext(authority: EncryptedFinancialAuthority, id: string, input: { name: string; icon_key: string | null }): Promise<Context> {
  const record = resolveRecord(authority, "taxonomy_context", id)
  if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  await authority.commitSourceDiff({ creates: [], updates: [{ id: record.envelope.record_id, family: record.family, data: { ...record.data, ...input } }], tombstones: [] })
  return { id, ...input }
}

export async function deleteEncryptedContext(authority: EncryptedFinancialAuthority, id: string): Promise<void> {
  const record = resolveRecord(authority, "taxonomy_context", id)
  if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  await authority.commitSourceDiff({ creates: [], updates: [], tombstones: [{ id: record.envelope.record_id, family: record.family, data: record.data }] })
}

/** Usage of every tag, context and card: counts, totals, dates and the recurring bills that still run. */
export function getEncryptedTaxonomyUsage(deps: EncryptedOperationDependencies, month: string): TaxonomyUsageMap {
  const state = requireEncryptedAuthority(deps).getState()
  const rules = state.recurringRules
    .filter((rule) => rule.is_deleted !== true && rule.is_active !== false && (!rule.ends_month || String(rule.ends_month) >= month))
    .map((rule) => ({ seriesId: String(rule.series_id ?? rule.id ?? rule.source_id ?? ""), tagId: relationId(rule.tag_id ?? rule.tagId), contextId: relationId(rule.context_id ?? rule.contextId), cardId: relationId(rule.card_id ?? rule.cardId), active: true }))
  return taxonomyUsage(visibleTransactions(state.transactions), rules, month)
}

function relationId(value: unknown): string | null {
  return value === null || value === undefined || value === "" ? null : String(value)
}

/**
 * Removes a tag, context or card after pointing everything that used it (transactions, every version of a
 * recurring bill, captures waiting for review) at `toId`, or at nothing. One write: all of it or none.
 * A tag cannot be cleared from transactions or bills, since every transaction needs one.
 */
export async function mergeEncryptedTaxonomy(authority: EncryptedFinancialAuthority, kind: TaxonomyKind, fromId: string, toId: string | null): Promise<{ moved: number }> {
  const family = taxonomyFamily(kind)
  const record = resolveRecord(authority, family, fromId)
  if (!record) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  if (toId !== null) {
    const target = resolveRecord(authority, family, toId)
    if (!target || target.data.is_deleted === true || target.envelope.record_id === record.envelope.record_id) throw new Error("TAXONOMY_MOVE_TARGET_INVALID")
  }
  const sources = authority.store.values().map((item) => ({ id: item.envelope.record_id, family: canonicalRecordFamily(item.family), data: item.data }))
  const updates = rewriteReferences(sources, kind, record.sourceId || String(record.data.id ?? fromId), toId)
  // A capture waiting for review may lack a tag, so only logged transactions and bills block clearing one.
  if (kind === "tag" && toId === null && updates.some((item) => item.family !== "pending_transaction")) throw new Error("TAG_MOVE_REQUIRED")
  await authority.commitSourceDiff({ creates: [], updates, tombstones: [{ id: record.envelope.record_id, family: record.family, data: record.data }] })
  return { moved: updates.length }
}
