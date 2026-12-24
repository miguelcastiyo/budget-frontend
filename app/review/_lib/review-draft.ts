import type { Category, TransactionSuggestion } from "@/lib/domain/financial/app-types"
import type { PendingTransaction, PendingTransactionInput } from "@/lib/domain/financial/pending-transactions"
import { formatMoneyCents, parseTypedMoneyCents } from "@/lib/domain/financial/money"
import { splitDraftShare, type SplitSettle } from "@/lib/domain/financial/split"

/**
 * The Review card's working copy of one pending capture. Edits live here until the item is
 * finalized; they are not written back to the pending record, so they last for this visit.
 */
export interface ReviewDraft {
  amount: string
  description: string
  date: string
  category: Category | ""
  tagId: string
  cardId: string
  contextId: string
  isSplit: boolean
  /** With Split on, `amount` is what you paid; these give your share and the rest. */
  splitShareMode: "half" | "other"
  splitOtherShare: string
  splitSettle: SplitSettle
  notes: string
  /** The fund a Savings capture goes to: an id, "" for no fund, or null when not picked yet (the last fund picked on this device). */
  fundId: string | null
  /** Fields the person set themselves. A suggestion never overwrites these. */
  touched: SuggestibleField[]
  /** How many recent entries back the applied suggestion (at most 5), or null when none was applied. */
  suggestedFrom: number | null
}

export type SuggestibleField = "category" | "tagId" | "cardId" | "isSplit"
const SUGGESTIBLE: SuggestibleField[] = ["category", "tagId", "cardId", "isSplit"]

export function draftFromPending(pending: PendingTransaction): ReviewDraft {
  return {
    amount: pending.amountCents === null ? "" : formatMoneyCents(pending.amountCents),
    description: pending.description ?? "",
    date: pending.date,
    category: pending.category ?? "",
    tagId: pending.tagId ?? "",
    cardId: pending.cardId ?? "",
    contextId: pending.contextId ?? "",
    isSplit: pending.isSplit ?? false,
    splitShareMode: "half",
    splitOtherShare: "",
    splitSettle: "owed",
    notes: pending.notes ?? "",
    fundId: null,
    // What was saved with the capture counts as chosen.
    touched: [
      ...(pending.category ? ["category" as const] : []),
      ...(pending.tagId ? ["tagId" as const] : []),
      ...(pending.cardId ? ["cardId" as const] : []),
      ...(pending.isSplit !== null ? ["isSplit" as const] : []),
    ],
    suggestedFrom: null,
  }
}

type DraftPatch = Partial<Omit<ReviewDraft, "touched" | "suggestedFrom">>

/** An edit by the person. Suggestible fields it sets are marked as chosen. */
export function editDraft(draft: ReviewDraft, patch: DraftPatch): ReviewDraft {
  const touched = new Set(draft.touched)
  for (const key of SUGGESTIBLE) if (key in patch) touched.add(key)
  return { ...draft, ...patch, touched: [...touched] }
}

/** The best suggestion for a draft: the first one in the category already chosen, else the first. */
export function pickSuggestion(items: TransactionSuggestion[], category: Category | ""): TransactionSuggestion | null {
  if (!items.length) return null
  return (category && items.find((item) => item.category === category)) || items[0]
}

/** "Filled in from 3 past entries", or plainer copy when the match rests on one entry. */
export function suggestionLabel(count: number): string {
  return count >= 2 ? `Filled in from ${count} past entries` : "Filled in from a past entry"
}

/**
 * Fills what the person has not chosen from past entries with the same description. Low
 * confidence suggestions, inactive tags, and suggestions for another category than the one
 * already chosen are ignored.
 */
export function applySuggestion(draft: ReviewDraft, suggestion: TransactionSuggestion | null | undefined, activeTagIds: ReadonlySet<string>): ReviewDraft {
  if (!suggestion || suggestion.confidence === "low" || !activeTagIds.has(suggestion.tag.id)) return draft
  if (draft.category && draft.category !== suggestion.category) return draft
  const free = (field: SuggestibleField) => !draft.touched.includes(field)
  const next = { ...draft }
  let filled = false
  if (free("category") && !draft.category) { next.category = suggestion.category; filled = true }
  if (free("tagId") && !draft.tagId) { next.tagId = suggestion.tag.id; filled = true }
  if (free("cardId") && !draft.cardId && suggestion.card) { next.cardId = suggestion.card.id; filled = true }
  if (free("isSplit") && !draft.isSplit && suggestion.is_split) { next.isSplit = true; filled = true }
  if (filled) next.suggestedFrom = suggestion.usage_count
  return next
}

export type MissingField = "amount" | "description" | "category" | "tag" | "share"

/** A split draft's share: null when Split is off, with the error to show when it can't be saved. */
export function draftShare(draft: ReviewDraft): { totalCents: number; shareCents: number | null; error: string | null } | null {
  if (!draft.isSplit) return null
  const totalCents = parseTypedMoneyCents(draft.amount) ?? 0
  const share = splitDraftShare({ on: true, shareMode: draft.splitShareMode, otherShare: draft.splitOtherShare, rest: draft.splitSettle }, totalCents, (value) => { const cents = parseTypedMoneyCents(value); return cents && cents > 0 ? cents : null })
  return { totalCents, shareCents: share.shareCents, error: share.error }
}

export function missingFields(draft: ReviewDraft, activeTagIds: ReadonlySet<string>): MissingField[] {
  const missing: MissingField[] = []
  const cents = parseTypedMoneyCents(draft.amount)
  if (cents === null || cents <= 0) missing.push("amount")
  if (!draft.description.trim()) missing.push("description")
  if (!draft.category) missing.push("category")
  if (!draft.tagId || !activeTagIds.has(draft.tagId)) missing.push("tag")
  const share = draftShare(draft)
  if (share && !missing.includes("amount") && (share.error || share.shareCents == null || share.shareCents <= 0)) missing.push("share")
  return missing
}

const FIX_LABEL: Record<MissingField, string> = { amount: "Add an amount", description: "Add a description", category: "Pick a category", tag: "Pick a tag", share: "Fix your share" }
const NEEDS_LABEL: Record<MissingField, string> = { amount: "Needs amount", description: "Needs description", category: "Needs category", tag: "Needs tag", share: "Needs share" }

/** The Finalize button's label: what to fix first, or "Finalize" when nothing is missing. */
export function finalizeLabel(missing: MissingField[], monthClosed: boolean): string {
  if (monthClosed) return "Month is closed"
  return missing.length ? FIX_LABEL[missing[0]] : "Finalize"
}

export function needsLabel(field: MissingField): string {
  return NEEDS_LABEL[field]
}

export function draftInput(draft: ReviewDraft): PendingTransactionInput {
  // Split: the transaction's amount is your share, and what you paid goes beside it.
  const share = draftShare(draft)
  const split = share && share.shareCents != null && !share.error && share.totalCents > 0 ? { amount: formatMoneyCents(share.shareCents), split: { totalCents: share.totalCents, settle: draft.splitSettle } } : null
  // Saved in canonical form: "$1,250.5" typed becomes "1250.50".
  const typed = parseTypedMoneyCents(draft.amount)
  return {
    amount: split ? split.amount : typed === null ? draft.amount : formatMoneyCents(typed),
    ...(split ? { split: split.split } : {}),
    description: draft.description,
    date: draft.date,
    category: draft.category || null,
    tagId: draft.tagId,
    cardId: draft.cardId || null,
    contextId: draft.contextId || null,
    isSplit: draft.isSplit,
    notes: draft.notes,
  }
}

export interface FiledItem {
  category: Category
  amountCents: number
}

export interface SessionSummary {
  count: number
  totalCents: number
  byCategory: Array<{ category: Category; count: number; totalCents: number }>
}

/** What was filed in this visit, for "All caught up". Categories with nothing filed are left out. */
export function summarizeFiled(items: FiledItem[]): SessionSummary {
  const order: Category[] = ["needs", "wants", "savings"]
  const byCategory = order
    .map((category) => {
      const matching = items.filter((item) => item.category === category)
      return { category, count: matching.length, totalCents: matching.reduce((sum, item) => sum + item.amountCents, 0) }
    })
    .filter((row) => row.count > 0)
  return { count: items.length, totalCents: items.reduce((sum, item) => sum + item.amountCents, 0), byCategory }
}

/** Oldest capture first, so the queue reads in the order things happened. */
export function sortQueue(items: PendingTransaction[]): PendingTransaction[] {
  return [...items].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt) || a.id.localeCompare(b.id))
}

/** The fund a draft goes to: only for Savings, only an active fund; when not picked, the remembered one. */
export function draftFundId(draft: ReviewDraft, activeFundIds: ReadonlySet<string>, remembered: string): string {
  if (draft.category !== "savings") return ""
  const id = draft.fundId ?? remembered
  return activeFundIds.has(id) ? id : ""
}
