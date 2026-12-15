"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Archive, ChevronRight, PiggyBank, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { FundListItem, SavingsPlanResponse } from "@/lib/domain/financial/app-types"
import { getCurrentMonthKey, getLocalDateKey } from "@/lib/date-filters"
import { useSavingsPlan } from "@/lib/savings-plan"
import { cn } from "@/lib/utils"
import { cents, fundRowView, money, monthName, QUICK_START_FUNDS } from "../_lib/fund-copy"
import { sortWorkingFunds } from "../_lib/fund-view"
import { FundDialog } from "./fund-dialog"
import { PlanSheet } from "./plan-sheet"
import { CARD, FundSection, FundStatus, GoalBar } from "./fund-parts"
import { FundShell } from "./fund-shell"
import { SubpageHeader, useNavOrigin } from "@/components/layout/subpage-header"
import { tabBack, withFrom, type NavTab } from "@/lib/navigation/origin"
import { Amount } from "@/components/privacy/amount"

function plannedFor(plan: SavingsPlanResponse | null, fundId: string): number {
  return cents(plan?.funds.find((item) => item.fund.id === fundId)?.planned_amount)
}

export function FundsListPage() {
  const financialAuthority = useFinancialAuthority()
  const router = useRouter()
  const params = useSearchParams()
  const archivedView = params.get("view") === "archived"
  const createFromLink = params.get("create") === "1"
  const origin = useNavOrigin("overview")
  const month = getCurrentMonthKey()
  const today = getLocalDateKey()
  const { data: plan, refetch: refetchPlan } = useSavingsPlan(month)
  const [planOpen, setPlanOpen] = useState(false)
  const [funds, setFunds] = useState<FundListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [createName, setCreateName] = useState("")
  const [attempt, setAttempt] = useState(0)

  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    if (financialAuthority.isLoading) return
    let cancelled = false
    financialAuthority.getFunds({ status: "all" }).then(
      (result) => { if (!cancelled) { setFunds(result.items); setError(null) } },
      (err) => { if (!cancelled) setError(err instanceof ApiError ? err.error.message : "Unable to load funds") },
    )
    return () => { cancelled = true }
  }, [financialAuthority, attempt])

  const openCreate = (name = "") => {
    setCreateName(name)
    setCreateOpen(true)
  }
  const closeCreate = () => {
    setCreateOpen(false)
    if (createFromLink) router.replace(withFrom("/funds", origin))
  }

  const active = (funds ?? []).filter((fund) => fund.status === "active")
  const archived = (funds ?? []).filter((fund) => fund.status === "archived")

  return (
    <FundShell activeTab={origin}>
      <div className="space-y-3 pb-6">
        {archivedView ? (
          <SubpageHeader back={{ label: "Funds", href: withFrom("/funds", origin) }} title="Archived funds" />
        ) : (
          <SubpageHeader
            back={tabBack(origin)}
            title="Funds"
            action={active.length > 0 && (
              <Button variant="outline" size="icon" className="-mr-1 size-11 rounded-full bg-card" aria-label="New fund" onClick={() => openCreate()}>
                <Plus className="size-5" />
              </Button>
            )}
          />
        )}

        {error ? (
          <div className={cn(CARD, "flex items-center justify-between gap-4 p-4")}>
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" onClick={reload}>Retry</Button>
          </div>
        ) : funds === null ? (
          <FundsLoading />
        ) : archivedView ? (
          <ArchivedList funds={archived} from={origin} />
        ) : active.length === 0 ? (
          <FundsEmpty plan={plan} month={month} onCreate={openCreate} />
        ) : (
          <>
            <FundsHero funds={active} plan={plan} month={month} onPlan={() => setPlanOpen(true)} />
            <GoalsSection funds={active} plan={plan} today={today} from={origin} />
            <OpenEndedSection funds={active} plan={plan} from={origin} />
            {archived.length > 0 && (
              <Link href={withFrom("/funds?view=archived", origin)} className="flex min-h-11 items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                <Archive className="size-4" aria-hidden="true" />
                {`Archived · ${archived.length}`}
              </Link>
            )}
          </>
        )}
      </div>

      <PlanSheet open={planOpen} onOpenChange={setPlanOpen} month={month} onSaved={() => { void refetchPlan(); reload() }} />
      <FundDialog
        open={createOpen || createFromLink}
        mode="create"
        fund={null}
        initialName={createName}
        onOpenChange={(open) => { if (!open) closeCreate() }}
        onSaved={() => { closeCreate(); reload() }}
      />
    </FundShell>
  )
}

function FundsHero({ funds, plan, month, onPlan }: { funds: FundListItem[]; plan: SavingsPlanResponse | null; month: string; onPlan: () => void }) {
  const total = funds.reduce((sum, fund) => sum + cents(fund.current_balance), 0)
  const budget = plan?.budget.savings_budget == null ? null : cents(plan.budget.savings_budget)
  const saved = cents(plan?.summary.saved_amount)
  const left = budget == null ? 0 : Math.max(budget - saved, 0)
  const percent = budget ? Math.min(100, Math.round((saved / budget) * 100)) : 0
  return (
    <section aria-label="Total in funds" className={cn(CARD, "p-5")}>
      <p className="text-[13px] font-medium text-muted-foreground">In your funds</p>
      <p className="mt-1.5 text-[40px] font-bold leading-[44px] tracking-tight tabular-nums"><Amount>{money(total)}</Amount></p>
      {plan && (
        <div className="mt-4 border-t border-border/60 pt-3.5">
          {budget == null ? (
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground">No Savings budget for {monthName(month)}</span>
              <Link href="/settings/budget" className="font-semibold">Set budget</Link>
            </div>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold">{monthName(month)}</span>
                <span className="tabular-nums"><span className="font-semibold"><Amount>{money(saved)}</Amount></span><span className="text-muted-foreground"> of <Amount>{money(budget)}</Amount> to save</span></span>
              </div>
              <div className="my-2"><GoalBar label={`${monthName(month)} savings: ${percent} percent`} percent={percent} tone="savings" size="md" /></div>
              <div className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
                <span><Amount>{left > 0 ? `${money(left)} still to put away this month` : "You saved your whole Savings budget"}</Amount></span>
                <button type="button" onClick={onPlan} aria-label={`Plan ${monthName(month)}`} className="flex items-center font-semibold text-foreground">Plan<ChevronRight className="size-3.5" aria-hidden="true" /></button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}

function GoalsSection({ funds, plan, today, from }: { funds: FundListItem[]; plan: SavingsPlanResponse | null; today: string; from: NavTab }) {
  const goals = funds.filter((fund) => fund.goal_amount != null)
  if (goals.length === 0) return null
  const views = goals.map((fund) => ({ fund, view: fundRowView(fund, plannedFor(plan, fund.id), today) }))
  // Reached and spent goals need nothing more, so they follow the ones still being saved for.
  const done = (status: string) => status === "reached" || status === "spent"
  const working = sortWorkingFunds(views.filter((item) => !done(item.view.pace.status)).map((item) => item.fund))
  const ordered = [...working.map((fund) => views.find((item) => item.fund.id === fund.id)!), ...views.filter((item) => done(item.view.pace.status))]
  return (
    <FundSection title="Goals" aside={goals.length}>
      <ul>
        {ordered.map(({ fund, view }) => (
          <li key={fund.id} className="border-b border-border/60 last:border-b-0">
            <Link href={withFrom(`/funds/${fund.id}`, from)} aria-label={`Open ${fund.name}`} className="block py-3">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[15px] font-semibold">{fund.name}</span>
                <span className="shrink-0 text-[15px] font-semibold tabular-nums"><Amount>{money(view.balanceCents)}</Amount><span className="font-normal text-muted-foreground"><Amount>{view.spent ? " left" : ` of ${money(view.goalCents ?? 0)}`}</Amount></span></span>
              </span>
              <span className="my-2 block"><GoalBar label={view.spent ? `${fund.name}: ${view.percent} percent of what was saved spent` : `${fund.name}: ${view.percent} percent funded`} percent={view.percent} markerPercent={view.markerPercent} tone={view.spent ? "savings" : "primary"} /></span>
              <span className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span className="min-w-0 truncate">{view.meta}</span>
                <FundStatus text={view.status} behind={view.behind} className="shrink-0" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </FundSection>
  )
}

function OpenEndedSection({ funds, plan, from }: { funds: FundListItem[]; plan: SavingsPlanResponse | null; from: NavTab }) {
  const open = funds.filter((fund) => fund.goal_amount == null)
  if (open.length === 0) return null
  return (
    <FundSection title="Open-ended" aside={open.length}>
      <ul>
        {open.map((fund) => {
          const planned = plannedFor(plan, fund.id)
          return (
            <li key={fund.id} className="border-b border-border/60 last:border-b-0">
              <Link href={withFrom(`/funds/${fund.id}`, from)} aria-label={`Open ${fund.name}`} className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold">{fund.name}</span>
                  <span className="block text-xs text-muted-foreground"><Amount>{planned > 0 ? `${money(planned)} a month` : fund.entries_count === 0 ? "Nothing yet" : "No goal"}</Amount></span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                  <span className="text-[15px] font-semibold tabular-nums text-foreground"><Amount>{money(cents(fund.current_balance))}</Amount></span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </FundSection>
  )
}

function ArchivedList({ funds, from }: { funds: FundListItem[]; from: NavTab }) {
  if (funds.length === 0) return <p className={cn(CARD, "p-5 text-sm text-muted-foreground")}>No archived funds.</p>
  return (
    <FundSection title="Archived" aside={funds.length}>
      <ul>
        {funds.map((fund) => (
          <li key={fund.id} className="border-b border-border/60 last:border-b-0">
            <Link href={withFrom(`/funds/${fund.id}`, from)} aria-label={`Open ${fund.name}`} className="flex min-h-14 items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{fund.name}</span>
                <span className="block text-xs text-muted-foreground"><Amount>{fund.goal_amount == null ? "No goal" : `Goal ${money(cents(fund.goal_amount))}`}</Amount></span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                <span className="text-[15px] font-semibold tabular-nums text-foreground"><Amount>{money(cents(fund.current_balance))}</Amount></span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </FundSection>
  )
}

function FundsEmpty({ plan, month, onCreate }: { plan: SavingsPlanResponse | null; month: string; onCreate: (name?: string) => void }) {
  const budget = plan?.budget.savings_budget == null ? null : cents(plan.budget.savings_budget)
  return (
    <>
      <section aria-label="No funds yet" className={cn(CARD, "px-5 py-6")}>
        <span className="flex size-11 items-center justify-center rounded-full bg-savings/15 text-savings" aria-hidden="true"><PiggyBank className="size-[22px]" /></span>
        <h2 className="mt-3.5 text-xl font-semibold">Give your savings a job</h2>
        <p className="mt-1.5 text-[15px] leading-[21px] text-muted-foreground">A fund holds money for one thing: an emergency cushion, a trip, the next car repair. Add a goal, or leave it open-ended.</p>
        <div className="mt-4 grid gap-2">
          {QUICK_START_FUNDS.map((name) => (
            <button key={name} type="button" onClick={() => onCreate(name)} aria-label={`Start a fund named ${name}`} className="flex h-11 items-center justify-between rounded-xl border border-border bg-background/40 px-3.5 text-left text-[15px] font-medium hover:bg-accent">
              {name}<Plus className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          ))}
        </div>
        <Button className="mt-3.5 h-12 w-full rounded-full text-base" onClick={() => onCreate()}>New fund</Button>
      </section>
      {budget != null && budget > 0 && (
        <p className="px-1 text-[13px] leading-[18px] text-muted-foreground">Your {monthName(month)} Savings budget is <Amount>{money(budget)}</Amount>. Once you have a fund, you can split it across your funds.</p>
      )}
    </>
  )
}

function FundsLoading() {
  return (
    <div className="space-y-3" aria-label="Loading funds">
      <div className={cn(CARD, "h-44 animate-pulse")} />
      <div className={cn(CARD, "h-40 animate-pulse")} />
    </div>
  )
}
