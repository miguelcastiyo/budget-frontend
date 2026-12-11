const fs = require("node:fs"), path = require("node:path"), Module = require("node:module"), assert = require("node:assert/strict")
const { webcrypto } = require("node:crypto"), ts = require("typescript")
const root = path.resolve(__dirname, ".."), resolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) { return resolve(request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options) }
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename)
global.window = { isSecureContext: true, crypto: webcrypto, location: { hostname: "example.com" } }; global.crypto = webcrypto
const { pendingCapabilitiesForAccount } = require("../lib/pending-rollout-server.ts")
const { EncryptedFinancialAuthority } = require("../lib/privacy/encrypted-authority/authority.ts")
const { createDeterministicEncryptedRecordId } = require("../lib/privacy/encrypted-records/crypto.ts")
const { parseEncryptedRecordPayload } = require("../lib/privacy/encrypted-records/adapters.ts")
const { GET: getCapabilities } = require("../app/api/pending-capabilities/route.ts")
const { GET: getReadiness } = require("../app/api/client-readiness/route.ts")
;(async () => {
  assert.deepEqual(pendingCapabilitiesForAccount("1", {}), { capture: false, recovery: false })
  assert.deepEqual(pendingCapabilitiesForAccount("1", { captureEnabled: "1", recoveryEnabled: "1", accountIds: "1, 2" }), { capture: true, recovery: true })
  assert.deepEqual(pendingCapabilitiesForAccount("10", { captureEnabled: "1", recoveryEnabled: "1", accountIds: "1" }), { capture: false, recovery: true })
  const oldFetch = global.fetch
  process.env.BUDGET_PENDING_CAPTURE_ENABLED = "1"; process.env.BUDGET_PENDING_RECOVERY_ENABLED = "1"; process.env.BUDGET_PENDING_ACCOUNT_IDS = "1"
  global.fetch = async (_url, options) => { assert.equal(options.headers.cookie, "sid=authenticated"); return Response.json({ id: "2" }) }
  const result = await getCapabilities(new Request("http://localhost/api/pending-capabilities?id=1", { headers: { cookie: "sid=authenticated" } }))
  assert.deepEqual(await result.json(), { capture: false, recovery: true }); assert.match(result.headers.get("cache-control"), /no-store/)
  assert.equal((await getCapabilities(new Request("http://localhost/api/pending-capabilities?id=1"))).status, 401)
  global.fetch = async () => { throw Error("offline") }
  assert.equal((await getCapabilities(new Request("http://localhost/api/pending-capabilities", { headers: { cookie: "sid=x" } }))).status, 503)
  global.fetch = oldFetch
  process.env.BUDGET_MIN_CLIENT_VERSION = "2"
  const version = await getReadiness(); assert.deepEqual(await version.json(), { minVersion: 2 }); assert.match(version.headers.get("cache-control"), /no-store/)
  assert.throws(() => parseEncryptedRecordPayload({ record_family: "unknown", record_schema_version: "unknown_v1", source_id: "x", data: {} }), /unsupported_family/)
  assert.throws(() => parseEncryptedRecordPayload({ record_family: "pending_transaction", record_schema_version: "other_v1", source_id: "x", data: {} }), /SCHEMA_UNSUPPORTED/)
  const key = await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  const authority = new EncryptedFinancialAuthority({ request: async () => { throw Error("unexpected request") } }, key, "vault")
  const pendingId = "rec_pending123456", transactionId = await createDeterministicEncryptedRecordId(`pending-finalization:v1:${pendingId}`)
  const pending = { id: pendingId, family: "pending_transaction", data: { id: pendingId } }
  const capture = { creates: [pending], updates: [], tombstones: [] }
  await assert.rejects(() => authority.preparePendingCapture(capture), /WRITES_DISABLED/)
  authority.setPendingCapabilities({ capture: true, recovery: true })
  await assert.rejects(() => authority.prepareSourceDiff(capture), /WRITES_DISABLED/)
  await assert.rejects(() => authority.preparePendingCapture({ ...capture, creates: [pending, pending] }), /PENDING_BATCH_INVALID/)
  const prepared = await authority.preparePendingCapture(capture)
  authority.setPendingCapabilities({ capture: false, recovery: true })
  await assert.rejects(() => authority.submitPreparedSourceDiff(prepared), /WRITES_DISABLED/)
  authority.store.replace({ envelope: { record_id: pendingId, record_revision: 1 }, family: "pending_transaction", sourceId: pendingId, schemaVersion: "pending_transaction_v1", data: pending.data })
  const final = { creates: [{ id: transactionId, family: "transaction", data: { pending_transaction_id: pendingId } }], updates: [], tombstones: [pending] }
  const recovery = await authority.preparePendingFinalization(final, pendingId, 1)
  // A Savings capture may also go to one active fund: one linked contribution entry, plus the unchanged fund.
  const fundData = { id: "rec_fund", name: "Trip", status: "active" }
  authority.store.replace({ envelope: { record_id: "rec_fund", record_revision: 3 }, family: "fund", sourceId: "rec_fund", schemaVersion: "fund_v1", data: fundData })
  const entryId = await createDeterministicEncryptedRecordId(`pending-finalization-fund:v1:${pendingId}`)
  const savingsTx = { id: transactionId, family: "transaction", data: { pending_transaction_id: pendingId, category: "savings", amount_cents: 500 } }
  const entry = { id: entryId, family: "fund_ledger_entry", data: { id: entryId, fund_id: "rec_fund", entry_type: "contribution", direction: "in", amount_cents: 500, source_type: "transaction", source_transaction_id: transactionId } }
  const toFund = { creates: [entry, savingsTx], updates: [{ id: "rec_fund", family: "fund", data: fundData }], tombstones: [pending] }
  const fundBatch = JSON.parse((await authority.preparePendingFinalization(toFund, pendingId, 1)).body)
  assert.equal(fundBatch.creates.length, 2)
  assert.deepEqual(fundBatch.updates.map((item) => [item.envelope.record_id, item.expected_revision]), [["rec_fund", 3]], "the fund is the compare-and-swap boundary")
  const refused = [
    ["no fund record", { ...toFund, updates: [] }],
    ["a changed fund", { ...toFund, updates: [{ id: "rec_fund", family: "fund", data: { ...fundData, name: "Other" } }] }],
    ["another fund than the entry's", { ...toFund, creates: [{ ...entry, data: { ...entry.data, fund_id: "rec_other" } }, savingsTx] }],
    ["an entry with another id", { ...toFund, creates: [{ ...entry, id: "rec_random" }, savingsTx] }],
    ["a different amount", { ...toFund, creates: [{ ...entry, data: { ...entry.data, amount_cents: 900 } }, savingsTx] }],
    ["money out of the fund", { ...toFund, creates: [{ ...entry, data: { ...entry.data, direction: "out" } }, savingsTx] }],
    ["a non-Savings transaction", { ...toFund, creates: [entry, { ...savingsTx, data: { ...savingsTx.data, category: "wants" } }] }],
    ["an entry for another transaction", { ...toFund, creates: [{ ...entry, data: { ...entry.data, source_transaction_id: "rec_x" } }, savingsTx] }],
    ["any other record", { ...toFund, creates: [{ id: entryId, family: "tag", data: {} }, savingsTx] }],
    ["updates without a fund entry", { ...final, updates: [{ id: "rec_fund", family: "fund", data: fundData }] }],
  ]
  for (const [label, diff] of refused) await assert.rejects(() => authority.preparePendingFinalization(diff, pendingId, 1), /PENDING_BATCH_INVALID/, label)
  authority.store.replace({ envelope: { record_id: "rec_fund", record_revision: 4 }, family: "fund", sourceId: "rec_fund", schemaVersion: "fund_v1", data: { ...fundData, status: "archived" } })
  await assert.rejects(() => authority.preparePendingFinalization({ ...toFund, updates: [{ id: "rec_fund", family: "fund", data: { ...fundData, status: "archived" } }] }, pendingId, 1), /PENDING_BATCH_INVALID/, "an archived fund")
  authority.setPendingCapabilities({ capture: false, recovery: false })
  await assert.rejects(() => authority.submitPreparedSourceDiff(recovery), /WRITES_DISABLED/)
  // Deleting a capture and restoring it follow the recovery switch, like finalize, and touch exactly one record.
  await assert.rejects(() => authority.preparePendingDiscard(pendingId, 1), /WRITES_DISABLED/)
  authority.setPendingCapabilities({ capture: false, recovery: true })
  await assert.rejects(() => authority.preparePendingDiscard(pendingId, 2), /PENDING_TRANSACTION_CONFLICT/)
  await assert.rejects(() => authority.preparePendingDiscard(transactionId, 1), /PENDING_BATCH_INVALID/)
  const discard = await authority.preparePendingDiscard(pendingId, 1)
  assert.deepEqual(JSON.parse(discard.body).tombstones.map((item) => [item.record_id, item.expected_revision]), [[pendingId, 1]])
  assert.equal(JSON.parse(discard.body).creates.length + JSON.parse(discard.body).updates.length, 0)
  const restoredId = "rec_restored12345"
  const restore = { creates: [{ id: restoredId, family: "pending_transaction", data: { id: restoredId } }], updates: [], tombstones: [] }
  assert.equal(JSON.parse((await authority.preparePendingRestore(restore)).body).creates.length, 1)
  await assert.rejects(() => authority.preparePendingRestore({ ...restore, creates: [{ id: pendingId, family: "pending_transaction", data: {} }] }), /PENDING_BATCH_INVALID/, "restore never overwrites a live record")
  await assert.rejects(() => authority.preparePendingRestore({ ...restore, creates: [restore.creates[0], restore.creates[0]] }), /PENDING_BATCH_INVALID/)
  await assert.rejects(() => authority.preparePendingRestore({ ...restore, creates: [{ id: restoredId, family: "transaction", data: {} }] }), /PENDING_BATCH_INVALID/)
  await assert.rejects(() => authority.preparePendingRestore({ ...restore, tombstones: [pending] }), /PENDING_BATCH_INVALID/)
  authority.setPendingCapabilities({ capture: true, recovery: false })
  await assert.rejects(() => authority.submitPreparedSourceDiff(discard), /WRITES_DISABLED/, "a prepared delete is refused once recovery is switched off")
  await assert.rejects(() => authority.preparePendingRestore(restore), /WRITES_DISABLED/)
  console.log("Pending rollout and compatibility checks passed")
})().catch((error) => { console.error(error); process.exitCode = 1 })
