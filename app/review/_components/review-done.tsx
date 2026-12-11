"use client"

import Link from "next/link"
import { Check, ChevronRight, Inbox, Plus } from "lucide-react"
import type { PendingTransaction } from "@/lib/domain/financial/pending-transactions"
import { cn } from "@/lib/utils"
import { summarizeFiled } from "../_lib/review-draft"
import type { FiledEntry } from "../_hooks/use-review-queue"
import { CATEGORIES, money } from "./review-format"

interface Props {
  filed: FiledEntry[]
  skipped: PendingTransaction[]
  onReviewSkipped: () => void
  onCapture?: () => void
}

/** The end of a pass: what was filed this visit, anything skipped, and where to go next. */
export function ReviewDone({ filed, skipped, onReviewSkipped, onCapture }: Props) {
  const summary = summarizeFiled(filed)
  const empty = summary.count === 0 && skipped.length === 0
  return (
    <section aria-label="Review finished" className="space-y-4">
      <div className="mt-6 flex flex-col items-center text-center">
        <span className={cn("flex size-[76px] items-center justify-center rounded-full", empty ? "bg-accent text-muted-foreground" : "bg-primary/15 text-[#4F5E46] dark:text-primary")}>
          {empty ? <Inbox className="size-9" aria-hidden="true" /> : <Check className="size-[38px]" strokeWidth={2.4} aria-hidden="true" />}
        </span>
        <h2 className="mt-4 text-[26px] font-bold tracking-tight">{empty ? "Nothing to review yet." : skipped.length && !summary.count ? "You’ve reached the end of this pass." : "All caught up"}</h2>
        <p className="mt-1.5 max-w-xs text-[15px] text-muted-foreground tabular-nums">
          {empty ? "Capture an expense in a few taps and sort it out here later."
            : summary.count ? <>You filed {summary.count} {summary.count === 1 ? "transaction" : "transactions"} worth <span className="font-semibold text-foreground">{money(summary.totalCents)}</span>.</>
            : "Everything left was skipped for now."}
        </p>
      </div>

      {summary.byCategory.length > 0 && (
        <section aria-label="Filed this session" className="overflow-hidden rounded-2xl bg-card shadow-sm">
          {summary.byCategory.map((row) => {
            const meta = CATEGORIES.find((c) => c.value === row.category)!
            return (
              <div key={row.category} className="flex min-h-12 items-center gap-2.5 border-b border-border/60 px-4 last:border-b-0">
                <span className={cn("size-2.5 rounded-full", meta.dot)} aria-hidden="true" />
                <span className="text-[15px] font-medium">{meta.label}</span>
                <span className="text-xs text-muted-foreground">{row.count} {row.count === 1 ? "item" : "items"}</span>
                <span className="ml-auto text-[15px] font-semibold tabular-nums">{money(row.totalCents)}</span>
              </div>
            )
          })}
        </section>
      )}

      {skipped.length > 0 && (
        <button type="button" onClick={onReviewSkipped} aria-label={`Review skipped items: ${skipped.length} skipped · ${skipped.map((item) => item.description || "No description").join(", ")}`} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-border/70 bg-secondary px-4 text-left text-sm">
          <span className="min-w-0 truncate"><span className="font-semibold">{skipped.length} skipped</span><span className="text-muted-foreground"> · {skipped.map((item) => item.description || "No description").join(", ")}</span></span>
          <span className="flex shrink-0 items-center gap-0.5 font-semibold text-[#4F5E46] dark:text-primary">{skipped.length === 1 ? "Review it" : "Review them"}<ChevronRight className="size-4" aria-hidden="true" /></span>
        </button>
      )}

      <div className="grid gap-2.5 pt-2">
        {empty && onCapture ? (
          <button type="button" onClick={onCapture} className="flex h-[52px] items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground"><Plus className="size-4" aria-hidden="true" />Capture an expense</button>
        ) : (
          <Link href="/" className="flex h-[52px] items-center justify-center rounded-full bg-primary text-[15px] font-semibold text-primary-foreground">Back to Overview</Link>
        )}
        {summary.count > 0 && <Link href="/transactions" className="flex h-[52px] items-center justify-center rounded-full border border-border bg-card text-[15px] font-semibold">See them in Activity</Link>}
        {empty && onCapture && <Link href="/" className="flex h-[52px] items-center justify-center rounded-full border border-border bg-card text-[15px] font-semibold">Back to Overview</Link>}
      </div>
    </section>
  )
}
