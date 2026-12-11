import Link from "next/link"
import { ChevronRight, Wallet } from "lucide-react"
import { formatSavingsCurrency } from "@/lib/formatters"
import type { FundsSummary } from "../_lib/overview-view"

/** One row into Funds. Without fund data (still loading or failed) it is a plain link. */
export function FundsRow({ summary }: { summary: FundsSummary | null }) {
  const total = summary ? formatSavingsCurrency(summary.totalCents / 100) : null
  const detail = !summary ? "Savings goals" : summary.activeCount === 0 ? "Set up a savings goal" : `${summary.activeCount} active`
  return (
    <Link
      href="/insights/funds"
      aria-label={summary && summary.activeCount > 0 ? `Funds, ${total} across ${summary.activeCount} active` : "Open Funds"}
      className="flex min-h-11 items-center gap-3 rounded-xl bg-card px-5 py-3.5 text-card-foreground shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent" aria-hidden="true">
        <Wallet className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">Funds</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      {summary && summary.activeCount > 0 && <span className="text-[15px] font-semibold tabular-nums">{total}</span>}
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}
