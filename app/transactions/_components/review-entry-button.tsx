"use client"

import Link from "next/link"
import { withFrom } from "@/lib/navigation/origin"
import { Inbox } from "lucide-react"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { cn } from "@/lib/utils"

/**
 * Activity's way into Review, beside the title: an inbox with a dot while captures wait, or a plain inbox
 * while capturing is on and nothing waits. Hidden when Review has nothing to offer.
 */
export function ReviewEntryButton({ className }: { className?: string }) {
  const { pendingGlobalCount: count, pendingCaptureEnabled, authority } = useFinancialAuthority()
  if (!authority || (!count && !pendingCaptureEnabled)) return null
  const label = count ? `Review ${count} pending ${count === 1 ? "transaction" : "transactions"}` : "Open Review"
  return (
    <Link
      href={withFrom("/review", "activity")}
      aria-label={label}
      title={label}
      className={cn("relative flex size-11 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50", className)}
      data-testid="activity-review"
    >
      <Inbox className="size-5" aria-hidden="true" />
      {count > 0 && <span aria-hidden="true" className="absolute right-2.5 top-2.5 size-2 rounded-full bg-primary ring-2 ring-background" />}
    </Link>
  )
}
