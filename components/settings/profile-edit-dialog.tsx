"use client"

import { useEffect, useState } from "react"
import { CredentialResponse, GoogleLogin } from "@react-oauth/google"
import { GoogleOauthProvider } from "@/components/auth/google-oauth-provider"
import { Check, Mail } from "lucide-react"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { Label } from "@/components/ui/label"
import { useAuth } from "@/components/auth/auth-provider"
import { RecentAuthDialog } from "@/components/auth/recent-auth-dialog"
import { ApiError, apiClient } from "@/lib/api/client"
import { canonicalText } from "@/lib/form-state/canonical-snapshot"
import { useSnackbar } from "@/components/common/snackbar"

interface ProfileEditDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ProfileEditDialog({ open, onOpenChange }: ProfileEditDialogProps) {
  const { profile, authMethods, refreshProfile, setProfile } = useAuth()
  const [displayName, setDisplayName] = useState("")
  const [email, setEmail] = useState("")
  const [newEmail, setNewEmail] = useState("")
  const [showEmailChange, setShowEmailChange] = useState(false)
  const [showVerification, setShowVerification] = useState(false)
  const [showGoogleConvert, setShowGoogleConvert] = useState(false)
  const [verificationCode, setVerificationCode] = useState("")
  const [pendingEmailChangeId, setPendingEmailChangeId] = useState("")
  const [emailReauthAction, setEmailReauthAction] = useState<"request" | "verify" | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isRequestingCode, setIsRequestingCode] = useState(false)
  const [isVerifyingCode, setIsVerifyingCode] = useState(false)
  const [isConvertingToGoogle, setIsConvertingToGoogle] = useState(false)
  const [password, setPassword] = useState("")
  const [passwordConfirmation, setPasswordConfirmation] = useState("")
  const [showPasswordMethodForm, setShowPasswordMethodForm] = useState(false)
  const [isUpdatingMethod, setIsUpdatingMethod] = useState(false)
  const [confirmingRemoval, setConfirmingRemoval] = useState<"google" | "password" | null>(null)
  const [googleButtonWidth, setGoogleButtonWidth] = useState(320)
  const [error, setError] = useState<string | null>(null)
  const snackbar = useSnackbar()
  const hasGoogleClientId = Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID)
  const hasPasswordMethod = authMethods.some((method) => method.type === "password")
  const hasGoogleMethod = authMethods.some((method) => method.type === "google")
  const canEditEmail = hasPasswordMethod
  // Only a Google-only account is told why its email is fixed; with no methods loaded, say nothing.
  const emailFixedByGoogle = hasGoogleMethod && !hasPasswordMethod
  const canSwitchToGoogle = !hasGoogleMethod

  useEffect(() => {
    if (!profile || !open) {
      return
    }

    setDisplayName(profile.display_name)
    setEmail(profile.email)
  }, [open, profile])

  // Messages reset when the dialog opens, not when the profile refreshes:
  // every action calls refreshProfile(), which would wipe its own result.
  useEffect(() => {
    if (!open) return
    setError(null)
  }, [open])

  const hasProfileChanges = canonicalText(displayName) !== canonicalText(profile?.display_name)

  useEffect(() => {
    if (!open) {
      return
    }

    const updateGoogleButtonWidth = () => {
      const viewportWidth = window.innerWidth
      const contentWidth = Math.min(360, viewportWidth - 96)
      setGoogleButtonWidth(Math.max(220, Math.floor(contentWidth)))
    }

    updateGoogleButtonWidth()
    window.addEventListener("resize", updateGoogleButtonWidth)

    return () => {
      window.removeEventListener("resize", updateGoogleButtonWidth)
    }
  }, [open])

  const resetSecondaryFlows = () => {
    setShowEmailChange(false)
    setShowVerification(false)
    setShowGoogleConvert(false)
    setNewEmail("")
    setVerificationCode("")
    setPendingEmailChangeId("")
    setConfirmingRemoval(null)
    setEmailReauthAction(null)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetSecondaryFlows()
      setError(null)
    }
    onOpenChange(nextOpen)
  }

  // A finished change closes the tray and says so in the snackbar, as every Settings tray does.
  const finish = (text: string) => {
    handleOpenChange(false)
    snackbar.show({ text })
  }

  const handleSaveProfile = async () => {
    setIsSaving(true)
    setError(null)

    try {
      const updated = await apiClient.updateProfile({ display_name: displayName.trim() })
      setProfile(updated)
      await refreshProfile()
      setEmail(updated.email)
      finish("Profile updated")
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to update profile")
      }
    } finally {
      setIsSaving(false)
    }
  }

  const handleRequestEmailChange = async () => {
    setIsRequestingCode(true)
    setError(null)

    try {
      const response = await apiClient.requestEmailChange({ new_email: newEmail.trim() })
      setPendingEmailChangeId(response.email_change_id)
      setShowEmailChange(false)
      setShowVerification(true)
    } catch (err) {
      if (err instanceof ApiError && err.error.code === "RECENT_AUTH_REQUIRED") {
        setEmailReauthAction("request")
      } else {
        setError(err instanceof ApiError ? err.error.message : "Unable to request email change")
      }
    } finally {
      setIsRequestingCode(false)
    }
  }

  const handleVerifyEmail = async () => {
    if (verificationCode.length !== 6 || !pendingEmailChangeId) {
      return
    }

    setIsVerifyingCode(true)
    setError(null)

    try {
      const response = await apiClient.verifyEmailChange({
        email_change_id: pendingEmailChangeId,
        verification_code: verificationCode,
      })

      setEmail(response.email)
      if (profile) {
        setProfile({
          ...profile,
          email: response.email,
          email_verified: response.email_verified,
        })
      }

      setShowVerification(false)
      setShowGoogleConvert(false)
      setNewEmail("")
      setVerificationCode("")
      setPendingEmailChangeId("")
      finish("Email updated")
    } catch (err) {
      if (err instanceof ApiError && err.error.code === "RECENT_AUTH_REQUIRED") {
        setEmailReauthAction("verify")
      } else {
        setError(err instanceof ApiError ? err.error.message : "Unable to verify code")
      }
    } finally {
      setIsVerifyingCode(false)
    }
  }

  const handleConvertToGoogle = async (credentialResponse: CredentialResponse) => {
    if (!credentialResponse.credential) {
      setError("Google did not return an ID token.")
      return
    }

    setIsConvertingToGoogle(true)
    setError(null)

    try {
      await apiClient.connectGoogleAuthMethod({
        google_id_token: credentialResponse.credential,
      })
      await refreshProfile()
      setShowGoogleConvert(false)
      finish("Google sign-in connected. Your password still works.")
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to connect this Google account")
      }
    } finally {
      setIsConvertingToGoogle(false)
    }
  }

  const savePasswordMethod = async () => {
    if (password !== passwordConfirmation) { setError("Passwords do not match."); return }
    setIsUpdatingMethod(true); setError(null)
    try {
      if (hasPasswordMethod) await apiClient.changePasswordAuthMethod({ password })
      else await apiClient.addPasswordAuthMethod({ password })
      await refreshProfile(); setPassword(""); setPasswordConfirmation(""); setShowPasswordMethodForm(false); finish(hasPasswordMethod ? "Password changed" : "Password sign-in added")
    } catch (err) { setError(err instanceof ApiError ? err.error.message : "Unable to update password sign-in") } finally { setIsUpdatingMethod(false) }
  }

  const removeMethod = async (method: "google" | "password") => {
    setIsUpdatingMethod(true); setError(null)
    try {
      if (method === "google") await apiClient.removeGoogleAuthMethod(); else await apiClient.removePasswordAuthMethod()
      await refreshProfile(); finish(`${method === "google" ? "Google" : "Password"} sign-in removed`)
    } catch (err) { setError(err instanceof ApiError ? err.error.message : "Unable to remove sign-in method"); await refreshProfile() } finally { setIsUpdatingMethod(false); setConfirmingRemoval(null) }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Edit profile"
      description="Update your account details and sign-in options."
      mobileSize="compact"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),34rem)] sm:max-w-[34rem]"
      contentClassName="sm:max-h-[min(90dvh,42rem)]"
      footer={
        <Button
          className="h-12 w-full rounded-full text-base font-semibold"
          onClick={() => void handleSaveProfile()}
          disabled={isSaving || !displayName.trim() || !hasProfileChanges}
        >
          {isSaving ? "Saving…" : "Save changes"}
        </Button>
      }
    >
      <div className="space-y-6 sm:space-y-7">
        <div className="space-y-4">
          <div className="space-y-2.5">
            <Label htmlFor="settings-display-name">Display name</Label>
            <Input
              id="settings-display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className="h-12 rounded-xl"
            />
          </div>

          <div className="space-y-2.5">
            <Label htmlFor="settings-email">Email</Label>
            <div className="space-y-3">
              <Input id="settings-email" value={email} disabled className="h-12 rounded-xl" />
              {canEditEmail && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 w-full rounded-full"
                  onClick={() => {
                    setShowEmailChange((current) => !current)
                    setShowVerification(false)
                    setShowGoogleConvert(false)
                  }}
                >
                  Change
                </Button>
              )}
            </div>
            {emailFixedByGoogle && (
              <p className="text-sm text-muted-foreground">Your email comes from Google, so it changes there.</p>
            )}
          </div>
        </div>

        {showEmailChange && (
          <div className="space-y-3 rounded-2xl border border-border/70 bg-muted/20 p-4">
            <div className="space-y-1">
              <p className="text-sm font-medium">Change email</p>
              <p className="text-sm text-muted-foreground">We will send a verification code to the new address.</p>
            </div>
            <Input
              type="email"
              value={newEmail}
              onChange={(event) => setNewEmail(event.target.value)}
              placeholder="you@example.com"
              className="h-12 rounded-xl"
            />
            <Button
              type="button"
              className="h-11 w-full rounded-full"
              onClick={() => void handleRequestEmailChange()}
              disabled={!newEmail.trim() || isRequestingCode}
            >
              {isRequestingCode ? "Sending…" : "Send code"}
            </Button>
          </div>
        )}

        {showVerification && (
          <div className="space-y-4 rounded-2xl border border-border/70 bg-muted/20 p-4">
            <div className="space-y-1">
              <p className="text-sm font-medium">Verify email</p>
              <p className="text-sm text-muted-foreground">Enter the 6-digit code sent to {newEmail}.</p>
            </div>
            <div className="flex justify-center">
              <InputOTP maxLength={6} value={verificationCode} onChange={setVerificationCode}>
                <InputOTPGroup>
                  <InputOTPSlot index={0} className="rounded-xl" />
                  <InputOTPSlot index={1} className="rounded-xl" />
                  <InputOTPSlot index={2} className="rounded-xl" />
                  <InputOTPSlot index={3} className="rounded-xl" />
                  <InputOTPSlot index={4} className="rounded-xl" />
                  <InputOTPSlot index={5} className="rounded-xl" />
                </InputOTPGroup>
              </InputOTP>
            </div>
            <Button
              type="button"
              className="h-11 w-full rounded-full"
              onClick={() => void handleVerifyEmail()}
              disabled={verificationCode.length !== 6 || isVerifyingCode}
            >
              {isVerifyingCode ? "Verifying…" : "Verify"}
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-secondary/50 px-3 py-3.5">
          <Mail className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm">Signed in with {hasGoogleMethod ? "Google" : "Email"}</span>
          {profile?.email_verified && (
            <span className="ml-auto flex items-center gap-1 text-sm text-success">
              <Check className="h-4 w-4" />
              Verified
            </span>
          )}
        </div>

        {canSwitchToGoogle && (
          <div className="space-y-3 rounded-2xl border border-border/70 bg-background p-4">
            <div className="space-y-1">
              <p className="text-sm font-medium">Connect Google sign-in</p>
              <p className="text-sm text-muted-foreground">
                Connect Google without replacing your password sign-in method.
              </p>
            </div>
            {!showGoogleConvert ? (
              <Button
                type="button"
                variant="outline"
                className="h-12 w-full rounded-full"
                onClick={() => {
                  setShowGoogleConvert(true)
                  setShowEmailChange(false)
                  setShowVerification(false)
                }}
              >
                Continue with Google
              </Button>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-border/70 bg-secondary/30 px-4 py-3 text-sm text-muted-foreground">
                  Your existing password sign-in will remain connected.
                </div>
                <div className="flex justify-center overflow-hidden rounded-xl">
                  {hasGoogleClientId ? (
                    <GoogleOauthProvider>
                      <GoogleLogin
                        onSuccess={(credentialResponse) => void handleConvertToGoogle(credentialResponse)}
                        onError={() => setError("Google sign-in was canceled or failed.")}
                        theme="outline"
                        size="large"
                        text="continue_with"
                        shape="pill"
                        width={`${googleButtonWidth}`}
                      />
                    </GoogleOauthProvider>
                  ) : (
                    <Button
                      type="button"
                      className="w-full rounded-full"
                      onClick={() => setError("Set NEXT_PUBLIC_GOOGLE_CLIENT_ID to enable Google sign-in.")}
                    >
                      Continue with Google
                    </Button>
                  )}
                </div>
                {isConvertingToGoogle && (
                  <p className="text-center text-sm text-muted-foreground">Connecting Google…</p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="space-y-3 rounded-2xl border border-border/70 bg-background p-4">
          <div><p className="text-sm font-medium">Sign-in methods</p><p className="text-sm text-muted-foreground">Manage how you sign in without changing your Budget account.</p></div>
          {authMethods.map((method) => {
            const methodLabel = method.type === "google" ? "Google" : "Password"
            if (confirmingRemoval === method.type) {
              return (
                <div key={method.type} role="group" aria-label={`Remove ${methodLabel} sign-in`} className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                  <div>
                    <p className="text-sm font-medium">Remove {methodLabel} sign-in?</p>
                    <p className="text-xs text-muted-foreground">Your Budget account and data will not be deleted.</p>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" disabled={isUpdatingMethod} onClick={() => setConfirmingRemoval(null)}>Cancel</Button>
                    <Button type="button" variant="destructive" disabled={isUpdatingMethod} onClick={() => void removeMethod(method.type)}>{isUpdatingMethod ? "Removing…" : "Remove"}</Button>
                  </div>
                </div>
              )
            }
            return <div key={method.type} className="flex items-center justify-between gap-3 rounded-xl bg-secondary/30 p-3"><div><p className="text-sm font-medium">{methodLabel}</p><p className="text-xs text-muted-foreground">{method.provider_email ?? "Connected"}</p></div><div className="flex gap-2">{method.type === "password" && <Button type="button" variant="outline" disabled={isUpdatingMethod} onClick={() => setShowPasswordMethodForm(true)}>Change</Button>}<Button type="button" variant="outline" disabled={!method.can_remove || isUpdatingMethod} onClick={() => setConfirmingRemoval(method.type)}>Remove</Button></div></div>
          })}
          {!hasPasswordMethod && <Button type="button" variant="outline" className="w-full" onClick={() => setShowPasswordMethodForm(true)}>Add password</Button>}
          {showPasswordMethodForm && <div className="space-y-3"><Input type="password" placeholder="New password" value={password} onChange={(event) => setPassword(event.target.value)} /><Input type="password" placeholder="Confirm new password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} /><Button type="button" className="w-full" disabled={!password || !passwordConfirmation || isUpdatingMethod} onClick={() => void savePasswordMethod()}>{isUpdatingMethod ? "Saving…" : "Save password"}</Button></div>}
          {authMethods.length > 0 && authMethods.every((method) => !method.can_remove) && <p className="text-xs text-muted-foreground">This is your only sign-in method. Add another method before removing it.</p>}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
      <RecentAuthDialog
        open={emailReauthAction !== null}
        onOpenChange={(nextOpen) => { if (!nextOpen) setEmailReauthAction(null) }}
        onSuccess={async () => {
          if (emailReauthAction === "request") await handleRequestEmailChange()
          if (emailReauthAction === "verify") await handleVerifyEmail()
        }}
        description="Confirm your sign-in to continue changing your email address."
      />
    </ResponsiveDialog>
  )
}
