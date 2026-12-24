"use client"

import { useEffect, useState } from "react"
import { GoogleLogin, type CredentialResponse } from "@react-oauth/google"
import { ApiError, apiClient } from "@/lib/api/client"
import { useAuth } from "@/components/auth/auth-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { useGoogleSessionChallenge } from "./use-google-session-challenge"
import type { ReauthenticationRequest } from "@/lib/api/types"
import { base64UrlToBytes } from "@/lib/privacy/encoding"
import { serializeAssertionCredential } from "@/lib/privacy/quick-unlock"

interface RecentAuthDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => Promise<void> | void
  onFallback?: () => Promise<void> | void
  fallbackLabel?: string
  title?: string
  description?: string
  contentClassName?: string
}

export function RecentAuthDialog({
  open,
  onOpenChange,
  onSuccess,
  title = "Confirm your sign-in",
  description = "For your security, confirm your account sign-in before continuing.",
  onFallback,
  fallbackLabel = "Sign out and sign in again",
  contentClassName,
}: RecentAuthDialogProps) {
  const { authMethods } = useAuth()
  const hasPasswordMethod = authMethods.some((method) => method.type === "password")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const googleClientIdConfigured = !!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
  const useGoogle = authMethods.some((method) => method.type === "google") && googleClientIdConfigured
  const google = useGoogleSessionChallenge(open && useGoogle, true)
  const [hasPasskey, setHasPasskey] = useState(false)

  useEffect(() => {
    if (!open || !window.isSecureContext || !navigator.credentials?.get || typeof PublicKeyCredential === "undefined") return
    let active = true
    void apiClient.listAccountPasskeys().then(
      (result) => { if (active) setHasPasskey(result.passkeys.length > 0) },
      () => { if (active) setHasPasskey(false) },
    )
    return () => { active = false }
  }, [open])

  useEffect(() => {
    if (!open) {
      setPassword("")
      setError(null)
      setBusy(false)
    }
  }, [open])

  const complete = async (getProof: () => Promise<ReauthenticationRequest>) => {
    setBusy(true)
    setError(null)
    try {
      await apiClient.reauthenticate(await getProof())
      await onSuccess()
      onOpenChange(false)
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.error.code === "GOOGLE_REAUTH_REQUIRED") google.refresh()
        setError(cause.error.message || "We couldn't verify your sign-in.")
      } else if (cause instanceof Error && cause.message) {
        setError(cause.message)
      } else {
        setError("We couldn't verify your sign-in. Try again.")
      }
    } finally {
      setBusy(false)
    }
  }

  const submitPassword = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!password || busy) return
    void complete(async () => ({ method: "password", password }))
  }

  const handleGoogleSuccess = (response: CredentialResponse) => {
    if (busy) return
    const token = response.credential
    if (!token) {
      setError("Google did not return an ID token.")
      return
    }
    if (google.challenge && Date.parse(google.challenge.expires_at) <= Date.now()) {
      google.refresh()
      setError("Google confirmation expired. Select the Google button again.")
      return
    }
    void complete(async () => ({ method: "google", google_id_token: token, challenge_id: google.challenge?.challenge_id }))
  }

  const confirmWithPasskey = () => {
    void complete(async () => {
      const { challenge_id, ...options } = await apiClient.getPasskeyReauthOptions()
      const publicKey: PublicKeyCredentialRequestOptions = typeof PublicKeyCredential.parseRequestOptionsFromJSON === "function"
        ? PublicKeyCredential.parseRequestOptionsFromJSON(options)
        : {
            challenge: new Uint8Array(base64UrlToBytes(options.challenge)),
            timeout: options.timeout,
            rpId: options.rpId,
            userVerification: "required",
            allowCredentials: options.allowCredentials?.map(({ id }) => ({
              type: "public-key", id: new Uint8Array(base64UrlToBytes(id)),
            })),
          }
      const credential = await navigator.credentials.get({ publicKey })
      if (!(credential instanceof PublicKeyCredential)) throw new Error("Passkey confirmation was canceled.")
      return { method: "passkey", challenge_id, credential: serializeAssertionCredential(credential) }
    })
  }

  const runFallback = async () => {
    if (!onFallback || busy) return
    setBusy(true)
    setError(null)
    try {
      await onFallback()
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "We couldn't return to sign-in. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(nextOpen) => !busy && onOpenChange(nextOpen)}
      title={title}
      description={description}
      contentClassName={contentClassName}
      mobileSize="compact"
      closeDisabled={busy}
      bodyClassName="px-4 py-5 sm:px-6"
    >
      <div className="space-y-5">
        {hasPasswordMethod && (
          <form className="space-y-4" onSubmit={submitPassword}>
            <div className="space-y-2">
              <Label htmlFor="recent-auth-password">Account password</Label>
              <Input
                id="recent-auth-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                disabled={busy}
                autoFocus
              />
            </div>
            <Button type="submit" className="min-h-11 w-full" disabled={!password || busy}>
              {busy ? "Verifying…" : "Continue"}
            </Button>
          </form>
        )}
        {hasPasskey && <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy} onClick={confirmWithPasskey}>Use a passkey</Button>}
        {useGoogle ? (
          google.loading ? <p role="status">Preparing Google confirmation…</p> :
            google.error ? <Button type="button" variant="outline" onClick={google.refresh}>Retry Google confirmation</Button> : (
          <div className="space-y-3">
            <div className="flex justify-center">
              <GoogleLogin
                key={google.challenge?.challenge_id ?? "google-confirmation"}
                nonce={google.challenge?.nonce}
                {...{ essential_claims: "auth_time" }}
                auto_select={false}
                {...{ button_auto_select: false }}
                onSuccess={handleGoogleSuccess}
                onError={() => setError("Google sign-in was canceled or failed.")}
                theme="outline"
                text="signin_with"
                shape="pill"
                size="large"
                width="100%"
                containerProps={{
                  // Keeps Google's iframe transparent under the dark theme (see app/sign-in/page.tsx).
                  className: "[color-scheme:light]",
                }}
              />
            </div>
            <p className="text-center text-xs text-muted-foreground">Use the same Google account as this Budget account.</p>
          </div>
        )) : !hasPasswordMethod && !hasPasskey && (
          <p className="text-sm text-destructive">Google sign-in is not available on this device. Sign in again from the main sign-in screen.</p>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {onFallback && <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy} onClick={() => void runFallback()}>{fallbackLabel}</Button>}
        <Button type="button" variant="ghost" className="min-h-11 w-full" disabled={busy} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
      </div>
    </ResponsiveDialog>
  )
}
