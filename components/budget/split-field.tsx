"use client"

import { AmountInput } from "@/components/budget/amount-input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { formatCurrencyCents } from "@/lib/formatters"
import { halfShareCents, splitSummaryLine, type SplitSettle } from "@/lib/domain/financial/split"
import { cn } from "@/lib/utils"

/** How your share is picked: half of what you paid, another amount, or not yet (a Split from before shares). */
export type SplitShareMode = "half" | "other" | "unset"

interface SplitFieldProps {
  isSplit: boolean
  onSplitChange: (value: boolean) => void
  /** What you paid, in cents (0 while the amount is empty). */
  totalCents: number
  shareMode: SplitShareMode
  onShareModeChange: (value: SplitShareMode) => void
  otherShare: string
  onOtherShareChange: (value: string) => void
  /** Your share in cents as picked, or null when it can't be worked out yet. */
  shareCents: number | null
  settle: SplitSettle
  onSettleChange: (value: SplitSettle) => void
  shareError: string | null
  monthName: string
}

function Choice({ selected, onSelect, children, testId }: { selected: boolean; onSelect: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      data-testid={testId}
      onClick={onSelect}
      className={cn(
        "h-10 min-w-0 cursor-pointer rounded-full border px-3.5 text-sm font-medium transition-colors",
        selected ? "border-primary bg-primary/10 text-foreground" : "border-border/60 text-muted-foreground hover:text-foreground"
      )}
    >
      {children}
    </button>
  )
}

/** The Add sheet's Split: what you paid, your share, and whether the rest is owed to you or already settled. */
export function SplitField(props: SplitFieldProps) {
  const { isSplit, onSplitChange, totalCents, shareMode, onShareModeChange, otherShare, onOtherShareChange, shareCents, settle, onSettleChange, shareError, monthName } = props
  const half = totalCents > 0 ? halfShareCents(totalCents) : null
  const summary = shareMode !== "unset" && shareCents != null && !shareError && totalCents > 0 ? splitSummaryLine(shareCents, totalCents, settle, monthName) : null
  return (
    <div className="space-y-3 rounded-xl border border-border/60 p-3" data-testid="split-field">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <Label htmlFor="split-switch" className="text-sm font-medium">Split it</Label>
          <p className="text-xs text-muted-foreground">Count only your share. Track what you’re owed.</p>
        </div>
        <Switch id="split-switch" aria-label="Split it" checked={isSplit} onCheckedChange={onSplitChange} />
      </div>
      {isSplit && (
        <>
          {shareMode === "unset" && <p className="text-xs text-muted-foreground">This was marked Split before shares. Pick your share to keep track of what’s owed.</p>}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground" id="split-share-label">Your share</p>
            <div role="radiogroup" aria-labelledby="split-share-label" className="flex flex-wrap gap-2">
              <Choice selected={shareMode === "half"} onSelect={() => onShareModeChange("half")} testId="split-half">{half == null ? "Half" : `Half · ${formatCurrencyCents(half)}`}</Choice>
              <Choice selected={shareMode === "other"} onSelect={() => onShareModeChange("other")} testId="split-other">Other amount</Choice>
            </div>
            {shareMode === "other" && (
              <AmountInput id="split-share" name="split_share" label="Your share" value={otherShare} onValueChange={onOtherShareChange} ariaInvalid={Boolean(shareError)} ariaDescribedBy={shareError ? "split-share-error" : undefined} compact />
            )}
          </div>
          {shareMode !== "unset" && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground" id="split-settle-label">The rest</p>
              <div role="radiogroup" aria-labelledby="split-settle-label" className="flex flex-wrap gap-2">
                <Choice selected={settle === "owed"} onSelect={() => onSettleChange("owed")}>They’ll pay me back</Choice>
                <Choice selected={settle === "settled"} onSelect={() => onSettleChange("settled")}>Already settled</Choice>
              </div>
            </div>
          )}
          {shareError && <p id="split-share-error" role="alert" className="text-xs text-destructive">{shareError}</p>}
          {summary && <p className="text-xs text-muted-foreground" data-testid="split-summary">{summary}</p>}
        </>
      )}
    </div>
  )
}
