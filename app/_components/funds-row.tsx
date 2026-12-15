import Link from "next/link"
import { ChevronRight, Wallet } from "lucide-react"
import { formatSavingsCurrency } from "@/lib/formatters"
import { Amount } from "@/components/privacy/amount"
import { useHideAmounts } from "@/components/privacy/hide-amounts-provider"
import type { FundsSummary } from "../_lib/overview-view"
import { withFrom, type NavTab } from "@/lib/navigation/origin"

/** One row into Funds. Without fund data (still loading or failed) it is a plain link. */
/** `from`: the tab this row sits on, so Funds belongs to it. */
export function FundsRow({ summary, from }: { summary: FundsSummary | null; from: NavTab }) {
  const { label } = useHideAmounts()
  const total = summary ? formatSavingsCurrency(summary.totalCents / 100) : null
  const detail = !summary ? "Savings goals" : summary.activeCount === 0 ? "Set up a savings goal" : `${summary.activeCount} active`
  return (
    <Link
      href={withFrom("/funds", from)}
      aria-label={summary && summary.activeCount > 0 ? label(`Funds, ${total} across ${summary.activeCount} active`) : "Open Funds"}
      className="flex min-h-11 items-center gap-3 rounded-xl bg-card px-5 py-3.5 text-card-foreground shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent" aria-hidden="true">
        <Wallet className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">Funds</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      {summary && summary.activeCount > 0 && <span className="text-[15px] font-semibold tabular-nums"><Amount>{total}</Amount></span>}
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}
