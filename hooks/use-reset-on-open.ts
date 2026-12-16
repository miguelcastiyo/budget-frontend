"use client"

import { useState } from "react"

/**
 * Runs `reset` while rendering, each time a tray opens and each time it is shown something else
 * (`subject`, compared with ===) while open. Closing changes nothing, so the tray keeps its
 * content while it slides away. Resetting during render means the first frame after opening
 * already shows the fresh form, never the last one. `reset` may only set this component's state.
 */
export function useResetOnOpen(open: boolean, subject: unknown, reset: () => void) {
  const [shown, setShown] = useState<{ open: boolean; subject: unknown }>({ open: false, subject: undefined })
  if (open && (!shown.open || shown.subject !== subject)) {
    setShown({ open: true, subject })
    reset()
  } else if (!open && shown.open) {
    setShown({ open: false, subject: shown.subject })
  }
}
