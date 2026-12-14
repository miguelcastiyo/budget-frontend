import { BudgetAllocationForm } from "@/components/budget/budget-allocation-form"
import { IncomeBreakdownForm } from "@/components/budget/income-breakdown-form"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import type { BudgetAllocationFormState } from "@/lib/budget-allocation"
import type { IncomeFormState } from "@/lib/income-breakdown"
import { saveLabel, type StartOption } from "@/lib/domain/financial/budget-plan"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

function SheetSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h3 id={id} className="px-1 text-[13px] font-semibold text-muted-foreground">{title}</h3>
      <div className="rounded-2xl border border-border/70 bg-card p-4">{children}</div>
    </section>
  )
}

export function BudgetEditSheet({
  open,
  onOpenChange,
  isSaving,
  incomeForm,
  onIncomeChange,
  allocationForm,
  onAllocationChange,
  income,
  startOptions,
  startMonth,
  onStartMonthChange,
  canSave,
  disabledReason,
  error,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  isSaving: boolean
  incomeForm: IncomeFormState
  onIncomeChange: (value: IncomeFormState) => void
  allocationForm: BudgetAllocationFormState
  onAllocationChange: (value: BudgetAllocationFormState) => void
  income: number
  startOptions: StartOption[]
  startMonth: string
  onStartMonthChange: (month: string) => void
  canSave: boolean
  /** Why Save is disabled, shown above it. */
  disabledReason: string | null
  error: string | null
  onSave: () => void
}) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => { if (!isSaving) onOpenChange(next) }}
      closeDisabled={isSaving}
      title="Edit budget"
      description="Your monthly income, how it splits, and when the change starts."
      desktopClassName="sm:w-[min(calc(100dvw-2rem),36rem)] sm:max-w-[36rem]"
      contentClassName="sm:max-h-[min(90dvh,48rem)]"
      bodyClassName="px-4 pb-6 pt-3 sm:px-6"
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="text-center text-sm text-destructive"><Amount>{error}</Amount></p>}
          {!canSave && disabledReason && !isSaving && (
            <p className="text-center text-[13px] font-semibold text-warning" data-testid="budget-save-reason"><Amount>{disabledReason}</Amount></p>
          )}
          <div className="flex gap-2">
            <Button variant="ghost" className="h-12 flex-1 rounded-full" onClick={() => onOpenChange(false)} disabled={isSaving}>
              Cancel
            </Button>
            <Button
              className={cn("h-12 flex-[2] rounded-full disabled:opacity-100", !canSave && "bg-muted text-muted-foreground hover:bg-muted")}
              onClick={onSave}
              disabled={!canSave}
            >
              {isSaving ? "Saving..." : saveLabel(startMonth)}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <SheetSection id="budget-edit-income" title="Income">
          <IncomeBreakdownForm value={incomeForm} onChange={onIncomeChange} disabled={isSaving} idPrefix="budget-edit-income" />
        </SheetSection>

        <SheetSection id="budget-edit-split" title="Split">
          <BudgetAllocationForm value={allocationForm} income={income} onChange={onAllocationChange} disabled={isSaving} />
        </SheetSection>

        <section className="space-y-1.5">
          <h3 id="budget-edit-starts" className="px-1 text-[13px] font-semibold text-muted-foreground">Starts</h3>
          <div role="radiogroup" aria-labelledby="budget-edit-starts" className="space-y-2">
            {startOptions.map((option) => {
              const checked = option.month === startMonth
              return (
                <label
                  key={option.month}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-2xl bg-card px-3.5 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50",
                    checked ? "border-2 border-primary" : "border border-border/70",
                  )}
                >
                  <input
                    type="radio"
                    name="budget-start"
                    value={option.month}
                    checked={checked}
                    disabled={isSaving}
                    onChange={() => onStartMonthChange(option.month)}
                    className="mt-0.5 size-5 shrink-0 accent-primary"
                  />
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold">{option.label}</span>
                    <span className="mt-0.5 block text-[13px] leading-[17px] text-muted-foreground"><Amount>{option.description}</Amount></span>
                  </span>
                </label>
              )
            })}
          </div>
        </section>
      </div>
    </ResponsiveDialog>
  )
}
