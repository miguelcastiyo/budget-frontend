"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ChevronLeft, KeyRound, Lock, Loader2, Monitor, ScanFace, ShieldCheck, Smartphone } from "lucide-react"
import { BottomNav } from "@/components/layout/bottom-nav"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { ApiError, apiClient } from "@/lib/api/client"
import type { DeviceSession } from "@/lib/api/devices"
import { useAuth } from "@/components/auth/auth-provider"
import { RecentAuthDialog } from "@/components/auth/recent-auth-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { clearBudgetDeviceId } from "@/lib/auth/device-id"
import { SettingsGroup, SettingsIcon } from "../../_components/settings-row"
import { deviceLine, deviceName, groupDevices, removeView, signedOutLine, signedOutToggle } from "../_lib/vault-view"

function DeviceIcon({ device }: { device: DeviceSession }) {
  return /iphone|ipad|android|phone/i.test(device.label) ? <Smartphone /> : <Monitor />
}

function DeviceRow({ device, now, onRemove }: { device: DeviceSession; now: Date; onRemove: () => void }) {
  const name = deviceName(device)
  return (
    <div className="flex min-h-[64px] items-center gap-3 px-4 py-2.5" data-testid="device-row">
      <SettingsIcon><DeviceIcon device={device} /></SettingsIcon>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-[15px] font-medium leading-tight">{name}</span>
          {device.is_current && <span className="inline-flex h-5 items-center rounded-full bg-success/15 px-2 text-[11px] font-semibold">This one</span>}
        </span>
        <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{deviceLine(device, now)}</span>
      </span>
      <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 rounded-full px-3 text-[13px]" onClick={onRemove} aria-label={`Remove ${name}`}>
        Remove
      </Button>
    </div>
  )
}

export default function VaultDevicesPage() {
  const [devices, setDevices] = useState<DeviceSession[]>([])
  const [now, setNow] = useState(() => new Date())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showSignedOut, setShowSignedOut] = useState(false)
  const [removeId, setRemoveId] = useState<string | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [reauthOpen, setReauthOpen] = useState(false)
  const auth = useAuth()
  const authority = useFinancialAuthority()
  const groups = useMemo(() => groupDevices(devices), [devices])
  const pending = removeId ? devices.find((device) => device.id === removeId) ?? null : null
  const sheet = pending ? removeView(pending, now) : null

  const load = () => {
    setLoading(true)
    setLoadError(null)
    void apiClient.getDevices()
      .then((result) => { setDevices(result.items); setNow(new Date()) })
      .catch(() => setLoadError("We couldn't load your devices. Try again."))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const remove = async (isRetry = false): Promise<boolean> => {
    if (!pending || busy) return false
    setBusy(true)
    setRemoveError(null)
    try {
      const result = await apiClient.revokeDevice(pending.id)
      setDevices((current) => current.filter((item) => item.id !== pending.id))
      setRemoveId(null)
      setNotice(`Removed ${deviceName(pending)}.`)
      if (result.current_device) {
        // This session was just revoked with the device; the server already ended its grace.
        authority.lock({ endServerGrace: false })
        clearBudgetDeviceId()
        await auth.signOut()
      }
      return true
    } catch (error) {
      if (error instanceof ApiError && error.error.code === "RECENT_AUTH_REQUIRED" && !isRetry) {
        setReauthOpen(true)
        return false
      }
      setRemoveError(error instanceof ApiError ? error.error.message : "We couldn't remove that device. Try again.")
      return false
    } finally {
      setBusy(false)
    }
  }

  const retryAfterReauthentication = async () => {
    const removed = await remove(true)
    if (!removed) throw new Error("We couldn't remove that device. Try again.")
  }

  const openRemove = (device: DeviceSession) => {
    setRemoveError(null)
    setNotice(null)
    setRemoveId(device.id)
  }

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <main className="mx-auto max-w-lg space-y-5 px-4 pb-6 pt-standalone-safe-top sm:px-5 lg:pt-8">
        <div className="space-y-1">
          <Link href="/settings/vault" className="-ml-2 inline-flex" aria-label="Back to Privacy & Vault">
            <span className="inline-flex h-11 items-center gap-0.5 rounded-full px-2 pr-3 text-[15px] text-muted-foreground hover:text-foreground">
              <ChevronLeft className="size-5" aria-hidden="true" />Privacy &amp; Vault
            </span>
          </Link>
          <h1 className="px-1 text-[28px] font-bold leading-tight tracking-tight">Devices</h1>
          <p className="px-1 text-sm text-muted-foreground">Each device unlocks your Vault on its own. Removing one signs it out and turns off its Quick Unlock.</p>
        </div>

        {notice && <p role="status" data-testid="devices-notice" className="rounded-xl bg-success/10 px-3 py-2.5 text-sm">{notice}</p>}
        {loadError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-destructive/10 px-3 py-2.5 text-sm">
            <span>{loadError}</span>
            <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={load}>Try again</Button>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading devices" /></div>
        ) : !loadError && (
          <>
            {groups.current && (
              <SettingsGroup title="This device">
                <DeviceRow device={groups.current} now={now} onRemove={() => openRemove(groups.current!)} />
              </SettingsGroup>
            )}
            <SettingsGroup title="Other devices">
              {groups.others.length > 0
                ? groups.others.map((device) => <DeviceRow key={device.id} device={device} now={now} onRemove={() => openRemove(device)} />)
                : <p className="px-4 py-3.5 text-sm text-muted-foreground">You&apos;re not signed in anywhere else.</p>}
            </SettingsGroup>

            {groups.signedOut.length > 0 && (
              <div className="space-y-2">
                <button type="button" aria-expanded={showSignedOut} className="ml-1 h-8 text-sm font-semibold text-primary" onClick={() => setShowSignedOut(!showSignedOut)}>
                  {signedOutToggle(groups.signedOut.length, showSignedOut)}
                </button>
                {showSignedOut && (
                  <SettingsGroup title="Signed out">
                    {groups.signedOut.map((device) => (
                      <div key={device.id} className="flex min-h-[56px] items-center gap-3 px-4 py-2" data-testid="signed-out-row">
                        <SettingsIcon><DeviceIcon device={device} /></SettingsIcon>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-medium leading-tight text-muted-foreground">{deviceName(device)}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{signedOutLine(device, now)}</span>
                        </span>
                      </div>
                    ))}
                  </SettingsGroup>
                )}
              </div>
            )}
          </>
        )}
      </main>

      <ResponsiveDialog
        open={pending !== null && !reauthOpen}
        onOpenChange={(open) => { if (!open && !busy) setRemoveId(null) }}
        title="Remove this device?"
        mobileSize="compact"
        closeDisabled={busy}
        footer={sheet && (
          <Button type="button" variant="destructive" className="h-12 w-full rounded-full text-base font-semibold" disabled={busy} onClick={() => void remove()}>
            {busy ? "Removing…" : sheet.button}
          </Button>
        )}
      >
        {pending && sheet && (
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-1.5 py-1 text-center">
              <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-2xl bg-secondary text-muted-foreground [&_svg]:size-[26px]"><DeviceIcon device={pending} /></span>
              <p className="text-xl font-bold">{deviceName(pending)}</p>
              <p className="text-sm text-muted-foreground">{sheet.subtitle}</p>
            </div>
            <ul className="space-y-2.5 rounded-xl border border-border/70 bg-card px-4 py-3.5">
              {sheet.lines.map((line, index) => (
                <li key={line} className="flex gap-2.5 text-sm leading-5">
                  <span className="mt-0.5 text-muted-foreground [&_svg]:size-4" aria-hidden="true">{[<Lock key="l" />, pending.quick_unlock.status === "enabled" ? <ScanFace key="f" /> : <KeyRound key="k" />, <ShieldCheck key="s" />][index]}</span>
                  {line}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">You may be asked to sign in again first, to confirm it&apos;s you.</p>
            {removeError && <p role="alert" className="text-sm text-destructive">{removeError}</p>}
          </div>
        )}
      </ResponsiveDialog>
      <RecentAuthDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        onSuccess={retryAfterReauthentication}
        title="Confirm before removing"
        description="Device access changes require a recent account sign-in. Your Vault will remain protected."
      />
      <BottomNav />
    </div>
  )
}
