// Copy for AI: the snapshot carries Budget's own figures (no second calculation), leaves out record IDs
// and, by default, notes; a context snapshot holds only that context; and its transactions import back
// as duplicates, which is what statement reconciliation relies on. Also the sheet's date rules.
const assert = require("node:assert/strict")
const { webcrypto } = require("node:crypto")
require("./ts-loader.cjs")
global.window = { isSecureContext: true, crypto: webcrypto, location: { hostname: "example.com" } }; global.crypto = webcrypto

const { EncryptedFinancialAuthority } = require("../lib/privacy/encrypted-authority/authority.ts")
const snapshots = require("../lib/privacy/encrypted-authority/assistant-snapshot.ts")
const { encryptedInsights, encryptedMonthOverview, encryptedCommitments } = require("../lib/privacy/encrypted-authority/derived.ts")
const { planEncryptedCsvImport } = require("../lib/privacy/encrypted-authority/import-operations.ts")
const flow = require("../app/settings/data/_lib/import-export.ts")
const rules = require("../app/settings/data/_lib/assistant-snapshot.ts")

const TODAY = "2026-12-15"
const SIX_MONTHS = { from: "2026-07-01", to: "2026-12-31" }

/** Answers sync and batch requests, enough for the authority to bootstrap and commit. */
function fakeBackend() {
  const records = new Map()
  let sequence = 0
  return {
    async request(route, options = {}) {
      if (route.startsWith("/me/encrypted-records/sync")) return { changes: [...records.values()], next_cursor: String(sequence), has_more: false }
      if (route === "/me/encrypted-records/batch") {
        const body = JSON.parse(options.body)
        const written = body.creates.map(({ envelope }) => { const stored = { ...envelope, sync_sequence: String(++sequence) }; records.set(envelope.record_id, stored); return stored })
        return { records: written, idempotent: false }
      }
      throw new Error(`unexpected request ${route}`)
    },
  }
}

const tx = (id, date, expense, cents, category, extra = {}) => ({ id, family: "transaction", data: { id, date, expense, amount_cents: cents, category, is_split: false, is_deleted: false, tag_id: "rec_tag_dining", card_id: "rec_card_chase", ...extra } })

async function setup() {
  const key = await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  const authority = new EncryptedFinancialAuthority(fakeBackend(), key, "vault_test")
  await authority.bootstrap()
  await authority.commitSourceDiff({
    creates: [
      { id: "rec_budget", family: "budget_version", data: { id: "rec_budget", effective_month: "2026-07", monthly_income_cents: 500000, allocation_mode: "amount", needs_amount_cents: 250000, wants_amount_cents: 150000, savings_amount_cents: 100000 } },
      { id: "rec_tag_dining", family: "taxonomy_tag", data: { id: "rec_tag_dining", name: "Dining", icon_key: "utensils" } },
      { id: "rec_tag_home", family: "taxonomy_tag", data: { id: "rec_tag_home", name: "Home" } },
      { id: "rec_tag_travel", family: "taxonomy_tag", data: { id: "rec_tag_travel", name: "Travel" } },
      { id: "rec_card_chase", family: "taxonomy_card", data: { id: "rec_card_chase", name: "Chase" } },
      { id: "rec_ctx_japan", family: "taxonomy_context", data: { id: "rec_ctx_japan", name: "Japan 2026" } },
      { id: "rec_ctx_empty", family: "taxonomy_context", data: { id: "rec_ctx_empty", name: "Someday" } },
      { id: "rec_rent", family: "recurring_series", data: { id: "rec_rent", series_id: "rec_rent", expense: "Rent", amount_cents: 120000, category: "needs", billing_type: "day_of_month", billing_day: 1, tag_id: "rec_tag_home", starts_month: "2026-07-01", ends_month: null, is_active: true, is_deleted: false } },
      { id: "rec_fund", family: "fund", data: { id: "rec_fund", name: "Emergency", fund_type: "emergency", status: "active", sort_order: 0 } },
      { id: "rec_fund_start", family: "fund_ledger_entry", data: { id: "rec_fund_start", fund_id: "rec_fund", entry_type: "starting_balance", direction: "in", amount_cents: 50000, source_type: "starting_balance", entry_date: "2026-07-01" } },
      tx("rec_tx_ramen", "2026-09-20", "Ramen", 1850, "wants", { notes: "with Alex" }),
      tx("rec_tx_hotel", "2026-10-10", "Hotel Tokyo", 60000, "wants", { tag_id: "rec_tag_travel", context_id: "rec_ctx_japan" }),
      tx("rec_tx_sushi", "2026-10-15", "Sushi", 8000, "wants", { context_id: "rec_ctx_japan" }),
      tx("rec_tx_trip_save", "2026-10-12", "Trip savings", 20000, "savings", { tag_id: "rec_tag_travel", context_id: "rec_ctx_japan" }),
      tx("rec_tx_tv", "2026-11-05", "TV | 65 inch", 200000, "wants", { tag_id: "rec_tag_home" }),
      tx("rec_tx_dinner", "2026-11-20", "Dinner with friends", 3000, "wants", { is_split: true, split_total_cents: 9000, split_settle: "owed" }),
      tx("rec_tx_groceries", "2026-12-03", "Groceries", 12000, "needs", { tag_id: "rec_tag_home", card_id: null }),
      tx("rec_tx_odd", "2026-12-04", "=SUM(`x`) ``` odd", 500, "wants"),
      tx("rec_tx_transfer", "2026-12-05", "Transfer", 30000, "savings", { tag_id: null, card_id: null }),
    ],
    updates: [], tombstones: [],
  })
  return authority
}

const deps = (authority) => ({ authority, isAuthenticated: true })
const all = (extra = {}) => ({ ...SIX_MONTHS, includeTransactions: true, includeNotes: false, ...extra })
const csvBlock = (markdown) => { const match = /^(`{3,})csv\n([\s\S]*?)\n\1$/m.exec(markdown); assert.ok(match, "the transactions sit in one fenced csv block"); return match[2] }

;(async () => {
  const authority = await setup()
  const state = authority.getState()

  // --- Figures come from the same derived functions the screens use ---------------
  {
    const snapshot = await snapshots.buildAssistantSnapshot(deps(authority), all(), TODAY)
    const insights = encryptedInsights(state, SIX_MONTHS.from, SIX_MONTHS.to, TODAY)
    assert.equal(snapshot.summary.spending, insights.total_spend)
    assert.equal(snapshot.summary.savings, insights.savings)
    assert.equal(snapshot.summary.upcoming, insights.upcoming)
    assert.deepEqual(snapshot.summary.byTag.map((item) => [item.tag, item.spend]), insights.tag_breakdown.map((item) => [item.tag_name, item.spend]))
    assert.equal(snapshot.commitments.monthly, encryptedCommitments(state, TODAY).monthly_total)
    assert.deepEqual(snapshot.months.map((item) => item.month), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"], "months up to this one")
    for (const month of snapshot.months) {
      const overview = encryptedMonthOverview(state, month.month, TODAY)
      assert.equal(month.spent, overview.summary.total_spent, `${month.month} spent`)
      assert.deepEqual(month.groups.map((item) => [item.group, item.spent, item.status]), overview.categories.map((item) => [item.category, item.actual_spend, item.status]), `${month.month} groups`)
    }
    const november = snapshot.months.find((item) => item.month === "2026-11")
    assert.equal(november.groups.find((item) => item.group === "wants").status, "over", "the TV put November's Wants over budget")
    assert.equal(snapshot.months.at(-1).inProgress, true)
    assert.equal(snapshot.funds[0].name, "Emergency")
    assert.equal(snapshot.funds[0].balance, "500.00")
    assert.equal(snapshot.savingsPlan.month, "2026-12", "the range reaches this month, so this month's plan is in")
    assert.deepEqual(snapshot.categories.tags.find((item) => item.name === "Dining"), { name: "Dining", usualGroup: "wants" })

    const markdown = snapshots.renderAssistantSnapshotMarkdown(snapshot)
    assert.ok(markdown.startsWith("# Budget snapshot\n\nFormat v1 · as of 2026-12-15 · All spending, 2026-07-01 to 2026-12-31."))
    assert.ok(markdown.includes(`Spending: **${insights.total_spend}** across ${insights.total_transactions} charges, counting recurring bills that are due`), "the count includes bills not logged yet, unlike the transaction list")
    assert.ok(markdown.includes("| 2026-11 | 5000.00 |"), "November's row")
    assert.ok(markdown.includes("2030.00 of 1500.00 (over)"), "a group over its budget says so")
    assert.ok(markdown.includes("| Month | Income | Spent (needs + wants) |"), "money kept says what its spending covers")
    assert.ok(markdown.includes("TV \\| 65 inch"), "a pipe in a description can't add a table column")
    assert.ok(markdown.includes("## Reconciling a statement"))

    // --- Nothing that identifies records or the account --------------------------
    for (const leak of ["rec_", "user_id", "icon_key", "utensils", "vault_test", "authority-user"]) assert.ok(!markdown.includes(leak), `no ${leak} in the snapshot`)
    // --- Notes stay out unless asked for -----------------------------------------
    assert.ok(!markdown.includes("with Alex"), "notes are off by default")
    const withNotes = snapshots.renderAssistantSnapshotMarkdown(await snapshots.buildAssistantSnapshot(deps(authority), all({ includeNotes: true }), TODAY))
    assert.ok(withNotes.includes("with Alex"))

    // --- A description with backticks stays inside the fence; formulas stay escaped --
    const csv = csvBlock(markdown)
    assert.ok(csv.startsWith(`${require("../lib/domain/financial/csv.ts").TRANSACTIONS_CSV_HEADER}\n`))
    assert.equal(csv.split("\n").length - 1, snapshot.transactions.count)
    assert.ok(csv.includes("'=SUM(`x`) ``` odd"), "a leading = is escaped as in the CSV export")
    assert.equal(snapshots.fenceFor("a ``` b"), "````")
    assert.equal(snapshots.fenceFor("plain"), "```")

    // --- Reconciliation: the snapshot's transactions import back as duplicates -----
    const parsed = flow.parseCsvText(csv)
    const { mapping, categoryMode } = flow.suggestMapping(parsed)
    const rows = flow.csvRows(parsed, { mapping, categoryMode, categoryValueMap: {}, defaultCategory: "wants", cardForAll: "" })
    const tags = state.tags.map((item) => ({ id: item.id, name: item.name, icon_key: null }))
    const plan = planEncryptedCsvImport(authority, rows, { year: 2026, tagValueMap: flow.defaultTagValueMap(parsed.rows, mapping.tag, tags) })
    assert.deepEqual(plan.errors, [], "every row reads back")
    assert.deepEqual(plan.accepted, [], "everything is already here, including a description the export escaped")
    assert.equal(plan.duplicates.length, snapshot.transactions.count)
    assert.ok(plan.duplicates.some((row) => row.expense === "Ramen"), "a tagged, carded purchase is a duplicate")
    assert.ok(plan.duplicates.some((row) => row.expense === "Dinner with friends"), "so is a split, by your share")

    // --- Summary only --------------------------------------------------------------
    const summaryOnly = snapshots.renderAssistantSnapshotMarkdown(await snapshots.buildAssistantSnapshot(deps(authority), all({ includeTransactions: false }), TODAY))
    assert.ok(!summaryOnly.includes("## Transactions") && !summaryOnly.includes("## Reconciling a statement"))
  }

  // --- One context ---------------------------------------------------------------
  {
    const contexts = snapshots.assistantSnapshotContexts(state)
    assert.deepEqual(contexts.map((item) => [item.name, item.firstDate, item.lastDate, item.count]), [["Japan 2026", "2026-10-10", "2026-10-15", 3], ["Someday", null, null, 0]])
    const japan = contexts[0]
    const dates = rules.snapshotContextDates(japan)
    const snapshot = await snapshots.buildAssistantSnapshot(deps(authority), { ...dates, contextId: japan.id, includeTransactions: true, includeNotes: false }, TODAY)
    assert.deepEqual(snapshot.scope, { kind: "context", name: "Japan 2026", from: "2026-10-10", to: "2026-10-15" })
    assert.equal(snapshot.summary, null)
    assert.deepEqual(snapshot.months, [])
    assert.equal(snapshot.context.spending, "680.00", "hotel and sushi; the savings transfer is not spending")
    assert.equal(snapshot.context.savings, "200.00")
    assert.deepEqual(snapshot.context.byTag.map((item) => [item.tag, item.spend, item.percent]), [["Travel", "600.00", "88.24"], ["Dining", "80.00", "11.76"]])
    assert.equal(snapshot.transactions.count, 3)
    const markdown = snapshots.renderAssistantSnapshotMarkdown(snapshot)
    assert.ok(markdown.includes("Context “Japan 2026”, 2026-10-10 to 2026-10-15"))
    assert.ok(markdown.includes("## Context: Japan 2026"))
    const csv = csvBlock(markdown)
    assert.ok(!csv.includes("Ramen") && !csv.includes("Groceries"), "only the context's transactions")
    await assert.rejects(() => snapshots.buildAssistantSnapshot(deps(authority), { ...dates, contextId: "rec_missing", includeTransactions: false, includeNotes: false }, TODAY), /ASSISTANT_SNAPSHOT_CONTEXT_NOT_FOUND/)
    assert.deepEqual(rules.snapshotContextDates(contexts[1]), { error: "This context has no transactions yet." })
    assert.deepEqual(rules.snapshotContextDates(undefined), { error: "Pick a context." })
  }

  // --- The sheet's rules -----------------------------------------------------------
  assert.deepEqual(rules.SNAPSHOT_COVERS.map((item) => item.label), ["3M", "6M", "Year", "Context"], "the Insights periods, plus Context")
  assert.deepEqual(rules.snapshotPeriodDates("3m", TODAY), { from: "2026-10-01", to: "2026-12-31" })
  assert.deepEqual(rules.snapshotPeriodDates("6m", TODAY), SIX_MONTHS)
  assert.deepEqual(rules.snapshotPeriodDates("year", TODAY), { from: "2026-01-01", to: "2026-12-31" })
  assert.deepEqual(rules.snapshotPeriodDates("year", "2026-03-02"), { from: "2026-01-01", to: "2026-12-31" }, "Year is the calendar year, as on Insights")
  assert.deepEqual(rules.snapshotPeriodDates("6m", "2026-03-02"), { from: "2025-10-01", to: "2026-03-31" }, "across a year boundary")
  assert.equal(rules.snapshotDatesLabel("2026-07-01", "2026-12-31"), "Jul 1 – Dec 31, 2026")
  assert.equal(rules.snapshotDatesLabel("2025-10-01", "2026-03-31"), "Oct 1, 2025 – Mar 31, 2026")
  assert.equal(rules.snapshotDatesLabel("2026-10-10", "2026-10-10"), "Oct 10, 2026")
  assert.equal(rules.snapshotFileName(TODAY), "budget-snapshot-2026-12-15.md")
  assert.equal(rules.snapshotContentsLine("6m", true, 412), "Includes monthly budgets, spending by tag, bills, funds and 412 transactions")
  assert.equal(rules.snapshotContentsLine("6m", false, 412), "Includes monthly budgets, spending by tag, bills and funds")
  assert.equal(rules.snapshotContentsLine("context", true, 1), "Includes its total, spending by tag, funds and 1 transaction")
  assert.equal(rules.snapshotContentsLine("context", false, 0), "Includes its total, spending by tag and funds")
  assert.equal(rules.snapshotSizeLabel(49152), "about 48 KB")
  assert.equal(rules.snapshotSizeLabel(300), "about 1 KB")

  console.log("assistant snapshot ok")
})().catch((error) => { console.error(error); process.exit(1) })
