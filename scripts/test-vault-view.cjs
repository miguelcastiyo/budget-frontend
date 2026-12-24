// Privacy & Vault: the status line, device groups, and the words on device rows and the remove sheet.
// These are the pure rules the Settings > Privacy & Vault and Devices pages show.
const assert = require("node:assert/strict")
require("./ts-loader.cjs")
const view = require("../app/settings/vault/_lib/vault-view.ts")

// Status
assert.deepEqual(view.vaultStatus(true, 10), { title: "Unlocked on this device", line: "Stays unlocked if you're back within 10 minutes" })
assert.equal(view.vaultStatus(true, 1).line, "Stays unlocked if you're back within 1 minute")
assert.equal(view.vaultStatus(true, null).line, "Locks when you close or reload this page")
assert.equal(view.vaultStatus(false, 10).title, "Locked", "a locked Vault ignores grace")

// Devices
const now = new Date(2026, 11, 14, 12)
function device(id, patch) {
  return { id, device_id: id, client_type: "web", label: id, created_at: "2026-11-01T10:00:00Z", last_seen_at: "2026-12-01T10:00:00Z", expires_at: "2027-01-01T10:00:00Z", revoked_at: null, is_current: false, status: "active", quick_unlock: { status: "not_enabled" }, ...patch }
}
const here = device("Safari on iPhone", { is_current: true, quick_unlock: { status: "enabled" } })
const chrome = device("Chrome on desktop", { last_seen_at: new Date(2026, 11, 12, 9).toISOString(), quick_unlock: { status: "enabled" } })
const mac = device("Safari", { last_seen_at: new Date(2026, 10, 3, 9).toISOString() })
const expiredQuick = device("Old Mac", { status: "expired", last_seen_at: new Date(2026, 9, 1).toISOString(), quick_unlock: { status: "enabled" } })
const revoked = device("Web browser", { status: "revoked", revoked_at: new Date(2026, 11, 1, 9).toISOString(), last_seen_at: new Date(2026, 10, 30).toISOString() })
const expired = device("Old iPad", { status: "expired", expires_at: new Date(2026, 10, 3, 9).toISOString(), last_seen_at: new Date(2026, 9, 20).toISOString() })
const groups = view.groupDevices([mac, revoked, here, expired, expiredQuick, chrome])
assert.equal(groups.current, here)
assert.deepEqual(groups.others.map((d) => d.id), ["Chrome on desktop", "Safari", "Old Mac"], "newest first; expired with Quick Unlock still listed")
assert.deepEqual(groups.signedOut.map((d) => d.id), ["Web browser", "Old iPad"])
assert.equal(view.groupDevices([mac]).current, null)
assert.equal(view.activeDeviceCount([mac, revoked, here, expired, expiredQuick, chrome]), 3)
assert.equal(view.deviceName(device("x", { label: "  " })), "Unnamed device")

assert.equal(view.deviceLine(here, now), "Active now · Quick Unlock on")
assert.equal(view.deviceLine(chrome, now), "Last used Dec 12 · Quick Unlock on")
assert.equal(view.deviceLine(mac, now), "Last used Nov 3 · passphrase only")
assert.equal(view.deviceLine(expiredQuick, now), "Session expired · Quick Unlock on")
assert.equal(view.deviceLine(device("old", { last_seen_at: new Date(2025, 4, 2).toISOString() }), now), "Last used May 2, 2025 · passphrase only")
assert.equal(view.signedOutLine(revoked, now), "Signed out Dec 1")
assert.equal(view.signedOutLine(expired, now), "Expired Nov 3")
assert.equal(view.signedOutToggle(4, false), "Show 4 signed-out sessions")
assert.equal(view.signedOutToggle(1, false), "Show 1 signed-out session")
assert.equal(view.signedOutToggle(4, true), "Hide signed-out sessions")

// Quick Unlock enrollments stay removable after session history is pruned.
const retainedQuick = device("retained", { label: "Device", status: "expired", client_type: null, expires_at: null, quick_unlock: { status: "enabled" } })
const retainedPending = device("pending", { ...retainedQuick, id: "pending", device_id: "pending", quick_unlock: { status: "pending" } })
const retained = [retainedQuick, retainedPending]
assert.deepEqual(view.groupDevices(retained), { current: null, others: retained, signedOut: [] })
assert.equal(view.activeDeviceCount(retained), 0)
assert.equal(view.deviceLine(retainedQuick, now), "Signed out · Quick Unlock on")
assert.equal(view.deviceLine(retainedPending, now), "Signed out · Quick Unlock setup incomplete")
assert.equal(view.removeView(retainedQuick, now).subtitle, "Signed out")
assert.equal(view.removeView(retainedQuick, now).lines[1], "Quick Unlock on it stops working.")
assert.equal(view.removeView(retainedPending, now).lines[1], "Quick Unlock setup on it is canceled.")
assert.equal(view.removeAction(retainedPending).label, "Remove")

// Remove sheet
assert.deepEqual(view.removeView(chrome, now), {
  title: "Remove this device?",
  subtitle: "Last used Dec 12",
  lines: ["It's signed out and its Vault locks.", "Quick Unlock on it stops working.", "Your Vault, passphrase and recovery code don't change."],
  button: "Remove Chrome on desktop",
})
assert.equal(view.removeView(mac, now).lines[1], "It will need the passphrase to unlock again.")
assert.equal(view.removeView(expiredQuick, now).subtitle, "Session expired")
assert.equal(view.removeView(expiredQuick, now).lines[0], "It stays signed out.")
const self = view.removeView(here, now)
assert.equal(self.subtitle, "The device you're using now")
assert.equal(self.lines[0], "Signs you out here, and your Vault locks.")
assert.equal(self.title, "Sign out of this device?")
assert.equal(self.button, "Sign out of this device")
assert.equal(view.removeView(chrome, now).title, "Remove this device?")
assert.deepEqual(view.removeAction(here), { label: "Sign out", name: "Sign out of this device" })
assert.deepEqual(view.removeAction(chrome), { label: "Remove", name: "Remove Chrome on desktop" })

console.log("test-vault-view: ok")
