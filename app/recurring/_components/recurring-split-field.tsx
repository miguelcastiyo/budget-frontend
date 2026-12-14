"use client"

import { SplitField } from "@/components/budget/split-field"
import type { SplitDraft } from "@/lib/domain/financial/split"

/** The Split field on a recurring bill such as rent: your share, and whether the rest is tracked, counted paid back or settled. */
export function RecurringSplitField({ draft, totalCents, shareCents, error, onChange }: { draft: SplitDraft; totalCents: number; shareCents: number | null; error: string | null; onChange: (draft: SplitDraft) => void }) {
  return (
    <SplitField
      recurring
      idPrefix="recurring-split"
      isSplit={draft.on}
      onSplitChange={(on) => onChange({ ...draft, on, shareMode: on && draft.shareMode === "unset" ? "half" : draft.shareMode })}
      totalCents={totalCents}
      shareMode={draft.shareMode}
      onShareModeChange={(shareMode) => onChange({ ...draft, shareMode })}
      otherShare={draft.otherShare}
      onOtherShareChange={(otherShare) => onChange({ ...draft, otherShare })}
      shareCents={shareCents}
      settle={draft.rest}
      onSettleChange={(rest) => onChange({ ...draft, rest })}
      shareError={error}
      monthName=""
    />
  )
}
