"use client"

import type { ReactNode } from "react"
import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"

/**
 * What shows in place of a page, or the whole app, that crashed while rendering. It takes nothing from the
 * app's providers, which may be what crashed, and never shows the error itself, whose text can hold amounts
 * or names.
 *
 * Reload is a full page load rather than Next's `retry`: retry renders again from the same memory, so bad
 * state, or a page file missing after a deploy, would crash the same way.
 */
export function CrashScreen({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="flex min-h-[100svh] items-center justify-center bg-background px-6 text-foreground" data-testid="crash-screen">
      <div className="w-full max-w-sm space-y-5 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-6" aria-hidden="true" />
        </div>
        <div role="alert" className="space-y-2">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">Everything you’d already saved is safe. Reload to carry on.</p>
        </div>
        <div className="space-y-2">
          <Button type="button" className="min-h-11 w-full rounded-full" onClick={() => window.location.reload()}>Reload</Button>
          {children}
        </div>
      </div>
    </main>
  )
}

/** Where to go when the page itself keeps crashing: Overview, or Settings when Overview is what crashed. */
export function crashWayOut(pathname: string): { href: string; label: string } {
  return pathname === "/" ? { href: "/settings", label: "Go to Settings" } : { href: "/", label: "Go to Overview" }
}
