import Link from "next/link"
import { ChevronRight, CreditCard, Repeat } from "lucide-react"
import type { InsightsCardItem, InsightsContextItem, InsightsKeptMonth } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { monthLongLabel, tripDatesLabel } from "../_lib/insights-copy"
import { amountOf, InsightsSection, money } from "./insights-section"
import { Amount } from "@/components/privacy/amount"

/** Income minus spending for each finished month, and where it went at closeout. */
export function MoneyKeptSection({ months }: { months: InsightsKeptMonth[] }) {
  if (months.length === 0) return null
  const total = months.reduce((sum, month) => sum + amountOf(month.kept), 0)
  return (
    <InsightsSection title="Money kept" description="Income minus spending, and where it went.">
      <div className="mt-2 flex items-baseline justify-between border-b border-border/60 pb-2.5">
        <span className="text-[13px] text-muted-foreground">Over {months.length === 1 ? "1 finished month" : `${months.length} finished months`}</span>
        <span className={cn("text-[22px] font-bold tabular-nums", total < 0 && "text-destructive")}><Amount>{total < 0 ? `−${money(-total)}` : money(total)}</Amount></span>
      </div>
      <ul>
        {months.map((month) => {
          const kept = amountOf(month.kept)
          const assigned = month.destinations.reduce((sum, item) => sum + amountOf(item.amount), 0)
          const rest = Math.round((kept - assigned) * 100) / 100
          return (
            <li key={month.month} className="border-b border-border/60 py-2.5 last:border-b-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[15px] font-semibold">{monthLongLabel(month.month)}</span>
                <span className={cn("text-[15px] font-semibold tabular-nums", kept < 0 ? "text-destructive" : "text-success")}>
                  <Amount>{kept < 0 ? `−${money(-kept)}` : `+${money(kept)}`}</Amount>
                </span>
              </div>
              <p className="mt-0.5 text-xs tabular-nums text-muted-foreground"><Amount>{money(month.income)}</Amount> in · <Amount>{money(month.spend)}</Amount> out</p>
              {kept > 0 && (
                <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                  {month.destinations.map((item, index) => (
                    <li key={`${item.name}-${index}`} className="flex justify-between gap-3"><span className="truncate">→ {item.name}</span><span className="tabular-nums"><Amount>{money(item.amount)}</Amount></span></li>
                  ))}
                  {rest > 0 && (
                    <li className="flex justify-between gap-3"><span>{month.closed ? "→ Not assigned" : "→ Month not closed yet"}</span><span className="tabular-nums"><Amount>{money(rest)}</Amount></span></li>
                  )}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </InsightsSection>
  )
}

/** Spending tagged with a trip or event in this period. */
export function TripsSection({ items }: { items: InsightsContextItem[] }) {
  if (items.length === 0) return null
  const total = items.reduce((sum, item) => sum + amountOf(item.spend), 0)
  const largest = Math.max(...items.map((item) => amountOf(item.spend)))
  return (
    <InsightsSection title="Trips and events" aside={`${money(total)} total`}>
      <ul className="mt-1">
        {items.map((item) => (
          <li key={item.context_id} className="border-b border-border/60 py-3 last:border-b-0">
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-[15px] font-semibold">{item.name || "Unnamed"}</span>
              <span className="shrink-0 text-[15px] font-semibold tabular-nums"><Amount>{money(item.spend)}</Amount></span>
            </div>
            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
              {tripDatesLabel(item.first_date, item.last_date)} · {item.transactions_count} transaction{item.transactions_count === 1 ? "" : "s"}
            </p>
            <div className="mt-2 h-1.5 rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-savings" style={{ width: `${largest > 0 ? (amountOf(item.spend) / largest) * 100 : 0}%` }} />
            </div>
            {item.top_tags.length > 0 && (
              <p className="mt-1.5 truncate text-xs text-muted-foreground">
                <Amount>{item.top_tags.map((tag) => `${tag.tag_name} ${money(tag.spend)}`).join(" · ")}</Amount>
              </p>
            )}
          </li>
        ))}
      </ul>
    </InsightsSection>
  )
}

/** Spending by card in this period. */
export function CardsSection({ items }: { items: InsightsCardItem[] }) {
  if (items.length === 0) return null
  const largest = Math.max(...items.map((item) => amountOf(item.spend)))
  return (
    <InsightsSection title="By card">
      <ul className="mt-1">
        {items.map((item) => (
          <li key={item.card_id || "none"} className="border-b border-border/60 py-2.5 last:border-b-0">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <CreditCard className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="truncate">{item.name}</span>
              </span>
              <span className="shrink-0 tabular-nums">
                <span className="font-semibold"><Amount>{money(item.spend)}</Amount></span>
                <span className="text-muted-foreground"> · {Math.round(amountOf(item.percent_of_total_spend))}%</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-primary/75" style={{ width: `${largest > 0 ? (amountOf(item.spend) / largest) * 100 : 0}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </InsightsSection>
  )
}

/** One row into Commitments. */
export function CommitmentsRow({ monthly }: { monthly: string }) {
  const amount = amountOf(monthly)
  return (
    <Link
      href="/insights/commitments"
      className="flex min-h-11 items-center gap-3 rounded-xl bg-card px-5 py-3.5 text-card-foreground shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent" aria-hidden="true">
        <Repeat className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">Commitments</span>
        <span className="block text-xs text-muted-foreground">Bills and subscriptions</span>
      </span>
      {amount > 0 && <span className="text-[15px] font-semibold tabular-nums"><Amount>{money(monthly)}</Amount><span className="text-xs font-normal text-muted-foreground">/mo</span></span>}
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}
