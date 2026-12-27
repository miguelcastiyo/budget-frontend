// Review: the card's draft, suggestions, what is missing, and the end-of-session summary.
const assert = require("node:assert/strict")
require("./ts-loader.cjs")
const r = require("../app/review/_lib/review-draft.ts")

const pending = (extra = {}) => ({ id: "p1", capturedAt: "2026-12-10T16:42:00.000Z", date: "2026-12-10", amountCents: 650, description: "Coffee", category: null, tagId: null, cardId: null, contextId: null, isSplit: null, notes: null, ...extra })
const tags = new Set(["t-dining", "t-groceries"])
const suggestion = (extra = {}) => ({ expense: "Coffee", category: "wants", tag: { id: "t-dining", name: "Dining out", icon_key: null }, card: { id: "c-chase", name: "Chase", is_favorite: false }, is_split: false, confidence: "high", last_used_at: "2026-12-01", usage_count: 3, ...extra })

// Draft from a capture.
const draft = r.draftFromPending(pending())
assert.equal(draft.amount, "6.50")
assert.deepEqual(draft.touched, [])
assert.deepEqual(r.draftFromPending(pending({ category: "needs", tagId: "t-groceries", isSplit: false })).touched, ["category", "tagId", "isSplit"], "what the capture saved counts as chosen")
assert.deepEqual(r.missingFields(draft, tags), ["category", "tag"])
assert.equal(r.finalizeLabel(r.missingFields(draft, tags), false), "Pick a category")

// Suggestions fill everything not chosen, in one go.
const filled = r.applySuggestion(draft, suggestion(), tags)
assert.equal(filled.category, "wants")
assert.equal(filled.tagId, "t-dining")
assert.equal(filled.cardId, "c-chase")
assert.equal(filled.suggestedFrom, 3)
assert.deepEqual(r.missingFields(filled, tags), [])
assert.equal(r.finalizeLabel([], false), "Finalize")
assert.equal(r.finalizeLabel([], true), "Month is closed")
assert.equal(r.suggestionLabel(3), "Filled in from 3 past entries")
assert.equal(r.suggestionLabel(1), "Filled in from a past entry")

// ...but never overwrite the person's choices, and skip weak or stale suggestions.
const chosen = r.editDraft(draft, { tagId: "t-groceries" })
assert.deepEqual(chosen.touched, ["tagId"])
const respected = r.applySuggestion(chosen, suggestion(), tags)
assert.equal(respected.tagId, "t-groceries", "a chosen tag stays")
assert.equal(respected.category, "wants", "an unchosen category is still filled")
assert.equal(r.applySuggestion(draft, suggestion({ confidence: "low" }), tags), draft)
assert.equal(r.applySuggestion(draft, suggestion({ tag: { id: "t-deleted", name: "Old", icon_key: null } }), tags), draft, "inactive tags are not suggested")
const needsChosen = r.editDraft(draft, { category: "needs" })
assert.equal(r.applySuggestion(needsChosen, suggestion(), tags), needsChosen, "a suggestion for another category is ignored")
assert.equal(r.applySuggestion(draft, null, tags), draft)
assert.equal(r.applySuggestion(r.editDraft(draft, { isSplit: false }), suggestion({ is_split: true }), tags).isSplit, false)
assert.equal(r.applySuggestion(draft, suggestion({ is_split: true }), tags).isSplit, true)
const unchanged = r.applySuggestion(r.draftFromPending(pending({ category: "wants", tagId: "t-dining", cardId: "c-amex" })), suggestion(), tags)
assert.equal(unchanged.suggestedFrom, null, "nothing filled, no suggestion label")

// Picking which suggestion to use.
const items = [suggestion({ category: "needs", tag: { id: "t-groceries", name: "Groceries", icon_key: null } }), suggestion()]
assert.equal(r.pickSuggestion(items, "").category, "needs")
assert.equal(r.pickSuggestion(items, "wants").category, "wants")
assert.equal(r.pickSuggestion([], "wants"), null)

// Missing fields, in the order the card asks for them.
const amountless = r.draftFromPending(pending({ amountCents: null, description: "Farmers market" }))
assert.deepEqual(r.missingFields(amountless, tags), ["amount", "category", "tag"])
assert.equal(r.finalizeLabel(r.missingFields(amountless, tags), false), "Add an amount")
assert.equal(r.needsLabel("amount"), "Needs amount")
assert.deepEqual(r.missingFields(r.editDraft(amountless, { amount: "0" }), tags)[0], "amount", "zero is not an amount")
// A typed amount with $ and commas counts and is saved in canonical form; one with three decimals still needs fixing.
const pasted = r.editDraft(amountless, { amount: "$1,250.5" })
assert.ok(!r.missingFields(pasted, tags).includes("amount"), "a pasted $1,250.5 is an amount")
assert.equal(r.draftInput(pasted).amount, "1250.50", "saved without the $ and comma")
assert.ok(r.missingFields(r.editDraft(amountless, { amount: "12.345" }), tags).includes("amount"), "three decimals is not an amount")
// "12,50" isn't one either, and saving that draft is refused rather than stored as 1250.
const commaDraft = r.editDraft(amountless, { amount: "12,50" })
assert.ok(r.missingFields(commaDraft, tags).includes("amount"), "a decimal comma is not an amount")
{
  const { createPendingTransaction } = require("../lib/domain/financial/pending-transactions.ts")
  assert.throws(() => createPendingTransaction("p1", r.draftInput(commaDraft)), /validation failed/i)
  assert.equal(createPendingTransaction("p1", r.draftInput(pasted)).amountCents, 125050)
  assert.equal(createPendingTransaction("p1", { amount: "1,250.00" }).amountCents, 125000)
}
assert.deepEqual(r.missingFields(r.editDraft(amountless, { amount: "abc" }), tags)[0], "amount")
assert.deepEqual(r.missingFields(r.draftFromPending(pending({ description: null })), tags)[0], "description")
assert.ok(r.missingFields(r.editDraft(draft, { category: "needs", tagId: "t-deleted" }), tags).includes("tag"), "a deleted tag must be replaced")

// What finalize receives.
assert.deepEqual(r.draftInput(r.editDraft(filled, { notes: "with Sam" })), { amount: "6.50", description: "Coffee", date: "2026-12-10", category: "wants", tagId: "t-dining", cardId: "c-chase", contextId: null, isSplit: false, notes: "with Sam" })

// Split: the amount is what you paid; finalize gets your share and the split.
const halved = r.editDraft(filled, { isSplit: true, amount: "6.51" })
assert.deepEqual(r.draftInput(halved), { amount: "3.26", split: { totalCents: 651, settle: "owed" }, description: "Coffee", date: "2026-12-10", category: "wants", tagId: "t-dining", cardId: "c-chase", contextId: null, isSplit: true, notes: "" })
assert.deepEqual(r.draftInput(r.editDraft(halved, { splitShareMode: "other", splitOtherShare: "2.00", splitSettle: "settled" })).split, { totalCents: 651, settle: "settled" })
const tooMuch = r.editDraft(halved, { splitShareMode: "other", splitOtherShare: "9.00" })
assert.deepEqual(r.missingFields(tooMuch, tags), ["share"], "a share above what you paid must be fixed")
assert.equal(r.finalizeLabel(["share"], false), "Fix your share")
assert.equal(r.draftInput(tooMuch).split, undefined)

// Session summary and queue order.
assert.deepEqual(r.summarizeFiled([{ category: "needs", amountCents: 6210 }, { category: "wants", amountCents: 650 }, { category: "needs", amountCents: 1200 }]), {
  count: 3, totalCents: 8060, byCategory: [{ category: "needs", count: 2, totalCents: 7410 }, { category: "wants", count: 1, totalCents: 650 }],
})
assert.deepEqual(r.summarizeFiled([]), { count: 0, totalCents: 0, byCategory: [] })
assert.deepEqual(r.sortQueue([pending({ id: "b", capturedAt: "2026-12-10T10:00:00Z" }), pending({ id: "a", capturedAt: "2026-12-09T10:00:00Z" }), pending({ id: "c", capturedAt: "2026-12-10T10:00:00Z" })]).map((item) => item.id), ["a", "b", "c"])

console.log("Review flow tests passed")
