const fs = require("node:fs")
const path = require("node:path")

const root = path.join(__dirname, "..")
const read = (file) => fs.readFileSync(path.join(root, file), "utf8")

function sourceFiles(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(relative)
    return /\.(ts|tsx)$/.test(entry.name) ? [relative] : []
  })
}

const files = [...sourceFiles("app"), ...sourceFiles("components"), ...sourceFiles("hooks"), ...sourceFiles("lib")]
const sources = Object.fromEntries(files.map((file) => [file, read(file)]))
const provider = "components/budget/transaction-sheet-provider.tsx"
const filesMatching = (pattern) => files.filter((file) => pattern.test(sources[file]))

const layout = read("app/layout.tsx")
const nav = read("components/layout/bottom-nav.tsx")
const vault = read("app/settings/vault/page.tsx")
const profile = read("components/settings/profile-edit-dialog.tsx")

const checks = [
  ["the root layout mounts the shared sheet inside the Vault boundary, inside the shared snackbar", /<EncryptedVaultBoundary><SnackbarProvider><TransactionSheetProvider>\{children\}<\/TransactionSheetProvider><\/SnackbarProvider><\/EncryptedVaultBoundary>/.test(layout)],
  ["only the provider renders the transaction editor", filesMatching(/<TransactionEditorForm\b/).join() === provider],
  ["Add opens the shared sheet instead of navigating", nav.includes("useTransactionSheet()") && !nav.includes("router.push") && !/addHref|onAddClick/.test(nav)],
  ["no screen links to /transactions?add=1 any more", filesMatching(/["`]\/transactions\?add=1/).length === 0],
  ["?add=1 handling lives only in the provider", filesMatching(/searchParams\.get\(["']add["']\)|ADD_QUERY_PARAM/).join() === provider],
  ["a locked Vault falls back to the unlock screen", read(provider).includes("if (!canEdit)") && read(provider).includes("router.push(LOCKED_ADD_HREF)")],
  ["pages refresh through the created subscription", ["app/page.tsx", "app/transactions/page.tsx", "app/insights/page.tsx"].every((file) => sources[file].includes("useTransactionCreated("))],
  ["transaction lists are built from the one shared row", filesMatching(/<TransactionRow\b/).sort().join() === ["app/transactions/_components/activity-list.tsx", "app/transactions/_components/coming-up-row.tsx", "components/budget/transaction-list.tsx"].join() && filesMatching(/data-transaction-row=/).join() === "components/budget/transaction-row.tsx"],
  ["a tap on a transaction opens the detail tray on Overview, as on Activity", sources["app/page.tsx"].includes("onTransactionClick={setSelectedTransaction}") && sources["app/_components/overview-transaction-tray.tsx"].includes("<TransactionDetailSheet") && !sources["app/page.tsx"].includes("openEdit")],
  ["spending shows without a minus sign in transaction lists", ["components/budget/transaction-row.tsx", "components/budget/transaction-list.tsx", "app/transactions/_components/activity-list.tsx", "app/insights/_components/notable-spending.tsx"].every((file) => !/[-−]<Amount>|`-\$\{/.test(sources[file]))],
  ["no native confirm or alert popups", filesMatching(/window\.(confirm|alert)\(/).length === 0],
  ["turning off Quick Unlock asks for confirmation in a sheet", vault.includes("title={`Turn off ${quickName.inline}?`}") && /else \{[^}]*setConfirmingOff\(true\) \}/.test(vault) && vault.includes("<ResponsiveConfirmDialog")],
  ["removing a sign-in method asks for confirmation inline", profile.includes("setConfirmingRemoval(method.type)") && profile.includes("Your Budget account and data will not be deleted.")],
]

const failed = checks.filter(([, passed]) => !passed)
for (const [label] of failed) console.error(`Shared transaction sheet contract failed: ${label}`)
if (failed.length) process.exit(1)
console.log(`Shared transaction sheet contract passed: ${checks.length}/${checks.length} checks`)
