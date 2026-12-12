"use client"

import { useEffect, useState } from "react"
import { AmountInput } from "@/components/budget/amount-input"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { Textarea } from "@/components/ui/textarea"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { CreateFundRequest, FundDetail, FundListItem, UpdateFundRequest } from "@/lib/domain/financial/app-types"
import { getDefaultFundFormState, getFundFormState, parseAmount, type FundActionMode, type FundFormState } from "../_lib/fund-view"
import { FundTargetMonthPicker } from "./fund-target-month-picker"

export function FundDialog({
  open,
  mode,
  fund,
  onOpenChange,
  onSaved,
  initialName = "",
}: {
  open: boolean
  mode: FundActionMode
  fund: FundListItem | FundDetail | null
  /** Prefills the name when creating, from the quick-start buttons. */
  initialName?: string
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const financialAuthority = useFinancialAuthority()
  const [values, setValues] = useState<FundFormState>(getDefaultFundFormState())
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setValues(fund ? getFundFormState(fund) : { ...getFundFormState(null), name: initialName })
      setError(null)
    }
  }, [open, fund, initialName])

  const submit = async () => {
    if (!values.name.trim()) {
      setError("Fund name is required.")
      return
    }

    const goalAmountValue = parseAmount(values.goal_amount)

    if (goalAmountValue < 0) {
      setError("Goal amount cannot be negative.")
      return
    }

    const goalAmount = goalAmountValue > 0 ? values.goal_amount : null
    const targetMonth = goalAmount ? values.target_month || null : null

    const payload: CreateFundRequest | UpdateFundRequest = {
      name: values.name.trim(),
      goal_amount: goalAmount,
      target_month: targetMonth,
      notes: values.notes.trim() || null,
      ...(mode === "create" ? { starting_balance: values.starting_balance || null } : {}),
    }

    setIsSubmitting(true)
    setError(null)

    try {
      if (mode === "create") {
        await financialAuthority.createFund(payload as CreateFundRequest)
      } else if (fund) {
        await financialAuthority.updateFund(fund.id, payload as UpdateFundRequest)
      }
      onSaved()
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to save fund")
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode === "create" ? "Create fund" : "Edit fund"}
      description={mode === "create" ? "Track dedicated money without creating a new budget bucket." : fund?.name ?? "Fund details"}
      footer={
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="text-sm text-muted-foreground">{error ?? ""}</div>
          <Button className="h-12 rounded-xl px-6" onClick={() => void submit()} disabled={isSubmitting}>
            {isSubmitting ? "Saving..." : mode === "create" ? "Create fund" : "Save changes"}
          </Button>
        </div>
      }
      bodyClassName="space-y-5"
    >
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="fund-name">Name</Label>
          <Input
            id="fund-name"
            value={values.name}
            onChange={(event) => setValues((current) => ({ ...current, name: event.target.value }))}
            placeholder="Vacation, emergency, down payment..."
          />
        </div>

        <div className="grid gap-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">Savings goal</p>
            <span className="text-xs text-muted-foreground">Optional</span>
          </div>

          <div className="grid gap-2">
            <AmountInput
              id="fund-goal"
              name="fund-goal"
              value={values.goal_amount}
              onValueChange={(goal_amount) =>
                setValues((current) => ({
                  ...current,
                  goal_amount,
                  target_month: parseAmount(goal_amount) > 0 ? current.target_month : "",
                }))
              }
              label="Goal amount"
            />
            <p className="text-sm text-muted-foreground">How much do you want to save?</p>
          </div>

          <div className="grid gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <Label htmlFor="fund-target-month">Target month</Label>
              <span className="text-xs text-muted-foreground">Optional</span>
            </div>
            <FundTargetMonthPicker
              value={values.target_month}
              disabled={parseAmount(values.goal_amount) <= 0}
              onChange={(target_month) => setValues((current) => ({ ...current, target_month }))}
            />
            {parseAmount(values.goal_amount) <= 0 ? (
              <p className="text-sm text-muted-foreground">Add a goal amount before choosing a target month.</p>
            ) : null}
          </div>
        </div>

        {mode === "create" ? (
          <div className="grid gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">Starting balance</p>
              <span className="text-xs text-muted-foreground">Optional</span>
            </div>
            <div className="grid gap-2">
              <AmountInput
                id="fund-starting-balance"
                name="fund-starting-balance"
                value={values.starting_balance}
                onValueChange={(starting_balance) => setValues((current) => ({ ...current, starting_balance }))}
                label="Starting balance"
              />
              <p className="text-sm text-muted-foreground">Money you&apos;ve already set aside.</p>
            </div>
          </div>
        ) : null}

        <div className="grid gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor="fund-notes">Notes</Label>
            <span className="text-xs text-muted-foreground">Optional</span>
          </div>
          <Textarea
            id="fund-notes"
            rows={3}
            value={values.notes}
            onChange={(event) => setValues((current) => ({ ...current, notes: event.target.value }))}
            placeholder="Why this fund exists or how you want to use it."
          />
        </div>
      </div>
    </ResponsiveDialog>
  )
}
