"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { withFrom } from "@/lib/navigation/origin"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { ArrowDownUp, ChevronRight, Contrast, CreditCard, Layers, LockKeyhole, LogOut, Palette, Repeat, Tag, Users, Wallet } from "lucide-react"
import { Header } from "@/components/layout/header"
import { BottomNav } from "@/components/layout/bottom-nav"
import { ProfileEditDialog } from "@/components/settings/profile-edit-dialog"
import { AccentPicker } from "@/components/settings/accent-picker"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/components/auth/auth-provider"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { VaultFlowDialog, type VaultFlow } from "@/components/privacy/vault-recovery-panel"
import { ApiError, apiClient } from "@/lib/api/client"
import type { AccentPreference, ThemePreference, UpdateUserPreferencesRequest, UserRole } from "@/lib/api/types"
import { DEFAULT_ACCENT, isAccent } from "@/lib/theme/accents"
import { isQuickUnlockCancellation, quickUnlockErrorMessage } from "@/lib/privacy/quick-unlock-ui"
import { SettingsGroup, SettingsIcon, SettingsRow, StatusPill } from "./_components/settings-row"
import { useSettingsSummary } from "./_hooks/use-settings-summary"

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
]

const ROLE_LABELS: Record<UserRole, string> = { owner: "Owner", admin: "Admin", member: "Member" }

function VaultLockedBanner() {
  const authority = useFinancialAuthority()
  const [flow, setFlow] = useState<VaultFlow | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const quickAvailable = authority.quickUnlockCapability === "supported" && authority.quickUnlockStatus === "enrolled"

  if (authority.isVaultSetupRequired) {
    return (
      <section aria-label="Vault setup" className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5">
        <SettingsIcon className="size-9 bg-warning/20 text-foreground"><LockKeyhole /></SettingsIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-tight">Set up your Vault</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">It protects your financial data</p>
        </div>
        <Button asChild className="h-11 rounded-full px-5"><Link href="/onboarding">Set up</Link></Button>
      </section>
    )
  }

  const unlock = async () => {
    if (!quickAvailable) {
      setFlow("unlock")
      return
    }
    setBusy(true)
    setMessage("")
    try {
      await authority.unlockWithQuickUnlock()
    } catch (error) {
      if (isQuickUnlockCancellation(error)) setFlow("unlock")
      else setMessage(quickUnlockErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Vault locked" className="rounded-2xl border border-border/70 bg-card px-4 py-3.5">
      <div className="flex items-center gap-3">
        <SettingsIcon className="size-9 bg-warning/20 text-foreground"><LockKeyhole /></SettingsIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-tight">Your Vault is locked</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Unlock to see your numbers here</p>
        </div>
        <Button type="button" className="h-11 rounded-full px-5" disabled={busy} onClick={() => void unlock()}>
          {busy ? "Unlocking…" : "Unlock"}
        </Button>
      </div>
      {message && <p role="status" className="mt-2 text-sm text-destructive">{message}</p>}
      <VaultFlowDialog flow={flow} onOpenChange={(open) => { if (!open) setFlow(null) }} onComplete={() => setFlow(null)} onFlowChange={setFlow} />
    </section>
  )
}

export default function SettingsPage() {
  const router = useRouter()
  const { profile, setProfile, signOut } = useAuth()
  const authority = useFinancialAuthority()
  const summary = useSettingsSummary()
  const { resolvedTheme } = useTheme()
  const [error, setError] = useState<string | null>(null)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [themeReady, setThemeReady] = useState(false)
  const [isUpdatingAppearance, setIsUpdatingAppearance] = useState(false)
  const [showProfileEditor, setShowProfileEditor] = useState(false)

  useEffect(() => {
    setThemeReady(true)
  }, [])

  const displayName = profile?.display_name || "Budget User"
  const avatarUrl = profile?.avatar_url || undefined
  const email = profile?.email || ""
  const role = profile?.role
  const isOwner = role === "owner"
  const initials = displayName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "BU"

  const vaultReady = !authority.isLoading
  const unlocked = authority.authority !== null
  const locked = vaultReady && !unlocked
  const storedTheme: ThemePreference = profile?.user_preferences.appearance.theme ?? "system"
  const storedAccentValue = profile?.user_preferences.appearance.accent
  const storedAccent: AccentPreference = isAccent(storedAccentValue) ? storedAccentValue : DEFAULT_ACCENT

  const vaultDescription = !vaultReady
    ? undefined
    : authority.isVaultSetupRequired
      ? "Not set up yet"
      : authority.quickUnlockCapability === "unsupported"
        ? "Passphrase on this device"
        : authority.quickUnlockStatus === "enrolled" ? "Quick Unlock on" : "Quick Unlock off"
  const vaultPill = !vaultReady
    ? null
    : authority.isVaultSetupRequired
      ? <StatusPill tone="warn">Set up</StatusPill>
      : unlocked ? <StatusPill tone="ok">Unlocked</StatusPill> : <StatusPill tone="warn">Locked</StatusPill>

  const handleSignOut = async () => {
    setIsSigningOut(true)
    try {
      await signOut()
      router.push("/sign-in")
    } finally {
      setIsSigningOut(false)
    }
  }

  // Theme and accent save the same way: shown at once, then rolled back with a message if the save fails.
  const saveAppearance = async (patch: NonNullable<UpdateUserPreferencesRequest["appearance"]>, failureMessage: string) => {
    const previousProfile = profile

    setIsUpdatingAppearance(true)
    setError(null)

    if (profile) {
      setProfile({
        ...profile,
        user_preferences: {
          ...profile.user_preferences,
          appearance: { ...profile.user_preferences.appearance, ...patch },
        },
      })
    }

    try {
      const preferences = await apiClient.updatePreferences({ appearance: patch })
      // A backend that predates accents answers 200 but drops the key: that is not a save.
      if (patch.accent !== undefined && preferences.appearance.accent !== patch.accent) {
        throw new Error("accent not saved")
      }
      if (profile) {
        setProfile({ ...profile, user_preferences: preferences })
      }
    } catch (err) {
      if (previousProfile) {
        setProfile(previousProfile)
      }
      setError(err instanceof ApiError ? err.error.message : failureMessage)
    } finally {
      setIsUpdatingAppearance(false)
    }
  }

  const handleThemeChange = (nextTheme: ThemePreference) => {
    if (nextTheme === storedTheme) return
    void saveAppearance({ theme: nextTheme }, "Unable to update appearance preference")
  }

  const handleAccentChange = (nextAccent: AccentPreference) => {
    if (nextAccent === storedAccent) return
    void saveAppearance({ accent: nextAccent }, "Couldn’t save your color theme")
  }

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <Header />

      <main className="mx-auto max-w-lg space-y-5 px-4 pb-6 pt-standalone-safe-top sm:px-5 lg:pt-8">
        <h1 className="px-1 text-[28px] font-bold leading-tight tracking-tight">Settings</h1>

        {error && <p role="alert" className="px-1 text-sm text-destructive">{error}</p>}

        <button
          type="button"
          className="flex w-full items-center gap-3.5 rounded-2xl border border-border/70 bg-card px-4 py-3.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          onClick={() => setShowProfileEditor(true)}
        >
          <Avatar className="size-12" aria-hidden="true">
            {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
            <AvatarFallback className="bg-secondary text-base font-semibold text-secondary-foreground">{initials}</AvatarFallback>
          </Avatar>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[17px] font-semibold leading-tight">{displayName}</span>
            <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
              {[email, role ? ROLE_LABELS[role] : null].filter(Boolean).join(" · ")}
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>

        {locked && <VaultLockedBanner />}

        <SettingsGroup title="Planning">
          <SettingsRow icon={<Wallet />} label="Budget" href="/settings/budget" value={summary.budget} locked={locked} />
          <SettingsRow icon={<Repeat />} label="Recurring" href={withFrom("/recurring", "settings")} value={summary.recurring} locked={locked} />
        </SettingsGroup>

        <SettingsGroup title="Organize">
          <SettingsRow icon={<Tag />} label="Tags" href="/settings/tags" value={summary.tags} locked={locked} />
          <SettingsRow icon={<Layers />} label="Contexts" description="Trips, events, and projects" href="/settings/contexts" value={summary.contexts} locked={locked} />
          <SettingsRow icon={<CreditCard />} label="Cards" href="/settings/cards" value={summary.cards} locked={locked} />
        </SettingsGroup>

        <SettingsGroup title="Privacy & data">
          <SettingsRow icon={<LockKeyhole />} label="Privacy & Vault" description={vaultDescription} href="/settings/vault" trailing={vaultPill} />
          <SettingsRow icon={<ArrowDownUp />} label="Import & export" href="/settings/data" value={summary.lastImport} locked={locked} />
        </SettingsGroup>

        <SettingsGroup title="Account">
          {isOwner && (
            <SettingsRow icon={<Users />} label="People" description="Invite people to use Budget" href="/settings/invites" />
          )}
          <div className="px-4 pb-3 pt-2">
            <div className="flex min-h-10 items-center gap-3">
              <SettingsIcon><Contrast /></SettingsIcon>
              <span id="settings-appearance" className="flex-1 text-[15px] font-medium">Appearance</span>
              {themeReady && storedTheme === "system" && (
                <span className="text-[13px] text-muted-foreground">
                  Matches this device ({resolvedTheme === "dark" ? "dark" : "light"})
                </span>
              )}
            </div>
            <SegmentedControl
              labelledBy="settings-appearance"
              className="mt-2"
              options={THEME_OPTIONS}
              value={themeReady ? storedTheme : null}
              disabled={!themeReady || isUpdatingAppearance}
              onChange={handleThemeChange}
            />
          </div>
          <div className="px-4 pb-2 pt-2">
            <div className="flex min-h-10 items-center gap-3">
              <SettingsIcon><Palette /></SettingsIcon>
              <span id="settings-accent" className="flex-1 text-[15px] font-medium">Color theme</span>
            </div>
            <AccentPicker
              labelledBy="settings-accent"
              className="mt-1"
              value={profile ? storedAccent : null}
              dark={themeReady && resolvedTheme === "dark"}
              disabled={!profile || isUpdatingAppearance}
              onChange={handleAccentChange}
            />
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={isSigningOut}
            className="flex min-h-[52px] w-full items-center gap-3 px-4 py-1.5 text-left text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
          >
            <SettingsIcon className="text-destructive"><LogOut /></SettingsIcon>
            <span className="text-[15px] font-medium">{isSigningOut ? "Logging out…" : "Log out"}</span>
          </button>
        </SettingsGroup>

        <p className="px-1 text-xs text-muted-foreground">
          Your financial data is encrypted on this device before it’s saved.
        </p>
      </main>

      <ProfileEditDialog open={showProfileEditor} onOpenChange={setShowProfileEditor} />
      <BottomNav />
    </div>
  )
}
