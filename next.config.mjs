const backendOrigin = process.env.BACKEND_ORIGIN || "http://localhost:8000"
let localBackend = false
try { const url = new URL(backendOrigin); localBackend = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) } catch { /* Invalid backend origins cannot enable pending writes. */ }
const pendingDevelopment = process.env.NODE_ENV === "development" && process.env.BUDGET_ENABLE_PENDING_DEV === "1" && localBackend

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_PENDING_DEVELOPMENT: pendingDevelopment ? "1" : "0" },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    unoptimized: true,
  },
  // /api/v1/* is forwarded to BACKEND_ORIGIN by proxy.ts, not a rewrite here:
  // the proxy adds the trusted-proxy headers the backend needs to see real
  // client IPs, and a rewrite would be a second path that silently skips them.
  // Funds moved from /insights/funds to /funds. The query string (for example
  // ?create=1 from the closeout tray) is carried over.
  async redirects() {
    return [
      { source: "/insights/funds", destination: "/funds", permanent: false },
      { source: "/insights/funds/:fundId", destination: "/funds/:fundId", permanent: false },
      // The plan is a sheet on /funds now.
      { source: "/funds/savings-plan", destination: "/funds", permanent: false },
      // Recurring moved out of Settings; the query string (?start=1 and a prefilled bill) carries over.
      { source: "/settings/recurring", destination: "/recurring?from=settings", permanent: false },
      // API keys were removed; old links land on Settings.
      { source: "/settings/api-keys", destination: "/settings", permanent: false },
    ]
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Content-Security-Policy-Report-Only", value: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; worker-src 'none'; manifest-src 'self'" },
        ],
      },
    ]
  },
}

export default nextConfig
