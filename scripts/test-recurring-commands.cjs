const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")
const { webcrypto } = require("node:crypto")
const ts = require("typescript")

const root = path.resolve(__dirname, "..")
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) {
  return originalResolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options)
}
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText, filename)

global.window = { isSecureContext: true, crypto: webcrypto }

const commands = require("../lib/privacy/encrypted-authority/recurring-commands.ts")
const { deepEqual, equal } = require("node:assert/strict")
const { ApiError } = require("../lib/api/core.ts")
const { EncryptedFinancialAuthority } = require("../lib/privacy/encrypted-authority/authority.ts")
const { materializeEncryptedRecurring } = require("../lib/privacy/encrypted-authority/recurring-mutation.ts")
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const record = (id, data, family = "recurring_series") => ({ id, envelope: { record_id: id }, family, sourceId: id, data: { id, ...data } })
const monthKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
const shiftMonth = (month, amount) => {
  const [year, monthNumber] = month.split("-").map(Number)
  const date = new Date(year, monthNumber - 1 + amount, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
}
const currentMonth = monthKey()
const nextMonth = shiftMonth(currentMonth, 1)
const followingMonth = shiftMonth(currentMonth, 2)
const previousMonth = shiftMonth(currentMonth, -1)

const createAuthority = (initialRecords = [], recurringOccurrences = []) => {
  const records = new Map(initialRecords.map((item) => [item.envelope.record_id, item]))
  let commitCount = 0
  const authority = {
    store: { get: (id) => records.get(id), values: () => [...records.values()] },
    getState: () => ({ recurringRules: [...records.values()].filter((item) => item.family === "recurring_series").map((item) => item.data), recurringOccurrences, transactions: [], tags: [{ id: "tag_1", isDeleted: false }], cards: [], fundLedgerEntries: [] }),
    createSource: async (family, schemaVersion, id, data) => records.set(id, { envelope: { record_id: id }, family, schemaVersion, sourceId: id, data }),
    update: async (id, data) => {
      const current = records.get(id)
      assert(current, `record ${id} exists for update`)
      records.set(id, { ...current, data })
    },
    commitSourceDiff: async ({ creates, updates, tombstones }) => {
      commitCount += 1
      for (const update of updates) {
        const current = records.get(update.id)
        assert(current, `record ${update.id} exists for commit update (${JSON.stringify([...records.keys()])})`)
        records.set(update.id, { ...current, data: update.data })
      }
      for (const create of creates) records.set(create.id, { envelope: { record_id: create.id }, family: create.family, sourceId: create.id, data: create.data })
      for (const tombstone of tombstones) records.delete(tombstone.id)
    },
  }
  return { authority, records, getCommitCount: () => commitCount }
}

const currentData = {
  series_id: "series_1", expense: "Rent", amount: "1200.00", amount_cents: 120000, category: "needs",
  billing_type: "day_of_month", billing_day: 1, tag_id: "tag_1", starts_month: "2026-01-01", ends_month: null, is_active: true, is_deleted: false,
}

;(async () => {
  const created = createAuthority()
  await commands.createEncryptedRecurringExpense(created.authority, currentData)
  assert(created.records.size === 1, "create persists one recurring record")

  // Rent split in half: the rule keeps what you pay beside your share; clearing it removes all three fields.
  {
    const rent = createAuthority()
    await commands.createEncryptedRecurringExpense(rent.authority, { ...currentData, amount: "1500.00", split: { total: "3000.00", settle: "owed", paid_back_each_month: true } })
    const [saved] = [...rent.records.values()]
    assert(saved.data.amount_cents === 150000 && saved.data.split_total_cents === 300000 && saved.data.split_settle === "owed" && saved.data.split_paid_back_each_month === true && !("split" in saved.data), "a split rule stores its split fields, not the request's split")
    await commands.updateEncryptedRecurringExpense(rent.authority, saved.sourceId, { amount: "3000.00", split: null })
    const cleared = rent.records.get(saved.sourceId).data
    assert(cleared.amount_cents === 300000 && cleared.split_total_cents === null && cleared.split_settle === null && cleared.split_paid_back_each_month === null, "split: null clears it")
    let refused = null
    try { await commands.createEncryptedRecurringExpense(rent.authority, { ...currentData, amount: "3500.00", split: { total: "3000.00", settle: "owed" } }) } catch (error) { refused = error }
    assert(refused?.code === "VALIDATION_FAILED", "a share above what you pay is refused")
  }
  const createdRecord = [...created.records.values()][0]
  assert(createdRecord.data.expense === "Rent" && createdRecord.data.amount_cents === 120000, "create persists normalized recurring data")

  const edited = createAuthority([record("rule_1", currentData)])
  await commands.updateEncryptedRecurringExpense(edited.authority, "rule_1", { amount: "1250.00", expense: "Rent and utilities" })
  assert(edited.records.get("rule_1").data.amount_cents === 125000 && edited.records.get("rule_1").data.expense === "Rent and utilities", "edit persists updated recurring data")

  const scheduled = createAuthority([record("rule_1", currentData)])
  await commands.scheduleEncryptedRecurringExpenseChange(scheduled.authority, "rule_1", { effective_month: nextMonth, amount: "1300.00" })
  assert(scheduled.records.get("rule_1").data.ends_month === shiftMonth(nextMonth, -1), "schedule closes the current version before the effective month")
  const scheduledRecord = [...scheduled.records.values()].find((item) => item.envelope.record_id !== "rule_1")
  assert(scheduledRecord && scheduledRecord.data.starts_month === nextMonth && scheduledRecord.data.amount_cents === 130000, "schedule persists a future version")

  let duplicateError = null
  try {
    await commands.scheduleEncryptedRecurringExpenseChange(scheduled.authority, "rule_1", { effective_month: followingMonth, amount: "1400.00" })
  } catch (error) {
    duplicateError = error
  }
  assert(duplicateError?.code === "RECURRING_CHANGE_ALREADY_SCHEDULED", "duplicate schedule returns its domain error code")

  const historicalSchedule = createAuthority([record("rule_1", currentData)])
  let historicalError = null
  try {
    await commands.scheduleEncryptedRecurringExpenseChange(historicalSchedule.authority, "rule_1", { effective_month: previousMonth, amount: "1300.00" })
  } catch (error) {
    historicalError = error
  }
  assert(historicalError?.code === "RECURRING_EFFECTIVE_MONTH_IN_PAST", "backdated schedule returns its domain error code")

  const noOpSchedule = createAuthority([record("rule_1", currentData)])
  let noOpError = null
  try {
    await commands.scheduleEncryptedRecurringExpenseChange(noOpSchedule.authority, "rule_1", { effective_month: nextMonth })
  } catch (error) {
    noOpError = error
  }
  assert(noOpError?.code === "RECURRING_NO_OP_CHANGE", "no-op schedule returns its domain error code")

  const postedScheduled = createAuthority(
    [record("rule_1", { ...currentData, ends_month: shiftMonth(nextMonth, -1) }), scheduledRecord],
    [{ recurring_expense_id: scheduledRecord.sourceId, occurrence_month: `${nextMonth}-01`, transaction_id: "txn_scheduled" }],
  )
  let postedEditError = null
  try {
    await commands.updateEncryptedRecurringExpense(postedScheduled.authority, scheduledRecord.sourceId, { amount: "1350.00" })
  } catch (error) {
    postedEditError = error
  }
  assert(postedEditError?.code === "RECURRING_VERSION_ALREADY_MATERIALIZED", "posted scheduled version cannot be edited into another timeline version")

  await commands.cancelEncryptedRecurringExpenseChange(scheduled.authority, "rule_1", scheduledRecord.sourceId)
  assert(scheduled.records.get("rule_1").data.ends_month === null && scheduled.records.size === 1, "cancel restores the current version and removes the future version")

  const protectedDelete = createAuthority([record("rule_1", { ...currentData, ends_month: "2026-08" }), scheduledRecord])
  let deleteConflict = null
  try {
    await commands.deleteEncryptedRecurringExpense(protectedDelete.authority, "rule_1")
  } catch (error) {
    deleteConflict = error
  }
  assert(deleteConflict?.code === "RECURRING_SCHEDULE_MUST_BE_CANCELED", "delete blocks a current version with a future schedule")

  const deleted = createAuthority([record("rule_1", currentData)])
  await commands.deleteEncryptedRecurringExpense(deleted.authority, "rule_1")
  assert(!deleted.records.has("rule_1"), "delete persists a tombstone")

  const postedTransaction = record("txn_1", { date: `${currentMonth}-15`, expense: "Rent", amount_cents: 120000, category: "needs", tag_id: "tag_1", card_id: null, recurring_expense_id: "rule_1", notes: "Current month note", is_split: true }, "transaction")
  const propagated = createAuthority([record("rule_1", currentData), postedTransaction])
  await commands.updateEncryptedRecurringTransaction(propagated.authority, postedTransaction, { ...postedTransaction.data, expense: "Rent and utilities", amount_cents: 125000, notes: "Changed note", date: `${currentMonth}-20`, is_split: false })
  const futureVersion = [...propagated.records.values()].find((item) => item.family === "recurring_series" && item.sourceId !== "rule_1")
  assert(futureVersion && futureVersion.data.starts_month === nextMonth && futureVersion.data.amount_cents === 125000 && futureVersion.data.expense === "Rent and utilities", "propagation creates the next future template")
  assert(propagated.records.get("txn_1").data.notes === "Changed note" && propagated.records.get("txn_1").data.date === `${currentMonth}-20` && propagated.records.get("txn_1").data.is_split === false, "propagation keeps occurrence-only edits on the transaction")
  assert(propagated.getCommitCount() === 1, "propagation commits transaction and recurring change in one batch")

  const scheduledExisting = record("rule_2", { ...currentData, id: "rule_2", series_id: "series_1", starts_month: nextMonth, amount_cents: 130000 })
  const existing = createAuthority([record("rule_1", { ...currentData, ends_month: shiftMonth(nextMonth, -1) }), scheduledExisting, postedTransaction])
  await commands.updateEncryptedRecurringTransaction(existing.authority, postedTransaction, { ...postedTransaction.data, tag_id: "tag_2" })
  assert(existing.records.size === 3 && existing.records.get("rule_2").data.tag_id === "tag_2", "propagation updates an existing future version without duplicating it")

  const materialized = createAuthority([record("rule_1", { ...currentData, ends_month: shiftMonth(nextMonth, -1) }), scheduledExisting, postedTransaction], [{ recurring_expense_id: "rule_2", occurrence_month: `${nextMonth}-15`, transaction_id: "txn_2" }])
  let materializedError = null
  try { await commands.updateEncryptedRecurringTransaction(materialized.authority, postedTransaction, { ...postedTransaction.data, tag_id: "tag_2" }) } catch (error) { materializedError = error }
  assert(materializedError?.code === "RECURRING_FUTURE_VERSION_ALREADY_MATERIALIZED" && materialized.getCommitCount() === 0, "materialized future versions are protected before any commit")

  const noTemplateChange = createAuthority([record("rule_1", currentData), postedTransaction])
  let noTemplateError = null
  try { await commands.updateEncryptedRecurringTransaction(noTemplateChange.authority, postedTransaction, { ...postedTransaction.data, notes: "Only occurrence note" }) } catch (error) { noTemplateError = error }
  assert(noTemplateError?.code === "RECURRING_NO_TEMPLATE_CHANGES" && noTemplateChange.getCommitCount() === 0, "propagation rejects occurrence-only changes")

  const codeOf = async (run) => { try { await run(); return null } catch (error) { return error.code ?? error.message } }
  const seriesRecords = (store) => [...store.records.values()].filter((item) => item.family === "recurring_series").sort((a, b) => String(a.data.starts_month).localeCompare(String(b.data.starts_month)))

  // Schedule's no-op check covers the name, category, tag and card too.
  const nameOnly = createAuthority([record("rule_1", currentData)])
  await commands.scheduleEncryptedRecurringExpenseChange(nameOnly.authority, "rule_1", { effective_month: nextMonth, expense: "Rent (new lease)", amount: "1200.00" })
  assert(seriesRecords(nameOnly).at(-1).data.expense === "Rent (new lease)", "a name-only change can be scheduled")
  const sameTemplate = createAuthority([record("rule_1", currentData)])
  assert(await codeOf(() => commands.scheduleEncryptedRecurringExpenseChange(sameTemplate.authority, "rule_1", { effective_month: nextMonth, expense: "Rent", category: "needs", tag_id: "tag_1", card_id: "", amount: "1200.00" })) === "RECURRING_NO_OP_CHANGE", "an unchanged template is still a no-op")

  // An edit that splits a version keeps its end month.
  const endedSplit = createAuthority([record("rule_1", { ...currentData, ends_month: currentMonth })], [{ recurring_expense_id: "rule_1", occurrence_month: `${previousMonth}-01`, transaction_id: "txn_prev" }])
  await commands.updateEncryptedRecurringExpense(endedSplit.authority, "rule_1", { amount: "1250.00" })
  assert(seriesRecords(endedSplit).at(-1).data.ends_month === currentMonth, "a split keeps the end month set by End")

  // A later version with past charges splits from this month instead of being refused.
  const priceHistory = createAuthority([record("rule_0", { ...currentData, starts_month: "2025-01", ends_month: shiftMonth(previousMonth, -1) }), record("rule_1", { ...currentData, starts_month: previousMonth })], [{ recurring_expense_id: "rule_1", occurrence_month: `${previousMonth}-01`, transaction_id: "txn_prev" }])
  await commands.updateEncryptedRecurringExpense(priceHistory.authority, "rule_1", { amount: "1300.00" })
  const historyVersions = seriesRecords(priceHistory)
  assert(historyVersions.length === 3 && historyVersions[1].data.ends_month === previousMonth && historyVersions[2].data.starts_month === currentMonth && historyVersions[2].data.amount_cents === 130000, "editing a later version with past charges splits it at this month")

  // End after this month.
  const ended = createAuthority([record("rule_1", currentData)])
  await commands.endEncryptedRecurringExpense(ended.authority, "rule_1")
  assert(ended.records.get("rule_1").data.ends_month === currentMonth && ended.records.size === 1, "end sets the end month to this month")
  const endBlocked = createAuthority([record("rule_1", { ...currentData, ends_month: shiftMonth(nextMonth, -1) }), scheduledRecord])
  assert(await codeOf(() => commands.endEncryptedRecurringExpense(endBlocked.authority, "rule_1")) === "RECURRING_SCHEDULE_MUST_BE_CANCELED", "end is refused while a change is scheduled")
  const notStarted = createAuthority([record("rule_1", { ...currentData, starts_month: nextMonth })])
  assert(await codeOf(() => commands.endEncryptedRecurringExpense(notStarted.authority, "rule_1")) === "RECURRING_VERSION_CONFLICT", "end is refused for an item that hasn't started")

  // Pause from the next charge not yet logged.
  const pauseNow = createAuthority([record("rule_1", currentData)])
  await commands.pauseEncryptedRecurringExpense(pauseNow.authority, "rule_1")
  const pausedNow = seriesRecords(pauseNow)
  assert(pausedNow.length === 2 && pausedNow[0].data.ends_month === previousMonth && pausedNow[1].data.starts_month === currentMonth && pausedNow[1].data.is_active === false, "pause splits at this month when this month hasn't logged")
  const pauseLogged = createAuthority([record("rule_1", currentData)], [{ recurring_expense_id: "rule_1", occurrence_month: `${currentMonth}-01`, transaction_id: "txn_now" }])
  await commands.pauseEncryptedRecurringExpense(pauseLogged.authority, "rule_1")
  const pausedLater = seriesRecords(pauseLogged)
  assert(pausedLater[0].data.ends_month === currentMonth && pausedLater[1].data.starts_month === nextMonth && pausedLater[1].data.is_active === false, "pause starts next month when this month has logged")
  const pauseNew = createAuthority([record("rule_1", { ...currentData, starts_month: currentMonth })])
  await commands.pauseEncryptedRecurringExpense(pauseNew.authority, "rule_1")
  assert(pauseNew.records.size === 1 && pauseNew.records.get("rule_1").data.is_active === false, "pause changes a version in place when it starts this month")
  assert(await codeOf(() => commands.pauseEncryptedRecurringExpense(endBlocked.authority, "rule_1")) === "RECURRING_SCHEDULE_MUST_BE_CANCELED", "pause is refused while a change is scheduled")
  const deleteWithPause = createAuthority([record("rule_1", currentData)], [{ recurring_expense_id: "rule_1", occurrence_month: `${currentMonth}-01`, transaction_id: "txn_now" }])
  await commands.pauseEncryptedRecurringExpense(deleteWithPause.authority, "rule_1")
  assert(await codeOf(() => commands.deleteEncryptedRecurringExpense(deleteWithPause.authority, "rule_1")) === "RECURRING_SCHEDULE_MUST_BE_CANCELED", "a scheduled pause blocks delete like a scheduled change")

  // Resume: this month while its day is ahead, otherwise next month.
  const todayKey = `${currentMonth}-${String(new Date().getDate()).padStart(2, "0")}`
  assert(commands.resumeMonthFor({ ...currentData, billing_type: "last_day", billing_day: null }, todayKey) === currentMonth, "a last-day item resumes this month")
  assert(commands.resumeMonthFor({ ...currentData, billing_day: 1 }, `${currentMonth}-02`) === nextMonth, "an item whose day has passed resumes next month")
  assert(commands.resumeMonthFor({ ...currentData, billing_day: 1 }, `${currentMonth}-01`) === currentMonth, "an item due today resumes this month")
  const resumeInPlace = createAuthority([record("rule_1", { ...currentData, starts_month: currentMonth, is_active: false, billing_type: "last_day", billing_day: null })])
  await commands.resumeEncryptedRecurringExpense(resumeInPlace.authority, "rule_1", todayKey)
  assert(resumeInPlace.records.size === 1 && resumeInPlace.records.get("rule_1").data.is_active === true, "resume changes a version in place when it was paused from this month")
  const resumeSplit = createAuthority([record("rule_1", { ...currentData, is_active: false })])
  await commands.resumeEncryptedRecurringExpense(resumeSplit.authority, "rule_1", `${currentMonth}-02`)
  const resumed = seriesRecords(resumeSplit)
  assert(resumed.length === 2 && resumed[0].data.is_active === false && resumed[0].data.ends_month === currentMonth && resumed[1].data.starts_month === nextMonth && resumed[1].data.is_active === true, "resume keeps the paused months and starts again next month")

  // Delete removes every version of the series.
  const history = createAuthority([record("rule_0", { ...currentData, starts_month: "2025-01", ends_month: "2025-12" }), record("rule_1", currentData), record("other", { ...currentData, series_id: "series_2" })])
  await commands.deleteEncryptedRecurringExpense(history.authority, "rule_1")
  assert(!history.records.has("rule_0") && !history.records.has("rule_1") && history.records.has("other"), "delete tombstones the whole series and nothing else")

  // Stale devices share occurrence IDs, while each encrypted submission has its own batch key.
  const saved = new Map()
  const acceptedBatches = new Map()
  const submissions = []
  let sequence = 0
  const backend = {
    async request(route, options) {
      if (route.startsWith("/me/encrypted-records/sync?")) {
        return { changes: [...saved.values()], next_cursor: String(sequence), has_more: false }
      }
      equal(route, "/me/encrypted-records/batch")
      const { idempotency_key: key, creates } = JSON.parse(options.body)
      const ids = creates.map(({ envelope }) => envelope.record_id)
      submissions.push({ key, ids })
      const existing = acceptedBatches.get(key)
      if (existing) {
        if (existing.body !== options.body) {
          throw new ApiError(409, { code: "ENCRYPTED_BATCH_IDEMPOTENCY_CONFLICT", message: "Batch payload changed" })
        }
        return { records: existing.records, idempotent: true }
      }
      if (ids.some((id) => saved.has(id))) {
        throw new ApiError(409, { code: "ENCRYPTED_RECORD_ALREADY_EXISTS", message: "Record exists" })
      }
      const records = creates.map(({ envelope }) => ({ ...envelope, sync_sequence: String(++sequence) }))
      for (const envelope of records) saved.set(envelope.record_id, envelope)
      acceptedBatches.set(key, { body: options.body, records })
      return { records, idempotent: false }
    },
  }
  const key = await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  const first = new EncryptedFinancialAuthority(backend, key, "vault_recurring_test")
  const stale = new EncryptedFinancialAuthority(backend, key, "vault_recurring_test")
  const partial = new EncryptedFinancialAuthority(backend, key, "vault_recurring_test")
  const rule = (id, series) => ({ id, family: "recurring_series", data: { ...currentData, id, series_id: series, tag_id: "rec_tag_test", starts_month: currentMonth } })
  const seed = (authority, creates) => authority.commitSourceDiff({ creates, updates: [], tombstones: [] })

  await first.bootstrap()
  await seed(first, [{ id: "rec_tag_test", family: "taxonomy_tag", data: { id: "rec_tag_test", name: "Bills", icon_key: null, is_deleted: false } }, rule("rec_rule_one", "series_one")])
  await stale.bootstrap()
  // This device sees another rule, but will still miss the first device's upcoming write.
  await partial.bootstrap()
  await seed(partial, [rule("rec_rule_two", "series_two")])
  submissions.length = 0

  const firstPost = materializeEncryptedRecurring(first, currentMonth)
  equal(materializeEncryptedRecurring(first, currentMonth), firstPost, "the same device shares pending materialization")
  deepEqual(await firstPost, { status: "completed", month: currentMonth, created_count: 1 })
  deepEqual(await materializeEncryptedRecurring(partial, currentMonth), { status: "conflict_retried", month: currentMonth, created_count: 1 })
  deepEqual(await materializeEncryptedRecurring(stale, currentMonth), { status: "conflict_retried", month: currentMonth, created_count: 0 })

  deepEqual(submissions.map(({ ids }) => ids.length), [2, 4, 2, 2], "retry writes only the missing occurrence and its transaction")
  deepEqual(submissions[0].ids, submissions[3].ids, "stale devices agree on the occurrence and transaction IDs")
  equal(new Set(submissions.map(({ key }) => key)).size, submissions.length, "different encrypted submissions have distinct batch keys")
  equal(stale.getState().recurringOccurrences.length, 2)
  equal(stale.getState().transactions.length, 2)

  // A split rule writes each month's charge as a split: owed, or already paid back on its due date.
  {
    const rented = new EncryptedFinancialAuthority(backend, key, "vault_recurring_test")
    await rented.bootstrap()
    const split = (id, each) => ({ id, family: "recurring_series", data: { ...currentData, id, series_id: id, tag_id: "rec_tag_test", starts_month: currentMonth, amount_cents: 150000, split_total_cents: 300000, split_settle: "owed", split_paid_back_each_month: each } })
    await seed(rented, [split("rec_rule_owed", false), split("rec_rule_each", true)])
    await materializeEncryptedRecurring(rented, currentMonth)
    const charge = (rule) => rented.getState().transactions.find((item) => item.recurringExpenseId === rule)
    const owed = charge("rec_rule_owed"), each = charge("rec_rule_each")
    assert(owed && owed.amountCents === 150000 && owed.isSplit && owed.splitTotalCents === 300000 && owed.splitSettle === "owed" && owed.splitPaidBackCents == null, "the month's rent starts owed")
    assert(each && each.splitPaidBackCents === 150000 && each.splitPaidBackOn === each.date, "paid back each month: written paid back on its due date")
  }

  console.log("Encrypted recurring command tests passed")
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
