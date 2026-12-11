"use client"

import { useRef, useState, type PointerEvent } from "react"
import { Trash2 } from "lucide-react"
import type { PendingTransaction } from "@/lib/domain/financial/pending-transactions"
import { reviewSwipeAxis } from "@/lib/review-swipe"
import { cn } from "@/lib/utils"
import { missingFields, needsLabel } from "../_lib/review-draft"
import type { ReviewQueue } from "../_hooks/use-review-queue"
import { amountLabel, categoryLabel, dayLabel } from "./review-format"

const REVEAL = 92

interface Props {
  review: ReviewQueue
  onOpen: (id: string) => void
  onReviewInOrder: () => void
}

/** Every pending capture at once: what each still needs, tap to open, swipe left to delete. */
export function ReviewList({ review, onOpen, onReviewInOrder }: Props) {
  const { queue, skipped } = review
  const waiting = queue.filter((item) => !skipped.has(item.id))
  const skippedItems = queue.filter((item) => skipped.has(item.id))
  const [revealed, setRevealed] = useState<string | null>(null)
  const row = (item: PendingTransaction, isSkipped: boolean) => (
    <ReviewListRow key={item.id} review={review} item={item} skipped={isSkipped} revealed={revealed === item.id} onReveal={(open) => setRevealed(open ? item.id : null)} onOpen={() => onOpen(item.id)} />
  )
  return (
    <div className="space-y-4">
      <section aria-label="Pending transactions" className="overflow-hidden rounded-2xl bg-card shadow-sm">
        {waiting.length > 0 && <><SectionLabel>Waiting · {waiting.length}</SectionLabel>{waiting.map((item) => row(item, false))}</>}
        {skippedItems.length > 0 && <><SectionLabel>Skipped · {skippedItems.length}</SectionLabel>{skippedItems.map((item) => row(item, true))}</>}
      </section>
      <button type="button" onClick={onReviewInOrder} className="h-[52px] w-full rounded-full bg-primary text-[15px] font-semibold text-primary-foreground">Review in order</button>
    </div>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="bg-secondary px-4 pb-1.5 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{children}</p>
}

interface RowProps {
  review: ReviewQueue
  item: PendingTransaction
  skipped: boolean
  revealed: boolean
  onReveal: (open: boolean) => void
  onOpen: () => void
}

function ReviewListRow({ review, item, skipped, revealed, onReveal, onOpen }: RowProps) {
  const draft = review.draftFor(item)
  const missing = missingFields(draft, review.activeTagIds)
  const tag = review.references.tags.find((t) => t.id === draft.tagId)
  const start = useRef<{ id: number; x: number; y: number; axis: "x" | "y" | null; base: number } | null>(null)
  const moved = useRef(false)
  const [drag, setDrag] = useState<number | null>(null)
  const offset = drag ?? (revealed ? -REVEAL : 0)
  const canDelete = !review.blocked && !review.prepared

  const sub = skipped ? `Skipped · ${dayLabel(draft.date)}`
    : missing.length ? [dayLabel(draft.date), categoryLabel(draft.category)].filter(Boolean).join(" · ")
    : ["Ready", categoryLabel(draft.category), tag?.name].filter(Boolean).join(" · ")

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (!canDelete || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null, base: revealed ? -REVEAL : 0 }
    moved.current = false
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const s = start.current
    if (!s || s.id !== event.pointerId) return
    const x = event.clientX - s.x, y = event.clientY - s.y
    if (!s.axis) {
      s.axis = reviewSwipeAxis(x, y)
      if (s.axis === "y") { start.current = null; return }
      if (s.axis === "x") { event.currentTarget.setPointerCapture(event.pointerId); moved.current = true }
    }
    if (s.axis === "x") setDrag(Math.max(-REVEAL - 24, Math.min(0, s.base + x)))
  }
  function up(event: PointerEvent<HTMLButtonElement>) {
    const s = start.current
    start.current = null
    if (!s || s.axis !== "x") return
    const final = Math.max(-REVEAL - 24, Math.min(0, s.base + event.clientX - s.x))
    setDrag(null)
    onReveal(final < -REVEAL / 2)
  }

  return (
    <div className="relative overflow-hidden border-b border-border/60 last:border-b-0">
      <button
        type="button"
        tabIndex={revealed ? 0 : -1}
        aria-hidden={!revealed}
        disabled={!canDelete || review.busy}
        onClick={() => { onReveal(false); void review.remove(item) }}
        className="absolute inset-y-0 right-0 flex w-[92px] flex-col items-center justify-center gap-0.5 bg-destructive text-xs font-semibold text-destructive-foreground"
      >
        <Trash2 className="size-[18px]" aria-hidden="true" />Delete
      </button>
      <button
        type="button"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { start.current = null; setDrag(null) }}
        onClick={() => { if (moved.current) { moved.current = false; return } if (revealed) onReveal(false); else onOpen() }}
        style={{ transform: offset ? `translateX(${offset}px)` : undefined, transition: drag === null ? "transform 180ms ease-out" : "none", touchAction: "pan-y" }}
        aria-label={`${draft.description.trim() || "No description"}, ${amountLabel(draft.amount) || "no amount"}, ${skipped ? "skipped" : missing.length ? needsLabel(missing[0]).toLowerCase() : "ready"}`}
        className="relative flex min-h-[60px] w-full items-center gap-3 bg-card px-4 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{draft.description.trim() || "No description"}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            {!skipped && missing.length > 0
              ? <span className="shrink-0 rounded-full bg-warning/15 px-2 py-px text-[11px] font-semibold text-[#7A5418] dark:text-warning">{needsLabel(missing[0])}</span>
              : <span className={cn("size-[7px] shrink-0 rounded-full", skipped ? "bg-muted-foreground/50" : "bg-success")} aria-hidden="true" />}
            <span className="truncate">{sub}</span>
          </span>
        </span>
        <span className="shrink-0 text-[15px] font-semibold tabular-nums">{amountLabel(draft.amount) || "—"}</span>
      </button>
    </div>
  )
}
