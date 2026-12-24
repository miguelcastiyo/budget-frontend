// Behavioural tests for proxy.ts, the only forwarder from /api/v1/* to the
// backend (see budget-backend README, "Client IP and proxy trust").
const fs = require("node:fs")
const path = require("node:path")

const root = path.resolve(__dirname, "..")
require("./ts-loader.cjs")

const { NextRequest } = require("next/server")
const { proxy, config } = require("../proxy.ts")

const SECRET = "a".repeat(64)
const ENV_KEYS = ["BACKEND_ORIGIN", "TRUSTED_PROXY_SECRET", "VERCEL"]

function withEnv(env, fn) {
  const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]))
  for (const key of ENV_KEYS) delete process.env[key]
  Object.assign(process.env, env)
  try { return fn() } finally {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
}

// NextResponse.rewrite encodes the destination and the forwarded request
// headers as x-middleware-* response headers; decode them back.
function forward(url, headers = {}) {
  const response = proxy(new NextRequest(url, { headers }))
  const overridden = (response.headers.get("x-middleware-override-headers") || "").split(",").filter(Boolean)
  const sent = {}
  for (const name of overridden) sent[name] = response.headers.get(`x-middleware-request-${name}`)
  return { destination: response.headers.get("x-middleware-rewrite"), sent }
}

const budgetHeaders = (sent) => Object.keys(sent).filter((name) => name.startsWith("x-budget-")).sort()
const spoofed = { "X-Budget-Proxy-Secret": "forged", "X-Budget-Client-IP": "6.6.6.6", "X-Budget-Client-Proto": "https", "X-Budget-Anything": "x" }

const DEVICE = "dev_abcdefghijklmnop"

const checks = []
const check = (label, passed) => checks.push([label, Boolean(passed)])

check("matcher covers exactly /api/v1/*", config.matcher === "/api/v1/:path*")

withEnv({ BACKEND_ORIGIN: "https://api.example.test", TRUSTED_PROXY_SECRET: SECRET, VERCEL: "1" }, () => {
  const { destination, sent } = forward("https://app.example.test/api/v1/me/encrypted-records/sync?after=42&limit=10", { "x-real-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.1, 10.0.0.1", cookie: "sid=abc; sid_recent=proof", origin: "https://app.example.test", "x-csrf-token": "t" })
  check("forwards path and query to BACKEND_ORIGIN unchanged", destination === "https://api.example.test/api/v1/me/encrypted-records/sync?after=42&limit=10")
  check("on Vercel with a secret, sends the secret", sent["x-budget-proxy-secret"] === SECRET)
  check("client IP comes from x-real-ip first", sent["x-budget-client-ip"] === "203.0.113.9")
  check("protocol is reported as https", sent["x-budget-client-proto"] === "https")
  check("cookie and CSRF headers still reach the backend", sent.cookie === "sid=abc; sid_recent=proof" && sent.origin === "https://app.example.test" && sent["x-csrf-token"] === "t")

  const fallback = forward("https://app.example.test/api/v1/me", { "x-forwarded-for": " 198.51.100.1 , 10.0.0.1" })
  check("falls back to the first x-forwarded-for entry", fallback.sent["x-budget-client-ip"] === "198.51.100.1")

  const forged = forward("https://app.example.test/api/v1/me", {
    ...spoofed, "x-real-ip": "203.0.113.9", "X-Budget-Device-ID": DEVICE,
  })
  check("client-sent proxy trust headers are replaced by the proxy's own", forged.sent["x-budget-proxy-secret"] === SECRET && forged.sent["x-budget-client-ip"] === "203.0.113.9" && !("x-budget-anything" in forged.sent))

  check("the device hint survives trusted proxy forwarding", forged.sent["x-budget-device-id"] === DEVICE)

  const noIp = forward("https://app.example.test/api/v1/me", spoofed)
  check("no client IP available: no trust headers, spoofed ones removed", budgetHeaders(noIp.sent).length === 0)

  const plain = forward("http://app.example.test/api/v1/me", { "x-real-ip": "203.0.113.9" })
  check("protocol is reported as http for plain requests", plain.sent["x-budget-client-proto"] === "http")
})

withEnv({ BACKEND_ORIGIN: "https://api.example.test", VERCEL: "1" }, () => {
  const { sent } = forward("https://app.example.test/api/v1/me", { ...spoofed, "x-real-ip": "203.0.113.9" })
  check("without TRUSTED_PROXY_SECRET: no trust headers, spoofed ones removed", budgetHeaders(sent).length === 0)
})

withEnv({ BACKEND_ORIGIN: "https://api.example.test", TRUSTED_PROXY_SECRET: SECRET }, () => {
  const { sent } = forward("https://app.example.test/api/v1/me", { ...spoofed, "x-real-ip": "203.0.113.9", "x-forwarded-for": "203.0.113.9" })
  check("outside Vercel (client-controlled IP headers): no trust headers sent", budgetHeaders(sent).length === 0)
})

withEnv({}, () => {
  const { destination, sent } = forward("http://127.0.0.1:3000/api/v1/health", { "X-Budget-Device-ID": DEVICE })
  check("the device hint survives local forwarding", sent["x-budget-device-id"] === DEVICE)
  check("defaults to the local backend when BACKEND_ORIGIN is unset", destination === "http://localhost:8000/api/v1/health")
})

const nextConfig = fs.readFileSync(path.join(root, "next.config.mjs"), "utf8")
check("next.config.mjs has no rewrite that bypasses the proxy", !/rewrites\s*\(/.test(nextConfig))

const failed = checks.filter(([, passed]) => !passed)
for (const [label, passed] of checks) console.log(`${passed ? "ok  " : "FAIL"} ${label}`)
if (failed.length) throw new Error(`Backend proxy tests failed: ${failed.map(([label]) => label).join("; ")}`)
console.log(`Backend proxy tests passed: ${checks.length}/${checks.length}`)
