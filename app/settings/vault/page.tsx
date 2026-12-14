"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { safeReturnTo } from "@/lib/auth-routes"
import { useRouter, useSearchParams } from "next/navigation"
import { Check, ChevronLeft, ChevronRight, Eye, EyeOff, KeyRound, LifeBuoy, Lock, LockKeyhole, LockKeyholeOpen, LogOut, Monitor, ScanFace } from "lucide-react"
import { BottomNav } from "@/components/layout/bottom-nav"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { ResponsiveConfirmDialog } from "@/components/ui/responsive-confirm-dialog"
import { PrivacySetupFlow } from "@/components/privacy/privacy-setup-flow"
import { VaultRecoveryPanel, type VaultFlow } from "@/components/privacy/vault-recovery-panel"
import { RecentAuthDialog } from "@/components/auth/recent-auth-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { useHideAmounts } from "@/components/privacy/hide-amounts-provider"
import { ApiError, apiClient } from "@/lib/api/client"
import { isQuickUnlockCancellation, quickUnlockErrorMessage } from "@/lib/privacy/quick-unlock-ui"
import { cn } from "@/lib/utils"
import { SettingsGroup, SettingsIcon, SettingsRow } from "../_components/settings-row"
import { activeDeviceCount, vaultStatus } from "./_lib/vault-view"

type QuickUnlockAction = "enroll" | "revoke"

const PRIVACY_POINTS: Array<[string, string]> = [
  ["Encrypted here.", "Amounts, notes and tags are locked on this device before they're saved."],
  ["Only you hold the keys.", "Your passphrase and recovery code aren't stored in a way anyone can use."],
  ["Lose both, lose the data.", "With neither the passphrase nor the recovery code, nobody can get it back, us included."],
]

const FLOW_TITLES: Record<VaultFlow, string> = {
  unlock: "Unlock your Vault",
  recovery: "Recover your Vault",
  "change-passphrase": "Change passphrase",
  "replace-recovery": "Replace recovery code",
}

function PageHeader() {
  return (
    <div className="space-y-1">
      <Link href="/settings" className="-ml-2 inline-flex" tabIndex={-1}>
        <Button variant="ghost" aria-label="Back to settings" className="h-11 gap-0.5 rounded-full px-2 pr-3 text-[15px] font-normal text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-5" aria-hidden="true" />Settings
        </Button>
      </Link>
      <h1 className="px-1 text-[28px] font-bold leading-tight tracking-tight">Privacy &amp; Vault</h1>
    </div>
  )
}

/** A row that opens a sheet, with a word at the right such as "Change". */
function ActionRow({ icon, label, description, action, onClick }: { icon: React.ReactNode; label: string; description: string; action: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-1.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50">
      <SettingsIcon>{icon}</SettingsIcon>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium leading-tight">{label}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{description}</span>
      </span>
      <span className="shrink-0 text-sm text-muted-foreground">{action}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  )
}

export default function VaultSettingsPage() {
  const authority = useFinancialAuthority()
  const hideAmounts = useHideAmounts()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [flow, setFlow] = useState<VaultFlow | null>(null)
  const [quickUnlockBusy, setQuickUnlockBusy] = useState(false)
  const [quickUnlockMessage, setQuickUnlockMessage] = useState("")
  const [confirmingOff, setConfirmingOff] = useState(false)
  const [recentAuthOpen, setRecentAuthOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState<QuickUnlockAction | null>(null)
  const [deviceCount, setDeviceCount] = useState<number | null>(null)
  const requestedReturnTo = safeReturnTo(searchParams.get("returnTo"))
  const vaultReturnTo = requestedReturnTo?.startsWith("/settings/vault") ? null : requestedReturnTo
  const finishFlow = () => { setFlow(null); if (vaultReturnTo && authority.authority) router.push(vaultReturnTo) }

  const runQuickUnlock = async (action: QuickUnlockAction, allowRecentAuth: boolean) => {
    try {
      if (action === "enroll") await authority.enrollQuickUnlock()
      else await authority.revokeQuickUnlock()
      await authority.refresh()
      setQuickUnlockMessage("")
      setConfirmingOff(false)
    } catch (error) {
      if (allowRecentAuth && error instanceof ApiError && error.error.code === "RECENT_AUTH_REQUIRED") {
        setPendingAction(action)
        setRecentAuthOpen(true)
        return
      }
      setConfirmingOff(false)
      if (!isQuickUnlockCancellation(error)) setQuickUnlockMessage(quickUnlockErrorMessage(error))
    }
  }
  const startQuickUnlock = async (action: QuickUnlockAction, allowRecentAuth = true) => {
    setQuickUnlockBusy(true)
    setQuickUnlockMessage("")
    try { await runQuickUnlock(action, allowRecentAuth) } finally { setQuickUnlockBusy(false) }
  }
  const retryAfterRecentAuth = async () => {
    const action = pendingAction
    setPendingAction(null)
    // Do not reopen the sign-in check if the retry is still refused.
    if (action) await startQuickUnlock(action, false)
  }

  useEffect(() => {
    void apiClient.getDevices().then((result) => setDeviceCount(activeDeviceCount(result.items))).catch(() => setDeviceCount(null))
  }, [])

  if (authority.isLoading) return <div className="min-h-screen bg-background pb-mobile-nav" />
  if (authority.isVaultSetupRequired) {
    return (
      <div className="min-h-screen bg-background pb-mobile-nav">
        <main className="mx-auto max-w-lg space-y-5 px-4 pb-6 pt-standalone-safe-top sm:px-5 lg:pt-8"><PageHeader /><PrivacySetupFlow /></main>
        <BottomNav />
      </div>
    )
  }

  const unlocked = Boolean(authority.authority)
  const status = vaultStatus(unlocked, authority.unlockGraceMinutes)
  const supported = authority.quickUnlockCapability === "supported"
  const quickUnlockOn = authority.quickUnlockStatus === "enrolled"
  const quickUnlockLine = !supported
    ? "Not available on this device"
    : !unlocked ? "Unlock your Vault to change this" : "Uses this device's built-in security"

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <main className="mx-auto max-w-lg space-y-5 px-4 pb-6 pt-standalone-safe-top sm:px-5 lg:pt-8">
        <PageHeader />

        <section aria-labelledby="vault-status" className="space-y-3.5 rounded-2xl border border-border/70 bg-card p-4" data-testid="vault-status">
          <h2 id="vault-status" className="sr-only">Vault status</h2>
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className={cn("flex size-11 shrink-0 items-center justify-center rounded-[14px] [&_svg]:size-[22px]", unlocked ? "bg-success/15 text-success" : "bg-secondary text-muted-foreground")}>
              {unlocked ? <LockKeyholeOpen /> : <LockKeyhole />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-semibold leading-tight">{status.title}</span>
              <span className="mt-0.5 block text-[13px] text-muted-foreground">{status.line}</span>
            </span>
          </div>
          {unlocked
            ? <Button type="button" variant="outline" className="h-11 w-full gap-2 rounded-full text-[15px] font-semibold" onClick={() => authority.lock()}><Lock className="size-4" aria-hidden="true" />Lock now</Button>
            : <Button type="button" className="h-11 w-full rounded-full text-[15px] font-semibold" onClick={() => setFlow("unlock")}>Unlock</Button>}
        </section>

        <SettingsGroup title="How you unlock">
          <div className="flex min-h-[60px] w-full items-center gap-3 px-4 py-1.5">
            <SettingsIcon><ScanFace /></SettingsIcon>
            <span className="min-w-0 flex-1">
              <span id="quick-unlock-label" className="block truncate text-[15px] font-medium leading-tight">Quick Unlock</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">{quickUnlockBusy ? (quickUnlockOn ? "Turning off…" : "Setting up…") : quickUnlockLine}</span>
            </span>
            <Switch
              aria-labelledby="quick-unlock-label"
              checked={supported && quickUnlockOn}
              disabled={!supported || !unlocked || quickUnlockBusy}
              onCheckedChange={(checked) => {
                setQuickUnlockMessage("")
                if (checked) void startQuickUnlock("enroll")
                else setConfirmingOff(true)
              }}
            />
          </div>
          <ActionRow icon={<KeyRound />} label="Passphrase" description="Works on any device" action="Change" onClick={() => setFlow("change-passphrase")} />
          <ActionRow icon={<LifeBuoy />} label="Recovery code" description="If you forget the passphrase" action="Replace" onClick={() => setFlow("replace-recovery")} />
        </SettingsGroup>
        {quickUnlockMessage && <p role="status" className="-mt-3 px-1 text-sm text-destructive">{quickUnlockMessage}</p>}

        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
          <SettingsRow icon={<Monitor />} label="Devices" description="Where you're signed in" href="/settings/vault/devices" value={deviceCount === null ? null : String(deviceCount)} />
        </div>

        <SettingsGroup title="On this device">
          <SwitchRow id="hide-amounts" icon={<EyeOff />} label="Hide amounts" description="Shows •••• instead of amounts" checked={hideAmounts.settings.hide} onChange={(hide) => hideAmounts.updateSettings({ hide })} />
          <SwitchRow id="start-hidden" icon={<Eye />} label="Start with amounts hidden" description="Every time you open Budget" checked={hideAmounts.settings.startHidden} onChange={(startHidden) => hideAmounts.updateSettings({ startHidden })} />
          <SwitchRow id="hide-on-leave" icon={<LogOut />} label="Hide when you leave Budget" description="Switching apps or tabs hides them again" checked={hideAmounts.settings.hideOnLeave} onChange={(hideOnLeave) => hideAmounts.updateSettings({ hideOnLeave })} />
        </SettingsGroup>
        <p className="-mt-3 px-1 text-xs leading-[17px] text-muted-foreground">Hiding amounts only changes what&apos;s on the screen, and only on this device. Lock now is what protects your data.</p>

        <section aria-labelledby="privacy-how" className="space-y-1.5">
          <h2 id="privacy-how" className="px-1 text-[13px] font-semibold text-muted-foreground">How your privacy works</h2>
          <ul className="space-y-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5">
            {PRIVACY_POINTS.map(([lead, rest]) => (
              <li key={lead} className="flex gap-2.5 text-[13px] leading-[18px]">
                <Check className="mt-px size-4 shrink-0 text-primary" aria-hidden="true" />
                <span><b className="font-semibold">{lead}</b> <span className="text-muted-foreground">{rest}</span></span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <ResponsiveDialog open={flow !== null} onOpenChange={(open) => !open && setFlow(null)} title={flow ? FLOW_TITLES[flow] : ""} description={flow === "unlock" ? "Use your Vault passphrase to continue." : undefined} mobileSize="compact" preventInitialFocus bodyClassName="px-4 py-5 sm:px-6">
        <VaultRecoveryPanel flow={flow ?? "unlock"} onComplete={finishFlow} />
        <>{flow === "unlock" && <button type="button" className="mt-4 text-sm text-muted-foreground underline" onClick={() => setFlow("recovery")}>Forgot passphrase? Use Recovery Code</button>}</>
      </ResponsiveDialog>

      <ResponsiveConfirmDialog
        open={confirmingOff}
        onOpenChange={(open) => { if (!open && !quickUnlockBusy) setConfirmingOff(false) }}
        title="Turn off Quick Unlock?"
        description="You'll need your Vault passphrase the next time this device unlocks your Vault. Your Vault and recovery code don't change."
        confirmLabel={quickUnlockBusy ? "Turning off…" : "Turn off"}
        confirmVariant="destructive"
        confirmDisabled={quickUnlockBusy}
        closeDisabled={quickUnlockBusy}
        onConfirm={() => void startQuickUnlock("revoke")}
      />

      <RecentAuthDialog
        open={recentAuthOpen}
        onOpenChange={(open) => { setRecentAuthOpen(open); if (!open) setPendingAction(null) }}
        onSuccess={retryAfterRecentAuth}
        title="Confirm your account"
        description="Confirm your recent account sign-in to change Quick Unlock on this device."
      />
      <BottomNav />
    </div>
  )
}

function SwitchRow({ id, icon, label, description, checked, onChange }: { id: string; icon: React.ReactNode; label: string; description: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex min-h-[60px] w-full items-center gap-3 px-4 py-1.5">
      <SettingsIcon>{icon}</SettingsIcon>
      <span className="min-w-0 flex-1">
        <span id={`${id}-label`} className="block truncate text-[15px] font-medium leading-tight">{label}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{description}</span>
      </span>
      <Switch aria-labelledby={`${id}-label`} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}
