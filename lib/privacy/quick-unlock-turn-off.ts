/**
 * Turning Quick Unlock off revokes the only credential that can hand back a copyable Vault key after
 * a Quick Unlock or an unlock grace reopen, and turning it on again needs that copy. So when there is
 * no copy in memory, ask Quick Unlock one last time and keep the copy until the Vault locks, as a
 * passphrase unlock does. Turning off never depends on that step: a cancelled or failed prompt still
 * turns Quick Unlock off, and turning it on again then asks for the passphrase or recovery key.
 */
export async function turnOffQuickUnlock(steps: {
  /** True when the Vault is open, has no copyable key, and this device's Quick Unlock can still give one. */
  needsCopy: boolean
  getCopy: () => Promise<CryptoKey>
  keepCopy: (extractableKey: CryptoKey) => void
  disable: () => Promise<void>
}): Promise<void> {
  if (steps.needsCopy) {
    try { steps.keepCopy(await steps.getCopy()) } catch { /* Cancelled, failed or locked meanwhile: turn off anyway. */ }
  }
  await steps.disable()
}
