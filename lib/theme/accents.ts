/**
 * Accent presets: each person picks one in Settings → Appearance and it is saved to their profile
 * (`appearance.accent`). An accent changes only the primary colour (buttons, focus rings, the active
 * tab, the Add button). Needs, Wants, Savings, charts, success, warning and destructive never change,
 * so no preset is red, orange or amber. The colours themselves live in `app/globals.css` as
 * `:root[data-accent="…"]` blocks; the swatches here only draw the picker.
 *
 * `public/accent-boot.js` repeats the id list so the cached accent is applied before first paint.
 */

export const ACCENT_IDS = ["sage", "ocean", "teal", "plum", "ink"] as const

export type AccentPreference = (typeof ACCENT_IDS)[number]

export const DEFAULT_ACCENT: AccentPreference = "sage"

export const ACCENT_STORAGE_KEY = "budget.accent"

export interface AccentOption {
  id: AccentPreference
  label: string
  mood: string
  swatch: { light: string; dark: string }
}

export const ACCENTS: readonly AccentOption[] = [
  { id: "sage", label: "Sage", mood: "Calm", swatch: { light: "#687A5D", dark: "#7A8C6F" } },
  { id: "ocean", label: "Ocean", mood: "Focused", swatch: { light: "#3F6E8C", dark: "#6F9AB8" } },
  { id: "teal", label: "Teal", mood: "Fresh", swatch: { light: "#3B7A72", dark: "#6FA89F" } },
  { id: "plum", label: "Plum", mood: "Cozy", swatch: { light: "#7A5A80", dark: "#A98AAE" } },
  { id: "ink", label: "Ink", mood: "Minimal", swatch: { light: "#45505C", dark: "#A3AEBA" } },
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
