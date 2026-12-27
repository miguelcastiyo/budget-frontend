"use client"

import { useLayoutEffect } from "react"
import { CrashScreen } from "@/components/common/crash-screen"
import { ACCENT_STORAGE_KEY, applyAccent, isAccent } from "@/lib/theme/accents"
import "./globals.css"

/** The dark class and accent this device remembers. This page replaces `<html>`, which drops both. */
function restoreTheme() {
  try {
    const theme = localStorage.getItem("theme") // next-themes' key
    const dark = theme === "dark" || (theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches)
    document.documentElement.classList.add(dark ? "dark" : "light")
    const accent = localStorage.getItem(ACCENT_STORAGE_KEY)
    if (isAccent(accent)) applyAccent(accent)
  } catch {
    // Without storage the screen shows in light Sage.
  }
}

/** The layout itself crashed: a provider, or the transaction sheet it holds. Nothing of the app is left. */
export default function GlobalError() {
  useLayoutEffect(restoreTheme, [])
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <title>Budget</title>
        <CrashScreen title="Budget stopped working" />
      </body>
    </html>
  )
}
