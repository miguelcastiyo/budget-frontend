"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { ChevronLeft } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { BottomNav } from "@/components/layout/bottom-nav"
import { MonthSelector } from "@/components/budget/month-selector"
import { Button } from "@/components/ui/button"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { BudgetSettings, BudgetSettingsResolvedResponse, BudgetSettingsVersionItem, RecurringExpensesResponse } from "@/lib/domain/financial/app-types"
import { FinancialDomainError } from "@/lib/domain/financial/errors"
import { changeRows, longMonth, nextChangeLine, startOptions as buildStartOptions } from "@/lib/domain/financial/budget-plan"
import { compareMonthKeys, getCurrentMonthKey, getNextMonthKey, parseMonthKey } from "@/lib/date-filters"
import { budgetSettingsPayload, defaultBudgetAllocationFormState, isBudgetAllocationValid, type BudgetAllocationFormState } from "@/lib/budget-allocation"
import { calculateMonthlyIncome, defaultIncomeFormState, isIncomeFormValid, type IncomeFormState } from "@/lib/income-breakdown"
import { createBudgetFormState, serializeBudgetFormState, type AllocationKey } from "@/lib/budget-form"
import { recurringMonthView } from "@/app/recurring/_lib/recurring-view"
import { PlanCard } from "./_components/plan-card"
import { ChangesList, EmptyPlan, RolloverCard } from "./_components/budget-cards"
import { BudgetEditSheet } from "./_components/edit-sheet"

export default function BudgetSettingsPage() {
  const financialAuthority = useFinancialAuthority()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const requestedMonth = searchParams.get("month")
  const currentMonth = getCurrentMonthKey()
  // The page reaches one month ahead, so a change scheduled for next month can be opened.
  const lastMonth = getNextMonthKey(currentMonth)
  const selectedMonth = useMemo(
    () => (
      requestedMonth && parseMonthKey(requestedMonth) && compareMonthKeys(requestedMonth, lastMonth) <= 0
        ? requestedMonth
        : currentMonth
    ),
    [currentMonth, lastMonth, requestedMonth]
  )
  const shouldAutoOpenEditor = searchParams.get("edit") === "1"
  const [incomeForm, setIncomeForm] = useState<IncomeFormState>(defaultIncomeFormState)
  const [allocationForm, setAllocationForm] = useState<BudgetAllocationFormState>(defaultBudgetAllocationFormState)
  const [missingBudget, setMissingBudget] = useState(false)
  const [budgetResolution, setBudgetResolution] = useState<BudgetSettingsResolvedResponse | null>(null)
  const [budgetVersions, setBudgetVersions] = useState<BudgetSettingsVersionItem[]>([])
  const [recurringCents, setRecurringCents] = useState<Record<AllocationKey, number> | null>(null)
  const [isBudgetLoading, setIsBudgetLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [budgetError, setBudgetError] = useState<string | null>(null)
  const [versionsError, setVersionsError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [loadedPayloadKey, setLoadedPayloadKey] = useState<string | null>(null)
  const [showBudgetEditor, setShowBudgetEditor] = useState(false)
  const [startMonth, setStartMonth] = useState(selectedMonth)
  const [reloadKey, setReloadKey] = useState(0)
  const autoOpenedEditRef = useRef(false)

  useEffect(() => {
    if (requestedMonth === selectedMonth) return
    const nextSearchParams = new URLSearchParams(searchParams.toString())
    nextSearchParams.set("month", selectedMonth)
    const nextQuery = nextSearchParams.toString()
    if (nextQuery !== searchParams.toString()) {
      router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname)
    }
  }, [selectedMonth, pathname, requestedMonth, router, searchParams])

  const handleSelectedMonthChange = (month: string) => {
    if (month === selectedMonth) return
    setIsBudgetLoading(true)
    const nextSearchParams = new URLSearchParams(searchParams.toString())
    nextSearchParams.set("month", month)
    router.replace(`${pathname}?${nextSearchParams.toString()}`)
  }

  const hydrateForm = (settings: BudgetSettings) => {
    const nextState = createBudgetFormState(settings)
    setIncomeForm(nextState.incomeForm)
    setAllocationForm(nextState.allocationForm)
    setLoadedPayloadKey(serializeBudgetFormState(nextState.incomeForm, nextState.allocationForm))
  }

  const resetToStart = () => {
    setIncomeForm(defaultIncomeFormState)
    setAllocationForm(defaultBudgetAllocationFormState)
    setLoadedPayloadKey(serializeBudgetFormState(defaultIncomeFormState, defaultBudgetAllocationFormState))
  }

  useEffect(() => {
    let cancelled = false

    const load = async () => {
      setIsBudgetLoading(true)
      setBudgetError(null)
      setVersionsError(null)
      setBudgetResolution(null)
      setMissingBudget(false)
      setRecurringCents(null)
      const [budgetResult, versionsResult, recurringResult] = await Promise.allSettled([
        Promise.resolve().then(() => financialAuthority.getBudgetResolution(selectedMonth) as Promise<BudgetSettingsResolvedResponse>),
        Promise.resolve().then(() => financialAuthority.getBudgetVersions()),
        Promise.resolve().then(() => financialAuthority.getRecurringExpenses(selectedMonth) as Promise<RecurringExpensesResponse>),
      ])
      if (cancelled) return

      if (budgetResult.status === "fulfilled") {
        setBudgetResolution(budgetResult.value)
        hydrateForm(budgetResult.value.settings)
      } else if (budgetResult.reason instanceof FinancialDomainError && budgetResult.reason.code === "REFERENCE_NOT_FOUND") {
        setMissingBudget(true)
        resetToStart()
      } else {
        setBudgetError(budgetResult.reason instanceof ApiError ? budgetResult.reason.error.message : "Unable to load budget settings")
      }

      if (versionsResult.status === "fulfilled") {
        setBudgetVersions(versionsResult.value.items)
      } else {
        setBudgetVersions([])
        setVersionsError(versionsResult.reason instanceof ApiError ? versionsResult.reason.error.message : "Unable to load earlier changes")
      }

      setRecurringCents(recurringResult.status === "fulfilled"
        ? recurringMonthView(recurringResult.value.items, selectedMonth).byCategory
        : null)
      setIsBudgetLoading(false)
    }

    void load()
    return () => { cancelled = true }
  }, [financialAuthority, selectedMonth, reloadKey])

  const openEditor = () => {
    if (budgetResolution) hydrateForm(budgetResolution.settings)
    else resetToStart()
    setStartMonth(selectedMonth)
    setSaveError(null)
    setShowBudgetEditor(true)
  }

  useEffect(() => {
    if (!shouldAutoOpenEditor) {
      autoOpenedEditRef.current = false
      return
    }
    if (autoOpenedEditRef.current || isBudgetLoading || (budgetResolution === null && !missingBudget) || budgetError !== null) return
    autoOpenedEditRef.current = true
    setStartMonth(selectedMonth)
    setShowBudgetEditor(true)
    const nextSearchParams = new URLSearchParams(searchParams.toString())
    nextSearchParams.delete("edit")
    const nextQuery = nextSearchParams.toString()
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname)
  }, [budgetError, budgetResolution, missingBudget, isBudgetLoading, pathname, router, searchParams, selectedMonth, shouldAutoOpenEditor])

  const income = calculateMonthlyIncome(incomeForm)
  const hasValidIncome = isIncomeFormValid(incomeForm)
  const hasValidAllocation = isBudgetAllocationValid(allocationForm, income)
  const currentPayloadKey = useMemo(() => serializeBudgetFormState(incomeForm, allocationForm), [incomeForm, allocationForm])
  const hasBudgetChanges = loadedPayloadKey !== null && currentPayloadKey !== loadedPayloadKey
  const startChoices = useMemo(
    () => buildStartOptions(budgetVersions, selectedMonth, currentMonth),
    [budgetVersions, selectedMonth, currentMonth]
  )
  const chosenStart = startChoices.find((option) => option.month === startMonth) ?? startChoices[0]
  // Saving the same plan over a plan that already starts in that month changes nothing.
  const startsNewPlan = chosenStart
    ? !chosenStart.replacesExact && !(chosenStart.month === selectedMonth && budgetResolution?.is_exact_match)
    : false
  const isReady = !isBudgetLoading && (budgetResolution !== null || missingBudget)
  const canSaveBudget = isReady && !isSaving && hasValidIncome && hasValidAllocation && (hasBudgetChanges || startsNewPlan)
  const disabledReason = !isReady
    ? null
    : !hasValidIncome
      ? "Enter your income to save"
      : !hasValidAllocation
        ? (allocationForm.allocationMode === "percent" ? "The split must add up to 100% to save" : "The split must add up to your income to save")
        : !hasBudgetChanges && !startsNewPlan
          ? "No changes to save"
          : null

  const handleSave = async () => {
    const start = chosenStart?.month ?? selectedMonth
    setIsSaving(true)
    setSaveError(null)
    setSuccess(null)
    try {
      await financialAuthority.saveBudget(start, { effective_month: start, ...budgetSettingsPayload(incomeForm, allocationForm) })
      setSuccess(start === selectedMonth ? "Budget saved" : `Budget saved · starts ${longMonth(start)}`)
      setShowBudgetEditor(false)
      setReloadKey((key) => key + 1)
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.error.message : "Unable to save budget")
    } finally {
      setIsSaving(false)
    }
  }

  const monthLabel = longMonth(selectedMonth)
  const rows = changeRows(budgetVersions, selectedMonth, currentMonth)

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <main className="mx-auto max-w-lg space-y-5 px-4 pb-6 pt-standalone-safe-top sm:px-5 lg:pt-8">
        <div className="space-y-1">
          <Link href="/settings" className="-ml-2 inline-flex" tabIndex={-1}>
            <Button variant="ghost" aria-label="Back to settings" className="h-11 gap-0.5 rounded-full px-2 pr-3 text-[15px] font-normal text-muted-foreground hover:text-foreground">
              <ChevronLeft className="size-5" aria-hidden="true" />Settings
            </Button>
          </Link>
          <div className="flex items-center justify-between gap-2">
            <h1 className="px-1 text-[28px] font-bold leading-tight tracking-tight">Budget</h1>
            <MonthSelector currentMonth={selectedMonth} onChange={handleSelectedMonthChange} maxMonth={lastMonth} size="inline" as="h2" />
          </div>
        </div>

        {success && <p role="status" className="px-1 text-sm text-success">{success}</p>}
        {budgetError && <p role="alert" className="px-1 text-sm text-destructive">{budgetError}</p>}

        {isBudgetLoading ? (
          <div aria-busy="true" aria-label="Loading budget" className="h-[420px] animate-pulse rounded-2xl border border-border/70 bg-card" />
        ) : budgetResolution ? (
          <>
            <PlanCard
              settings={budgetResolution.settings}
              sinceMonth={budgetResolution.resolved_effective_month?.slice(0, 7) ?? null}
              nextChange={nextChangeLine(budgetVersions, selectedMonth)}
              recurringCents={recurringCents}
              onEdit={openEditor}
            />
            {budgetResolution.rollover_in ? <RolloverCard rolloverIn={budgetResolution.rollover_in} /> : null}
          </>
        ) : missingBudget ? (
          <EmptyPlan monthLabel={monthLabel} onSetUp={openEditor} />
        ) : null}

        {!isBudgetLoading && <ChangesList rows={rows} />}
        {versionsError && <p className="px-1 text-sm text-muted-foreground">{versionsError}</p>}

        {budgetResolution && (
          <p className="px-1 text-center text-xs text-muted-foreground">Overview and Insights measure your spending against these amounts.</p>
        )}
      </main>

      <BudgetEditSheet
        open={showBudgetEditor}
        onOpenChange={setShowBudgetEditor}
        isSaving={isSaving}
        incomeForm={incomeForm}
        onIncomeChange={setIncomeForm}
        allocationForm={allocationForm}
        onAllocationChange={setAllocationForm}
        income={income}
        startOptions={startChoices}
        startMonth={chosenStart?.month ?? selectedMonth}
        onStartMonthChange={setStartMonth}
        canSave={canSaveBudget}
        disabledReason={disabledReason}
        error={saveError}
        onSave={() => void handleSave()}
      />

      <BottomNav />
    </div>
  )
}
