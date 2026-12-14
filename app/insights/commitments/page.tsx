"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ChevronLeft } from "lucide-react"
import { Header } from "@/components/layout/header"
import { BottomNav } from "@/components/layout/bottom-nav"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { CommitmentsResponse, DetectedSubscriptionItem } from "@/lib/domain/financial/app-types"
import { InsightSkeleton } from "../_components/insights-states"
import { amountOf, InsightsSection, money } from "../_components/insights-section"
import { ordinalDay } from "../_lib/insights-copy"
import { recurringPrefillHref } from "@/lib/recurring-prefill"
import { Amount } from "@/components/privacy/amount"

/** What is committed every month: recurring bills, plus repeated charges that look like subscriptions. */
export default function CommitmentsPage() {
  const authority = useFinancialAuthority()
  const [data, setData] = useState<CommitmentsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (authority.isLoading) return
    let cancelled = false
    authority.getCommitments()
      .then((response: CommitmentsResponse) => { if (!cancelled) { setData(response); setError(null) } })
      .catch((err: unknown) => { if (!cancelled) setError(err instanceof ApiError ? err.error.message : "Unable to load commitments") })
    return () => { cancelled = true }
  }, [authority, attempt])

  const active = data?.subscriptions.filter((item) => item.active) ?? []
  const ended = data?.subscriptions.filter((item) => !item.active) ?? []

  return (
    <div className="min-h-[100svh] w-full max-w-[100svw] overflow-x-hidden bg-background pb-mobile-nav">
      <Header />
      <main className="mx-auto box-border w-full max-w-lg space-y-3 overflow-x-hidden px-4 pt-standalone-safe-top sm:px-5">
        <div className="-ml-3 flex items-center gap-1">
          <Link href="/insights" aria-label="Back to Insights" className="flex size-11 items-center justify-center rounded-full hover:bg-accent/50">
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </Link>
          <h1 className="text-lg font-semibold">Commitments</h1>
        </div>

        {error && !data ? (
          <Card className="border-destructive/20 bg-destructive/5 p-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-destructive">{error}</p>
              <Button size="sm" variant="outline" className="h-9 rounded-full" onClick={() => setAttempt((value) => value + 1)}>Retry</Button>
            </div>
          </Card>
        ) : !data ? (
          <InsightSkeleton />
        ) : (
          <>
            <Card role="region" aria-label="Committed every month" className="gap-0 border-0 p-5 shadow-sm">
              <p className="text-[13px] font-medium text-muted-foreground">Committed every month</p>
              <p className="mt-1.5 text-4xl font-bold tracking-tight tabular-nums"><Amount>{money(data.monthly_total)}</Amount></p>
              <p className="mt-1 text-[15px]">
                <span className="font-semibold tabular-nums"><Amount>{money(data.yearly_total)}</Amount></span> a year
                {data.percent_of_income != null && <> · <span className="font-semibold tabular-nums">{Math.round(amountOf(data.percent_of_income))}%</span> of your income</>}
              </p>
              {data.income != null && amountOf(data.income) > 0 && (
                <>
                  <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <span className="bg-needs" style={{ width: `${Math.min(100, (amountOf(data.bills_total) / amountOf(data.income)) * 100)}%` }} />
                    <span className="bg-wants" style={{ width: `${Math.min(100, (amountOf(data.subscriptions_total) / amountOf(data.income)) * 100)}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between gap-3 text-xs tabular-nums text-muted-foreground">
                    <span>Bills <Amount>{money(data.bills_total)}</Amount> + subscriptions <Amount>{money(data.subscriptions_total)}</Amount></span>
                    <span>of <Amount>{money(data.income)}</Amount></span>
                  </div>
                </>
              )}
            </Card>

            <InsightsSection
              title="Recurring bills"
              aside={data.bills.length === 0 ? undefined : <Link href="/recurring" className="font-medium text-foreground hover:underline">{`${data.bills.length} bill${data.bills.length === 1 ? "" : "s"}`} · Manage</Link>}
            >
              {data.bills.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  No recurring bills yet. <Link href="/recurring?start=1" className="font-medium text-primary underline-offset-2 hover:underline">Add one</Link>
                </p>
              ) : (
                <ul className="mt-1">
                  {data.bills.map((bill) => (
                    <li key={bill.id} className="flex min-h-[52px] items-center justify-between gap-3 border-b border-border/60 py-1.5 last:border-b-0">
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-medium">{bill.expense}</span>
                        <span className="block text-xs text-muted-foreground">{bill.due_label}</span>
                      </span>
                      <span className="shrink-0 text-[15px] font-semibold tabular-nums"><Amount>{money(bill.amount)}</Amount></span>
                    </li>
                  ))}
                </ul>
              )}
            </InsightsSection>

            {data.subscriptions.length > 0 && (
              <InsightsSection title="Looks like a subscription" aside={active.length > 0 ? `${money(data.subscriptions_total)}/mo` : undefined} description="Charged once a month at the same price, but not set up as a recurring bill.">
                <ul className="mt-1">
                  {[...active, ...ended].map((item) => <SubscriptionRow key={item.key} item={item} />)}
                </ul>
              </InsightsSection>
            )}

            <p className="px-1 text-xs leading-relaxed text-muted-foreground">
              A charge looks like a subscription after 3 months in a row with the same name and price. Setting one up as a recurring bill counts it in your budget before it is charged.
            </p>
          </>
        )}
      </main>
      <BottomNav />
    </div>
  )
}

function SubscriptionRow({ item }: { item: DetectedSubscriptionItem }) {
  const detail = item.active
    ? `${item.months} months in a row · on the ${ordinalDay(item.billing_day)}`
    : `Last charged ${item.months_since_last} months ago`
  return (
    <li className="flex min-h-[56px] items-center justify-between gap-3 border-b border-border/60 py-1.5 last:border-b-0">
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-medium">{item.expense}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className={item.active ? "text-[15px] font-semibold tabular-nums" : "text-[15px] tabular-nums text-muted-foreground"}><Amount>{money(item.amount)}</Amount></span>
        {item.active && (
          <Button asChild size="sm" variant="outline" className="h-11 rounded-full px-4">
            <Link href={recurringPrefillHref(item)} aria-label={`Set up ${item.expense} as a recurring bill`}>Set up</Link>
          </Button>
        )}
      </span>
    </li>
  )
}
