import Link from "next/link"
import { ChevronRight, Repeat } from "lucide-react"
import { Amount } from "@/components/privacy/amount"
import { useHideAmounts } from "@/components/privacy/hide-amounts-provider"
import type { RecurringExpense } from "@/lib/domain/financial/app-types"
import { overviewLine, recurringMonthView } from "@/app/recurring/_lib/recurring-view"
import { withFrom } from "@/lib/navigation/origin"

/** One row into Recurring: "$3,096 a month · 2 coming up this week". Without data it is a plain link. */
export function RecurringRow({ items }: { items: RecurringExpense[] | null }) {
  const { label } = useHideAmounts()
  const line = items ? overviewLine(recurringMonthView(items)) : null
  return (
    <Link
      href={withFrom("/recurring", "overview")}
      aria-label={line ? label(`Recurring, ${line}`) : "Open Recurring"}
      className="flex min-h-11 items-center gap-3 rounded-xl bg-card px-5 py-3.5 text-card-foreground shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent" aria-hidden="true">
        <Repeat className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">Recurring</span>
        <span className="block truncate text-xs text-muted-foreground"><Amount>{line ?? (items ? "Set up bills that repeat" : "Bills that repeat")}</Amount></span>
      </span>
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}
