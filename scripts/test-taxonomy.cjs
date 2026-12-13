// Tags, contexts and cards: usage counts and dates, the words on the management pages, their order, and the
// rewrite that moves everything off an item before it is removed.
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const assert = require("node:assert/strict")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename)
const usageLib = require("../lib/domain/financial/taxonomy-usage.ts")
const merge = require("../lib/domain/financial/taxonomy-merge.ts")

const today = "2026-12-12"
const tx = (date, cents, tagId, contextId = null, cardId = null) => ({ date, amountCents: cents, tagId, contextId, cardId })
const transactions = [
  tx("2026-12-09", 4210, "dining", null, "amex"),
  tx("2026-12-02", 2000, "dining", "japan", "amex"),
  tx("2026-10-03", 12000, "dining", "japan", "debit"),
  tx("2026-10-17", 3000, "travel", "japan", null),
  tx("2025-03-04", 500, "dining"),
]
const rules = [
  { seriesId: "s1", tagId: "subs", contextId: null, cardId: "amex", active: true },
  { seriesId: "s1", tagId: "subs", contextId: null, cardId: "amex", active: true },
  { seriesId: "s2", tagId: "subs", contextId: null, cardId: null, active: true },
  { seriesId: "s3", tagId: "dining", contextId: null, cardId: null, active: false },
]
const usage = usageLib.taxonomyUsage(transactions, rules, "2026-12")

// --- Usage: one pass, every kind ------------------------------------------------------
{
  assert.deepEqual(usage.tag.dining, { count: 4, totalCents: 18710, monthCount: 2, monthCents: 6210, firstDate: "2025-03-04", lastDate: "2026-12-09", recurringCount: 0 }, "an inactive bill is not counted")
  assert.equal(usage.tag.subs.recurringCount, 2, "a bill counts once however many versions it has")
  assert.equal(usage.tag.subs.count, 0)
  assert.deepEqual([usage.context.japan.count, usage.context.japan.firstDate, usage.context.japan.lastDate], [3, "2026-10-03", "2026-12-02"])
  assert.deepEqual([usage.card.amex.monthCount, usage.card.amex.monthCents, usage.card.amex.recurringCount], [2, 6210, 1])
  assert.deepEqual(usageLib.usageFor(usage, "tag", "missing"), usageLib.EMPTY_USAGE)
  assert.equal(usageLib.isUsed(usage.tag.subs), true, "recurring bills alone make a tag used")
  assert.equal(usageLib.isUsed(usageLib.EMPTY_USAGE), false)
}

// --- Dates ----------------------------------------------------------------------------
{
  assert.equal(usageLib.shortDate("2026-12-09", today), "Dec 9")
  assert.equal(usageLib.shortDate("2025-03-04", today), "Mar 4, 2025")
  assert.equal(usageLib.longDate("2026-03-04"), "Mar 4, 2026")
  assert.equal(usageLib.dateSpan("2026-10-03", "2026-10-17", today), "Oct 3 – 17")
  assert.equal(usageLib.dateSpan("2026-10-03", "2026-11-02", today), "Oct 3 – Nov 2")
  assert.equal(usageLib.dateSpan("2025-10-03", "2025-10-17", today), "Oct 3 – 17, 2025")
  assert.equal(usageLib.dateSpan("2026-10-03", "2026-10-03", today), "Oct 3")
}

// --- Row lines --------------------------------------------------------------------------
{
  assert.equal(usageLib.rowLine("tag", usage.tag.dining, today), "4 transactions · last Dec 9")
  assert.equal(usageLib.rowLine("tag", usage.tag.subs, today), "2 recurring bills")
  assert.equal(usageLib.rowLine("tag", usageLib.EMPTY_USAGE, today), "Not used yet")
  assert.equal(usageLib.rowLine("context", usage.context.japan, today), "$170.00 · 3 transactions · Oct 3 – Dec 2")
  assert.equal(usageLib.rowLine("context", usageLib.EMPTY_USAGE, today), "Not used yet")
  assert.equal(usageLib.rowLine("card", usage.card.amex, today, { isDefault: true }), "Default · $62.10 this month")
  assert.equal(usageLib.rowLine("card", usage.card.debit, today), "Not used this month · last Oct 3")
  assert.equal(usageLib.rowLine("card", usageLib.EMPTY_USAGE, today, { isDefault: true }), "Default · Not used yet")
}

// --- Detail rows and the Activity link --------------------------------------------------
{
  assert.deepEqual(usageLib.detailRows("tag", usage.tag.dining), [
    { label: "This month", value: "$62.10 · 2 transactions" },
    { label: "All time", value: "$187.10 · 4 transactions" },
    { label: "First used", value: "Mar 4, 2025" },
  ])
  assert.deepEqual(usageLib.detailRows("tag", usage.tag.travel)[0], { label: "This month", value: "Nothing yet" })
  assert.deepEqual(usageLib.detailRows("tag", usage.tag.subs).at(-1), { label: "Recurring bills", value: "2" })
  assert.deepEqual(usageLib.detailRows("tag", usageLib.EMPTY_USAGE), [], "nothing to show for an unused tag")
  assert.equal(usageLib.activityHref("tag", "dining"), "/transactions?tag_id=dining&when=all")
  assert.equal(usageLib.activityHref("context", "a b"), "/transactions?context_id=a%20b&when=all")
  assert.equal(usageLib.activityHref("card", "amex"), "/transactions?card_id=amex&when=all")
}

// --- Order and move targets ---------------------------------------------------------------
{
  const tags = [{ id: "subs", name: "subscriptions" }, { id: "dining", name: "Dining" }, { id: "travel", name: "Travel" }]
  assert.deepEqual(usageLib.orderItems("tag", tags, usage).map((item) => item.id), ["dining", "subs", "travel"], "tags A to Z, case ignored")
  const contexts = [{ id: "unused", name: "Austin move" }, { id: "wedding", name: "Wedding" }, { id: "japan", name: "Japan trip" }]
  const withWedding = { ...usage, context: { ...usage.context, wedding: { ...usageLib.EMPTY_USAGE, count: 1, lastDate: "2026-09-03" } } }
  assert.deepEqual(usageLib.orderItems("context", contexts, withWedding).map((item) => item.id), ["japan", "wedding", "unused"], "contexts by most recent use, unused last")
  assert.deepEqual(usageLib.moveTargets("tag", tags, "subs", usage).map((item) => item.id), ["dining", "travel"], "most used first, never itself")
}

// --- Remove step words ----------------------------------------------------------------------
{
  assert.equal(usageLib.removeButtonLabel("tag", usageLib.EMPTY_USAGE, undefined), "Remove tag")
  assert.equal(usageLib.removeButtonLabel("tag", usage.tag.dining, undefined), "Pick a tag")
  assert.equal(usageLib.removeButtonLabel("tag", usage.tag.dining, { name: "Dining out" }), "Move 4 to Dining out and remove")
  assert.equal(usageLib.removeButtonLabel("context", usage.context.japan, null), "Clear 3 and remove")
  assert.equal(usageLib.removeButtonLabel("card", usage.card.amex, undefined), "Pick a card or none")
  assert.equal(usageLib.attachedLine("tag", "Subs", usage.tag.subs), "2 recurring bills use Subs. Every transaction needs a tag, so pick where they go.")
  assert.equal(usageLib.attachedLine("card", "Amex", usage.card.amex), "2 transactions and 1 recurring bill use Amex. Move them to another card, or leave them without one.")
  assert.equal(usageLib.noneLabel("context"), "No context")
}

// --- The rewrite ----------------------------------------------------------------------------
{
  const records = [
    { id: "r1", family: "transaction", data: { id: "t1", tag_id: "dining", card_id: "amex" } },
    { id: "r2", family: "transaction", data: { id: "t2", tag_id: "food" } },
    { id: "r3", family: "recurring_series", data: { id: "v1", series_id: "s1", tag_id: "dining" } },
    { id: "r4", family: "recurring_series", data: { id: "v2", series_id: "s1", tag_id: "dining", ends_month: "2026-05" } },
    { id: "r5", family: "pending_transaction", data: { tag_id: "dining" } },
    { id: "r6", family: "transaction", data: { id: "t6", tagId: "dining" } },
    { id: "r7", family: "transaction", data: { id: "t7", tag: { id: "dining", name: "Dining" } } },
    { id: "r8", family: "transaction", data: { id: "t8", tag_id: "dining", is_deleted: true } },
    { id: "r9", family: "taxonomy_tag", data: { id: "dining", name: "Dining" } },
    { id: "r10", family: "fund_ledger_entry", data: { tag_id: "dining" } },
    { id: "r11", family: "transaction", data: { id: "t11", tag_id: 7 } },
  ]
  const moved = merge.rewriteReferences(records, "tag", "dining", "dining_out")
  assert.deepEqual(moved.map((item) => item.id), ["r1", "r3", "r4", "r5", "r6", "r7"], "transactions, every bill version and captures; not deleted, taxonomy or other families")
  assert.deepEqual(moved[0].data, { id: "t1", tag_id: "dining_out", card_id: "amex" }, "other fields stay")
  assert.deepEqual(moved[4].data, { id: "t6", tag_id: "dining_out" }, "older spellings become the canonical key")
  assert.deepEqual(moved[5].data, { id: "t7", tag_id: "dining_out" })
  assert.deepEqual(records[0].data.tag_id, "dining", "the input is not changed")
  assert.deepEqual(merge.rewriteReferences(records, "tag", "7", "x").map((item) => item.id), ["r11"], "numeric ids match their text")
  const cleared = merge.rewriteReferences(records, "card", "amex", null)
  assert.deepEqual(cleared, [{ id: "r1", family: "transaction", data: { id: "t1", tag_id: "dining", card_id: null } }])
  assert.deepEqual(merge.rewriteReferences([{ id: "c", family: "transaction", data: { context_id: null, context: "trip" } }], "context", "trip", null)[0].data, { context_id: null }, "a legacy key cannot shine through a cleared one")
  assert.equal(merge.taxonomyFamily("context"), "taxonomy_context")
}

// --- The operation commits one write, and a tag cannot be cleared ---------------------------
{
  const source = fs.readFileSync(path.join(root, "lib/privacy/encrypted-authority/taxonomy-operations.ts"), "utf8")
  const body = source.slice(source.indexOf("export async function mergeEncryptedTaxonomy"))
  assert.equal((body.match(/commitSourceDiff\(/g) ?? []).length, 1, "the move and the removal are one write")
  assert.match(body, /TAG_MOVE_REQUIRED/)
  const page = fs.readFileSync(path.join(root, "app/settings/_components/taxonomy-page.tsx"), "utf8")
  assert.match(page, /mergeTaxonomy\(kind, current\.id, to\)/, "every removal goes through the merge")
}

console.log("taxonomy: ok")
