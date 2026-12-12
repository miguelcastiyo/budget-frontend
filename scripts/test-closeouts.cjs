// Month closeout writes, run through the real encrypted authority against an in-memory backend
// that enforces record revisions and record-ID uniqueness the way the PHP batch endpoint does.
const fs = require("node:fs"), path = require("node:path"), Module = require("node:module"), assert = require("node:assert/strict")
const { webcrypto } = require("node:crypto"), ts = require("typescript")
const root = path.resolve(__dirname, ".."), resolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return resolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename)
global.window = { isSecureContext: true, crypto: webcrypto, location: { hostname: "example.com" } }; global.crypto = webcrypto

const { EncryptedFinancialAuthority } = require("../lib/privacy/encrypted-authority/authority.ts")
const { closeEncryptedMonth, updateEncryptedMonthCloseout, reopenEncryptedMonth, keepEncryptedMonthCloseout } = require("../lib/privacy/encrypted-authority/closeout-operations.ts")
const { isCloseoutConflict, closeoutConflictMessage } = require("../lib/month-closeout.ts")

const MONTH = "2025-01"

/** Answers sync and batch requests; a batch is all-or-nothing and conflicts with 409 like the real API. */
function fakeBackend() {
  const records = new Map()
  let sequence = 0
  const conflict = (code) => Object.assign(new Error(code), { status: 409, error: { code: "CONFLICT", message: code } })
  return {
    records,
    active: () => [...records.values()].filter((envelope) => !envelope.deleted),
    async request(route, options = {}) {
      if (route.startsWith("/me/encrypted-records/sync")) {
        const after = BigInt(new URL(`http://test${route}`).searchParams.get("after") ?? "0")
        const changes = [...records.values()].filter((envelope) => BigInt(envelope.sync_sequence) > after).sort((a, b) => Number(BigInt(a.sync_sequence) - BigInt(b.sync_sequence)))
        return { changes, next_cursor: String(sequence), has_more: false }
      }
      if (route === "/me/encrypted-records/batch") {
        const body = JSON.parse(options.body)
        for (const { envelope } of body.creates) if (records.has(envelope.record_id)) throw conflict("DUPLICATE_RECORD")
        for (const { envelope, expected_revision } of body.updates) { const current = records.get(envelope.record_id); if (!current || current.deleted || current.record_revision !== expected_revision) throw conflict("REVISION_CONFLICT") }
        for (const { record_id, expected_revision } of body.tombstones) { const current = records.get(record_id); if (!current || current.deleted || current.record_revision !== expected_revision) throw conflict("REVISION_CONFLICT") }
        const written = []
        for (const { envelope } of [...body.creates, ...body.updates]) { const stored = { ...envelope, sync_sequence: String(++sequence) }; records.set(envelope.record_id, stored); written.push(stored) }
        for (const { record_id, expected_revision } of body.tombstones) {
          const { iv, ciphertext, ...rest } = records.get(record_id)
          const stored = { ...rest, record_revision: expected_revision + 1, deleted: true, sync_sequence: String(++sequence) }
          records.set(record_id, stored); written.push(stored)
        }
        return { records: written, idempotent: false }
      }
      throw new Error(`unexpected request ${route}`)
    },
  }
}

const transaction = (id, category, amountCents, date = `${MONTH}-10`) => ({ id, family: "transaction", data: { id, date, expense: `${category} spend`, amount_cents: amountCents, category, is_split: false, is_deleted: false } })

async function setup() {
  const backend = fakeBackend()
  const key = await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  const deviceA = new EncryptedFinancialAuthority(backend, key, "vault_test")
  const deviceB = new EncryptedFinancialAuthority(backend, key, "vault_test")
  await deviceA.bootstrap()
  await deviceA.commitSourceDiff({
    creates: [
      // $5,000 income: $2,500 needs, $1,500 wants, $1,000 savings.
      { id: "rec_budget", family: "budget_version", data: { id: "rec_budget", effective_month: MONTH, monthly_income_cents: 500000, allocation_mode: "amount", needs_amount_cents: 250000, wants_amount_cents: 150000, savings_amount_cents: 100000 } },
      { id: "rec_fund", family: "fund", data: { id: "rec_fund", name: "Emergency", fund_type: "emergency", status: "active", sort_order: 0 } },
      // $4,000 spent in total, so $1,000 is left over.
      transaction("rec_tx_needs", "needs", 200000), transaction("rec_tx_wants", "wants", 100000), transaction("rec_tx_savings", "savings", 100000),
    ],
    updates: [], tombstones: [],
  })
  await deviceB.bootstrap()
  return { backend, deviceA, deviceB }
}

const deps = (authority) => ({ authority, isAuthenticated: true })
const closeoutEntries = (authority) => authority.getState().fundLedgerEntries.filter((entry) => entry.source_type === "month_closeout" && entry.is_voided !== true)
const savedCloseout = (authority) => authority.getState().closeouts.find((item) => item.month === MONTH && item.is_deleted !== true)
const monthCloseouts = (backend, authority) => backend.active().filter((envelope) => authority.store.get(envelope.record_id)?.family === "month_closeout")

;(async () => {
  // Closing writes the closeout, its allocations and a fund entry for the fund allocation, and
  // carries the month's budget record unchanged as the compare-and-swap boundary.
  {
    const { backend, deviceA } = await setup()
    const budgetBefore = deviceA.store.get("rec_budget")
    const closed = await closeEncryptedMonth(deps(deviceA), MONTH, { notes: "first", allocations: [
      { allocation_type: "fund", fund_id: "rec_fund", amount: "600.00", label: "Emergency" },
      { allocation_type: "savings", amount: "400.00", label: "Savings" },
    ] })
    assert.equal(closed.status, "closed")
    assert.equal(closed.closeout.surplus_amount, "1000.00")
    assert.deepEqual(closed.closeout.allocations.map((item) => [item.allocation_type, item.amount]).sort(), [["fund", "600.00"], ["savings", "400.00"]])
    assert.deepEqual(closeoutEntries(deviceA).map((entry) => [entry.fund_id, entry.amount_cents]), [["rec_fund", 60000]], "only the fund allocation writes a fund entry")
    const budgetAfter = deviceA.store.get("rec_budget")
    assert.equal(budgetAfter.envelope.record_revision, budgetBefore.envelope.record_revision + 1, "the budget record is part of the closeout batch")
    assert.deepEqual(budgetAfter.data, budgetBefore.data, "the budget record is written back unchanged")
    assert.equal(monthCloseouts(backend, deviceA).length, 1)
  }

  // Editing a closed month replaces its allocations and fund entries and keeps its snapshot:
  // the result, the amounts and the closed date stay as they were when it was closed.
  {
    const { backend, deviceA } = await setup()
    const closed = await closeEncryptedMonth(deps(deviceA), MONTH, { notes: "first", allocations: [{ allocation_type: "fund", fund_id: "rec_fund", amount: "600.00" }] })
    // A late $100 Wants charge changes the live totals, but not the closed snapshot.
    await deviceA.commitSourceDiff({ creates: [transaction("rec_tx_late", "wants", 10000)], updates: [], tombstones: [] })
    const edited = await updateEncryptedMonthCloseout(deps(deviceA), MONTH, { notes: "edited", allocations: [
      { allocation_type: "fund", fund_id: "rec_fund", amount: "250.00" },
      { allocation_type: "debt", amount: "100.00", label: "Card" },
    ] })
    assert.equal(edited.status, "closed")
    assert.deepEqual(edited.closeout.allocations.map((item) => [item.allocation_type, item.amount]).sort(), [["debt", "100.00"], ["fund", "250.00"]], "edited allocations replace the old ones")
    assert.deepEqual(closeoutEntries(deviceA).map((entry) => entry.amount_cents), [25000], "the old fund entry is replaced, not added to")
    assert.equal(edited.closeout.notes, "edited")
    assert.equal(edited.closeout.surplus_amount, "1000.00", "editing does not recalculate the result")
    assert.equal(edited.closeout.closed_at, closed.closeout.closed_at, "editing keeps the closed date")
    assert.equal(edited.computed.surplus_amount, "900.00", "the live totals still reflect the late charge")
    assert.equal(monthCloseouts(backend, deviceA).length, 1)

    const notesOnly = await updateEncryptedMonthCloseout(deps(deviceA), MONTH, { allocations: [{ allocation_type: "fund", fund_id: "rec_fund", amount: "250.00" }] })
    assert.equal(notesOnly.closeout.notes, "edited", "a save without notes keeps the saved note")

    await reopenEncryptedMonth(deps(deviceA), MONTH)
    await assert.rejects(() => updateEncryptedMonthCloseout(deps(deviceA), MONTH, { notes: "x", allocations: [] }), /MONTH_CLOSEOUT_NOT_CLOSED/, "only a closed month can be edited")
  }

  // A closed month records the totals it was closed with, and says what changed since then.
  {
    const { deviceA } = await setup()
    const closed = await closeEncryptedMonth(deps(deviceA), MONTH, { allocations: [{ allocation_type: "fund", fund_id: "rec_fund", amount: "1000.00" }] })
    assert.equal(closed.closeout.is_stale, false)
    assert.deepEqual(closed.closeout.stale_reasons, [])
    assert.deepEqual(savedCloseout(deviceA).snapshot_totals_cents, { planned: { needs: 250000, wants: 150000, savings: 100000 }, actual: { needs: 200000, wants: 100000, savings: 100000 } })
    assert.equal(closed.closeout.allocations[0].fund_name, "Emergency", "allocations carry the fund's name")

    // A late $100 Wants charge and a budget change on the same month.
    await deviceA.commitSourceDiff({ creates: [transaction("rec_tx_late", "wants", 10000)], updates: [], tombstones: [] })
    const budget = deviceA.store.get("rec_budget")
    await deviceA.commitSourceDiff({ creates: [], updates: [{ id: "rec_budget", family: "budget_version", data: { ...budget.data, needs_amount_cents: 260000, wants_amount_cents: 140000 } }], tombstones: [] })
    const { encryptedCloseout } = require("../lib/privacy/encrypted-authority/derived.ts")
    const stale = encryptedCloseout(deviceA.getState(), MONTH).closeout
    assert.equal(stale.is_stale, true)
    assert.deepEqual(stale.stale_reasons, ["Needs budget: was $2,500.00, now $2,600.00", "Wants budget: was $1,500.00, now $1,400.00", "Wants spending: was $1,000.00, now $1,100.00"])

    // Editing allocations doesn't count as reviewing the change.
    await updateEncryptedMonthCloseout(deps(deviceA), MONTH, { allocations: [{ allocation_type: "fund", fund_id: "rec_fund", amount: "900.00" }] })
    assert.equal(encryptedCloseout(deviceA.getState(), MONTH).closeout.is_stale, true, "an edit keeps the original baseline")

    // Keeping the closeout accepts the live totals without touching the result, allocations or fund entries.
    const kept = await keepEncryptedMonthCloseout(deps(deviceA), MONTH)
    assert.equal(kept.closeout.is_stale, false)
    assert.equal(kept.closeout.surplus_amount, "1000.00", "keeping does not recalculate the result")
    assert.deepEqual(kept.closeout.allocations.map((item) => item.amount), ["900.00"])
    assert.deepEqual(closeoutEntries(deviceA).map((entry) => entry.amount_cents), [90000])
    assert.deepEqual(savedCloseout(deviceA).snapshot_totals_cents.actual.wants, 100000, "the snapshot stays as closed")
    assert.equal(savedCloseout(deviceA).reviewed_totals_cents.actual.wants, 110000)

    // A further change makes it stale again, measured from the kept totals.
    await deviceA.commitSourceDiff({ creates: [transaction("rec_tx_later", "needs", 5000)], updates: [], tombstones: [] })
    assert.deepEqual(encryptedCloseout(deviceA.getState(), MONTH).closeout.stale_reasons, ["Needs spending: was $2,000.00, now $2,050.00"])

    // Re-closing starts a fresh snapshot.
    const reclosed = await closeEncryptedMonth(deps(deviceA), MONTH, { allocations: [] })
    assert.equal(reclosed.closeout.is_stale, false)
    assert.equal(savedCloseout(deviceA).reviewed_totals_cents, null)

    await reopenEncryptedMonth(deps(deviceA), MONTH)
    await assert.rejects(() => keepEncryptedMonthCloseout(deps(deviceA), MONTH), /MONTH_CLOSEOUT_NOT_CLOSED/, "only a closed month can be kept")
  }

  // A closeout saved before totals were recorded compares its result instead.
  {
    const { closeoutStaleReasons } = require("../lib/privacy/encrypted-authority/derived.ts")
    const live = { planned: { needs: 250000, wants: 150000, savings: 100000 }, actual: { needs: 200000, wants: 110000, savings: 100000 } }
    assert.deepEqual(closeoutStaleReasons({ surplus_amount_cents: 100000, deficit_amount_cents: 0 }, live), ["Result: $1,000.00 under plan when closed, $900.00 under plan now"])
    assert.deepEqual(closeoutStaleReasons({ surplus_amount_cents: 90000, deficit_amount_cents: 0 }, live), [])
    assert.deepEqual(closeoutStaleReasons({}, live), [], "a closeout with no saved result can't be compared")
  }

  // A rollover adds to the next month's budget for as long as the month it came from stays closed.
  {
    const { deviceA } = await setup()
    const { encryptedMonthOverview, encryptedCloseout, encryptedSavingsPlan, closeoutTotalsCents } = require("../lib/privacy/encrypted-authority/derived.ts")
    const { getEncryptedBudgetResolution } = require("../lib/privacy/encrypted-authority/budget-operations.ts")
    const FEB = "2025-02"
    const febCategory = (category) => encryptedMonthOverview(deviceA.getState(), FEB, "2025-02-10").categories.find((item) => item.category === category)

    await assert.rejects(() => closeEncryptedMonth(deps(deviceA), MONTH, { allocations: [{ allocation_type: "rollover", amount: "300.00", target_month: "2025-03", category: "wants" }] }), /next month/, "a rollover goes to the next month")
    await assert.rejects(() => closeEncryptedMonth(deps(deviceA), MONTH, { allocations: [{ allocation_type: "rollover", amount: "300.00", target_month: FEB }] }), /Choose the budget/, "a rollover names a budget")

    const closed = await closeEncryptedMonth(deps(deviceA), MONTH, { allocations: [
      { allocation_type: "rollover", amount: "300.00", target_month: FEB, category: "wants" },
      { allocation_type: "rollover", amount: "200.00", target_month: FEB, category: "savings" },
    ] })
    assert.deepEqual(closed.closeout.allocations.map((item) => [item.category, item.target_month, item.amount]).sort(), [["savings", FEB, "200.00"], ["wants", FEB, "300.00"]])
    assert.equal(closeoutEntries(deviceA).length, 0, "a rollover moves no fund money")

    const wants = febCategory("wants")
    assert.equal(wants.budget_amount, "1800.00", "February's Wants is its $1,500 plus $300 rolled in")
    assert.equal(wants.rollover_amount, "300.00")
    assert.equal(wants.rollover_from_month, MONTH)
    assert.equal(febCategory("needs").rollover_amount, "0.00")
    assert.equal(febCategory("needs").rollover_from_month, null)
    const febOverview = encryptedMonthOverview(deviceA.getState(), FEB, "2025-02-10")
    assert.equal(febOverview.summary.total_budget, "5500.00", "the month's total includes the rollover")
    assert.equal(febOverview.summary.left_this_month, "5500.00")
    assert.equal(encryptedSavingsPlan(deviceA.getState(), FEB).budget.savings_budget, "1200.00", "the savings plan sees the rolled-in savings")
    assert.deepEqual(closeoutTotalsCents(deviceA.getState(), FEB).planned, { needs: 250000, wants: 180000, savings: 120000 }, "February's closeout uses the same budget")
    assert.deepEqual(getEncryptedBudgetResolution(deviceA, FEB).rollover_in, { from_month: MONTH, needs: "0.00", wants: "300.00", savings: "200.00", total: "500.00" })
    assert.equal(getEncryptedBudgetResolution(deviceA, MONTH).rollover_in, null)
    assert.equal(febCategory("wants").budget_amount, "1800.00")
    assert.equal(encryptedMonthOverview(deviceA.getState(), MONTH, "2025-02-10").categories.find((item) => item.category === "wants").budget_amount, "1500.00", "the source month's own budget is unchanged")

    // Close February, then change January's rollover: February is now "Changed since closing".
    await closeEncryptedMonth(deps(deviceA), FEB, { allocations: [] })
    await updateEncryptedMonthCloseout(deps(deviceA), MONTH, { allocations: [{ allocation_type: "rollover", amount: "100.00", target_month: FEB, category: "wants" }] })
    assert.equal(febCategory("wants").budget_amount, "1600.00", "editing the rollover changes February")
    assert.equal(febCategory("savings").rollover_amount, "0.00")
    assert.deepEqual(encryptedCloseout(deviceA.getState(), FEB).closeout.stale_reasons, ["Wants budget: was $1,800.00, now $1,600.00", "Savings budget: was $1,200.00, now $1,000.00"])

    // Reopening January takes the rollover back out.
    await reopenEncryptedMonth(deps(deviceA), MONTH)
    assert.equal(febCategory("wants").budget_amount, "1500.00")
    assert.equal(febCategory("wants").rollover_amount, "0.00")
  }

  // A rollover saved before rollovers named a budget was a note, and still changes nothing.
  {
    const { rolloverInCents } = require("../lib/privacy/encrypted-authority/derived.ts")
    const state = { closeouts: [{ id: "c1", month: MONTH, status: "closed" }, { id: "c2", month: "2024-12", status: "reopened" }], closeoutAllocations: [
      { id: "a1", closeout_id: "c1", allocation_type: "rollover", target_month: "2025-02", amount_cents: 5000 },
      { id: "a2", closeout_id: "c2", allocation_type: "rollover", target_month: "2025-02", category: "needs", amount_cents: 7000 },
      { id: "a3", closeout_id: "c1", allocation_type: "rollover", target_month: "2025-02", category: "needs", amount_cents: 2500 },
    ] }
    assert.deepEqual(rolloverInCents(state, "2025-02"), { cents: { needs: 2500, wants: 0, savings: 0 }, totalCents: 2500, fromMonth: MONTH }, "only categorised rollovers of closed months count")
  }

  // Two devices closing the same month at once: the second write conflicts instead of creating a
  // second closeout with a second set of fund contributions.
  {
    const { backend, deviceA, deviceB } = await setup()
    const syncB = deviceB.bootstrap.bind(deviceB)
    deviceB.bootstrap = async () => deviceB.getState() // B read the month just before A wrote.
    await closeEncryptedMonth(deps(deviceA), MONTH, { allocations: [{ allocation_type: "fund", fund_id: "rec_fund", amount: "1000.00" }] })
    const race = closeEncryptedMonth(deps(deviceB), MONTH, { allocations: [{ allocation_type: "fund", fund_id: "rec_fund", amount: "1000.00" }] })
    await assert.rejects(race, (error) => isCloseoutConflict(error), "the second close conflicts")
    assert.equal(monthCloseouts(backend, deviceA).length, 1, "only one closeout exists")
    await deviceA.bootstrap()
    assert.deepEqual(closeoutEntries(deviceA).map((entry) => entry.amount_cents), [100000], "the fund was credited once")

    // After syncing, B sees A's closeout; closing again replaces it rather than adding to it.
    deviceB.bootstrap = syncB
    await closeEncryptedMonth(deps(deviceB), MONTH, { allocations: [{ allocation_type: "fund", fund_id: "rec_fund", amount: "700.00" }] })
    assert.equal(monthCloseouts(backend, deviceB).length, 1)
    assert.deepEqual(closeoutEntries(deviceB).map((entry) => entry.amount_cents), [70000])
  }

  // A budget edit on another device between reading and closing also conflicts: the closeout's
  // numbers come from that budget.
  {
    const { deviceA, deviceB } = await setup()
    deviceB.bootstrap = async () => deviceB.getState()
    const budget = deviceA.store.get("rec_budget")
    await deviceA.commitSourceDiff({ creates: [], updates: [{ id: "rec_budget", family: "budget_version", data: { ...budget.data, needs_amount_cents: 300000, wants_amount_cents: 100000 } }], tombstones: [] })
    await assert.rejects(() => closeEncryptedMonth(deps(deviceB), MONTH, { allocations: [] }), (error) => isCloseoutConflict(error))
  }

  assert.equal(isCloseoutConflict({ status: 500 }), false)
  assert.equal(isCloseoutConflict(new Error("x")), false)
  assert.equal(closeoutConflictMessage("November"), "November was changed on another device. This now shows the latest; check it and try again.")
  console.log("Closeout checks passed")
})().catch((error) => { console.error(error); process.exitCode = 1 })
