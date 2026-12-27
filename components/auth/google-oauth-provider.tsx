"use client"

import { GoogleOAuthProvider } from "@react-oauth/google"

/**
 * Loads Google's sign-in script, so it goes around Google buttons only, never the whole app: the script can read
 * everything on the page, and it stays in memory until the next full page load, even after this unmounts.
 */
export function GoogleOauthProvider({ children }: { children: React.ReactNode }) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID

  if (!clientId) {
    return <>{children}</>
  }

  return <GoogleOAuthProvider clientId={clientId}>{children}</GoogleOAuthProvider>
}
