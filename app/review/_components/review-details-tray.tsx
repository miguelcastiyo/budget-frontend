"use client"

import { Trash2 } from "lucide-react"
import type { PendingTransaction } from "@/lib/domain/financial/pending-transactions"
import { FormChipRail } from "@/components/budget/form-chip-rail"
import { TransactionFundField } from "@/components/budget/transaction-fund-field"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { SplitField } from "@/components/budget/split-field"
import { Textarea } from "@/components/ui/textarea"
import { getLocalDateKey } from "@/lib/date-filters"
import { draftShare, type ReviewDraft } from "../_lib/review-draft"
import { formatMonthValue } from "@/lib/date-filters"
import type { ReviewQueue } from "../_hooks/use-review-queue"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  review: ReviewQueue
  item: PendingTransaction
  draft: ReviewDraft
}

const NONE = "__none__"

/** The less common fields of a pending capture: the fund (Savings only), date, card, context, split and notes. */
export function ReviewDetailsTray({ open, onOpenChange, review, item, draft }: Props) {
  const { references, busy, blocked, prepared } = review
  const share = draftShare(draft)
  const locked = blocked || prepared
  const cards = [...references.cards].sort((a, b) => Number(b.is_favorite) - Number(a.is_favorite) || a.name.localeCompare(b.name))
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Details"
      mobileSize="compact"
      preventInitialFocus
      bodyClassName="px-5 pb-6 pt-1 sm:px-6"
      footer={<Button type="button" className="h-11 w-full rounded-full" onClick={() => onOpenChange(false)}>Done</Button>}
    >
      <fieldset disabled={locked} className="min-w-0 space-y-4">
        {draft.category === "savings" && (
          <TransactionFundField funds={review.funds} fundId={review.fundFor(draft)} onChange={(fundId) => review.updateDraft(item, { fundId })} amount={draft.amount} showEffect />
        )}
        <label className="flex min-h-12 items-center justify-between gap-3 border-b border-border/60 text-[15px] font-medium">
          Date
          <input type="date" aria-label="Date" max={getLocalDateKey()} value={draft.date} onChange={(event) => { if (event.target.value) review.updateDraft(item, { date: event.target.value }) }} className="h-10 rounded-lg bg-transparent text-right text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40" />
        </label>
        <div>
          <p className="mb-2 text-xs font-semibold text-muted-foreground">Card</p>
          <FormChipRail ariaLabel="Card" value={draft.cardId || NONE} onValueChange={(value) => review.updateDraft(item, { cardId: value === NONE ? "" : value })} fadeClassName="from-background via-background/80 to-transparent" chipClassName="h-10"
            items={[...cards.map((card) => ({ value: card.id, label: card.name })), { value: NONE, label: "None" }]} />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-muted-foreground">Context</p>
          <FormChipRail ariaLabel="Context" value={draft.contextId || NONE} onValueChange={(value) => review.updateDraft(item, { contextId: value === NONE ? "" : value })} fadeClassName="from-background via-background/80 to-transparent" chipClassName="h-10"
            items={[...references.contexts.map((context) => ({ value: context.id, label: context.name })), { value: NONE, label: "None" }]} />
        </div>
        <SplitField
          idPrefix="review-split"
          isSplit={draft.isSplit}
          onSplitChange={(isSplit) => review.updateDraft(item, { isSplit })}
          totalCents={share?.totalCents ?? 0}
          shareMode={draft.splitShareMode}
          onShareModeChange={(mode) => review.updateDraft(item, { splitShareMode: mode === "other" ? "other" : "half" })}
          otherShare={draft.splitOtherShare}
          onOtherShareChange={(splitOtherShare) => review.updateDraft(item, { splitOtherShare })}
          shareCents={share?.shareCents ?? null}
          settle={draft.splitSettle}
          onSettleChange={(rest) => review.updateDraft(item, { splitSettle: rest === "settled" ? "settled" : "owed" })}
          shareError={share?.error ?? null}
          monthName={formatMonthValue(draft.date.slice(0, 7), { month: "long" }) ?? ""}
        />
        <label className="block text-xs font-semibold text-muted-foreground">
          Notes
          <Textarea value={draft.notes} placeholder="Add a note" onChange={(event) => review.updateDraft(item, { notes: event.target.value })} className="mt-2 min-h-20 rounded-xl bg-secondary text-[15px] text-foreground" />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => { onOpenChange(false); void review.remove(item) }}
          className="flex h-11 items-center gap-2 text-sm font-semibold text-destructive disabled:opacity-50"
        >
          <Trash2 className="size-4" aria-hidden="true" />Delete capture
        </button>
      </fieldset>
    </ResponsiveDialog>
  )
}
