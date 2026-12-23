/**
 * Color themes: each person picks one in Settings → Appearance and it is saved to their profile
 * (`appearance.accent`). A theme sets the primary colour (buttons, focus rings, the active tab, the
 * Add button) and a matching Needs, Wants and Savings trio for the bars, dots and chips. Success,
 * warning and destructive never change, so no primary is red, orange or amber and no category is red.
 * The colours themselves live in `app/globals.css` as `:root[data-accent="…"]` blocks; the swatches
 * here draw the picker, and `npm run test:accents` checks that both agree.
 *
 * `public/accent-boot.js` repeats the id list so the cached accent is applied before first paint.
 */

export const ACCENT_IDS = ["sage", "ocean", "teal", "plum", "ink"] as const

export type AccentPreference = (typeof ACCENT_IDS)[number]

export const DEFAULT_ACCENT: AccentPreference = "sage"

export const ACCENT_STORAGE_KEY = "budget.accent"

export interface ThemeColors {
  primary: string
  needs: string
  wants: string
  savings: string
}

export interface AccentOption {
  id: AccentPreference
  label: string
  mood: string
  light: ThemeColors
  dark: ThemeColors
}

export const ACCENTS: readonly AccentOption[] = [
  {
    id: "sage", label: "Sage", mood: "Calm",
    light: { primary: "#687A5D", needs: "#6F7F61", wants: "#B88A3D", savings: "#6F8191" },
    dark: { primary: "#7A8C6F", needs: "#6F7F61", wants: "#B88A3D", savings: "#6F8191" },
  },
  {
    id: "ocean", label: "Ocean", mood: "Focused",
    light: { primary: "#3F6E8C", needs: "#5A86A3", wants: "#BE8640", savings: "#4A7356" },
    dark: { primary: "#6F9AB8", needs: "#6F9AB8", wants: "#C99650", savings: "#8DB596" },
  },
  {
    id: "teal", label: "Teal", mood: "Fresh",
    light: { primary: "#3B7A72", needs: "#4A847B", wants: "#B4892F", savings: "#55699C" },
    dark: { primary: "#6FA89F", needs: "#6FA89F", wants: "#CBA654", savings: "#9AA8D6" },
  },
  {
    id: "plum", label: "Plum", mood: "Cozy",
    light: { primary: "#7A5A80", needs: "#9878A0", wants: "#B08835", savings: "#3E6A4A" },
    dark: { primary: "#A98AAE", needs: "#B496B8", wants: "#C59F4E", savings: "#7FB08C" },
  },
  {
    id: "ink", label: "Ink", mood: "Minimal",
    light: { primary: "#45505C", needs: "#6E7B88", wants: "#B8853F", savings: "#3D6597" },
    dark: { primary: "#A3AEBA", needs: "#A3AEBA", wants: "#C69552", savings: "#6E9AD8" },
  },
]

export function isAccent(value: unknown): value is AccentPreference {
  return typeof value === "string" && (ACCENT_IDS as readonly string[]).includes(value)
}

/** Shows the accent on `<html>` and remembers it on this device for the next first paint. */
export function applyAccent(accent: AccentPreference) {
  if (typeof document === "undefined") return
  const root = document.documentElement
  if (accent === DEFAULT_ACCENT) delete root.dataset.accent
  else root.dataset.accent = accent
  try {
    if (accent === DEFAULT_ACCENT) localStorage.removeItem(ACCENT_STORAGE_KEY)
    else localStorage.setItem(ACCENT_STORAGE_KEY, accent)
  } catch {
    // Storage can be unavailable (private mode); the accent still shows for this page.
  }
}

/** Back to the default accent and forgets the cached one, so a shared device signs in to Sage. */
export function clearAccent() {
  applyAccent(DEFAULT_ACCENT)
}
