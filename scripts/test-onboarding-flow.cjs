// Setup flow: which screen shows when, what a reload picks up, what Quick Unlock is called on each
// kind of device, and that the recovery kit is a valid one-page PDF with the key on it.
const assert = require("node:assert/strict")
require("./ts-loader.cjs")
const flow = require("../lib/onboarding/flow.ts")
const { buildRecoveryKitPdf, recoveryKeyRows, RECOVERY_KIT_TEXT } = require("../lib/privacy/recovery-kit.ts")

const { resolveOnboardingStep: resolve } = flow
const state = (patch) => ({ ready: true, setupRequired: true, unlocked: false, progress: null, ...patch })
const saved = { step: "unlock" }

// Before the Vault is stored.
assert.equal(resolve(state({ ready: false }), null), "loading")
assert.equal(resolve(state(), null), "intro", "a new account starts on the intro")
assert.equal(resolve(state(), "kit"), "kit", "Get started opens the kit")
assert.equal(resolve(state(), "unlock"), "intro", "no unlock choice before the Vault exists")
assert.equal(resolve(state({ progress: saved }), "passphrase"), "intro", "stale progress can't skip the kit")

// After it: only an unlocked account with saved progress stays in the flow.
assert.equal(resolve(state({ setupRequired: false, unlocked: true, progress: saved }), "kit"), "unlock", "Continue on the kit moves on to the unlock choice")
assert.equal(resolve(state({ setupRequired: false, unlocked: true, progress: saved }), null), "unlock", "a reload within unlock grace picks up at the unlock choice")
assert.equal(resolve(state({ setupRequired: false, unlocked: true, progress: saved }), "passphrase"), "passphrase")
assert.equal(resolve(state({ setupRequired: false, unlocked: false, progress: saved }), null), "done", "locked: the lock screen takes over")
assert.equal(resolve(state({ setupRequired: false, unlocked: true, progress: null }), null), "done", "an existing account has nothing to set up")

// Progress bar.
assert.equal(flow.onboardingProgressStep("intro"), null)
assert.equal(flow.onboardingProgressStep("kit"), 1)
assert.equal(flow.onboardingProgressStep("unlock"), 2)
assert.equal(flow.onboardingProgressStep("passphrase"), 2)
assert.equal(flow.ONBOARDING_STEP_COUNT, 2)

// Saved progress: per account, and nothing else gets read back.
const store = new Map()
const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) }
flow.writeOnboardingProgress(storage, "account-1", saved)
assert.deepEqual(flow.parseOnboardingProgress(storage.getItem(flow.onboardingProgressKey("account-1"))), saved)
assert.equal(storage.getItem(flow.onboardingProgressKey("account-2")), null, "another account on this device starts fresh")
assert.deepEqual(JSON.parse(store.get(flow.onboardingProgressKey("account-1"))), { step: "unlock" }, "only the step is stored")
flow.clearOnboardingProgress(storage, "account-1")
assert.equal(store.size, 0)
for (const raw of [null, "", "not json", "{}", '{"step":"kit"}', "[]", "null"]) assert.equal(flow.parseOnboardingProgress(raw), null, `ignores ${raw}`)
flow.writeOnboardingProgress(storage, "", saved)
assert.equal(store.size, 0, "nothing is saved without an account")
flow.writeOnboardingProgress({ setItem: () => { throw new Error("QuotaExceededError") } }, "account-1", saved)

// Device names.
const name = (userAgent, maxTouchPoints = 0) => flow.quickUnlockName({ userAgent, maxTouchPoints }).title
assert.equal(name("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1"), "Face ID")
assert.equal(name("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.2 Safari/605.1.15", 5), "Face ID", "iPad Safari, which says it is a Mac")
assert.equal(name("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.2 Safari/605.1.15"), "Touch ID")
assert.equal(name("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"), "Windows Hello")
assert.equal(name("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"), "Fingerprint or face unlock")
assert.equal(flow.quickUnlockName({ userAgent: "Mozilla/5.0 (Linux; Android 15)" }).inline, "fingerprint or face unlock")
assert.equal(name("Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0"), "Quick Unlock")

// Recovery kit PDF.
const recoveryKey = Array.from({ length: 13 }, (_, index) => `K${index.toString(32).toUpperCase()}Q${(index * 7 % 32).toString(32).toUpperCase()}`.padEnd(4, "Z").slice(0, 4)).join("-")
assert.deepEqual(recoveryKeyRows(recoveryKey).map((row) => row.length), [4, 4, 4, 1], "13 groups make rows of 4, 4, 4 and 1")
const pdfBytes = buildRecoveryKitPdf({ recoveryKey, email: "ana (home)@example.com", date: "Dec 23, 2026" })
const pdf = Buffer.from(pdfBytes).toString("latin1")
assert.ok(pdf.startsWith("%PDF-1.4\n") && pdf.endsWith("%%EOF\n"))
assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(pdf), "plain ASCII throughout")
for (const row of recoveryKeyRows(recoveryKey)) assert.ok(pdf.includes(`(${row.join("  ")}) Tj`), `the key row ${row.join(" ")} is on the page`)
assert.ok(pdf.includes("(ana \\(home\\)@example.com - Dec 23, 2026) Tj"), "parentheses in text are escaped")
assert.ok(pdf.includes(`(${RECOVERY_KIT_TEXT.title}) Tj`))
assert.equal((pdf.match(/\/Type \/Page\b/g) ?? []).length, 1, "one page")
// The cross-reference table points at each object, and startxref at the table.
const startxref = Number(pdf.match(/startxref\n(\d+)\n%%EOF\n$/)[1])
assert.ok(pdf.startsWith("xref\n", startxref))
const [, count] = pdf.slice(startxref).match(/^xref\n0 (\d+)\n/)
const entries = pdf.slice(startxref).split("\n").slice(2, 2 + Number(count))
entries.slice(1).forEach((entry, index) => {
  const offset = Number(entry.slice(0, 10))
  assert.ok(pdf.startsWith(`${index + 1} 0 obj\n`, offset), `object ${index + 1} is where the table says`)
})
const stream = pdf.match(/<< \/Length (\d+) >>\nstream\n/)
const streamStart = stream.index + stream[0].length
assert.ok(pdf.startsWith("\nendstream", streamStart + Number(stream[1])), "the content stream's length is exact")
const accented = Buffer.from(buildRecoveryKitPdf({ recoveryKey, email: "zoë@example.com", date: "Dec 23, 2026" })).toString("latin1")
assert.ok(accented.includes("(zo?@example.com - Dec 23, 2026) Tj"), "characters outside ASCII don't break the file")

console.log("Onboarding flow checks passed")
