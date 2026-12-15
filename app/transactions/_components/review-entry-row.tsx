"use client"

import Link from "next/link"
import { withFrom } from "@/lib/navigation/origin"
import { ChevronRight, Inbox } from "lucide-react"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { cn } from "@/lib/utils"

/**
 * Activity's way into Review: "3 to review" while captures wait, or a quiet Review link while
 * capturing is on and nothing waits. Hidden when Review has nothing to offer.
 */
export function ReviewEntryRow({ className }: { className?: string }) {
  const { pendingGlobalCount: count, pendingCaptureEnabled, authority } = useFinancialAuthority()
  if (!authority || (!count && !pendingCaptureEnabled)) return null
  return (
    <Link
      href={withFrom("/review", "activity")}
      aria-label={count ? `Review ${count} pending ${count === 1 ? "transaction" : "transactions"}` : "Open Review"}
      className={cn(
        "flex min-h-12 items-center gap-3 rounded-2xl border px-4 text-sm transition-colors",
        count ? "border-primary/25 bg-primary/10 hover:bg-primary/15" : "border-border/60 bg-card/60 hover:bg-accent",
        className,
      )}
    >
      <Inbox className={cn("size-4 shrink-0", count ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {count ? <><span className="font-semibold tabular-nums">{count} to review</span><span className="text-muted-foreground"> · captured, not yet filed</span></>
          : <><span className="font-medium">Review</span><span className="text-muted-foreground"> · nothing waiting</span></>}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}
