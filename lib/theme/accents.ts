/**
 * Color themes: each person picks one in Settings → Appearance and it is saved to their profile
 * (`appearance.accent`). A theme is a whole palette for light and dark mode: the page, card and
 * border colours, the primary colour (buttons, focus rings, the active tab, the Add button) and its
 * own Needs, Wants and Savings trio for the bars, dots and chips; Needs never looks like the primary. Success, warning and destructive
 * never change, so no primary is red, orange or amber and no category is red.
 * The colours themselves live in `app/globals.css` (Sage as the plain `:root` / `.dark` values, the
 * others as `:root[data-accent="…"]` blocks); the swatches here draw the picker's previews, and
 * `npm run test:accents` checks that both agree.
 *
 * Midnight keeps the id `ink`, which the backend already accepts (it was a charcoal theme before). The
 * backend still accepts the retired id `teal`; a profile holding it shows Sage.
 * `public/accent-boot.js` repeats the id list so the cached accent is applied before first paint.
 */

export const ACCENT_IDS = ["sage", "ocean", "plum", "ink"] as const

export type AccentPreference = (typeof ACCENT_IDS)[number]

export const DEFAULT_ACCENT: AccentPreference = "sage"

export const ACCENT_STORAGE_KEY = "budget.accent"

export interface ThemeColors {
  background: string
  card: string
  border: string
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
    id: "sage", label: "Sage", mood: "Default",
    light: { background: "#F6F2EA", card: "#FFFFFF", border: "#DED8CC", primary: "#687A5D", needs: "#4F3552", wants: "#B88A3D", savings: "#3A8A85" },
    dark: { background: "#0F1113", card: "#171A1D", border: "#2A3036", primary: "#7A8C6F", needs: "#8E6A8C", wants: "#B88A3D", savings: "#A8DCCA" },
  },
  {
    id: "ocean", label: "Ocean", mood: "Cool",
    light: { background: "#EBF1F6", card: "#FFFFFF", border: "#D2DDE7", primary: "#2C5F8C", needs: "#5A55B0", wants: "#C47A2E", savings: "#23866A" },
    dark: { background: "#0A131D", card: "#101C29", border: "#22354A", primary: "#77A8D8", needs: "#8F86D6", wants: "#D99A4E", savings: "#4DB894" },
  },
  {
    id: "plum", label: "Plum", mood: "Dusk",
    light: { background: "#F4EFF4", card: "#FFFFFF", border: "#E0D6E2", primary: "#6E4A8A", needs: "#3F7DA8", wants: "#C24E7E", savings: "#8A7420" },
    dark: { background: "#130F18", card: "#1B1521", border: "#342A3F", primary: "#B794D6", needs: "#6FA8D8", wants: "#E07AA3", savings: "#CFAD4A" },
  },
  {
    id: "ink", label: "Midnight", mood: "Sleek",
    light: { background: "#F2F2F7", card: "#FFFFFF", border: "#DCDCE0", primary: "#111113", needs: "#3470D6", wants: "#C97A1A", savings: "#2A8C5C" },
    dark: { background: "#000000", card: "#1C1C1E", border: "#38383A", primary: "#F5F5F7", needs: "#4C8DF6", wants: "#F0A03A", savings: "#3DBE7E" },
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
