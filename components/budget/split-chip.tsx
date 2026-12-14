import { shortDate } from "@/lib/domain/financial/activity"
import type { TransactionSplit } from "@/lib/domain/financial/app-types"
import { formatCurrency } from "@/lib/formatters"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

/** The chip's words for a split, as the list shows it: "Owed $456.20" or "Paid back Oct 9". */
export function splitChipText(split: TransactionSplit | null | undefined): { tone: "owed" | "done"; text: string } | null {
  if (!split) return null
  if (split.status === "owed") return { tone: "owed", text: `Owed ${formatCurrency(split.owed)}` }
  if (split.status === "settled" && split.paid_back_on) return { tone: "done", text: `Paid back ${shortDate(split.paid_back_on)}` }
  return null
}

/** Amber while money is owed to you, green once it came back. */
export function SplitChip({ split, className }: { split: TransactionSplit | null | undefined; className?: string }) {
  const chip = splitChipText(split)
  if (!chip) return null
  return (
    <span
      data-testid="split-chip"
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium",
        chip.tone === "owed" ? "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200" : "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200",
        className
      )}
    >
      <Amount>{chip.text}</Amount>
    </span>
  )
}

/** "of $912.40" under a split's share. */
export function SplitOfLine({ split, className }: { split: TransactionSplit | null | undefined; className?: string }) {
  if (!split || split.status === "legacy" || !split.total) return null
  return <span className={cn("block text-[11px] font-normal tabular-nums text-muted-foreground", className)}>of <Amount>{formatCurrency(split.total)}</Amount></span>
}
