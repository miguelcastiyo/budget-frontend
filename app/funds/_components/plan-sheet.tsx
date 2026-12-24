"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import type { SavingsPlanFundItem } from "@/lib/domain/financial/app-types"
import { splitSavings } from "@/lib/domain/financial/savings"
import { useReplaceSavingsPlan, useSavingsPlan } from "@/lib/savings-plan"
import { cn } from "@/lib/utils"
import { cents, money, monthName, monthShort } from "../_lib/fund-copy"
import { GoalBar } from "./fund-parts"
import { Amount } from "@/components/privacy/amount"
import { useResetOnOpen } from "@/hooks/use-reset-on-open"
import { parseTypedMoneyCents } from "@/lib/domain/financial/money"

const STEP = 2500
/** The amount as typed: whole dollars, or with cents when there are any. */
const plainDollars = (valueCents: number) => (valueCents % 100 === 0 ? String(valueCents / 100) : (valueCents / 100).toFixed(2))

/** The plan hint under each fund: what it needs this month, or why there is no number. */
export function planHint(item: SavingsPlanFundItem): string {
  const pace = item.pace
  if (pace.status === "on_track_calculable" && pace.recommended_amount && item.fund.target_month) {
    return `Needs ${money(cents(pace.recommended_amount))} a month for ${monthShort(item.fund.target_month)}`
  }
  if (pace.status === "goal_met") return "Goal reached"
  if (pace.status === "spent") return "Spent as planned"
  if (pace.status === "overdue") return "Target month passed"
  if (pace.status === "no_target") return "No target month"
  return "No goal"
}

/**
 * Plan a month's Savings budget across active funds. The plan is a target: it never moves
 * money. Saving replaces the month's plan.
 */
export function PlanSheet({ open, onOpenChange, month, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; month: string; onSaved?: () => void }) {
  const { data, isLoading, refetch } = useSavingsPlan(month)
  const { replace, isSaving, error } = useReplaceSavingsPlan(month)
  const [draft, setDraft] = useState<Record<string, number>>({})
  const [typed, setTyped] = useState<Record<string, string>>({})

  useEffect(() => {
    if (open) void refetch()
  }, [open, refetch])

  const funds = (data?.funds ?? [])
    .filter((item) => item.fund.status === "active")
    .sort((a, b) => (a.fund.target_month ?? "9999").localeCompare(b.fund.target_month ?? "9999"))
  const fundKey = funds.map((item) => `${item.fund.id}:${item.planned_amount}`).join("|")

  // The saved plan can arrive after the sheet opens; it then replaces the draft too.
  useResetOnOpen(open, fundKey, () => {
    setDraft(Object.fromEntries(funds.map((item) => [item.fund.id, cents(item.planned_amount)])))
    setTyped({})
  })

  const budget = data?.budget.savings_budget == null ? null : cents(data.budget.savings_budget)
  const assigned = Object.values(draft).reduce((sum, value) => sum + value, 0)
  const over = budget == null ? 0 : Math.max(assigned - budget, 0)
  const name = monthName(month)
  const set = (id: string, value: number) => setDraft((current) => ({ ...current, [id]: Math.max(0, value) }))

  const splitForMe = () => {
    if (budget == null) return
    // A fund that was saved up and spent gets nothing from the split.
    const split = splitSavings(budget, funds.filter((item) => item.pace.status !== "spent").map((item) => ({ id: item.fund.id, neededCents: item.pace.status === "on_track_calculable" ? cents(item.pace.recommended_amount) : null })))
    setDraft(Object.fromEntries(funds.map((item) => [item.fund.id, split[item.fund.id] ?? 0])))
    setTyped({})
  }

  const save = async () => {
    if (over > 0) return
    const next = await replace({ allocations: Object.entries(draft).filter(([, value]) => value > 0).map(([fund_id, value]) => ({ fund_id, amount: (value / 100).toFixed(2) })) })
    if (next) {
      onSaved?.()
      onOpenChange(false)
    }
  }

  const editable = Boolean(data?.is_editable) && budget != null && funds.length > 0

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Plan ${name}`}
      description="Split your Savings budget across funds"
      footer={editable ? (
        <div className="grid gap-2">
          {(error || over > 0) && <p className="text-sm text-destructive" role="alert"><Amount>{error ?? `${money(over)} over your ${name} Savings budget`}</Amount></p>}
          <Button className="h-12 rounded-full text-base" disabled={isSaving || over > 0} onClick={() => void save()}>{isSaving ? "Saving..." : "Save plan"}</Button>
        </div>
      ) : undefined}
      bodyClassName="space-y-3"
    >
      {isLoading && !data ? (
        <div className="h-40 animate-pulse rounded-2xl bg-card" />
      ) : budget == null ? (
        <div className="space-y-3 rounded-2xl bg-card p-4 shadow-sm">
          <p className="font-semibold">{name} doesn’t have a budget yet.</p>
          <p className="text-sm text-muted-foreground">Set your monthly Savings amount first, then decide where it goes.</p>
          <Button asChild className="rounded-full"><Link href="/settings/budget">Set budget</Link></Button>
        </div>
      ) : funds.length === 0 ? (
        <p className="rounded-2xl bg-card p-4 text-sm text-muted-foreground shadow-sm">Create a fund first, then plan how much goes to it each month.</p>
      ) : (
        <>
          <section aria-label="Savings budget" className="rounded-2xl bg-card p-4 shadow-sm">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold">Savings budget</span>
              <span className="tabular-nums"><span className="font-semibold"><Amount>{money(assigned)}</Amount></span><span className="text-muted-foreground"> of <Amount>{money(budget)}</Amount> assigned</span></span>
            </div>
            <div className="my-2"><GoalBar label={`${money(assigned)} of ${money(budget)} assigned`} percent={budget ? Math.min(100, Math.round((assigned / budget) * 100)) : 0} tone="savings" size="md" /></div>
            <p className="text-[13px] text-muted-foreground"><Amount>{over > 0 ? `${money(over)} more than the budget.` : `${money(budget - assigned)} left. Unassigned savings stays in your budget.`}</Amount></p>
          </section>

          <ul aria-label="Funds" className="rounded-2xl bg-card px-4 shadow-sm">
            {funds.map((item) => {
              const id = item.fund.id
              const value = draft[id] ?? 0
              const hint = planHint(item)
              const short = item.pace.status === "on_track_calculable" && value < cents(item.pace.recommended_amount)
              return (
                <li key={id} className="flex min-h-[60px] items-center justify-between gap-2 border-b border-border/60 py-2 last:border-b-0">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{item.fund.name}</span>
                    <span className={cn("block text-xs", short ? "text-foreground" : "text-muted-foreground")}>{short && <span className="mr-1 inline-block size-1.5 rounded-full bg-warning align-middle" aria-hidden="true" />}{hint}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <Button type="button" variant="outline" size="icon" className="size-9 rounded-full bg-card" disabled={!editable || value <= 0} aria-label={`Less for ${item.fund.name}`} onClick={() => { set(id, value - STEP); setTyped(({ [id]: _, ...rest }) => rest) }}><Minus className="size-4" /></Button>
                    <span className="relative">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-muted-foreground" aria-hidden="true">$</span>
                      <Input
                        aria-label={`Planned for ${item.fund.name}`}
                        inputMode="decimal"
                        disabled={!editable}
                        className="h-9 w-[84px] rounded-xl pl-5 text-center text-[15px] font-semibold tabular-nums"
                        value={typed[id] ?? plainDollars(value)}
                        // An amount that doesn't parse ("12.345") keeps the last good one and shows red; leaving the field puts that one back.
                        aria-invalid={typed[id] !== undefined && typed[id].trim() !== "" && parseTypedMoneyCents(typed[id]) === null}
                        onBlur={() => setTyped(({ [id]: _, ...rest }) => rest)}
                        onChange={(event) => {
                          const text = event.target.value
                          setTyped((current) => ({ ...current, [id]: text }))
                          const cents = text.trim() === "" ? 0 : parseTypedMoneyCents(text)
                          if (cents !== null) set(id, cents)
                        }}
                      />
                    </span>
                    <Button type="button" variant="outline" size="icon" className="size-9 rounded-full bg-card" disabled={!editable} aria-label={`More for ${item.fund.name}`} onClick={() => { set(id, value + STEP); setTyped(({ [id]: _, ...rest }) => rest) }}><Plus className="size-4" /></Button>
                  </span>
                </li>
              )
            })}
          </ul>

          {editable ? (
            <Button type="button" variant="outline" className="h-9 rounded-full bg-card" onClick={splitForMe}>Split it for me</Button>
          ) : (
            <p className="text-sm text-muted-foreground">{name} is closed, so its plan can’t change.</p>
          )}
        </>
      )}
    </ResponsiveDialog>
  )
}
