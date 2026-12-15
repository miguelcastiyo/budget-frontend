// The pure rules behind Settings > Privacy & Vault and its Devices page: the status line,
// which devices go in which group, and the words each row and the remove sheet show.
import type { DeviceSession } from "@/lib/api/devices"

export interface VaultStatusView {
  title: string
  line: string
}

/** The status card: unlocked (with or without unlock grace) or locked. */
export function vaultStatus(unlocked: boolean, graceMinutes: number | null): VaultStatusView {
  if (!unlocked) return { title: "Locked", line: "Unlock to see and change your budget on this device." }
  if (graceMinutes) {
    return { title: "Unlocked on this device", line: `Stays unlocked if you're back within ${graceMinutes} ${graceMinutes === 1 ? "minute" : "minutes"}` }
  }
  return { title: "Unlocked on this device", line: "Locks when you close or reload this page" }
}

export function deviceName(device: DeviceSession): string {
  return device.label.trim() || "Unnamed device"
}

/**
 * A device that can still unlock the Vault: signed in, or signed out but with Quick Unlock still on
 * (removing it turns that off). Everything else is a signed-out session, listed only on request.
 */
export function canStillUnlock(device: DeviceSession): boolean {
  return device.status === "active" || device.quick_unlock.status === "enabled"
}

export interface DeviceGroups {
  current: DeviceSession | null
  others: DeviceSession[]
  signedOut: DeviceSession[]
}

function lastTime(device: DeviceSession): number {
  return Date.parse(device.revoked_at ?? device.last_seen_at ?? device.created_at) || 0
}

export function groupDevices(devices: DeviceSession[]): DeviceGroups {
  const current = devices.find((device) => device.is_current) ?? null
  const rest = devices.filter((device) => device !== current).sort((a, b) => lastTime(b) - lastTime(a))
  return {
    current,
    others: rest.filter(canStillUnlock),
    signedOut: rest.filter((device) => !canStillUnlock(device)),
  }
}

/** The Devices count in Privacy & Vault: devices that are signed in now. */
export function activeDeviceCount(devices: DeviceSession[]): number {
  return devices.filter((device) => device.status === "active").length
}

/** "Dec 12", or "Dec 12, 2025" outside this year. */
export function shortDate(iso: string | null, now: Date): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.valueOf())) return null
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) })
}

function quickUnlockPart(device: DeviceSession): string {
  return device.quick_unlock.status === "enabled" ? "Quick Unlock on" : "passphrase only"
}

/** "Active now · Quick Unlock on", "Last used Dec 12 · passphrase only", "Session expired · Quick Unlock on". */
export function deviceLine(device: DeviceSession, now: Date): string {
  if (device.is_current) return `Active now · ${quickUnlockPart(device)}`
  if (device.status === "expired") return `Session expired · ${quickUnlockPart(device)}`
  if (device.status === "revoked") return `Signed out · ${quickUnlockPart(device)}`
  const used = shortDate(device.last_seen_at ?? device.created_at, now)
  return `${used ? `Last used ${used}` : "Signed in"} · ${quickUnlockPart(device)}`
}

/** "Signed out Dec 1" or "Expired Nov 3". */
export function signedOutLine(device: DeviceSession, now: Date): string {
  if (device.status === "revoked") {
    const date = shortDate(device.revoked_at, now)
    return date ? `Signed out ${date}` : "Signed out"
  }
  const date = shortDate(device.expires_at, now)
  return date ? `Expired ${date}` : "Expired"
}

export function signedOutToggle(count: number, open: boolean): string {
  if (open) return "Hide signed-out sessions"
  return `Show ${count} signed-out ${count === 1 ? "session" : "sessions"}`
}

export interface RemoveView {
  /** The sheet's title. This device is signed out, not removed. */
  title: string
  subtitle: string
  lines: string[]
  button: string
}

/** The remove sheet's words, for this device or another one. */
export function removeView(device: DeviceSession, now: Date): RemoveView {
  const name = deviceName(device)
  if (device.is_current) {
    return {
      title: "Sign out of this device?",
      subtitle: "The device you're using now",
      lines: [
        "Signs you out here, and your Vault locks.",
        device.quick_unlock.status === "enabled" ? "Quick Unlock on this device stops working." : "You'll sign in and unlock again with your passphrase.",
        "Your Vault, passphrase and recovery code don't change.",
      ],
      button: "Sign out of this device",
    }
  }
  const used = shortDate(device.last_seen_at ?? device.created_at, now)
  return {
    title: "Remove this device?",
    subtitle: device.status === "active" ? (used ? `Last used ${used}` : "Signed in") : "Session expired",
    lines: [
      device.status === "active" ? "It's signed out and its Vault locks." : "It stays signed out.",
      device.quick_unlock.status === "enabled" ? "Quick Unlock on it stops working." : "It will need the passphrase to unlock again.",
      "Your Vault, passphrase and recovery code don't change.",
    ],
    button: `Remove ${name}`,
  }
}

/** The row's button: "Sign out" for the device in hand, "Remove" for any other, with the name for screen readers. */
export function removeAction(device: DeviceSession): { label: string; name: string } {
  return device.is_current ? { label: "Sign out", name: "Sign out of this device" } : { label: "Remove", name: `Remove ${deviceName(device)}` }
}
