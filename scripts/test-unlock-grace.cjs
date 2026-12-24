// Static contract for Vault unlock grace (see docs/privacy.md, "Unlock grace").
const fs = require("node:fs")
const path = require("node:path")

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8")
const grace = read("lib/privacy/unlock-grace.ts")
const provider = read("components/privacy/financial-authority-provider.tsx")
const auth = read("components/auth/auth-provider.tsx")
const vaultApi = read("lib/api/vault.ts")
const quickUnlock = read("lib/privacy/quick-unlock.ts")

const storedWrite = grace.match(/writeStoredUnlockGrace\(\{[^}]*\}\)/)?.[0] ?? ""

const checks = [
  ["stores only account, vault, grace id and the wrapped Vault key", /account_id:.*vault_id:.*grace_id:.*wrapped_vault_key:/.test(storedWrite) && !storedWrite.includes("grace_key")],
  ["never uses web storage for grace material", !/localStorage|sessionStorage/.test(grace)],
  ["imports the grace key as non-extractable AES-KW", grace.includes('importKey("raw", bytes, "AES-KW", false, ["wrapKey", "unwrapKey"])')],
  ["unwraps the Vault key as non-extractable", grace.includes('"AES-KW", vaultKeyAlgorithm, false, ["encrypt", "decrypt"])')],
  ["rejects a grace key that is not 32 bytes", grace.includes("GRACE_KEY_BYTES = 32") && grace.includes("UNLOCK_GRACE_KEY_INVALID")],
  ["redeem failure removes the stored grace", /catch \{\s*await clearStoredUnlockGrace\(stored\.grace_id\)\s*return null/.test(grace)],
  ["redeem checks account and vault before asking the server", grace.indexOf("UNLOCK_GRACE_ACCOUNT_MISMATCH") < grace.indexOf("api.redeemUnlockGrace") && grace.indexOf("UNLOCK_GRACE_VAULT_MISMATCH") < grace.indexOf("api.redeemUnlockGrace")],
  ["grace starts after passphrase, recovery, Quick Unlock, a newly created Vault and a saved passphrase", (provider.match(/\bstartUnlockGrace\(/g) ?? []).length === 5],
  ["a saved passphrase starts a new grace after dropping the old one", /The server ends the grace when the passphrase wrapper changes\.\n\s*endLocalGrace\(\)[\s\S]{0,160}startUnlockGrace\(wrappingKey, metadata\.vault_id\)/.test(provider)],
  ["Quick Unlock keeps only the runtime key in the Vault manager", provider.includes("vaultManager.installRuntimeKey(runtimeKey)") && !provider.includes("installRuntimeKey(extractableKey)")],
  ["Quick Unlock unwraps the extractable copy only on request", quickUnlock.includes("unwrapVaultKeyWithQuickUnlock(result.wrapped_vault_key, prfOutput, true)") && quickUnlock.includes("extractable = false")],
  ["reload reopens from grace before the lock screen", provider.includes("if (!vaultManager.getRuntimeKey()) await reopenFromUnlockGrace()")],
  ["activity is skipped while hidden", /const sendActivity = \(\) => \{\s*if \(document\.visibilityState !== "visible"\) return/.test(provider)],
  ["activity runs on an interval and on becoming visible", provider.includes("setInterval(sendActivity, UNLOCK_GRACE_ACTIVITY_INTERVAL_MS)") && provider.includes('addEventListener("visibilitychange", onVisibilityChange)')],
  ["refused activity drops the device half", provider.includes("error.status === 404) endLocalGrace(graceId)")],
  ["explicit lock ends the server grace", /const lock = useCallback\([\s\S]*?endLocalGrace\(\)[\s\S]*?deleteUnlockGrace\(\)/.test(provider)],
  ["passphrase and recovery replacement drop the device half", (provider.match(/The server ends the grace when the (passphrase|recovery) wrapper changes\.\n\s*endLocalGrace\(\)/g) ?? []).length === 2],
  ["sign-out and session loss drop the device half", (auth.match(/clearStoredUnlockGrace\(\)/g) ?? []).length >= 2],
  ["grace calls never raise the global error dialog", (vaultApi.match(/unlock-grace[^\n]*\.\.\.quiet/g) ?? []).length === 4],
]

const failed = checks.filter(([, passed]) => !passed)
if (failed.length) throw new Error(`Unlock grace contract failed: ${failed.map(([label]) => label).join("; ")}`)
console.log(`Unlock grace contract passed: ${checks.length}/${checks.length} checks`)
