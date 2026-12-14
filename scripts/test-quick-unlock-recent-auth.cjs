const fs = require("node:fs")
const path = require("node:path")

const source = fs.readFileSync(path.join(__dirname, "..", "app/settings/vault/page.tsx"), "utf8")

const checks = [
  ["reuses RecentAuthDialog", source.includes('import { RecentAuthDialog } from "@/components/auth/recent-auth-dialog"') && source.includes("<RecentAuthDialog")],
  ["tracks both pending actions", source.includes('type QuickUnlockAction = "enroll" | "revoke"')],
  ["opens recent auth only for the expected response", source.includes('error.error.code === "RECENT_AUTH_REQUIRED"') && source.includes("setRecentAuthOpen(true)")],
  ["preserves the pending action", source.includes("setPendingAction(action)")],
  ["turning on and off both allow the sign-in check", source.includes('void startQuickUnlock("enroll")') && source.includes('void startQuickUnlock("revoke")') && source.includes("allowRecentAuth = true")],
  ["retries at most once after reauthentication", source.includes("startQuickUnlock(action, false)")],
  ["cancelling clears the pending action", source.includes("if (!open) setPendingAction(null)")],
  ["refreshes and closes the confirm after success", /await authority\.refresh\(\)\s*setQuickUnlockMessage\(""\)\s*setConfirmingOff\(false\)/.test(source)],
  ["keeps non-auth errors on the normal path", source.includes("quickUnlockErrorMessage(error)")],
]

for (const [label, passed] of checks) {
  if (!passed) throw new Error(`Quick Unlock recent-auth contract failed: ${label}`)
}

console.log(`Quick Unlock recent-auth contract passed: ${checks.length}/${checks.length} checks`)
