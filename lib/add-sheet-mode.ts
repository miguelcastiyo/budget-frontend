/**
 * The Add sheet opens on the mode the person last picked: Full Entry or Quick Add. Only this
 * choice is stored on the device, never anything typed into the sheet.
 */
export type AddSheetMode = "full" | "quick"

const KEY = "budget.add-sheet-mode"

export function readAddSheetMode(): AddSheetMode {
  try { return window.localStorage.getItem(KEY) === "quick" ? "quick" : "full" } catch { return "full" }
}

export function rememberAddSheetMode(mode: AddSheetMode) {
  try { window.localStorage.setItem(KEY, mode) } catch { /* Private browsing: the choice lasts for this page only. */ }
}
