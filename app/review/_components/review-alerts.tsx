"use client"

import type { ReactNode } from "react"
import { AlertTriangle, Info } from "lucide-react"
import { cn } from "@/lib/utils"

/** A calm notice card for Review's states: recovery, unavailable, errors and confirmations. */
export function ReviewNotice({ tone = "warning", role = "alert", children }: { tone?: "warning" | "error" | "info"; role?: "alert" | "status"; children: ReactNode }) {
  const Icon = tone === "info" ? Info : AlertTriangle
  return (
    <div role={role} className={cn(
      "flex gap-2.5 rounded-2xl border px-4 py-3 text-sm",
      tone === "warning" && "border-warning/30 bg-warning/10 text-[#6B4A14] dark:text-warning",
      tone === "error" && "border-destructive/25 bg-destructive/10 text-destructive",
      tone === "info" && "border-border/70 bg-card text-foreground",
    )}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1">{children}</p>
    </div>
  )
}
