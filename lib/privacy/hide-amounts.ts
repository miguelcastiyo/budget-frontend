// Hide amounts: the pure rules. It changes only what the screen shows, on this device; it is not
// protection (the Vault is). See docs/privacy.md, "Hide amounts".

/**
 * Every amount Budget shows starts with "$" and a digit: "$1,234.56", "$45", "$1.2k". A sign in front
 * ("−$140", "+$85") is left outside the match, so it stays visible and still shows which way a number moved.
 * A comma belongs to the amount only with three digits after it, and a period only with a digit, so the
 * punctuation of a sentence ("Oct $1,664, Nov $1,720.50.") stays outside.
 */
export const AMOUNT_PATTERN = /\$\d+(?:,\d{3})*(?:\.\d+)?k?/g

export const HIDDEN_AMOUNT = "••••"
/** What screen readers hear, and what a label says, in place of an amount. */
export const HIDDEN_AMOUNT_LABEL = "amount hidden"

export interface AmountPart {
  text: string
  amount: boolean
}

/** Splits text into plain parts and amounts, in order. */
export function splitAmounts(text: string): AmountPart[] {
  const parts: AmountPart[] = []
  let last = 0
  for (const match of text.matchAll(AMOUNT_PATTERN)) {
    const index = match.index ?? 0
    if (index > last) parts.push({ text: text.slice(last, index), amount: false })
    parts.push({ text: match[0], amount: true })
    last = index + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), amount: false })
  return parts
}

export function hasAmount(text: string): boolean {
  return new RegExp(AMOUNT_PATTERN.source).test(text)
}

/** A label (aria-label, title) with each amount replaced by words a screen reader can say. */
export function maskAmountsInLabel(text: string): string {
  return text.replace(AMOUNT_PATTERN, HIDDEN_AMOUNT_LABEL)
}

export interface HideAmountsSettings {
  /** Amounts are hidden now; the eye and the Settings switch change it. */
  hide: boolean
  /** Every time Budget opens, amounts start hidden. */
  startHidden: boolean
  /** Leaving Budget (the page goes to the background) hides amounts. */
  hideOnLeave: boolean
}

export const HIDE_AMOUNTS_STORAGE_KEY = "budget.hide-amounts"
export const DEFAULT_HIDE_AMOUNTS: HideAmountsSettings = { hide: false, startHidden: false, hideOnLeave: false }

/** Reads saved settings; anything missing or malformed falls back to the default. */
export function parseHideAmountsSettings(raw: string | null): HideAmountsSettings {
  if (!raw) return { ...DEFAULT_HIDE_AMOUNTS }
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof HideAmountsSettings, unknown>>
    return {
      hide: value.hide === true,
      startHidden: value.startHidden === true,
      hideOnLeave: value.hideOnLeave === true,
    }
  } catch {
    return { ...DEFAULT_HIDE_AMOUNTS }
  }
}

/** Opening Budget: hidden if it was left hidden, or if it always starts hidden. */
export function settingsOnOpen(settings: HideAmountsSettings): HideAmountsSettings {
  return settings.startHidden ? { ...settings, hide: true } : settings
}

/** Press and hold this long to peek at one amount. */
export const PEEK_HOLD_MS = 350
