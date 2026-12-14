import { Button } from "@/components/ui/button"
import type { BudgetSettings } from "@/lib/domain/financial/app-types"
import { incomeSourcesLine, longMonth, recurringShareLine } from "@/lib/domain/financial/budget-plan"
import { createBudgetFormState, getAllocationPercent, getAllocationTarget, type AllocationKey } from "@/lib/budget-form"
import { calculateMonthlyIncome } from "@/lib/income-breakdown"
import { formatSavingsCurrency } from "@/lib/formatters"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

const PARTS: { key: AllocationKey; label: string; color: string }[] = [
  { key: "needs", label: "Needs", color: "bg-needs" },
  { key: "wants", label: "Wants", color: "bg-wants" },
  { key: "savings", label: "Savings", color: "bg-savings" },
]

function percentText(value: number): string {
  return `${Math.round(value * 10) / 10}%`
}

export function PlanCard({
  settings,
  sinceMonth,
  nextChange,
  recurringCents,
  onEdit,
}: {
  settings: BudgetSettings
  /** The month the plan shown started in. */
  sinceMonth: string | null
  /** "Goes up to $9,400 in January", when a later change exists. */
  nextChange: string | null
  /** What recurring items take from each part this month; null when unknown. */
  recurringCents: Record<AllocationKey, number> | null
  onEdit: () => void
}) {
  const { incomeForm, allocationForm } = createBudgetFormState(settings)
  const income = calculateMonthlyIncome(incomeForm)
  const parts = PARTS.map((part) => ({
    ...part,
    amount: getAllocationTarget(income, allocationForm, part.key),
    percent: getAllocationPercent(income, allocationForm, part.key),
    recurring: recurringCents ? recurringShareLine(part.key, recurringCents[part.key]) : null,
  }))
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.amount), 0)

  return (
    <section aria-labelledby="budget-plan-heading" className="rounded-2xl border border-border/70 bg-card px-4 pb-4 pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="budget-plan-heading" className="text-[13px] font-medium text-muted-foreground">Monthly income</h2>
        {sinceMonth && <span className="text-xs text-muted-foreground">Since {longMonth(sinceMonth)}</span>}
      </div>
      <p className="mt-1 text-[40px] font-bold leading-[44px] tracking-tight tabular-nums" data-testid="budget-income"><Amount>{formatSavingsCurrency(income)}</Amount></p>
      <p className="mt-1 text-[13px] text-muted-foreground"><Amount>{incomeSourcesLine(settings)}</Amount></p>

      <div aria-hidden="true" className="mb-1.5 mt-4 flex h-3 gap-[3px] overflow-hidden rounded-full bg-muted">
        {parts.map((part) => (
          <span key={part.key} className={part.color} style={{ width: `${total > 0 ? (Math.max(0, part.amount) / total) * 100 : 0}%` }} />
        ))}
      </div>

      <ul className="divide-y divide-border/70">
        {parts.map((part) => (
          <li key={part.key} className="flex min-h-[58px] items-center gap-3 py-2" data-testid={`budget-part-${part.key}`}>
            <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-[3px]", part.color)} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">
                {part.label} <span className="font-medium text-muted-foreground">{percentText(part.percent)}</span>
              </span>
              {part.recurring && <span className="mt-0.5 block truncate text-xs text-muted-foreground"><Amount>{part.recurring}</Amount></span>}
            </span>
            <span className="text-base font-semibold tabular-nums"><Amount>{formatSavingsCurrency(part.amount)}</Amount></span>
          </li>
        ))}
      </ul>

      <div className="mt-1 flex items-center gap-3 border-t border-border/70 pt-3.5">
        <p className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-warning" data-testid="budget-next-change">
          <Amount>{nextChange}</Amount>
        </p>
        <Button type="button" className="h-11 shrink-0 rounded-full px-5" onClick={onEdit}>Edit</Button>
      </div>
    </section>
  )
}
