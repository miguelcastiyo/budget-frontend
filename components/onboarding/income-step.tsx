"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { BudgetAllocationForm } from "@/components/budget/budget-allocation-form"
import { IncomeBreakdownForm } from "@/components/budget/income-breakdown-form"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { getAllocationPercent, getAllocationTarget, type AllocationKey } from "@/lib/budget-form"
import { budgetSettingsPayload, defaultBudgetAllocationFormState, isBudgetAllocationValid, type BudgetAllocationFormState } from "@/lib/budget-allocation"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { formatCurrency } from "@/lib/formatters"
import { formatMoneyCents, parseTypedMoneyCents, TYPED_MONEY_HINT } from "@/lib/domain/financial/money"
import { calculateMonthlyIncome, defaultIncomeFormState, isIncomeFormValid, type IncomeFormState } from "@/lib/income-breakdown"
import { OnboardingHeading, OnboardingProgressHeader, OnboardingScreen, PRIMARY_ACTION, SECONDARY_ACTION } from "./onboarding-shell"

const SPLIT: Array<{ key: AllocationKey; label: string; dot: string }> = [
  { key: "needs", label: "Needs", dot: "bg-needs" },
  { key: "wants", label: "Wants", dot: "bg-wants" },
  { key: "savings", label: "Savings", dot: "bg-savings" },
]

const LINK = "h-9 self-start text-sm font-semibold text-primary underline-offset-4 hover:underline"

function percentLabel(value: number): string {
  return `${Math.round(value * 10) / 10}%`
}

/**
 * Screen 6: monthly take-home pay and a starting 50/30/20 plan, saved as this
 * month's budget. The same forms as Settings > Budget, folded away until asked
 * for: "Paid by the hour?" opens the full income form, "Change the split" the
 * split. Skipping is fine; Get started on Overview keeps the step.
 */
export function IncomeStep({ onDone }: { onDone: () => void }) {
  const authority = useFinancialAuthority()
  const [incomeForm, setIncomeForm] = useState<IncomeFormState>({ ...defaultIncomeFormState, primaryMonthlyIncome: "" })
  const [allocationForm, setAllocationForm] = useState<BudgetAllocationFormState>(defaultBudgetAllocationFormState)
  const [fullIncome, setFullIncome] = useState(false)
  const [changingSplit, setChangingSplit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  // The take-home field is free text: an amount that doesn't read cleanly ("4.5.0", "4.500,50") counts as
  // nothing, rather than as the first number in it.
  const takeHome = parseTypedMoneyCents(incomeForm.primaryMonthlyIncome)
  const takeHomeInvalid = incomeForm.incomeSourceType === "monthly" && incomeForm.primaryMonthlyIncome.trim() !== "" && takeHome === null
  const income = takeHomeInvalid ? 0 : calculateMonthlyIncome(incomeForm)
  const valid = !takeHomeInvalid && isIncomeFormValid(incomeForm) && isBudgetAllocationValid(allocationForm, income)
  const splitSummary = SPLIT.map(({ key }) => Math.round(getAllocationPercent(income, allocationForm, key))).join(" / ")

  const finish = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!valid || busy) return
    setBusy(true); setError("")
    const month = getCurrentMonthKey()
    try {
      await authority.saveBudget(month, { effective_month: month, ...budgetSettingsPayload(incomeForm, allocationForm) })
      onDone()
    } catch {
      setError("We couldn't save your plan. Try again, or skip for now and set it in Settings.")
    } finally { setBusy(false) }
  }

  return (
    <form onSubmit={(event) => void finish(event)} className="contents">
      <OnboardingScreen testId="onboarding-income" actions={<>
        <Button type="submit" className={PRIMARY_ACTION} disabled={!valid || busy}>{busy ? "Saving…" : "Finish setup"}</Button>
        <Button type="button" variant="ghost" className={SECONDARY_ACTION} disabled={busy} onClick={onDone}>Skip for now</Button>
      </>}>
        <OnboardingProgressHeader step={3} />
        <OnboardingHeading title="What do you take home each month?">After taxes. A rough number is fine: you can change it anytime.</OnboardingHeading>

        {fullIncome
          ? <div className="rounded-2xl bg-card p-4 shadow-sm"><IncomeBreakdownForm value={incomeForm} onChange={setIncomeForm} disabled={busy} idPrefix="onboarding-income" /></div>
          : (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="onboarding-take-home" className="text-[13px] font-semibold text-muted-foreground">Monthly take-home pay</label>
              <span className={`flex h-16 items-center gap-1.5 rounded-[14px] border-2 bg-card px-4 text-[30px] font-bold tracking-tight tabular-nums ${takeHomeInvalid ? "border-destructive" : "border-input focus-within:border-primary"}`}>
                <span aria-hidden="true" className="font-semibold text-muted-foreground">$</span>
                <input
                  id="onboarding-take-home"
                  inputMode="decimal"
                  autoComplete="off"
                  value={incomeForm.primaryMonthlyIncome}
                  aria-invalid={takeHomeInvalid}
                  aria-describedby={takeHomeInvalid ? "onboarding-take-home-hint" : undefined}
                  onChange={(event) => setIncomeForm({ ...incomeForm, primaryMonthlyIncome: event.target.value.replace(/[^\d.,]/g, "") })}
                  disabled={busy}
                  className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/50"
                  placeholder="0"
                />
              </span>
              {takeHomeInvalid && <p id="onboarding-take-home-hint" className="text-[13px] text-destructive">{TYPED_MONEY_HINT}</p>}
              {/* The full form's number fields can't show unreadable text, so only a clean amount goes with it. */}
              <button type="button" className={LINK} onClick={() => { setIncomeForm({ ...incomeForm, incomeSourceType: "hourly", primaryMonthlyIncome: takeHome === null ? "" : formatMoneyCents(takeHome) }); setFullIncome(true) }}>Paid by the hour?</button>
            </div>
          )}

        <section aria-labelledby="onboarding-plan" className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-sm">
          <span className="flex items-baseline justify-between">
            <h2 id="onboarding-plan" className="text-[15px] font-semibold">Your starting plan</h2>
            <span className="text-[13px] text-muted-foreground tabular-nums">{splitSummary}</span>
          </span>
          {changingSplit
            ? <BudgetAllocationForm value={allocationForm} income={income} onChange={setAllocationForm} disabled={busy} />
            : <>
                <span aria-hidden="true" className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
                  {SPLIT.map(({ key, dot }) => <span key={key} className={dot} style={{ width: `${getAllocationPercent(income, allocationForm, key)}%` }} />)}
                </span>
                <ul className="flex flex-col">
                  {SPLIT.map(({ key, label, dot }) => (
                    <li key={key} className="flex min-h-10 items-center gap-2.5 border-b border-border/60 last:border-b-0">
                      <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
                      <span className="flex-1 text-[15px]">{label}</span>
                      <span className="text-[13px] text-muted-foreground">{percentLabel(getAllocationPercent(income, allocationForm, key))}</span>
                      <span className="w-[72px] text-right text-[15px] font-semibold tabular-nums">{formatCurrency(getAllocationTarget(income, allocationForm, key)).replace(/\.00$/, "")}</span>
                    </li>
                  ))}
                </ul>
                <button type="button" className={LINK} onClick={() => setChangingSplit(true)}>Change the split</button>
              </>}
        </section>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </OnboardingScreen>
    </form>
  )
}
