"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Header } from "@/components/layout/header"
import { HideAmountsButton } from "@/components/privacy/amount"
import { BottomNav, FloatingAddButton } from "@/components/layout/bottom-nav"
import { useTransactionCreated, useTransactionSheet } from "@/components/budget/transaction-sheet-provider"
import { TransactionDetailSheet } from "@/components/budget/transaction-detail-sheet"
import { ErrorDialog, type ErrorDialogState } from "@/components/common/error-dialog"
import { Button } from "@/components/ui/button"
import { mergeTransactionPages, replaceTransaction } from "@/lib/transaction-collection"
import { ApiError } from "@/lib/api/client"
import { compareMonthKeys, getCurrentMonthKey, getLocalDateKey, getNextMonthKey, getPreviousMonthKey } from "@/lib/date-filters"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { useAuth } from "@/components/auth/auth-provider"
import { readTransactionViewState, writeTransactionViewState } from "@/lib/transaction-view-state"
import {
  EMPTY_ACTIVITY_FILTERS,
  activeFilterCount,
  activityTransactionFilters,
  filterChips,
  filteredLine,
  filteredTitle,
  hasActiveFilters,
  loadMoreLabel,
  monthFilters,
  monthName,
  moreLikeThisLine,
  partRows,
  recurringScheduleLine,
  removeFilterChip,
  searchLine,
  searchesAllTime,
  shortMonthName,
  whenLabel,
  type ActivityFilters,
  type SearchScope,
} from "@/lib/domain/financial/activity"
import type { Card, Category, Context, MonthOverviewResponse, RecurringExpense, RecurringExpensesResponse, Tag, Transaction, TransactionSummary, TransactionsPage as TransactionsPageResult } from "@/lib/domain/financial/app-types"
import { ReviewEntryRow } from "./_components/review-entry-row"
import { ActivityList } from "./_components/activity-list"
import { ContextFundBlock, FilteredSummaryCard, FundPaidRow, MonthSummaryCard, OldSplitsBanner, OwedRow } from "./_components/activity-summary"
import { MarkPaidBackSheet } from "@/components/budget/mark-paid-back-sheet"
import type { OwedSummary } from "@/lib/domain/financial/split"
import { PayFromFundSheet } from "./_components/pay-from-fund-sheet"
import type { FundDelete } from "@/lib/domain/financial/fund-paid"
import { ComingUpRow } from "./_components/coming-up-row"
import { FilterChips, MonthPill, SearchField, SearchScopeToggle } from "./_components/activity-toolbar"
import { FilterSheet } from "./_components/filter-sheet"
import { BulkSheet, SelectActionBar, SelectHeader } from "./_components/select-several"
import { bulkResultMessage, bulkUpdateInput, runBulk, selectedFundPaid, selectionLine, type BulkAction, type BulkKind } from "@/lib/domain/financial/bulk-edit"

const PAGE_SIZE = 50
const MONTH_KEY = /^\d{4}-\d{2}$/

const emptySummary: TransactionSummary = { total_spent: "0.00", count: 0, avg_transaction: "0.00", split_count: 0 }

function transactionError(err: unknown, fallbackMessage: string): ErrorDialogState | null {
  if (err instanceof ApiError) {
    if (err.status >= 500) return null
    return { title: "Transaction request failed", message: err.error.message, requestId: err.requestId, status: err.status, code: err.error.code }
  }
  return { title: "Transaction request failed", message: fallbackMessage }
}

function parseCategoryQuery(value: string): Category | null {
  return value === "needs" || value === "wants" || value === "savings" ? value : null
}

/** The month's context: totals by part, bills coming up, budgets and recurring rules. */
interface MonthContext {
  month: string
  summary: TransactionSummary
  comingUp: Transaction[]
  comingUpTotal: string
  budgets: Partial<Record<Category, string>> | null
  recurring: RecurringExpense[]
}

export default function TransactionsPage() {
  const financialAuthority = useFinancialAuthority()
  const { profile } = useAuth()
  const userId = profile?.id ?? ""
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { openCreate, openEdit } = useTransactionSheet()

  const today = getLocalDateKey()
  const currentMonth = today.slice(0, 7)

  const [month, setMonth] = useState(currentMonth)
  const [filters, setFilters] = useState<ActivityFilters>(EMPTY_ACTIVITY_FILTERS)
  const [searchQuery, setSearchQuery] = useState("")
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("")
  const [searchScope, setSearchScope] = useState<SearchScope>("all")
  const [initializedForUserId, setInitializedForUserId] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [summary, setSummary] = useState<TransactionSummary>(emptySummary)
  const [currentPage, setCurrentPage] = useState(1)
  const [totalItems, setTotalItems] = useState(0)
  const [hasAnyTransactions, setHasAnyTransactions] = useState<boolean | null>(null)
  const [monthContext, setMonthContext] = useState<MonthContext | null>(null)
  const [tags, setTags] = useState<Tag[]>([])
  const [quickPickTags, setQuickPickTags] = useState<Tag[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [contexts, setContexts] = useState<Context[]>([])

  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null)
  const [moreLikeThisSummary, setMoreLikeThisSummary] = useState<{ id: string; summary: TransactionSummary } | null>(null)
  const [deletingTransactionId, setDeletingTransactionId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [error, setError] = useState<ErrorDialogState | null>(null)
  const [contextReload, setContextReload] = useState(0)

  // Select several: the chosen transactions by id, the open picker, and progress while a change runs.
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Map<string, Transaction>>(new Map())
  const [selectingAll, setSelectingAll] = useState(false)
  const [bulkKind, setBulkKind] = useState<BulkKind | null>(null)
  const [bulkProgress, setBulkProgress] = useState<number | null>(null)
  const [bulkMessage, setBulkMessage] = useState<{ text: string; failed: boolean } | null>(null)
  const [payFromFundOpen, setPayFromFundOpen] = useState(false)
  // Split purchases: what is owed across months, and the purchase being marked paid back.
  const [owed, setOwed] = useState<OwedSummary | null>(null)
  const [paidBackFor, setPaidBackFor] = useState<Transaction | null>(null)
  // Old splits needing a share; the banner stays dismissed until there are more than when it was dismissed.
  const [oldSplitCount, setOldSplitCount] = useState(0)
  const [oldSplitsDismissedAt, setOldSplitsDismissedAt] = useState<number | null>(null)

  // One materialization per month and session of the page; cleared after a change so the next load writes due bills.
  const materialized = useRef(new Map<string, Promise<void>>())
  const listRequest = useRef(0)

  const queryTagId = searchParams.get("tag_id") ?? ""
  const queryContextId = searchParams.get("context_id") ?? ""
  const queryCardId = searchParams.get("card_id") ?? ""
  const queryWhen = searchParams.get("when") ?? ""
  const queryCategory = searchParams.get("category") ?? ""
  const queryMonth = searchParams.get("month") ?? ""
  const queryResume = searchParams.get("resume") === "1"

  // Entry: this month, unless the link names a month, a part, a tag, context or card (and ?when=all for every
  // date); ?resume=1 (the nav) brings back the last view.
  useEffect(() => {
    if (!userId || initializedForUserId === userId) return
    const saved = queryResume ? readTransactionViewState(userId) : null
    const category = parseCategoryQuery(queryCategory)
    const linkMonth = MONTH_KEY.test(queryMonth) && compareMonthKeys(queryMonth, currentMonth) <= 0 ? queryMonth : null
    const linked = Boolean(category || queryTagId || queryContextId || queryCardId)
    if (saved && !linked) {
      setMonth(compareMonthKeys(saved.month, currentMonth) <= 0 ? saved.month : currentMonth)
      setFilters(saved.filters)
      setSearchQuery(saved.searchQuery)
      setDebouncedSearchQuery(saved.searchQuery)
      setSearchScope(saved.searchScope)
    } else {
      setMonth(linkMonth ?? currentMonth)
      setFilters({
        ...EMPTY_ACTIVITY_FILTERS,
        when: queryWhen === "all" ? "all" : "month",
        categories: category ? [category] : [],
        tagIds: queryTagId ? [queryTagId] : [],
        contextIds: queryContextId ? [queryContextId] : [],
        cardIds: queryCardId ? [queryCardId] : [],
      })
    }
    setInitializedForUserId(userId)
    if (queryResume) {
      const next = new URLSearchParams(searchParams.toString())
      next.delete("resume")
      const query = next.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    }
  }, [currentMonth, initializedForUserId, pathname, queryCardId, queryCategory, queryContextId, queryMonth, queryResume, queryTagId, queryWhen, router, searchParams, userId])

  const ready = Boolean(userId) && initializedForUserId === userId

  useEffect(() => {
    if (!ready) return
    writeTransactionViewState(userId, { month, filters, searchQuery, searchScope })
  }, [filters, month, ready, searchQuery, searchScope, userId])

  useEffect(() => {
    if (!ready) return
    const timeout = window.setTimeout(() => setDebouncedSearchQuery(searchQuery), 250)
    return () => window.clearTimeout(timeout)
  }, [ready, searchQuery])

  const isSearching = debouncedSearchQuery.trim() !== ""
  const allTime = searchesAllTime(filters, debouncedSearchQuery, searchScope)
  const filtered = hasActiveFilters(filters)
  const plainMonth = filters.when === "month" && !isSearching && !filtered
  // Filtered to one context and nothing else: its summary offers paying part of it from a fund.
  const payContextId = !isSearching && filters.contextIds.length === 1 && filters.categories.length === 0 && filters.tagIds.length === 0 && filters.cardIds.length === 0 && filters.marks.length === 0 ? filters.contextIds[0] : null
  const payContext = payContextId ? { id: payContextId, name: contexts.find((item) => item.id === payContextId)?.name ?? "This context" } : null

  const listFilters = useMemo(
    () => activityTransactionFilters({ month, filters, query: debouncedSearchQuery, scope: searchScope, today, pageSize: PAGE_SIZE }),
    [debouncedSearchQuery, filters, month, searchScope, today],
  )

  const ensureMaterialized = useCallback((targetMonth: string) => {
    const existing = materialized.current.get(targetMonth)
    if (existing) return existing
    const work = (async () => {
      try {
        const result = await financialAuthority.materializeRecurring(targetMonth)
        if (result.status === "failed") {
          setError({ title: "Recurring transactions could not be posted", message: "Some recurring transactions could not be materialized for this month. Existing transactions remain visible; retry to try again.", code: result.code })
        }
      } catch (err) {
        // Existing decrypted transactions stay visible even when a best-effort occurrence write fails.
        setError(transactionError(err, "Some recurring transactions could not be materialized. Existing transactions remain visible; retry to try again."))
      }
    })()
    materialized.current.set(targetMonth, work)
    return work
  }, [financialAuthority])

  const loadReferences = useCallback(async () => {
    if (financialAuthority.isLoading) return
    try {
      const references = await financialAuthority.getTransactionReferences()
      setTags(references.tags); setQuickPickTags(references.quickPickTags); setCards(references.cards); setContexts(references.contexts)
    } catch (err) {
      setError(transactionError(err, "Unable to load transactions"))
    }
  }, [financialAuthority])

  const loadList = useCallback(async () => {
    if (financialAuthority.isLoading) return
    const request = ++listRequest.current
    setIsLoading(true)
    try {
      await ensureMaterialized(listFilters.date_from?.slice(0, 7) ?? currentMonth)
      const [page, oldest] = await Promise.all([
        financialAuthority.getTransactionsPage(listFilters, 1) as Promise<TransactionsPageResult>,
        // Unfiltered: a filter that matches nothing must not read as "no transactions yet".
        financialAuthority.getOldestTransactionDate(),
      ])
      if (request !== listRequest.current) return
      setTransactions(page.items); setCurrentPage(page.page); setTotalItems(page.total_items); setSummary(page.summary); setHasAnyTransactions(oldest !== null)
    } catch (err) {
      if (request === listRequest.current) setError(transactionError(err, "Unable to load transactions"))
    } finally {
      if (request === listRequest.current) setIsLoading(false)
    }
  }, [currentMonth, ensureMaterialized, financialAuthority, listFilters])

  const loadMonthContext = useCallback(async (targetMonth: string) => {
    if (financialAuthority.isLoading) return
    await ensureMaterialized(targetMonth)
    const read = <T,>(load: () => Promise<T>) => Promise.resolve().then(load)
    const [base, comingUp, overview, recurring] = await Promise.allSettled([
      read(() => financialAuthority.getTransactionsPage(monthFilters(targetMonth, "exclude"), 1) as Promise<TransactionsPageResult>),
      read(() => financialAuthority.getTransactionsPage(monthFilters(targetMonth, "only"), 1) as Promise<TransactionsPageResult>),
      read(() => financialAuthority.getMonthOverview(targetMonth) as Promise<MonthOverviewResponse>),
      read(() => financialAuthority.getRecurringExpenses(targetMonth) as Promise<RecurringExpensesResponse>),
    ])
    const overviewValue = overview.status === "fulfilled" ? overview.value : null
    setMonthContext({
      month: targetMonth,
      summary: base.status === "fulfilled" ? base.value.summary : emptySummary,
      comingUp: comingUp.status === "fulfilled" ? comingUp.value.items : [],
      comingUpTotal: comingUp.status === "fulfilled" ? comingUp.value.summary.total_spent : "0.00",
      budgets: overviewValue?.budget.has_budget ? Object.fromEntries(overviewValue.categories.map((item) => [item.category, item.budget_amount])) : null,
      recurring: recurring.status === "fulfilled" ? recurring.value.items : [],
    })
  }, [ensureMaterialized, financialAuthority])

  useEffect(() => { void loadReferences() }, [loadReferences])
  useEffect(() => { if (ready) void loadList() }, [loadList, ready])
  useEffect(() => { if (ready) void loadMonthContext(month) }, [contextReload, loadMonthContext, month, ready])
  useEffect(() => {
    if (!ready) return
    let current = true
    financialAuthority.getOwedSplits().then((result) => { if (current) setOwed(result.summary) }).catch(() => { if (current) setOwed(null) })
    financialAuthority.getOldSplits().then((items) => { if (current) setOldSplitCount(items.length) }).catch(() => { if (current) setOldSplitCount(0) })
    return () => { current = false }
  }, [contextReload, financialAuthority, ready])
  useEffect(() => {
    if (!userId) return
    const stored = Number(window.localStorage.getItem(`budget.old-splits-dismissed:${userId}`))
    setOldSplitsDismissedAt(Number.isFinite(stored) && stored > 0 ? stored : null)
  }, [userId])
  const dismissOldSplits = () => {
    window.localStorage.setItem(`budget.old-splits-dismissed:${userId}`, String(oldSplitCount))
    setOldSplitsDismissedAt(oldSplitCount)
  }

  const refreshAll = useCallback(async () => {
    materialized.current.clear()
    setContextReload((value) => value + 1)
    await Promise.all([loadList(), loadReferences()])
  }, [loadList, loadReferences])
  useTransactionCreated(() => void refreshAll())

  // Changing one transaction keeps filters, search, how many pages are loaded and the scroll position.
  const revalidateLoaded = useCallback(async (loadedPageCount: number) => {
    setContextReload((value) => value + 1)
    try {
      const pages = await Promise.all(Array.from({ length: loadedPageCount }, (_, index) => financialAuthority.getTransactionsPage(listFilters, index + 1) as Promise<TransactionsPageResult>))
      const first = pages[0]
      if (!first) return
      setTransactions(mergeTransactionPages(pages.map((page) => page.items)))
      setCurrentPage(loadedPageCount); setTotalItems(first.total_items); setSummary(first.summary)
    } catch (err) {
      setError(transactionError(err, "Unable to refresh transactions"))
    }
  }, [financialAuthority, listFilters])

  const loadMore = useCallback(async () => {
    if (isLoading || isLoadingMore || transactions.length >= totalItems) return
    setIsLoadingMore(true)
    try {
      const page = await financialAuthority.getTransactionsPage(listFilters, currentPage + 1) as TransactionsPageResult
      setTransactions((current) => [...current, ...page.items]); setCurrentPage(page.page); setTotalItems(page.total_items); setSummary(page.summary)
    } catch (err) {
      setError(transactionError(err, "Unable to load more transactions"))
    } finally {
      setIsLoadingMore(false)
    }
  }, [currentPage, financialAuthority, isLoading, isLoadingMore, listFilters, totalItems, transactions.length])

  const handleDelete = useCallback(async (transactionId: string, fundDelete?: FundDelete) => {
    setDeletingTransactionId(transactionId)
    try {
      const current = transactions.find((item) => item.id === transactionId)
      if (!current) throw new Error("TRANSACTION_NOT_FOUND")
      await financialAuthority.deleteTransaction(current, fundDelete)
      setTransactions((items) => items.filter((item) => item.id !== transactionId))
      setSelectedTransaction((selected) => (selected?.id === transactionId ? null : selected))
      void revalidateLoaded(currentPage)
    } catch (err) {
      setError(transactionError(err, "Unable to delete transaction"))
    } finally {
      setDeletingTransactionId(null)
    }
  }, [currentPage, financialAuthority, revalidateLoaded, transactions])

  const handleUpdated = (updated: Transaction) => {
    setTransactions((items) => replaceTransaction(items, updated))
    setSelectedTransaction(null)
    void revalidateLoaded(currentPage)
  }

  // "More like this": the selected transaction's tag in the viewed month.
  useEffect(() => {
    if (!selectedTransaction || selectedTransaction.is_projected) return
    let current = true
    const target = selectedTransaction
    void Promise.resolve()
      .then(() => financialAuthority.getTransactionsPage({ ...monthFilters(month, "exclude"), tag_ids: target.tag.id }, 1) as Promise<TransactionsPageResult>)
      .then((page) => { if (current) setMoreLikeThisSummary({ id: target.id, summary: page.summary }) })
      .catch(() => undefined)
    return () => { current = false }
  }, [financialAuthority, month, selectedTransaction])

  const startSelecting = () => {
    setSelecting(true)
    setSelected(new Map())
    setBulkMessage(null)
  }
  const stopSelecting = () => {
    setSelecting(false)
    setSelected(new Map())
  }
  const toggleSelected = (transaction: Transaction) => {
    setSelected((current) => {
      const next = new Map(current)
      if (next.has(transaction.id)) next.delete(transaction.id)
      else next.set(transaction.id, transaction)
      return next
    })
  }
  const allSelected = totalItems > 0 && selected.size >= totalItems
  // Select all covers every match of the search and filters, not only the loaded rows.
  const selectAll = async () => {
    if (allSelected) { setSelected(new Map()); return }
    setSelectingAll(true)
    try {
      const page = await financialAuthority.getTransactionsPage({ ...listFilters, page_size: Math.max(totalItems, 1) }, 1) as TransactionsPageResult
      setSelected(new Map(page.items.map((item) => [item.id, item])))
    } catch (err) {
      setError(transactionError(err, "Unable to select transactions"))
    } finally {
      setSelectingAll(false)
    }
  }

  const describeBulkError = (err: unknown) => {
    if (err instanceof ApiError) return err.error.message
    return err instanceof Error && err.message && !/^[A-Z_]+$/.test(err.message) ? err.message : "It could not be saved"
  }

  const runBulkAction = async (action: BulkAction) => {
    const items = [...selected.values()].sort((a, b) => b.date.localeCompare(a.date))
    const input = bulkUpdateInput(action)
    setBulkProgress(0)
    const result = await runBulk(
      items,
      action,
      async (item) => {
        if (input) await financialAuthority.updateTransaction(item, input)
        else await financialAuthority.deleteTransaction(item, action.kind === "delete" ? action.fundDelete : undefined)
      },
      setBulkProgress,
      describeBulkError,
    )
    setBulkProgress(null)
    setBulkKind(null)
    setBulkMessage({ text: bulkResultMessage(action.kind, result, items.length), failed: result.failed !== null })
    if (result.failed) {
      // Keep the ones not changed selected, so the change can be retried.
      const left = new Set([result.failed.id, ...result.notReached])
      setSelected(new Map(items.filter((item) => left.has(item.id)).map((item) => [item.id, item])))
    } else {
      stopSelecting()
    }
    void revalidateLoaded(currentPage)
  }

  const changeMonth = (next: string) => {
    if (compareMonthKeys(next, currentMonth) > 0) return
    setMonth(next)
    if (queryMonth) {
      const params = new URLSearchParams(searchParams.toString())
      params.delete("month")
      const query = params.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    }
  }

  const applyFilters = (next: ActivityFilters) => {
    setFilters(next)
    setFiltersOpen(false)
  }
  const clearFilters = () => setFilters(EMPTY_ACTIVITY_FILTERS)
  const clearEverything = () => {
    setFilters(EMPTY_ACTIVITY_FILTERS)
    setSearchQuery("")
    setDebouncedSearchQuery("")
  }
  const showOnly = (patch: Partial<ActivityFilters>) => {
    setSelectedTransaction(null)
    setSearchQuery("")
    setDebouncedSearchQuery("")
    setFilters({ ...EMPTY_ACTIVITY_FILTERS, ...patch })
  }

  const previewFilters = useCallback(async (draft: ActivityFilters) => {
    const page = await financialAuthority.getTransactionsPage(activityTransactionFilters({ month, filters: draft, query: debouncedSearchQuery, scope: searchScope, today, pageSize: 1 }), 1) as TransactionsPageResult
    return { count: page.total_items, total: page.summary.total_spent }
  }, [debouncedSearchQuery, financialAuthority, month, searchScope, today])

  const references = useMemo(() => ({ tags, cards, contexts }), [cards, contexts, tags])
  const sheetTags = useMemo(() => {
    const picked = new Set(quickPickTags.map((tag) => tag.id))
    return [...quickPickTags, ...tags.filter((tag) => !picked.has(tag.id)).sort((a, b) => a.name.localeCompare(b.name))]
  }, [quickPickTags, tags])

  const context = monthContext?.month === month ? monthContext : null
  const isCurrentMonth = month === currentMonth
  const monthWord = shortMonthName(month, today)
  const showMonthPill = filters.when === "month" && !allTime
  const remaining = Math.max(totalItems - transactions.length, 0)
  const recurringRule = selectedTransaction?.recurring_expense_id
    ? context?.recurring.find((item) => item.id === selectedTransaction.recurring_expense_id || item.series_id === selectedTransaction.recurring_expense_id)
    : null
  const search = searchLine(summary, allTime, today)

  const emptyState = (() => {
    if (hasAnyTransactions === false && !isSearching && !filtered) {
      return { title: "No transactions yet", description: "Add your first transaction to start tracking spending.", action: "Add Transaction", onAction: openCreate }
    }
    if (isSearching || filtered) {
      return { title: "No matches", description: isSearching ? "Nothing matches that search here." : "No spending matches these filters.", action: "Clear filters", onAction: clearEverything }
    }
    return { title: `Nothing logged in ${monthWord} yet`, description: "What you spend this month shows up here.", action: "Add Transaction", onAction: openCreate }
  })()

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <Header />
      <ErrorDialog error={error} onOpenChange={(open) => { if (!open) setError(null) }} onRetry={() => void refreshAll()} />

      <main className="mx-auto max-w-lg space-y-3 px-5 pt-standalone-safe-top lg:max-w-2xl lg:px-8">
        {selecting ? (
          <SelectHeader count={selected.size} allSelected={allSelected} selectingAll={selectingAll} onCancel={stopSelecting} onSelectAll={() => void selectAll()} />
        ) : (
        <div className="flex min-h-11 items-center justify-between gap-3 pt-1">
          <h1 className="text-[28px] font-bold leading-[34px] tracking-tight">{isSearching ? "Search" : "Activity"}</h1>
          {isSearching ? (
            <button type="button" onClick={() => { setSearchQuery(""); setDebouncedSearchQuery("") }} className="h-11 cursor-pointer px-1 text-[15px] font-semibold">Done</button>
          ) : (
            <div className="-mr-2 flex items-center gap-1">
              {showMonthPill ? (
                <MonthPill
                  label={monthName(month).replace(/^(\w{3})\w*/, "$1")}
                  onPrevious={() => changeMonth(getPreviousMonthKey(month))}
                  onNext={() => changeMonth(getNextMonthKey(month))}
                  canGoNext={compareMonthKeys(getNextMonthKey(month), getCurrentMonthKey()) <= 0}
                />
              ) : (
                <span className="text-sm font-semibold text-muted-foreground">{whenLabel(filters.when, month, filters.custom, today)}</span>
              )}
              <HideAmountsButton />
            </div>
          )}
        </div>
        )}

        <SearchField value={searchQuery} onChange={setSearchQuery} onSelectMany={selecting || transactions.length === 0 ? undefined : startSelecting} />

        {bulkMessage && (
          <div role={bulkMessage.failed ? "alert" : "status"} className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${bulkMessage.failed ? "border-destructive/30 bg-destructive/5" : "border-border/70 bg-card"}`} data-testid="activity-bulk-message">
            <p className="flex-1">{bulkMessage.text}</p>
            <button type="button" onClick={() => setBulkMessage(null)} className="-my-1 cursor-pointer py-1 text-[13px] font-semibold">Dismiss</button>
          </div>
        )}

        {!selecting && (<>
        {isSearching && filters.when === "month" && (
          <SearchScopeToggle monthLabel={monthWord} scope={searchScope} onChange={setSearchScope} />
        )}

        <FilterChips
          count={activeFilterCount(filters)}
          chips={filterChips(filters, references, month, today)}
          categories={filters.categories}
          onOpen={() => setFiltersOpen(true)}
          onRemove={(key) => setFilters((current) => removeFilterChip(current, key))}
          onCategory={(category) => setFilters((current) => ({ ...current, categories: [...current.categories, category] }))}
        />

        {isSearching ? (
          <p role="status" className="mx-1 text-sm" data-testid="activity-search-line">
            <span className="font-bold tabular-nums">{search.lead}</span>
            {search.detail && <span className="text-muted-foreground"> {search.detail}</span>}
          </p>
        ) : filtered ? (
          <FilteredSummaryCard
            title={filteredTitle(filters, references, month, today)}
            total={summary.total_spent}
            line={filteredLine(summary, context?.summary.by_category, filters.when)}
            onClear={clearFilters}
          >
            {payContext && (
              <ContextFundBlock
                total={summary.total_spent}
                fundPaidTotal={summary.fund_paid_total ?? "0.00"}
                fundPaidCount={summary.fund_paid_count ?? 0}
                fundNames={summary.fund_paid_funds ?? []}
                onPay={() => setPayFromFundOpen(true)}
              />
            )}
          </FilteredSummaryCard>
        ) : (
          (hasAnyTransactions || summary.count > 0) && (
            <MonthSummaryCard
              title={`Spent in ${monthWord}`}
              total={summary.budget_total ?? summary.total_spent}
              count={summary.count}
              parts={partRows(summary.budget_by_category ?? summary.by_category, context?.budgets ?? null)}
              onPart={(category) => setFilters((current) => ({ ...current, categories: [category] }))}
            />
          )
        )}
        {plainMonth && owed && owed.count > 0 && <OwedRow summary={owed} />}
        {plainMonth && oldSplitCount > 0 && (oldSplitsDismissedAt === null || oldSplitCount > oldSplitsDismissedAt) && <OldSplitsBanner count={oldSplitCount} onDismiss={dismissOldSplits} />}
        {plainMonth && (summary.fund_paid_count ?? 0) > 0 && (
          <FundPaidRow total={summary.fund_paid_total ?? "0.00"} count={summary.fund_paid_count ?? 0} monthWord={monthWord} onSelect={() => setFilters((current) => ({ ...current, marks: ["fund"] }))} />
        )}

        {!isSearching && <ReviewEntryRow />}
        {plainMonth && context && (
          <ComingUpRow items={context.comingUp} total={context.comingUpTotal} month={month} isCurrentMonth={isCurrentMonth} onSelect={setSelectedTransaction} />
        )}
        </>)}

        {transactions.length > 0 ? (
          <ActivityList
            transactions={transactions}
            groupByMonth={allTime}
            summary={summary}
            today={today}
            onSelect={setSelectedTransaction}
            selection={selecting ? { ids: new Set(selected.keys()), onToggle: toggleSelected } : undefined}
            label={isSearching ? "Results" : "Transactions"}
          />
        ) : !isLoading && (
          <section className="rounded-2xl border border-border/70 bg-card p-8 text-center">
            <p className="text-sm font-medium">{emptyState.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{emptyState.description}</p>
            <Button type="button" size="sm" onClick={emptyState.onAction} className="mt-4 rounded-full px-4">{emptyState.action}</Button>
          </section>
        )}

        {remaining > 0 && (
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={isLoading || isLoadingMore}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            {isLoadingMore && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {loadMoreLabel(remaining, filters.when === "month" && !allTime ? month : null, today)}
          </button>
        )}
        {selecting && <div aria-hidden="true" className="h-32" />}
      </main>

      {selecting ? (
        <SelectActionBar
          line={selected.size ? selectionLine([...selected.values()]) : "Tap transactions to select them"}
          disabled={selected.size === 0}
          onAction={setBulkKind}
        />
      ) : (
        <>
          <FloatingAddButton />
          <BottomNav />
        </>
      )}

      <BulkSheet
        // A fresh sheet each time, so the money question starts on its default.
        key={bulkKind ?? "closed"}
        kind={bulkKind}
        count={selected.size}
        fundPaid={bulkKind === "delete" ? selectedFundPaid([...selected.values()]) : null}
        tags={sheetTags}
        cards={cards}
        contexts={contexts}
        progress={bulkProgress}
        onOpenChange={(open) => { if (!open) setBulkKind(null) }}
        onRun={(action) => void runBulkAction(action)}
      />

      <FilterSheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        filters={filters}
        month={month}
        today={today}
        tags={sheetTags}
        cards={cards}
        contexts={contexts}
        preview={previewFilters}
        onApply={applyFilters}
      />

      {payContext && (
        <PayFromFundSheet
          open={payFromFundOpen}
          onOpenChange={setPayFromFundOpen}
          context={payContext}
          today={today}
          onPaid={(text) => {
            setBulkMessage({ text, failed: false })
            void revalidateLoaded(currentPage)
          }}
        />
      )}

      <TransactionDetailSheet
        transaction={selectedTransaction}
        open={!!selectedTransaction}
        onOpenChange={(open) => !open && setSelectedTransaction(null)}
        onEdit={(transaction) => {
          setSelectedTransaction(null)
          openEdit(transaction, handleUpdated)
        }}
        onDelete={(transactionId, fundDelete) => void handleDelete(transactionId, fundDelete)}
        isDeleting={deletingTransactionId === selectedTransaction?.id}
        onFilterTag={(tag) => showOnly({ when: filters.when, custom: filters.custom, tagIds: [tag.id] })}
        onFilterCard={(card) => showOnly({ when: filters.when, custom: filters.custom, cardIds: [card.id] })}
        moreLikeThis={selectedTransaction ? {
          line: moreLikeThisLine(selectedTransaction.tag.name, moreLikeThisSummary?.id === selectedTransaction.id ? moreLikeThisSummary.summary : null, month, today),
          onSelect: () => showOnly({ tagIds: [selectedTransaction.tag.id] }),
        } : null}
        recurringLine={recurringScheduleLine(recurringRule)}
        onMarkPaidBack={(transaction) => { setSelectedTransaction(null); setPaidBackFor(transaction) }}
      />

      <MarkPaidBackSheet
        transaction={paidBackFor}
        open={!!paidBackFor}
        onOpenChange={(open) => { if (!open) setPaidBackFor(null) }}
        today={today}
        onDone={(updated) => {
          setBulkMessage({ text: `${updated.expense} marked paid back`, failed: false })
          handleUpdated(updated)
        }}
      />
    </div>
  )
}
