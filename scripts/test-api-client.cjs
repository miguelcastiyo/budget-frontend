// The API client's CSRF token: fetched when it is missing, and once more when a write is refused for a stale one.
const assert = require("node:assert/strict")
require("./ts-loader.cjs")

const stored = new Map()
globalThis.window = {
  localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) },
  addEventListener() {}, dispatchEvent() {},
}
const { ApiClientCore } = require("../lib/api/core.ts")
const { apiClient } = require("../lib/api/client.ts")

const calls = []
let answer
globalThis.fetch = async (url, options = {}) => {
  const path = String(url).replace(/^.*\/api\/v1/, "")
  calls.push({ path, token: options.headers?.["X-CSRF-Token"] })
  const [status, body] = answer(path, options)
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
}

;(async () => {
  // The client's functions are copied onto the core, so a shared name would replace a core method.
  for (const name of Object.getOwnPropertyNames(ApiClientCore.prototype)) {
    if (name !== "constructor") assert.ok(!Object.hasOwn(apiClient, name), `${name} is still the core's`)
  }

  // Missing: fetched once, even when asked twice at the same time.
  answer = () => [200, { csrf_token: "fresh" }]
  assert.equal(apiClient.hasCsrfToken(), false)
  assert.deepEqual(await Promise.all([apiClient.refreshCsrfToken(), apiClient.refreshCsrfToken()]), ["fresh", "fresh"])
  assert.deepEqual(calls.map((call) => call.path), ["/auth/sessions/current"])
  assert.equal(apiClient.hasCsrfToken(), true)

  // Stale: the refused write goes again with a new token.
  calls.length = 0
  apiClient.setCsrfToken("stale")
  answer = (path, options) => path === "/auth/sessions/current" ? [200, { csrf_token: "new" }]
    : options.headers["X-CSRF-Token"] === "new" ? [200, { display_name: "Ana" }]
    : [403, { error: { code: "CSRF_INVALID", message: "Invalid CSRF token" } }]
  assert.equal((await apiClient.updateProfile({ display_name: "Ana" })).display_name, "Ana")
  assert.deepEqual(calls.map((call) => [call.path, call.token]), [["/me", "stale"], ["/auth/sessions/current", undefined], ["/me", "new"]])
  console.log("API client checks passed")
})().catch((error) => { console.error(error); process.exit(1) })
