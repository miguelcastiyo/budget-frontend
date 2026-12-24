"use client"

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { EyeOff, Lock, ScanFace, ShoppingCart, Unlink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useAuth } from "@/components/auth/auth-provider"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { apiClient } from "@/lib/api/client"
import { ONBOARDING_FINISHED_KEY, clearOnboardingProgress, onboardingProgressKey, parseOnboardingProgress, quickUnlockName, resolveOnboardingStep, writeOnboardingProgress, type OnboardingStep, type QuickUnlockName } from "@/lib/onboarding/flow"
import type { CreatedVault } from "@/lib/privacy/vault-crypto"
import { OnboardingHeading, OnboardingScreen, PRIMARY_ACTION } from "./onboarding-shell"
import { IncomeStep } from "./income-step"
import { RecoveryKitStep } from "./recovery-kit-step"
import { ConfirmRecoveryKeyStep, CreatePassphraseStep, UnlockChoiceStep } from "./unlock-steps"

const noSubscription = () => () => {}

function storage(): Storage | null {
  try { return window.localStorage } catch { return null }
}

/** The new-account setup flow: private by design → recovery kit → how to unlock → monthly income. */
export function OnboardingFlow() {
  const authority = useFinancialAuthority()
  const { profile, signOut } = useAuth()
  const router = useRouter()
  const accountId = profile?.id == null ? "" : String(profile.id)
  const email = profile?.email ?? ""
  const [screen, setScreen] = useState<OnboardingStep | null>(null)
  const [keyConfirmed, setKeyConfirmed] = useState(false)
  // Read from this device after hydration: null until then.
  const progressRaw = useSyncExternalStore(noSubscription, () => (accountId ? storage()?.getItem(onboardingProgressKey(accountId)) ?? "" : ""), () => null)
  const userAgent = useSyncExternalStore(noSubscription, () => navigator.userAgent, () => null)
  const progress = useMemo(() => parseOnboardingProgress(progressRaw), [progressRaw])
  const name = useMemo(() => (userAgent === null ? null : quickUnlockName({ userAgent, maxTouchPoints: navigator.maxTouchPoints })), [userAgent])
  const quickSupported = authority.quickUnlockCapability === "supported"

  const resolved = resolveOnboardingStep({
    // Once a screen has been chosen, a reload of the Vault status (after storing the Vault, say) keeps it showing.
    ready: progressRaw !== null && Boolean(accountId) && (!authority.isLoading || screen !== null),
    setupRequired: authority.isVaultSetupRequired,
    unlocked: Boolean(authority.authority),
    progress,
  }, screen)

  useEffect(() => {
    if (resolved !== "done") return
    clearOnboardingProgress(storage(), accountId)
    router.replace("/")
  }, [accountId, resolved, router])

  const finish = useCallback(() => {
    clearOnboardingProgress(storage(), accountId)
    try { window.sessionStorage.setItem(ONBOARDING_FINISHED_KEY, "1") } catch { /* No welcome line, then. */ }
    router.replace("/")
  }, [accountId, router])

  /** Unlocking is sorted: on to the income step, which a reload while unlocked comes back to. */
  const toIncome = useCallback(() => {
    writeOnboardingProgress(storage(), accountId, { step: "income" })
    setScreen("income")
  }, [accountId])

  const signInAgain = useCallback(async () => {
    await signOut()
    router.push("/sign-in?returnTo=%2Fonboarding")
  }, [router, signOut])

  const storeVault = useCallback(async (created: CreatedVault) => {
    const metadata = await apiClient.initializeVault(created.payload)
    // Saved before the Vault opens: once the account stops needing setup, this is what keeps the flow on screen.
    writeOnboardingProgress(storage(), accountId, { step: "unlock" })
    await authority.adoptCreatedVault(created, metadata.vault_id)
    await authority.refresh()
  }, [accountId, authority])

  const step = resolved === "loading" || resolved === "done" ? null : resolved
  const shown = step === "unlock" && !quickSupported ? "passphrase" : step

  if (shown === null || !name) {
    return <main className="flex min-h-[100svh] items-center justify-center" aria-busy="true"><Spinner className="size-6" /></main>
  }
  // Resumed after a reload: the Vault reopened from unlock grace and needs the recovery key once to change how it unlocks.
  if ((shown === "unlock" || shown === "passphrase") && !keyConfirmed && !authority.canChangeVaultKeys()) return <ConfirmRecoveryKeyStep onDone={() => setKeyConfirmed(true)} />
  if (shown === "intro") return <IntroStep quickName={quickSupported ? name : null} onStart={() => setScreen("kit")} />
  if (shown === "kit") return <RecoveryKitStep email={email} onBack={() => setScreen("intro")} onStore={storeVault} onSignInAgain={() => void signInAgain()} />
  if (shown === "unlock") return <UnlockChoiceStep name={name} onDone={toIncome} onPassphrase={() => setScreen("passphrase")} onSignInAgain={() => void signInAgain()} />
  if (shown === "income") return <IncomeStep onDone={finish} />
  return <CreatePassphraseStep email={email} quickUnlockName={quickSupported ? name : null} onBack={quickSupported ? () => setScreen("unlock") : undefined} onDone={toIncome} />
}

const POINTS = [
  { icon: EyeOff, title: "We can’t see your numbers.", body: "Amounts, notes and tags are scrambled before they leave your device." },
  { icon: Unlink, title: "No bank connection.", body: "You decide what goes in, one purchase or one spreadsheet at a time." },
]

/** Screen 2: what "private" means here, before the one step that needs a minute. */
function IntroStep({ quickName, onStart }: { quickName: QuickUnlockName | null; onStart: () => void }) {
  const points = [...POINTS, { icon: ScanFace, title: "Easy to open.", body: quickName ? `After setup, ${quickName.inline} unlocks it in a glance.` : "After setup, one passphrase opens it." }]
  return (
    <OnboardingScreen testId="onboarding-intro" className="gap-6" actions={<Button type="button" className={PRIMARY_ACTION} onClick={onStart}>Get started</Button>}>
      <div aria-hidden="true" className="mt-4 flex flex-col gap-2.5 rounded-[20px] bg-card p-[18px] shadow-sm">
        <span className="text-xs font-semibold text-muted-foreground">What you see</span>
        <span className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-[10px] bg-primary/15 text-primary"><ShoppingCart className="size-[18px]" /></span>
          <span className="flex-1"><span className="block text-[15px] font-medium">Groceries</span><span className="block text-xs text-muted-foreground">Needs · Today</span></span>
          <span className="text-[17px] font-semibold tabular-nums">$84.12</span>
        </span>
        <span className="flex items-center gap-2 py-0.5 text-xs font-semibold text-primary"><span className="h-px flex-1 bg-border" /><Lock className="size-3.5" strokeWidth={2.2} />Encrypted on this device<span className="h-px flex-1 bg-border" /></span>
        <span className="text-xs font-semibold text-muted-foreground">What we store</span>
        <span className="block break-all rounded-[10px] bg-background px-3 py-2.5 font-mono text-[13px] leading-[19px] text-muted-foreground">9fK2xQ7aLm4R0vTe·c81Hn3ZpWq5s·J2</span>
      </div>
      <OnboardingHeading title="Only you can see your budget">Next you’ll save a recovery kit, your backup way in. It takes about a minute.</OnboardingHeading>
      <ul className="flex flex-col gap-3.5">
        {points.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex items-start gap-3">
            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-muted text-primary"><Icon className="size-[18px]" /></span>
            <span className="text-sm leading-5"><b className="font-semibold">{title}</b> <span className="text-muted-foreground">{body}</span></span>
          </li>
        ))}
      </ul>
    </OnboardingScreen>
  )
}
