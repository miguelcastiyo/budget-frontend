// Runs every fast check at once (up to one per CPU). Quiet when everything passes: one summary line.
// A failing check prints its full output; --verbose also lists every check with its time.
// The checks only read source files, so they are independent of each other.
const { spawn } = require("node:child_process")
const os = require("node:os")

const checks = [
  ["Typecheck", "typecheck"],
  ["Budget helpers", "test:budget-helpers"],
  ["Value helpers", "test:value-helpers"],
  ["Stored amounts", "test:stored-amounts"],
  ["Financial domain", "test:financial-domain"],
  ["Overview", "test:overview"],
  ["Insights", "test:insights"],
  ["Funds", "test:funds"],
  ["Paid from a fund", "test:fund-paid"],
  ["Split purchases", "test:split"],
  ["Import & export", "test:import-flow"],
  ["Copy for AI", "test:assistant-snapshot"],
  ["People", "test:people"],
  ["Privacy & Vault", "test:vault-view"],
  ["Hide amounts", "test:hide-amounts"],
  ["Recurring", "test:recurring"],
  ["Recurring links", "test:recurring-links"],
  ["Recurring commands", "test:recurring-commands"],
  ["Settings summary", "test:settings-summary"],
  ["Budget plan", "test:budget-plan"],
  ["Activity", "test:activity"],
  ["Pending rollout", "test:pending-rollout"],
  ["Review swipe", "test:review-swipe"],
  ["Review flow", "test:review-flow"],
  ["Pending development gate", "test:pending-development"],
  ["Pending financial integration", "test:pending-financial"],
  ["Pending lifecycle", "test:pending-lifecycle"],
  ["Authority operations", "test:authority-operations"],
  ["Closeouts", "test:closeouts"],
  ["Quick Unlock recent auth", "test:quick-unlock-recent-auth"],
  ["Quick Unlock errors", "test:quick-unlock-errors"],
  ["Unlock grace", "test:unlock-grace"],
  ["Recovery key", "test:recovery-key"],
  ["Vault passphrase", "test:vault-passphrase"],
  ["Vault key confirmation", "test:vault-key-confirm"],
  ["Onboarding flow", "test:onboarding-flow"],
  ["API client", "test:api-client"],
  ["Backend proxy", "test:backend-proxy"],
  ["Shared transaction sheet", "test:shared-transaction-sheet"],
  ["Transaction sheet helpers", "test:log-sheet"],
  ["Responsive trays", "test:responsive-trays"],
  ["Mobile nav", "test:mobile-nav"],
  ["Accent colors", "test:accents"],
  ["Month stepper", "test:month-stepper"],
  ["Navigation", "test:navigation"],
  ["Settings consistency", "test:settings-consistency"],
  ["Tags, contexts and cards", "test:taxonomy"],
  ["Browser test areas", "test:e2e-areas"],
  ["Encrypted-record adapters", "test:encrypted-record-adapters"],
  ["Encrypted-only boundary", "test:encrypted-only-boundary"],
  ["Phase 2 security", "test:phase2-security"],
]

const verbose = process.argv.includes("--verbose")
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm"
const concurrency = Math.max(1, Math.min(checks.length, os.availableParallelism ? os.availableParallelism() : os.cpus().length))

function runCheck([label, script]) {
  const started = Date.now()
  return new Promise((resolve) => {
    const child = spawn(npmCommand, ["run", script], { env: process.env, stdio: ["ignore", "pipe", "pipe"] })
    let output = ""
    child.stdout.on("data", (chunk) => { output += chunk })
    child.stderr.on("data", (chunk) => { output += chunk })
    child.on("error", (error) => resolve({ label, script, status: 1, output: `Failed to start ${script}: ${error.message}\n`, ms: Date.now() - started }))
    child.on("close", (code) => resolve({ label, script, status: code ?? 1, output, ms: Date.now() - started }))
  })
}

async function main() {
  const started = Date.now()
  const queue = [...checks]
  const failures = []
  const workers = Array.from({ length: concurrency }, async () => {
    while (queue.length > 0) {
      const result = await runCheck(queue.shift())
      const seconds = (result.ms / 1000).toFixed(1)
      if (result.status === 0) {
        if (verbose) console.log(`ok    ${result.label} (${result.script}) ${seconds}s`)
      } else {
        failures.push(result)
        console.log(`FAIL  ${result.label} (${result.script}) ${seconds}s, exit code ${result.status}`)
      }
    }
  })
  await Promise.all(workers)

  for (const failure of failures) {
    console.error(`\n=== ${failure.label} (${failure.script}) failed ===\n${failure.output.trimEnd()}`)
  }
  const total = ((Date.now() - started) / 1000).toFixed(1)
  if (failures.length > 0) {
    console.error(`\n${failures.length} of ${checks.length} fast checks failed (${total}s).`)
    process.exit(1)
  }
  console.log(`All ${checks.length} fast checks passed (${total}s).`)
}

void main()
