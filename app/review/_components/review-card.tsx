"use client"

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react"
import { Check, ChevronRight, CreditCard, Plus, Sparkles } from "lucide-react"
import type { Category, Tag } from "@/lib/domain/financial/app-types"
import type { PendingTransaction } from "@/lib/domain/financial/pending-transactions"
import { FormChipRail } from "@/components/budget/form-chip-rail"
import { InlineCreateTagControl } from "@/components/budget/inline-create-controls"
import { getTagIcon } from "@/lib/tag-icons"
import { REVIEW_SWIPE_THRESHOLD, reviewSwipeAction, reviewSwipeAxis, reviewSwipeStartAllowed, reviewSwipeStartTargetAllowed } from "@/lib/review-swipe"
import { cn } from "@/lib/utils"
import { finalizeLabel, missingFields, needsLabel, suggestionLabel, type MissingField, type ReviewDraft } from "../_lib/review-draft"
import type { ReviewQueue } from "../_hooks/use-review-queue"
import { CATEGORIES, amountLabel, capturedDay, capturedLabel, dayLabel } from "./review-format"
import { ReviewDetailsTray } from "./review-details-tray"

interface Props {
  review: ReviewQueue
  item: PendingTransaction
  draft: ReviewDraft
  /** How many more items wait behind this one, for the stacked edge. */
  behind: number
}

const LEAVE_MS = 200

/**
 * One pending capture as a card. Everything Review needs is on its face; swipe right (or tap
 * Finalize) to file it, left (or Skip) to come back to it later. The less common fields live in
 * the Details tray.
 */
export function ReviewCard({ review, item, draft, behind }: Props) {
  const { activeTagIds, references, monthClosed, blocked, prepared, busy } = review
  const missing = missingFields(draft, activeTagIds)
  const label = finalizeLabel(missing, monthClosed)
  const ready = !missing.length && !monthClosed
  const locked = blocked || prepared
  const amountRef = useRef<HTMLInputElement>(null)
  const descriptionRef = useRef<HTMLInputElement>(null)
  const categoryRef = useRef<HTMLDivElement>(null)
  const tagRef = useRef<HTMLDivElement>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [creatingTag, setCreatingTag] = useState(false)
  const [tagName, setTagName] = useState("")
  const [tagIcon, setTagIcon] = useState("")
  const [shaking, setShaking] = useState(false)
  const [announcement, setAnnouncement] = useState("")
  const swipe = useCardSwipe({
    disabled: locked || detailsOpen,
    canFinalize: ready,
    onFinalize: () => review.finalize(),
    onSkip: () => review.skip(),
    onBlocked: () => { nudge(); setAnnouncement(label) },
  })

  function nudge() {
    setShaking(false)
    window.requestAnimationFrame(() => setShaking(true))
    focusMissing(missing[0])
  }

  function focusMissing(field: MissingField | undefined) {
    if (field === "amount") amountRef.current?.focus()
    else if (field === "description") descriptionRef.current?.focus()
    else if (field === "category") categoryRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    else if (field === "tag") tagRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    else if (field === "share") setDetailsOpen(true)
  }

  const tagItems = useMemo(() => {
    const quick = references.quickPickTags.filter((tag) => activeTagIds.has(tag.id))
    const rest = references.tags.filter((tag) => !quick.some((q) => q.id === tag.id)).sort((a, b) => a.name.localeCompare(b.name))
    return [...quick, ...rest].map((tag: Tag) => {
      const Icon = getTagIcon(tag.name, tag.icon_key)
      return { value: tag.id, label: tag.name, icon: draft.tagId === tag.id ? <Check className="size-3.5" strokeWidth={2.6} /> : <Icon className="size-3.5" /> }
    })
  }, [references, activeTagIds, draft.tagId])

  async function submitTag() {
    const name = tagName.trim()
    if (!name) return
    const tag = await review.createTag(name, tagIcon || null)
    if (tag) { setCreatingTag(false); setTagName(""); setTagIcon("") }
  }

  const card = references.cards.find((c) => c.id === draft.cardId)
  const context = references.contexts.find((c) => c.id === draft.contextId)
  const detailParts = [card?.name ?? "No card", context?.name ?? "no context"]
  if (draft.date !== capturedDay(item.capturedAt)) detailParts.unshift(dayLabel(draft.date))
  if (draft.isSplit) detailParts.push("split")
  if (draft.notes.trim()) detailParts.push("note")
  const fund = review.funds.find((item) => item.id === review.fundFor(draft))
  if (fund) detailParts.unshift(fund.name)
  const amountMissing = missing.includes("amount")
  const title = `${draft.description.trim() || "No description"}${amountLabel(draft.amount) ? `, ${amountLabel(draft.amount)}` : ", amount missing"}`

  return (
    <div className="space-y-3">
      <div className="relative mt-1 mb-4 motion-safe:animate-[review-enter_180ms_ease-out]">
        {behind > 1 && <div aria-hidden="true" className="absolute inset-x-3.5 top-0 -bottom-4 rounded-[22px] bg-card/55 shadow-sm" />}
        {behind > 0 && <div aria-hidden="true" className="absolute inset-x-[7px] top-0 -bottom-2 rounded-[22px] bg-card/80 shadow-sm" />}
        <article
          data-testid="review-card"
          aria-label={`Pending transaction: ${title}`}
          {...swipe.handlers}
          style={swipe.style}
          onAnimationEnd={() => setShaking(false)}
          className={cn(
            "review-swipe-card relative select-none rounded-[22px] bg-card p-5 shadow-[0_10px_30px_rgb(31_35_39/0.10),0_1px_3px_rgb(31_35_39/0.08)]",
            shaking && "motion-safe:animate-[review-shake_320ms_ease-in-out]",
          )}
        >
          <SwipeStamp action={swipe.candidate} strength={swipe.strength} ready={ready} />
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Captured {capturedLabel(item.capturedAt)}</span>
            {missing[0] && !monthClosed && <span className="rounded-full bg-warning/15 px-2.5 py-0.5 font-semibold text-[#7A5418] dark:text-warning">{needsLabel(missing[0])}</span>}
          </div>

          <fieldset disabled={locked} className="min-w-0">
            <label className={cn("mt-2.5 flex items-center gap-1 rounded-2xl text-[40px] font-bold leading-[52px] tracking-tight tabular-nums", amountMissing && "mt-3 border-2 border-warning bg-warning/5 px-3.5")}>
              <span className={cn(amountMissing ? "text-3xl text-muted-foreground" : "")}>$</span>
              <input
                ref={amountRef}
                aria-label="Amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={draft.amount}
                onChange={(event) => review.updateDraft(item, { amount: event.target.value })}
                className={cn("w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground/50", amountMissing && "text-3xl")}
              />
            </label>
            <input
              ref={descriptionRef}
              aria-label="Description"
              autoComplete="off"
              placeholder="Add a description"
              value={draft.description}
              onChange={(event) => review.updateDraft(item, { description: event.target.value })}
              className="mt-0.5 w-full min-w-0 rounded-md bg-transparent text-lg font-medium outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring/40"
            />
            {draft.suggestedFrom !== null && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary/10 py-1 pl-2 pr-2.5 text-xs font-semibold text-[#4F5E46] dark:text-primary">
                <Sparkles className="size-3.5" aria-hidden="true" />{suggestionLabel(draft.suggestedFrom)}
              </p>
            )}
            <div className="mt-4 h-px bg-border/60" />

            <p className="mt-3.5 text-xs font-semibold text-muted-foreground" id={`category-${item.id}`}>Category</p>
            <div ref={categoryRef} role="radiogroup" aria-labelledby={`category-${item.id}`} className="mt-2 grid grid-cols-3 gap-2">
              {CATEGORIES.map((category) => {
                const selected = draft.category === category.value
                return (
                  <button
                    key={category.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => review.updateDraft(item, { category: category.value as Category })}
                    className={cn("flex h-11 items-center justify-center gap-2 rounded-xl border text-sm transition-colors", selected ? cn("border-2 font-semibold", category.selected) : "border-border bg-card font-medium hover:bg-accent")}
                  >
                    <span className={cn("size-2 rounded-full", category.dot)} aria-hidden="true" />{category.label}
                  </button>
                )
              })}
            </div>

            <p className="mt-3.5 text-xs font-semibold text-muted-foreground">Tag</p>
            <div ref={tagRef} className="mt-2" data-review-no-swipe>
              {creatingTag ? (
                <InlineCreateTagControl compact name={tagName} iconKey={tagIcon} onNameChange={setTagName} onIconKeyChange={setTagIcon} onCancel={() => setCreatingTag(false)} onSubmit={() => void submitTag()} isSubmitting={busy} />
              ) : (
                <div className="flex min-w-0 items-center gap-2">
                  <FormChipRail
                    ariaLabel="Tag"
                    items={tagItems}
                    value={draft.tagId}
                    onValueChange={(value) => review.updateDraft(item, { tagId: value })}
                    className="min-w-0 flex-1"
                    fadeClassName="from-card via-card/80 to-transparent"
                    chipClassName="h-10 border-transparent"
                    emptyState={<p className="flex-1 text-sm text-muted-foreground">No tags yet.</p>}
                  />
                  <button type="button" onClick={() => setCreatingTag(true)} className="flex h-10 shrink-0 items-center gap-1 rounded-full border border-dashed border-border px-3 text-sm font-medium text-muted-foreground hover:bg-accent">
                    <Plus className="size-3.5" aria-hidden="true" />New<span className="sr-only"> tag</span>
                  </button>
                </div>
              )}
            </div>

            <button type="button" onClick={() => setDetailsOpen(true)} className="mt-3.5 flex h-11 w-full items-center gap-2.5 rounded-xl border border-border/70 bg-secondary px-3 text-left text-sm font-medium">
              <CreditCard className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{detailParts.join(" · ")}</span>
              <span className="flex items-center gap-0.5 text-[13px] text-muted-foreground">Details<ChevronRight className="size-4" aria-hidden="true" /></span>
            </button>
          </fieldset>

          {prepared && <p className="mt-3 text-sm text-muted-foreground">Finalization may have succeeded. Retry to confirm its result.</p>}
          {monthClosed && (
            <p className="mt-3 rounded-xl bg-warning/10 px-3 py-2.5 text-sm text-[#7A5418] dark:text-warning">
              This month is closed. <button type="button" className="font-semibold underline" disabled={busy} onClick={() => void review.reopenMonth()}>Reopen month</button> before finalizing.
            </p>
          )}
        </article>
      </div>

      <p className={cn("text-center text-xs", swipe.candidate === "finalize" && swipe.strength >= 1 ? (ready ? "font-semibold text-success" : "font-semibold text-warning") : "text-muted-foreground")} aria-hidden="true">
        {swipe.candidate === "finalize" && swipe.strength >= 1 ? (ready ? "Release to finalize" : label)
          : swipe.candidate === "skip" && swipe.strength >= 1 ? "Release to skip"
          : "Swipe right to finalize · left to skip"}
      </p>
      <div className={cn("grid grid-cols-[1fr_2fr] gap-2.5", swipe.moving && "opacity-50")}>
        <button type="button" disabled={locked} onClick={() => review.skip()} className="h-[52px] rounded-full border border-border bg-card text-[15px] font-semibold disabled:opacity-50">Skip</button>
        <button
          type="button"
          disabled={locked || monthClosed}
          onClick={() => { if (ready) void review.finalize(); else nudge() }}
          className={cn("flex h-[52px] items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground transition-opacity disabled:opacity-45", !ready && "opacity-45")}
        >
          <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />{prepared ? "Retry" : label}
        </button>
      </div>
      <span className="sr-only" aria-live="polite">{announcement}</span>
      <ReviewDetailsTray open={detailsOpen} onOpenChange={setDetailsOpen} review={review} item={item} draft={draft} />
    </div>
  )
}

function SwipeStamp({ action, strength, ready }: { action: "finalize" | "skip" | null; strength: number; ready: boolean }) {
  if (!action || strength <= 0.15) return null
  const finalize = action === "finalize"
  return (
    <span
      aria-hidden="true"
      style={{ opacity: Math.min(1, strength) }}
      className={cn(
        "pointer-events-none absolute top-5 z-10 rounded-[10px] border-[2.5px] bg-card/90 px-3 py-1 text-base font-bold uppercase tracking-[0.08em]",
        finalize ? "right-5 rotate-[10deg]" : "left-5 -rotate-[10deg]",
        finalize ? (ready ? "border-success text-success" : "border-warning text-warning") : "border-muted-foreground text-muted-foreground",
      )}
    >
      {finalize ? (ready ? "Finalize" : "Not yet") : "Skip"}
    </span>
  )
}

interface SwipeOptions {
  disabled: boolean
  canFinalize: boolean
  onFinalize: () => Promise<boolean>
  onSkip: () => void
  onBlocked: () => void
}

/**
 * Horizontal swipe with an axis lock: the first clear movement decides. Vertical movement is left
 * to the page (touch-action: pan-y), so the card never fights scrolling.
 */
function useCardSwipe({ disabled, canFinalize, onFinalize, onSkip, onBlocked }: SwipeOptions) {
  const start = useRef<{ id: number; x: number; y: number; axis: "x" | "y" | null } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

  function reset() { setOffset(0); setDragging(false); start.current = null }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (disabled || leaving || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return
    if (!reviewSwipeStartAllowed(event.clientX, window.innerWidth)) return
    if (!(event.target instanceof Element)) return
    const field = event.target.closest("input, select, textarea")
    const allowed = reviewSwipeStartTargetAllowed({
      pointerType: event.pointerType,
      onField: Boolean(field),
      fieldFocused: Boolean(field && field === document.activeElement),
      onControl: Boolean(event.target.closest("button, a, [role=radio], [role=switch]")),
      inSidewaysScroller: Boolean(event.target.closest("[data-review-no-swipe]")),
    })
    if (!allowed) return
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null }
  }
  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const s = start.current
    if (!s || s.id !== event.pointerId) return
    const x = event.clientX - s.x, y = event.clientY - s.y
    if (!s.axis) {
      s.axis = reviewSwipeAxis(x, y)
      if (s.axis === "y") { start.current = null; return }
      if (s.axis === "x") { event.currentTarget.setPointerCapture(event.pointerId); setDragging(true) }
    }
    if (s.axis === "x") setOffset(x)
  }
  function onPointerUp(event: PointerEvent<HTMLElement>, canceled = false) {
    const s = start.current
    if (!s || s.id !== event.pointerId) return
    start.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    setDragging(false)
    if (s.axis !== "x" || canceled) { setOffset(0); return }
    // The release after a drag must not also press the chip or field under the finger.
    const card = event.currentTarget
    const swallow = (click: MouseEvent) => { click.stopPropagation(); click.preventDefault() }
    card.addEventListener("click", swallow, { capture: true, once: true })
    window.setTimeout(() => card.removeEventListener("click", swallow, { capture: true }), 0)
    const action = reviewSwipeAction(event.clientX - s.x, event.clientY - s.y)
    if (action === "finalize" && !canFinalize) { setOffset(0); onBlocked(); return }
    if (!action) { setOffset(0); return }
    setLeaving(true)
    setOffset(action === "finalize" ? window.innerWidth : -window.innerWidth)
    timer.current = setTimeout(async () => {
      if (action === "skip") { onSkip(); return }
      const ok = await onFinalize()
      if (!ok) { setLeaving(false); setOffset(0) }
    }, reduced() ? 0 : LEAVE_MS)
  }

  const candidate = offset > 0 ? "finalize" : offset < 0 ? "skip" : null
  return {
    candidate: candidate as "finalize" | "skip" | null,
    strength: Math.abs(offset) / REVIEW_SWIPE_THRESHOLD,
    moving: dragging || leaving,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (event: PointerEvent<HTMLElement>) => onPointerUp(event),
      onPointerCancel: (event: PointerEvent<HTMLElement>) => onPointerUp(event, true),
      // Touch pointers start out captured by whatever the finger landed on. When the card takes the
      // capture, that element's "lost" event bubbles here; only the card's own loss ends the drag.
      onLostPointerCapture: (event: PointerEvent<HTMLElement>) => { if (event.target === event.currentTarget && start.current) reset() },
    },
    style: {
      touchAction: "pan-y",
      transform: offset ? `translate3d(${offset}px, 0, 0) rotate(${Math.max(-8, Math.min(8, offset / 14))}deg)` : undefined,
      transition: dragging ? "none" : `transform ${LEAVE_MS}ms ease-out`,
      willChange: dragging ? "transform" : undefined,
    } as const,
  }
}
