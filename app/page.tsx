"use client"

import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { Header } from "@/components/layout/header"
import { HideAmountsButton } from "@/components/privacy/amount"
import { BottomNav, FloatingAddButton } from "@/components/layout/bottom-nav"
import { MonthSelector } from "@/components/budget/month-selector"
import { MonthCloseoutTray, type MonthCloseoutTrayMode } from "@/components/budget/month-closeout-tray"
import { TransactionList } from "@/components/budget/transaction-list"
import { useOldSplits } from "@/components/budget/use-old-splits"
import { useTransactionCreated, useTransactionSheet } from "@/components/budget/transaction-sheet-provider"
import { useAuth } from "@/components/auth/auth-provider"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { apiClient } from "@/lib/api/client"
import { useSnackbar } from "@/components/common/snackbar"
import { ONBOARDING_FINISHED_KEY } from "@/lib/onboarding/flow"
import { getStartedItems, showGetStarted, type GetStartedKey } from "@/lib/onboarding/get-started"
import type { MonthCloseoutResponse, Transaction } from "@/lib/domain/financial/app-types"
import { useOverviewData } from "./_hooks/use-overview-data"
import { budgetRows, fundsSummary, summaryView, todoItems } from "./_lib/overview-view"
import { MonthSummaryCard } from "./_components/month-summary-card"
import { BudgetRows } from "./_components/budget-rows"
import { TodoCard } from "./_components/todo-card"
import { GetStartedCard } from "./_components/get-started-card"
import { FundsRow } from "./_components/funds-row"
import { RecurringRow } from "./_components/recurring-row"
import { OverviewSkeleton } from "./_components/overview-skeleton"
import { OverviewTransactionTray } from "./_components/overview-transaction-tray"
import { formatSavingsCurrency } from "@/lib/formatters"
import { withFrom } from "@/lib/navigation/origin"
import type { OwedSummary } from "@/lib/domain/financial/split"
import { monthName } from "@/lib/month-labels"

/**
 * Hides Get started on this device. First set by the progress card this page used to show, so
 * people who dismissed that one don't see this one; × sets it too, besides telling the server.
 */
const FIRST_MONTH_PROGRESS_DISMISSED_KEY = "budget-first-month-progress-dismissed"
const noSubscription = () => () => {}

export default function OverviewPage() {
  const router = useRouter()
  const { setupStatus, setSetupStatus } = useAuth()
  const snackbar = useSnackbar()
  const authority = useFinancialAuthority()
  const [currentMonth, setCurrentMonth] = useState(getCurrentMonthKey())
  const dismissedHere = useSyncExternalStore(noSubscription, () => window.localStorage.getItem(FIRST_MONTH_PROGRESS_DISMISSED_KEY) === "1", () => false)
  const [getStartedHidden, setGetStartedHidden] = useState(false)
  const [owed, setOwed] = useState<OwedSummary | null>(null)
  const [isCloseoutTrayOpen, setIsCloseoutTrayOpen] = useState(false)
  const [closeoutTrayMode, setCloseoutTrayMode] = useState<MonthCloseoutTrayMode>("close")
  const data = useOverviewData(currentMonth)
  const { overview, closeout, isLoading, error, reload } = data
  const { openCreate } = useTransactionSheet()
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null)

  useTransactionCreated(() => void reload())

  const vaultReady = authority.isUnlocked && !authority.isLoading
  const reviewEnabled = vaultReady && (authority.pendingCaptureEnabled || authority.pendingGlobalCount > 0)
  const monthWord = monthName(currentMonth)
  const monthQuery = (extra: Record<string, string> = {}) => new URLSearchParams({ ...extra, month: currentMonth }).toString()

  const summary = useMemo(() => overview ? summaryView(overview, closeout) : null, [overview, closeout])
  const rows = useMemo(() => overview ? budgetRows(overview, (cents) => formatSavingsCurrency(cents / 100)) : [], [overview])
  // Owed to you on split purchases: read from the Vault after each load of the month.
  useEffect(() => {
    if (!vaultReady) return
    let current = true
    authority.getOwedSplits().then((result) => { if (current) setOwed(result.summary) }).catch(() => { if (current) setOwed(null) })
    return () => { current = false }
  }, [authority, vaultReady, overview])
  // Old splits needing a share: a dismissible To do, read with each load of the month.
  const oldSplits = useOldSplits(vaultReady, overview)
  const todo = todoItems({
    pendingCount: authority.pendingGlobalCount,
    reviewEnabled,
    previousCloseout: data.previousCloseout,
    recurringFailed: data.recurringFailed,
    owed: vaultReady ? owed : null,
    oldSplits: oldSplits.waiting,
  })
  // Read from the unlocked Vault on each render; the provider re-renders this page when it changes.
  const vaultState = vaultReady ? authority.authority?.getState() ?? null : null
  const getStarted = vaultState ? getStartedItems(vaultState) : null
  const getStartedShown = getStarted !== null && setupStatus != null && showGetStarted({
    items: getStarted,
    budgets: vaultState!.budgets,
    dismissed: setupStatus.onboarding_dismissed || dismissedHere || getStartedHidden,
    currentMonth: getCurrentMonthKey(),
  })

  // Straight from finishing setup: say so, once.
  useEffect(() => {
    let finished = false
    try { finished = window.sessionStorage.getItem(ONBOARDING_FINISHED_KEY) === "1"; window.sessionStorage.removeItem(ONBOARDING_FINISHED_KEY) } catch { /* Nothing to say. */ }
    if (finished) snackbar.show({ text: "You’re all set. Your budget is private.", icon: "check" })
  }, [snackbar])
  const pendingMonth = reviewEnabled ? authority.getPendingMonthSummary(currentMonth) : null
  const marker = summary?.kind === "current" && summary.pace ? summary.elapsedPercent : null

  const openCloseoutTray = (mode: MonthCloseoutTrayMode) => {
    setCloseoutTrayMode(mode)
    setIsCloseoutTrayOpen(true)
  }
  const handleCloseoutSaved = (next: MonthCloseoutResponse) => {
    data.setCloseout(next)
    void reload()
  }
  // After an edit, a paid back or a delete (null) from the detail tray.
  const handleTransactionChanged = (transaction: Transaction | null) => {
    if (transaction) data.replaceRecentTransaction(transaction)
    void reload()
  }
  const openGetStarted = (key: GetStartedKey) => {
    if (key === "budget") router.push(`/settings/budget?${monthQuery({ edit: "1" })}`)
    else if (key === "purchase") openCreate()
    else if (key === "recurring") router.push(withFrom("/recurring?start=1", "overview"))
    else router.push("/settings/data?start_import=1")
  }
  const dismissGetStarted = () => {
    setGetStartedHidden(true)
    try { window.localStorage.setItem(FIRST_MONTH_PROGRESS_DISMISSED_KEY, "1") } catch { /* The server's flag still hides it. */ }
    void apiClient.updateOnboardingState({ onboarding_dismissed: true })
      .then(() => { if (setupStatus) setSetupStatus({ ...setupStatus, onboarding_dismissed: true }) })
      .catch(() => {})
  }

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <Header />

      <main className="mx-auto max-w-lg px-4 pt-standalone-safe-top sm:px-5 lg:max-w-6xl lg:px-8 lg:pb-8">
        <div className="mb-4">
          <div className="relative">
            <MonthSelector currentMonth={currentMonth} onChange={setCurrentMonth} />
            <HideAmountsButton className="absolute top-1/2 right-0 -translate-y-1/2 -mr-2" />
          </div>
          {isLoading && overview && (
            <div className="mt-1 flex items-center justify-center gap-2 text-xs text-muted-foreground" role="status" aria-live="polite">
              <Spinner className="size-3.5" />
              <span>Loading {monthWord}...</span>
            </div>
          )}
        </div>

        {error && (
          <Card className="mb-4 border-0 p-4">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" size="sm" className="rounded-full" onClick={() => void reload()}>Retry</Button>
            </div>
          </Card>
        )}

        {!overview || !summary ? (
          isLoading ? <OverviewSkeleton /> : null
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
            <div className="space-y-4">
              <MonthSummaryCard
                month={currentMonth}
                view={summary}
                onSetBudget={() => router.push(`/settings/budget?${monthQuery({ edit: "1" })}`)}
                onCloseMonth={() => openCloseoutTray("close")}
                onViewCloseout={() => openCloseoutTray("view")}
                onReviewCloseout={() => openCloseoutTray("review")}
              />
              {getStartedShown && <GetStartedCard items={getStarted!} onOpen={openGetStarted} onDismiss={dismissGetStarted} />}
              {summary.kind !== "no_budget" && (
                <BudgetRows
                  rows={rows}
                  marker={marker}
                  categoryHref={(category) => `/transactions?${monthQuery({ category })}`}
                  editHref={`/settings/budget?${monthQuery({ edit: "1" })}`}
                />
              )}
            </div>

            <div className="space-y-4">
              <TodoCard
                items={todo}
                isRetrying={isLoading}
                onDismissOldSplits={oldSplits.dismiss}
                onOpenMonth={(month) => {
                  setCurrentMonth(month)
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }}
                onRetryRecurring={() => void reload()}
              />
              <TransactionList
                transactions={overview.recent_transactions}
                title="Recent"
                className="gap-0 py-0"
                onViewAll={() => router.push(`/transactions?${monthQuery()}`)}
                onTransactionClick={setSelectedTransaction}
                emptyTitle={pendingMonth && pendingMonth.count > 0 ? "No finalized transactions this month" : "No transactions this month"}
                emptyDescription="Add a transaction to start filling the month."
                onEmptyAction={() => openCreate()}
              />
              <FundsRow summary={data.funds ? fundsSummary(data.funds) : null} from="overview" />
              <RecurringRow items={data.recurring} />
            </div>
          </div>
        )}
      </main>

      <FloatingAddButton />
      <BottomNav />

      <OverviewTransactionTray
        transaction={selectedTransaction}
        onClose={() => setSelectedTransaction(null)}
        month={currentMonth}
        recurring={data.recurring}
        onChanged={handleTransactionChanged}
      />

      <MonthCloseoutTray
        open={isCloseoutTrayOpen}
        mode={closeoutTrayMode}
        month={currentMonth}
        closeout={closeout}
        onOpenChange={setIsCloseoutTrayOpen}
        onModeChange={setCloseoutTrayMode}
        onSaved={handleCloseoutSaved}
      />
    </div>
  )
}
