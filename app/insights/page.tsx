"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Header } from "@/components/layout/header"
import { BottomNav } from "@/components/layout/bottom-nav"
import { useTransactionCreated } from "@/components/budget/transaction-sheet-provider"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { InsightsMetricsResponse } from "@/lib/domain/financial/app-types"
import { getLocalDateKey } from "@/lib/date-filters"
import { FundsRow } from "../_components/funds-row"
import { InsightsPeriodPicker } from "./_components/insights-period-picker"
import { InsightEmptyState, InsightErrorState, InsightSkeleton } from "./_components/insights-states"
import { buildNotableSpendingItems, NotableSpendingGroupSheet, NotableSpendingSection, type NotableSpendingItem } from "./_components/notable-spending"
import { CardsSection, CommitmentsRow, MoneyKeptSection, TripsSection } from "./_components/history-sections"
import { MonthBarsSection } from "./_components/month-bars"
import { TagDetailSheet, type TagDetailTarget } from "./_components/tag-detail-sheet"
import { SpendingHeadline } from "./_components/spending-headline"
import { HabitsSection, WhatChangedSection, WhereMoneyWentSection } from "./_components/spending-sections"
import { amountOf } from "./_components/insights-section"
import { currentInsightsPeriod, insightsPeriodLabel, insightsPeriodRange, type InsightsPeriod } from "./_lib/insights-period"

export default function InsightsPage() {
  const authority = useFinancialAuthority()
  const today = useMemo(() => getLocalDateKey(), [])
  const [period, setPeriod] = useState<InsightsPeriod>(() => currentInsightsPeriod("month", today))
  const range = useMemo(() => insightsPeriodRange(period), [period])
  const periodLabel = insightsPeriodLabel(period)
  const [tagTarget, setTagTarget] = useState<TagDetailTarget | null>(null)
  const [selectedGroup, setSelectedGroup] = useState<Extract<NotableSpendingItem, { type: "group" }> | null>(null)
  const [data, setData] = useState<InsightsMetricsResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadInsights = useCallback(async (from: string, to: string) => {
    if (authority.isLoading) return
    setIsLoading(true)
    setError(null)
    try {
      setData(await authority.getInsightsMetrics(from, to))
    } catch (err) {
      setError(err instanceof ApiError ? err.error.message : "Unable to load insights")
    } finally {
      setIsLoading(false)
    }
  }, [authority])

  const reload = useCallback(() => void loadInsights(range.date_from, range.date_to), [loadInsights, range])
  useEffect(() => { reload() }, [reload])
  useTransactionCreated(reload)

  const notableItems = useMemo(() => buildNotableSpendingItems(data?.largest_transactions ?? []), [data?.largest_transactions])
  // The last response stays on screen while the next period loads.
  const shown = data
  const singleMonth = period.kind === "month"
  // Empty only with nothing in the period and no months to look back on.
  const isEmpty = !shown || (shown.total_transactions === 0 && amountOf(shown.savings) === 0 && shown.month_bars.every((bar) => amountOf(bar.needs) + amountOf(bar.wants) === 0))
  const usualLabel = shown?.status === "current" ? "Your usual by now" : "Your usual month"

  return (
    <div className="min-h-[100svh] w-full max-w-[100svw] overflow-x-hidden bg-background pb-mobile-nav">
      <Header />

      <main className="mx-auto box-border w-full max-w-lg space-y-3 overflow-x-hidden px-4 pt-standalone-safe-top sm:px-5 lg:max-w-6xl lg:px-8 lg:pb-8">
        <div className="mb-1">
          <InsightsPeriodPicker period={period} today={today} onChange={setPeriod} />
          {isLoading && data && (
            <div className="mt-2 flex items-center justify-center gap-2 text-xs text-muted-foreground" role="status" aria-live="polite">
              <Spinner className="size-3.5" />
              <span>Loading {periodLabel}...</span>
            </div>
          )}
        </div>

        {isLoading && !data ? (
          <InsightSkeleton />
        ) : error && !data ? (
          <InsightErrorState message={error} onRetry={reload} />
        ) : isEmpty || !shown ? (
          <>
            <InsightEmptyState />
            <CommitmentsRow monthly={shown?.commitments_monthly ?? "0.00"} />
            <FundsRow summary={null} from="insights" />
          </>
        ) : (
          <>
            {error && (
              <Card className="border-destructive/20 bg-destructive/5 p-4 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-destructive">{error}</p>
                  <Button size="sm" variant="outline" className="h-9 rounded-full" onClick={reload}>Retry</Button>
                </div>
              </Card>
            )}
            <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-6">
              <div className="min-w-0 space-y-3">
                <SpendingHeadline data={shown} singleMonth={singleMonth} periodLabel={periodLabel} />
                {singleMonth ? (
                  <>
                    <WhatChangedSection items={shown.changes} status={shown.status} throughDay={shown.usual?.through_day ?? null} onOpen={setTagTarget} />
                    <WhereMoneyWentSection tags={shown.tag_breakdown} usualLabel={usualLabel} onOpen={setTagTarget} />
                  </>
                ) : (
                  <>
                    <MonthBarsSection title="Spending by month" bars={shown.month_bars} />
                    <MoneyKeptSection months={shown.money_kept} />
                  </>
                )}
              </div>
              <div className="min-w-0 space-y-3">
                {singleMonth ? (
                  <MonthBarsSection title="Last 6 months" bars={shown.month_bars} onSeeMore={() => setPeriod({ kind: "6m", end: period.end })} />
                ) : (
                  <WhereMoneyWentSection tags={shown.tag_breakdown} usualLabel={usualLabel} onOpen={setTagTarget} />
                )}
                <HabitsSection flexible={shown.flexible} />
                <NotableSpendingSection items={notableItems} onGroupOpen={setSelectedGroup} />
                <TripsSection items={shown.contexts} />
                <CardsSection items={shown.cards} />
                <CommitmentsRow monthly={shown.commitments_monthly} />
                <FundsRow summary={null} from="insights" />
              </div>
            </div>
          </>
        )}
      </main>

      <TagDetailSheet target={tagTarget} from={range.date_from} to={range.date_to} onClose={() => setTagTarget(null)} />
      <NotableSpendingGroupSheet group={selectedGroup} open={selectedGroup !== null} onOpenChange={(open) => { if (!open) setSelectedGroup(null) }} />
      <BottomNav />
    </div>
  )
}
