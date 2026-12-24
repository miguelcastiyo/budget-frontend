/**
 * The new-account setup flow at `/onboarding`: which screen to show, how far
 * along the progress bar is, and what this device's Quick Unlock is called.
 *
 * Screens: `intro` (private by design) → `kit` (save the recovery kit) →
 * `unlock` (choose Quick Unlock or a passphrase) → `passphrase` (create one) →
 * `income` (monthly take-home pay and a starting plan, which can be skipped).
 * The Vault is stored when the kit screen's Continue is pressed, so from
 * `unlock` on the account no longer needs setup; saved progress is what tells
 * the page to keep showing the flow.
 */

export type OnboardingStep = "intro" | "kit" | "unlock" | "passphrase" | "income"

/** What a reload needs to pick up again: never anything secret. */
export interface OnboardingProgress {
  step: "unlock" | "income"
}

export interface OnboardingState {
  /** The provider has finished loading the account's Vault status. */
  ready: boolean
  setupRequired: boolean
  unlocked: boolean
  progress: OnboardingProgress | null
}

/**
 * The screen to show now, or "done" when the flow has nothing left to do here
 * and the page should go to Overview. `current` is the screen already showing,
 * so moving between screens is the page's call while the state allows it.
 */
export function resolveOnboardingStep(state: OnboardingState, current: OnboardingStep | null): OnboardingStep | "done" | "loading" {
  if (!state.ready) return "loading"
  if (state.setupRequired) return current === "kit" ? "kit" : "intro"
  // The Vault is stored. Only an unlocked account with saved progress still has a choice to make;
  // a locked one goes to the lock screen, where the passphrase or the kit opens it.
  if (!state.unlocked || !state.progress) return "done"
  if (state.progress.step === "income") return "income"
  return current === "passphrase" ? "passphrase" : "unlock"
}

/** The steps the progress bar counts. The intro screen comes before it. */
const COUNTED: Record<OnboardingStep, number | null> = { intro: null, kit: 1, unlock: 2, passphrase: 2, income: 3 }
export const ONBOARDING_STEP_COUNT = 3

export function onboardingProgressStep(step: OnboardingStep): number | null {
  return COUNTED[step]
}

const PROGRESS_KEY = "budget.onboarding.v1"

export function onboardingProgressKey(accountId: string) {
  return `${PROGRESS_KEY}:${accountId}`
}

/** Saved progress from its stored text; anything unexpected counts as none. */
export function parseOnboardingProgress(raw: string | null): OnboardingProgress | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    const step = value && typeof value === "object" ? (value as { step?: unknown }).step : null
    return step === "unlock" || step === "income" ? { step } : null
  } catch {
    return null
  }
}

export function writeOnboardingProgress(storage: Pick<Storage, "setItem"> | null, accountId: string, progress: OnboardingProgress) {
  if (!storage || !accountId) return
  try { storage.setItem(onboardingProgressKey(accountId), JSON.stringify(progress)) } catch { /* Private mode or full: a reload then skips to Overview. */ }
}

export function clearOnboardingProgress(storage: Pick<Storage, "removeItem"> | null, accountId: string) {
  if (!storage || !accountId) return
  try { storage.removeItem(onboardingProgressKey(accountId)) } catch { /* Nothing to clear. */ }
}

export interface QuickUnlockName {
  /** As a title: "Face ID". */
  title: string
  /** Inside a sentence: "Turn on Face ID", "Use fingerprint or face unlock instead". */
  inline: string
}

/**
 * What Quick Unlock is called on this device. A guess from the browser's
 * description of itself: it names the usual unlock for that kind of device.
 */
export function quickUnlockName(device: { userAgent: string; maxTouchPoints?: number }): QuickUnlockName {
  const ua = device.userAgent
  // iPadOS Safari describes itself as a Mac; only the touch screen tells them apart.
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && (device.maxTouchPoints ?? 0) > 1)
  if (/iPhone|iPod/.test(ua)) return { title: "Face ID", inline: "Face ID" }
  // iPads come with either, and the browser doesn't say which.
  if (iPad) return { title: "Face ID or Touch ID", inline: "Face ID or Touch ID" }
  if (/Android/.test(ua)) return { title: "Fingerprint or face unlock", inline: "fingerprint or face unlock" }
  if (/Macintosh|Mac OS X/.test(ua)) return { title: "Touch ID", inline: "Touch ID" }
  if (/Windows/.test(ua)) return { title: "Windows Hello", inline: "Windows Hello" }
  return { title: "Quick Unlock", inline: "Quick Unlock" }
}

/** Set when setup finishes, so Overview says "You're all set" once on arrival. Session only. */
export const ONBOARDING_FINISHED_KEY = "budget.onboarding.finished"
