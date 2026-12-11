"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowLeft, FolderOpen, HandCoins, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { FundCloseoutSummaryResponse, FundListItem } from "@/lib/api/types"
import { formatCurrency, formatSavingsCurrency } from "@/lib/formatters"
import { activeFundStateSummary, fundFilterOptions, groupActiveFunds, hasPositiveAmount, parseAmount, type FundActionMode, type FundsFilter } from "../_lib/fund-view"
import { handleArchiveRestore } from "../_lib/fund-actions"
import { FundDialog } from "./fund-dialog"
import { FundListCard } from "./fund-list-card"
import { FundShell } from "./fund-shell"
import { SavingsPlanInlineSummary } from "./savings-plan"

export function FundsOverviewPage() {
  const financialAuthority = useFinancialAuthority()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [filter, setFilter] = useState<FundsFilter>("active")
  const [funds, setFunds] = useState<FundListItem[]>([])
  const [activeFundMetrics, setActiveFundMetrics] = useState<FundListItem[]>([])
  const [summary, setSummary] = useState<FundCloseoutSummaryResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [summaryError, setSummaryError] = useState<string | null>(null)
  const [dialogMode, setDialogMode] = useState<FundActionMode>("create")
  const [selectedFund, setSelectedFund] = useState<FundListItem | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)

  const loadData = useCallback(async () => {
    if (financialAuthority.isLoading) {
      return
    }
    setIsLoading(true)
    setError(null)
    setSummaryError(null)

    try {
      const metricsPromise =
        filter === "active"
          ? null
          : financialAuthority.getFunds({ status: "active" })

      const [fundsResult, activeMetricsResult, summaryResult] = await Promise.allSettled([
        financialAuthority.getFunds({ status: filter }),
        metricsPromise ?? Promise.resolve(null),
        financialAuthority.getFundCloseoutSummary(new Date().getFullYear()),
      ])

      if (fundsResult.status === "rejected") {
        throw fundsResult.reason
      }

      setFunds(fundsResult.value.items)

      if (filter === "active") {
        setActiveFundMetrics(fundsResult.value.items.filter((fund) => fund.status === "active"))
      } else if (activeMetricsResult.status === "fulfilled" && activeMetricsResult.value) {
        setActiveFundMetrics(activeMetricsResult.value.items.filter((fund) => fund.status === "active"))
      } else {
        setActiveFundMetrics([])
        setSummaryError("Some supporting fund totals are unavailable right now.")
      }

      if (summaryResult.status === "fulfilled") {
        setSummary(summaryResult.value)
      } else {
        setSummary(null)
        setSummaryError("Closeout summary is unavailable right now.")
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to load funds")
      }
    } finally {
      setIsLoading(false)
    }
  }, [filter, financialAuthority])

  useEffect(() => {
    void loadData()
  }, [loadData])

  useEffect(() => {
    if (searchParams.get("create") === "1") {
      setDialogMode("create")
      setSelectedFund(null)
      setIsDialogOpen(true)
    }
  }, [searchParams])

  const totalBalance = activeFundMetrics.reduce((sum, fund) => sum + parseAmount(fund.current_balance), 0)
  const activeSummaryLabel = activeFundStateSummary(activeFundMetrics)
  const closeoutTotal = summary?.total_closeout_contributed ?? 0
  const hasCloseoutContributions = hasPositiveAmount(closeoutTotal)
  const fundGroups = filter === "active" ? groupActiveFunds(funds) : [{ key: "archived", label: "Archived funds", funds }]

  return (
    <FundShell>
      <div className="space-y-5 lg:space-y-8">
        <Button variant="ghost" size="sm" className="-ml-3 rounded-full px-3" asChild>
          <Link href="/insights"><ArrowLeft className="size-4" />Insights</Link>
        </Button>

        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">Funds</p>
            <h1 className="mt-1.5 text-2xl font-semibold leading-tight tracking-tight text-foreground lg:mt-2 lg:text-3xl">
              {"Goals, buffers, and saved progress"}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground lg:mt-2">
              Track dedicated money without losing the monthly budget view.
            </p>
          </div>
          <Button className="hidden sm:inline-flex" onClick={() => {
            setDialogMode("create")
            setSelectedFund(null)
            setIsDialogOpen(true)
          }}>
            <Plus className="size-4" />
            New fund
          </Button>
        </div>

        <SavingsPlanInlineSummary />

        {error ? (
          <Card className="border-0">
            <CardContent className="flex items-center justify-between gap-4 pt-6">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" onClick={() => void loadData()}>Retry</Button>
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)] lg:gap-8">
          <div className="space-y-4 lg:space-y-5">
            <section className="space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">Your funds</p>
                  <Button className="h-11 rounded-full px-3 text-sm sm:hidden" onClick={() => {
                    setDialogMode("create")
                    setSelectedFund(null)
                    setIsDialogOpen(true)
                  }}>
                    <Plus className="size-4" />
                    New fund
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {fundFilterOptions.map((option) => (
                    <Button
                      key={option.value}
                      variant={filter === option.value ? "default" : "outline"}
                      className="rounded-full"
                      onClick={() => setFilter(option.value)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-lg font-semibold tracking-tight text-foreground">
                  {formatSavingsCurrency(totalBalance)} <span className="text-sm font-normal text-muted-foreground">saved</span>
                </p>
                <p className="text-sm text-muted-foreground">{activeSummaryLabel}</p>
              </div>

              {isLoading ? (
                <FundsOverviewLoadingState />
              ) : funds.length === 0 ? (
                <FundsEmptyState
                  filter={filter}
                  onCreate={() => {
                    setDialogMode("create")
                    setSelectedFund(null)
                    setIsDialogOpen(true)
                  }}
                />
              ) : (
                <div className="space-y-6 lg:space-y-7">
                  {fundGroups.map((group) => (
                    <FundCollectionSection key={group.key} label={group.label}>
                      {group.funds.map((fund) => (
                        <FundListCard
                          key={fund.id}
                          fund={fund}
                          onEdit={() => {
                            setDialogMode("edit")
                            setSelectedFund(fund)
                            setIsDialogOpen(true)
                          }}
                          onArchiveRestore={() =>
                            void handleArchiveRestore(
                              fund,
                              fund.status === "active" ? "archive" : "restore",
                              loadData,
                              setError,
                              financialAuthority
                            )
                          }
                        />
                      ))}
                    </FundCollectionSection>
                  ))}
                </div>
              )}
            </section>

            {hasCloseoutContributions ? <section className="space-y-3 border-t border-border/70 pt-5 lg:hidden">
              <div className="flex items-center gap-2">
                <HandCoins className="size-4 text-muted-foreground" />
                <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">From month closeouts</p>
              </div>
              <p className="text-lg font-semibold tracking-tight text-foreground">
                {formatCurrency(closeoutTotal)} this year
              </p>
              <p className="text-sm text-muted-foreground">
                {hasCloseoutContributions
                  ? "Moved into funds from closed months."
                  : "No contributions from month closeouts yet."}
              </p>
            </section> : null}
          </div>

          <aside className="hidden lg:block">
            <FundsSidebar closeoutTotal={closeoutTotal} summaryError={summaryError} />
          </aside>
        </div>

        <FundDialog
          open={isDialogOpen}
          mode={dialogMode}
          fund={selectedFund}
          onOpenChange={setIsDialogOpen}
          onSaved={() => {
            setIsDialogOpen(false)
            void loadData()
            router.replace("/insights/funds")
          }}
        />
      </div>
    </FundShell>
  )
}

function FundsOverviewLoadingState() {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)]">
      <Card className="border-0">
        <CardContent className="space-y-5 pt-6">
          <div className="h-6 w-40 rounded-full bg-muted/70" />
          <div className="space-y-2">
            <div className="h-10 w-32 rounded-full bg-muted/70" />
            <div className="h-5 w-28 rounded-full bg-muted/60" />
          </div>
          <div className="h-2 w-full rounded-full bg-muted/70" />
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="h-5 w-32 rounded-full bg-muted/60" />
            <div className="h-5 w-28 rounded-full bg-muted/60" />
          </div>
          <div className="h-5 w-36 rounded-full bg-muted/60" />
        </CardContent>
      </Card>
      <Card className="hidden border-0 lg:block">
        <CardContent className="space-y-4 pt-6">
          <div className="h-4 w-24 rounded-full bg-muted/60" />
          <div className="h-10 w-28 rounded-full bg-muted/70" />
          <div className="h-px w-full bg-border/70" />
          <div className="h-4 w-32 rounded-full bg-muted/60" />
          <div className="h-4 w-36 rounded-full bg-muted/60" />
        </CardContent>
      </Card>
    </div>
  )
}

function FundsEmptyState({
  filter,
  onCreate,
}: {
  filter: FundsFilter
  onCreate: () => void
}) {
  if (filter === "archived") {
    return (
      <Card className="border-0">
        <CardContent className="space-y-3 pt-6">
          <div className="flex items-center gap-3">
            <FolderOpen className="size-5 text-muted-foreground" />
            <p className="font-medium text-foreground">No archived funds</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="border-0">
      <CardContent className="space-y-3 pt-6">
        <div className="flex items-center gap-3">
          <FolderOpen className="size-5 text-muted-foreground" />
          <p className="font-medium text-foreground">No active funds yet</p>
        </div>
        <p className="text-sm text-muted-foreground">
          Create a fund to start setting money aside for a goal, buffer, or future expense.
        </p>
        <Button className="w-full sm:w-auto" onClick={onCreate}>
          <Plus className="size-4" />
          New fund
        </Button>
      </CardContent>
    </Card>
  )
}

function FundCollectionSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">{label}</p>
      <div className="space-y-3 lg:space-y-3.5">{children}</div>
    </section>
  )
}

function FundsSidebar({
  closeoutTotal,
  summaryError,
}: {
  closeoutTotal: string | number
  summaryError: string | null
}) {
  const hasCloseoutContributions = hasPositiveAmount(closeoutTotal)

  if (!hasCloseoutContributions) {
    return null
  }

  return (
    <div className="space-y-6 pt-1">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <HandCoins className="size-4 text-muted-foreground" />
          <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">From month closeouts</p>
        </div>
        <p className="text-xl font-semibold tracking-tight text-foreground">{formatSavingsCurrency(closeoutTotal)} this year</p>
        <p className="text-sm text-muted-foreground">
          {hasCloseoutContributions
            ? "Moved into funds from closed months."
            : "No contributions from month closeouts yet."}
        </p>
        {summaryError ? <p className="text-sm text-muted-foreground">{summaryError}</p> : null}
      </div>
    </div>
  )
}
