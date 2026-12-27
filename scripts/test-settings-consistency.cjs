#!/usr/bin/env node
// Settings and the screens it opens look and behave as one product: one snackbar for "done", the page's
// main action at the top right, the same tray footer, one segmented control, the same empty card, and
// sentence-case words with a real ellipsis. See "Settings Pages" in docs/ui-patterns.md.
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const root = path.resolve(__dirname, "..")
const read = (file) => fs.readFileSync(path.join(root, file), "utf8")
const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
  const relative = path.join(dir, entry.name)
  return entry.isDirectory() ? walk(relative) : entry.name.endsWith(".tsx") ? [relative] : []
})

const settingsFiles = [...walk("app/settings"), ...walk("components/settings"), ...walk("components/privacy")]
const sources = Object.fromEntries(settingsFiles.map((file) => [file, read(file)]))
const src = (file) => sources[file] ?? read(file)

// Proper names, product words and field names keep their capital mid-sentence.
const ALLOWED = new Set(["Vault", "Quick", "Unlock", "Google", "Budget", "User", "Needs", "Wants", "Savings", "CSV", "Settings", "Overview", "Activity", "Insights", "Review", "Undo", "New", "Recurring", "Funds", "Privacy", "People", "Tags", "Cards", "Contexts", "Import", "Export", "Appearance", "Passphrase", "Context", "Split", "Safari", "Claude", "ChatGPT", "Chase", "Sapphire", "Alex", "Morgan", "January", "December"])
function sentenceCaseProblems(source) {
  const texts = [...source.matchAll(/>([^<>{}]+)</g), ...source.matchAll(/"([A-Z][^"]*\s[^"]*)"/g)].map((match) => match[1].trim())
  return texts.filter((text) => /^[A-Z]/.test(text) && !/[=/_[\]]/.test(text)).flatMap((text) => {
    const words = text.split(/\s+/)
    return words.slice(1).filter((word, index) => {
      const bare = word.replace(/[^\w’']+$/, "").replace(/^[(“"]/, "")
      return /^[A-Z][a-z]/.test(bare) && !ALLOWED.has(bare) && !/[.?!:·]$/.test(words[index])
    }).map((word) => `${text} (${word})`)
  })
}
assert.deepEqual(sentenceCaseProblems('<Label>Display Name</Label>{x ? "Saving" : "Save Changes"}'), ["Display Name (Name)", "Save Changes (Changes)"])

const checks = [
  // One snackbar for "done"
  ["the shared snackbar replaces the transaction-only one", fs.existsSync(path.join(root, "components/common/snackbar.tsx")) && !fs.existsSync(path.join(root, "components/budget/transaction-added-snackbar.tsx")) && src("components/budget/transaction-sheet-provider.tsx").includes("useSnackbar()") && read("app/layout.tsx").includes("<SnackbarProvider>")],
  ["Settings confirms with the snackbar", ["app/settings/budget/page.tsx", "app/settings/invites/page.tsx", "app/settings/vault/devices/page.tsx", "app/settings/data/page.tsx", "app/settings/vault/page.tsx", "components/settings/profile-edit-dialog.tsx"].every((file) => src(file).includes("useSnackbar()") && src(file).includes("snackbar.show("))],
  ["no inline success notices are left in Settings", settingsFiles.every((file) => !/data-testid="[a-z]+-notice"|text-success">\{success\}|setSuccess\(/.test(src(file)))],
  ["a finished Vault change says so", /VAULT_FLOW_DONE[\s\S]*"change-passphrase": "Passphrase changed"/.test(src("components/privacy/vault-recovery-panel.tsx")) && src("app/settings/vault/page.tsx").includes("VAULT_FLOW_DONE[done]")],

  // The page's main action
  ["the main action sits at the top right", [
    ["app/settings/_components/taxonomy-page.tsx", "<HeaderAction icon={Plus} label=\"New\""],
    ["app/settings/invites/page.tsx", "<HeaderAction icon={UserPlus} label=\"Invite\" name=\"Invite someone\""],
    ["app/settings/budget/page.tsx", "<HeaderAction icon={Pencil} label=\"Edit\""],
    ["app/funds/_components/funds-list-page.tsx", "name=\"New fund\""],
    ["app/recurring/_components/recurring-page.tsx", "name=\"New recurring\""],
  ].every(([file, needle]) => src(file).includes(needle))],
  ["People has no full-width invite button on the page", !src("app/settings/invites/page.tsx").includes("h-12 w-full gap-2")],

  // Tray footers
  ["Settings tray footers are one full-width pill", settingsFiles.every((file) => [...src(file).matchAll(/footer=\{\s*(?:\w+ && \(?)?\s*<Button([^>]*)>/g)].every((match) => /h-12 w-full rounded-full/.test(match[1])))],
  ["Edit budget ends with one button, no Cancel", !/>\s*Cancel\s*</.test(src("app/settings/budget/_components/edit-sheet.tsx")) && src("app/settings/budget/_components/edit-sheet.tsx").includes("h-12 w-full rounded-full")],
  ["the Vault tray pins its button in the footer", /footer=\{footer\}/.test(src("components/privacy/vault-recovery-panel.tsx")) && src("components/privacy/vault-recovery-panel.tsx").includes('FOOTER_BUTTON = "h-12 w-full rounded-full') && /form=\{FORM_ID\}/.test(src("components/privacy/vault-recovery-panel.tsx")) && !/VaultRecoveryPanel/.test(read("app/settings/page.tsx") + read("components/privacy/vault-locked-view.tsx"))],
  ["the profile tray uses the standard margins", !/(header|body|footer)ClassName="px-5/.test(src("components/settings/profile-edit-dialog.tsx"))],

  // Choices, empty lists, footnotes
  ["pick-one choices use the segmented control", ["components/settings/appearance-dialog.tsx", "app/settings/data/_components/data-page.tsx", "app/settings/invites/_components/people-parts.tsx", "app/settings/data/_components/import-flow.tsx"].every((file) => src(file).includes("<SegmentedControl")) && settingsFiles.every((file) => !src(file).includes("border-foreground bg-foreground text-background"))],
  ["empty lists use the same card", src("app/settings/_components/taxonomy-page.tsx").includes("<EmptyCard") && src("app/settings/data/_components/data-page.tsx").includes("<EmptyCard title=\"No imports yet\"")],
  ["footnotes are left-aligned", settingsFiles.every((file) => !src(file).includes("px-1 text-center text-xs"))],

  // Words
  ["waiting words end in a real ellipsis", settingsFiles.every((file) => !/\.\.\.["<`]/.test(src(file)))],
  ["Settings words are in sentence case", settingsFiles.every((file) => sentenceCaseProblems(src(file)).length === 0)],

  // Logic
  ["only a Google-only account is told its email is fixed", /emailFixedByGoogle = hasGoogleMethod && !hasPasswordMethod/.test(src("components/settings/profile-edit-dialog.tsx"))],
  ["this device signs out, others are removed", /removeAction/.test(src("app/settings/vault/devices/page.tsx"))],
]

const failed = checks.filter(([, ok]) => !ok)
for (const [name, ok] of checks) console.log(`${ok ? "ok" : "FAIL"} ${name}`)
if (failed.length) {
  for (const file of settingsFiles) for (const problem of sentenceCaseProblems(src(file))) console.log(`  sentence case: ${file}: ${problem}`)
  process.exit(1)
}
