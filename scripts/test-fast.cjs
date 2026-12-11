const { spawnSync } = require("node:child_process")

const checks = [
  ["Typecheck", "typecheck"],
  ["Budget helpers", "test:budget-helpers"],
  ["Value helpers", "test:value-helpers"],
  ["Client fixture loader", "test:client-fixture-loader"],
  ["Financial domain", "test:financial-domain"],
  ["Recurring commands", "test:recurring-commands"],
  ["Pending rollout", "test:pending-rollout"],
  ["Review swipe", "test:review-swipe"],
  ["Pending development gate", "test:pending-development"],
  ["Pending financial integration", "test:pending-financial"],
  ["Pending lifecycle", "test:pending-lifecycle"],
  ["Authority operations", "test:authority-operations"],
  ["Quick Unlock recent auth", "test:quick-unlock-recent-auth"],
  ["Unlock grace", "test:unlock-grace"],
  ["Backend proxy", "test:backend-proxy"],
  ["Shared transaction sheet", "test:shared-transaction-sheet"],
  ["Browser test areas", "test:e2e-areas"],
  ["Compatibility audit", "test:compatibility-audit"],
  ["Encrypted-record adapters", "test:encrypted-record-adapters"],
  ["Client parity", "test:client-parity"],
  ["Encrypted-only boundary", "test:encrypted-only-boundary"],
  ["Phase 2 security", "test:phase2-security"],
]

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm"

for (const [label, script] of checks) {
  console.log(`\n=== ${label} (${script}) ===`)
  const result = spawnSync(npmCommand, ["run", script], { stdio: "inherit", env: process.env })
  if (result.error) {
    console.error(`Failed to start ${script}: ${result.error.message}`)
    process.exit(1)
  }
  if (result.status !== 0) {
    console.error(`\n${label} failed with exit code ${result.status ?? 1}`)
    process.exit(result.status ?? 1)
  }
}

console.log(`\nAll ${checks.length} fast checks passed.`)
