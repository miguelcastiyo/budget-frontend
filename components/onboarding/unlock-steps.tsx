"use client"

import { useState } from "react"
import { Check, Eye, EyeOff, KeyRound, ScanFace } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RecentAuthDialog } from "@/components/auth/recent-auth-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { QuickUnlockName } from "@/lib/onboarding/flow"
import { isQuickUnlockCancellation, quickUnlockErrorMessage } from "@/lib/privacy/quick-unlock-ui"
import { newPassphraseChecks, validateNewPassphrase } from "@/lib/privacy/vault-crypto"
import { cn } from "@/lib/utils"
import { OnboardingHeading, OnboardingProgressHeader, OnboardingScreen, PRIMARY_ACTION, SECONDARY_ACTION } from "./onboarding-shell"

type Choice = "quick" | "passphrase"

function ChoiceCard({ value, checked, onSelect, icon, title, badge, description }: { value: Choice; checked: boolean; onSelect: (value: Choice) => void; icon: React.ReactNode; title: string; badge?: string; description: string }) {
  return (
    <label className={cn("relative flex cursor-pointer items-start gap-3.5 rounded-2xl bg-card p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50", checked ? "border-2 border-primary shadow-sm" : "border border-border p-[17px]")}>
      <input type="radio" name="unlock-method" value={value} checked={checked} onChange={() => onSelect(value)} className="sr-only" />
      <span aria-hidden="true" className={cn("flex size-11 shrink-0 items-center justify-center rounded-[13px]", checked ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-[17px] font-semibold">{title}</span>
          {badge && <span className="inline-flex h-[22px] items-center rounded-full bg-primary/15 px-2 text-xs font-semibold">{badge}</span>}
        </span>
        <span className="mt-1 block text-sm leading-5 text-muted-foreground">{description}</span>
      </span>
      <span aria-hidden="true" className={cn("mt-[11px] flex size-[22px] shrink-0 items-center justify-center rounded-full border-2", checked ? "border-primary" : "border-border")}>{checked && <span className="size-2.5 rounded-full bg-primary" />}</span>
    </label>
  )
}

/** Screen 5: Quick Unlock (recommended) or a passphrase. One of the two is required. */
export function UnlockChoiceStep({ name, onDone, onPassphrase, onSignInAgain }: { name: QuickUnlockName; onDone: () => void; onPassphrase: () => void; onSignInAgain: () => void }) {
  const authority = useFinancialAuthority()
  const [choice, setChoice] = useState<Choice>("quick")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [recentAuthOpen, setRecentAuthOpen] = useState(false)

  const enroll = async () => {
    await authority.enrollQuickUnlock()
    onDone()
  }

  const turnOn = async () => {
    if (busy) return
    setBusy(true); setMessage("")
    try { await enroll() }
    catch (error) {
      if (error instanceof ApiError && error.error.code === "RECENT_AUTH_REQUIRED") setRecentAuthOpen(true)
      else if (isQuickUnlockCancellation(error)) setMessage(`${name.title} wasn't turned on. Try again, or choose a passphrase.`)
      else setMessage(quickUnlockErrorMessage(error))
    } finally { setBusy(false) }
  }

  return <>
    <OnboardingScreen testId="onboarding-unlock" actions={choice === "quick"
      ? <Button type="button" className={PRIMARY_ACTION} disabled={busy} onClick={() => void turnOn()}>{busy ? "Waiting…" : `Turn on ${name.inline}`}</Button>
      : <Button type="button" className={PRIMARY_ACTION} onClick={onPassphrase}>Continue</Button>}>
      <OnboardingProgressHeader step={2} />
      <OnboardingHeading title="How do you want to unlock?">You’ll do this each time you open your budget. You can switch later.</OnboardingHeading>
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">Unlock method</legend>
        <ChoiceCard value="quick" checked={choice === "quick"} onSelect={setChoice} icon={<ScanFace className="size-6" />} title={name.title} badge="Recommended" description="Open it with a glance. Nothing to remember." />
        <ChoiceCard value="passphrase" checked={choice === "passphrase"} onSelect={setChoice} icon={<KeyRound className="size-[22px]" />} title="A passphrase" description="Type a phrase you choose. Works the same on every device." />
      </fieldset>
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    </OnboardingScreen>
    <RecentAuthDialog open={recentAuthOpen} onOpenChange={setRecentAuthOpen} onSuccess={enroll} onFallback={onSignInAgain} title="Confirm your sign-in" description={`Turning on ${name.inline} needs a recent sign-in.`} />
  </>
}

/**
 * Before screen 5, only after a reload: the Vault reopened from unlock grace, which can't change how it
 * unlocks, so the recovery key from the kit just saved confirms it once. Nobody knows the placeholder passphrase.
 */
export function ConfirmRecoveryKeyStep({ onDone }: { onDone: () => void }) {
  const authority = useFinancialAuthority()
  const [key, setKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const confirm = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!key.trim() || busy) return
    setBusy(true); setError("")
    try {
      await authority.confirmWithRecoveryKey(key)
      onDone()
    } catch (cause) {
      setError(cause instanceof Error && cause.message === "VAULT_RECOVERY_FAILED" ? "That key didn't match. Check it against your recovery kit." : "We couldn't check your key. Try again.")
    } finally { setBusy(false) }
  }

  return (
    <form onSubmit={(event) => void confirm(event)} className="contents">
      <OnboardingScreen testId="onboarding-confirm-key" actions={<Button type="submit" className={PRIMARY_ACTION} disabled={!key.trim() || busy}>{busy ? "Checking…" : "Continue"}</Button>}>
        <OnboardingProgressHeader step={2} />
        <OnboardingHeading title="Enter your recovery key">The page reloaded, so to finish setup we need the key from the kit you just saved. You’ll only do this once.</OnboardingHeading>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="onboarding-recovery-key" className="text-[13px] font-semibold text-muted-foreground">Recovery key</label>
          <textarea id="onboarding-recovery-key" value={key} onChange={(event) => setKey(event.target.value)} rows={3} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} className="resize-none rounded-xl border-2 border-input bg-card px-3.5 py-3 font-mono text-[17px] leading-6 tracking-wider outline-none focus:border-primary" />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </OnboardingScreen>
    </form>
  )
}

const CHECKS: Array<{ label: string; key: keyof ReturnType<typeof newPassphraseChecks> }> = [
  { label: "12 or more characters", key: "longEnough" },
  { label: "Not a common word or pattern", key: "notCommon" },
]

/** Screen 5b: their own passphrase, which replaces the placeholder the Vault was made with. */
export function CreatePassphraseStep({ email, quickUnlockName, onBack, onDone }: { email: string; quickUnlockName: QuickUnlockName | null; onBack?: () => void; onDone: () => void }) {
  const authority = useFinancialAuthority()
  const [passphrase, setPassphrase] = useState("")
  const [visible, setVisible] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const checks = newPassphraseChecks(passphrase)
  const valid = validateNewPassphrase(passphrase) === null

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!valid || busy) return
    setBusy(true); setError("")
    try {
      await authority.changePassphrase(passphrase)
      onDone()
    } catch {
      setError("We couldn't save your passphrase. Try again.")
    } finally { setBusy(false) }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="contents">
      <OnboardingScreen testId="onboarding-passphrase" actions={<>
        <Button type="submit" className={PRIMARY_ACTION} disabled={!valid || busy}>{busy ? "Saving…" : "Save passphrase"}</Button>
        {quickUnlockName && onBack && <Button type="button" variant="ghost" className={SECONDARY_ACTION} disabled={busy} onClick={onBack}>Use {quickUnlockName.inline} instead</Button>}
      </>}>
        <OnboardingProgressHeader step={2} onBack={busy ? undefined : onBack} />
        <OnboardingHeading title="Create a passphrase">You’ll type it to open your budget. If you forget it, your recovery kit gets you back in.</OnboardingHeading>
        <div className="flex flex-col gap-1.5">
          {/* Lets a password manager file the passphrase under this account. */}
          <input type="email" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
          <label htmlFor="onboarding-passphrase" className="text-[13px] font-semibold text-muted-foreground">Passphrase</label>
          <span className="flex h-[52px] items-center rounded-xl border-2 border-input bg-card pr-1 pl-3.5 focus-within:border-primary">
            <input id="onboarding-passphrase" name="new-password" type={visible ? "text" : "password"} value={passphrase} onChange={(event) => setPassphrase(event.target.value)} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="min-w-0 flex-1 bg-transparent text-[17px] outline-none" />
            <button type="button" aria-label={visible ? "Hide passphrase" : "Show passphrase"} onClick={() => setVisible((value) => !value)} className="flex size-11 items-center justify-center rounded-full text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">{visible ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}</button>
          </span>
          <ul aria-label="Passphrase checks" className="mt-1 flex flex-col gap-1.5 text-[13px]">
            {CHECKS.map((check) => {
              const passes = checks[check.key]
              return (
                <li key={check.label} className={cn("flex items-center gap-2", !passes && "text-muted-foreground")}>
                  <span aria-hidden="true" className={cn("flex size-[18px] items-center justify-center rounded-full", passes ? "bg-primary text-primary-foreground" : "border-2 border-border")}>{passes && <Check className="size-[11px]" strokeWidth={3} />}</span>
                  {check.label}<span className="sr-only">{passes ? " (done)" : " (not yet)"}</span>
                </li>
              )
            })}
          </ul>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </OnboardingScreen>
    </form>
  )
}
