import { NextResponse, type NextRequest } from "next/server"

// The only path from the browser to the PHP backend: same-origin /api/v1/*
// calls are forwarded to BACKEND_ORIGIN here (there is deliberately no
// next.config.mjs rewrite, so no request can reach the backend without
// passing through this function).
//
// The backend identifies clients for rate limiting, audit logs and session
// records. It trusts X-Budget-Client-IP / X-Budget-Client-Proto only when
// X-Budget-Proxy-Secret matches its TRUSTED_PROXY_SECRET; otherwise it uses
// the TCP peer, which for this proxy is a Vercel egress IP shared by every
// user. See budget-backend README, "Client IP and proxy trust".
//
// The client IP is read from x-real-ip / x-forwarded-for, which Vercel's edge
// overwrites with the connecting client's address. Anywhere else a client can
// set those headers, so outside Vercel no trust headers are sent at all.

const DEVICE_ID_HEADER = "x-budget-device-id"
const PROXY_SECRET_HEADER = "x-budget-proxy-secret"
const CLIENT_IP_HEADER = "x-budget-client-ip"
const CLIENT_PROTO_HEADER = "x-budget-client-proto"

const DEFAULT_BACKEND_ORIGIN = "http://localhost:8000"

export function proxy(request: NextRequest) {
  const backendOrigin = process.env.BACKEND_ORIGIN || DEFAULT_BACKEND_ORIGIN
  const destination = new URL(request.nextUrl.pathname + request.nextUrl.search, backendOrigin)

  // The device ID is a client-generated grouping hint. Strip all other Budget headers from callers.
  const headers = new Headers(request.headers)
  for (const name of Array.from(headers.keys())) {
    if (name.startsWith("x-budget-") && name !== DEVICE_ID_HEADER) headers.delete(name)
  }

  const secret = process.env.TRUSTED_PROXY_SECRET
  const clientIp = vercelClientIp(request)
  if (secret && clientIp) {
    headers.set(PROXY_SECRET_HEADER, secret)
    headers.set(CLIENT_IP_HEADER, clientIp)
    headers.set(CLIENT_PROTO_HEADER, request.nextUrl.protocol === "https:" ? "https" : "http")
  }

  return NextResponse.rewrite(destination, { request: { headers } })
}

function vercelClientIp(request: NextRequest): string | null {
  if (process.env.VERCEL !== "1") return null
  const ip = request.headers.get("x-real-ip")?.trim() || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  return ip || null
}

export const config = {
  matcher: "/api/v1/:path*",
}
