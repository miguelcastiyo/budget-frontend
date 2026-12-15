"use client"

import type { ReactNode } from "react"
import { SubpageHeader } from "@/components/layout/subpage-header"
import { tabBack, type NavTab } from "@/lib/navigation/origin"
import { cn } from "@/lib/utils"

export type ReviewView = "stack" | "list"

/** "‹ Overview" (or wherever Review was opened from), the Review title, then progress and the view switch. */
export function ReviewHeader({ origin, children }: { origin: NavTab; children?: ReactNode }) {
  return (
    <header className="space-y-3">
      <SubpageHeader back={tabBack(origin)} title="Review" />
      {children}
    </header>
  )
}

interface ProgressProps {
  position: number
  total: number
  filed: number
  skipped: number
}

export function ReviewProgress({ position, total, filed, skipped }: ProgressProps) {
  const done = Math.max(0, Math.min(total, filed + skipped))
  return (
    <div className="min-w-0 flex-1">
      <div className="flex justify-between gap-2 text-[13px] tabular-nums">
        <span className="font-semibold">{position} of {total}</span>
        <span className="text-muted-foreground" aria-label="Review progress">{filed} filed · {skipped} skipped</span>
      </div>
      <div className="mt-1.5 h-1.5 rounded-full bg-border/60" role="progressbar" aria-label="Reviewed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  )
}

export function ReviewViewSwitch({ view, onChange, count }: { view: ReviewView; onChange: (view: ReviewView) => void; count: number }) {
  const tab = (value: ReviewView, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === value}
      onClick={() => onChange(value)}
      className={cn("rounded-full text-[13px] tabular-nums transition-colors", view === value ? "bg-card font-semibold text-foreground shadow-xs" : "font-medium text-muted-foreground")}
    >
      {label}
    </button>
  )
  return (
    <div role="tablist" aria-label="Review view" className="grid h-9 w-[156px] shrink-0 grid-cols-2 rounded-full bg-accent p-[3px]">
      {tab("stack", "Stack")}
      {tab("list", `List · ${count}`)}
    </div>
  )
}
