export const PUBLIC_PATH_PREFIXES = ["/invite/", "/password-reset"] as const

export function isSignInPath(pathname: string): boolean {
  return pathname === "/sign-in"
}

export function isPublicPath(pathname: string): boolean {
  if (isSignInPath(pathname)) {
    return true
  }

  return PUBLIC_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

/**
 * Accept only same-origin, path-absolute redirect targets. Rejects protocol-relative
 * (`//host`) and backslash forms (`/\host`), which browsers treat as `//host`.
 */
export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null
  return value
}

export function signInPathFor(returnTo: string): string {
  const target = safeReturnTo(returnTo)
  return target && target !== "/" && !isPublicPath(target.split("?")[0])
    ? `/sign-in?${new URLSearchParams({ returnTo: target })}`
    : "/sign-in"
}
