"use client"

import { useEffect, useState } from "react"
import { AmountInput } from "@/components/budget/amount-input"
import { RecurringSplitField } from "./recurring-split-field"
import { EMPTY_SPLIT_DRAFT, type SplitDraft } from "@/lib/domain/financial/split"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import type { Card as CardType, Category, RecurringBillingType, Tag } from "@/lib/domain/financial/app-types"
import { getCurrentMonthKey } from "@/lib/date-filters"
import type { RecurringPrefill } from "@/lib/recurring-prefill"
import { formatRecurringCommandError } from "../_lib/recurring-errors"
import { centsOrZero } from "@/lib/domain/financial/money"
import { addLabel, addMonths, billingDayLabel, chargeDate, defaultFirstCharge, monthName, recurringAmountInput, shortDate } from "../_lib/recurring-view"
import { CardPicker, CategoryChips, ChoiceCards, DayGrid, FieldRow, TagPicker } from "./recurring-fields"
import { useResetOnOpen } from "@/hooks/use-reset-on-open"

interface Values {
  amount: string
  expense: string
  billing_type: RecurringBillingType
  billing_day: number | null
  first: "this" | "next"
  category: Category
  tag_id: string
  card_id: string
  split: SplitDraft
}

function initialValues(prefill: Partial<RecurringPrefill> | null, tags: Tag[]): Values {
  const month = getCurrentMonthKey()
  const day = prefill?.billing_day ? Number(prefill.billing_day) : null
  const billing = { billing_type: "day_of_month" as const, billing_day: day }
  return {
    amount: prefill?.amount ?? "",
    expense: prefill?.expense ?? "",
    ...billing,
    first: prefill?.starts_month ? (prefill.starts_month > month ? "next" : "this") : day ? defaultFirstCharge(billing) : "this",
    category: prefill?.category ?? "needs",
    tag_id: prefill?.tag_id && tags.some((tag) => tag.id === prefill.tag_id) ? prefill.tag_id : tags[0]?.id ?? "",
    card_id: prefill?.card_id ?? "",
    split: EMPTY_SPLIT_DRAFT,
  }
}

/** New recurring (board 4): amount, name, a day grid, the first charge, category, tag and card. */
export function RecurringNewSheet({
  open,
  prefill,
  tags,
  cards,
  onOpenChange,
  onCreateTag,
  onCreateCard,
  onSaved,
}: {
  open: boolean
  prefill: Partial<RecurringPrefill> | null
  tags: Tag[]
  cards: CardType[]
  onOpenChange: (open: boolean) => void
  onCreateTag: (name: string, iconKey: string) => Promise<Tag>
  onCreateCard: (name: string) => Promise<CardType>
  onSaved: () => void
}) {
  const authority = useFinancialAuthority()
  const [values, setValues] = useState<Values>(() => initialValues(prefill, tags))
  const [firstTouched, setFirstTouched] = useState(false)
  const [openRow, setOpenRow] = useState<"tag" | "card" | null>(null)
  const [attempted, setAttempted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const month = getCurrentMonthKey()
  const next = addMonths(month, 1)

  // Tags arrive after the sheet can open; only the opening resets the form.
  useResetOnOpen(open, prefill, () => {
    setValues(initialValues(prefill, tags))
    setFirstTouched(Boolean(prefill?.starts_month))
    setOpenRow(null)
    setAttempted(false)
    setError(null)
  })

  useEffect(() => {
    if (!values.tag_id && tags[0]) setValues((current) => current.tag_id ? current : { ...current, tag_id: tags[0].id })
  }, [tags, values.tag_id])

  const set = (patch: Partial<Values>) => setValues((current) => ({ ...current, ...patch }))
  const hasDay = values.billing_type === "last_day" || values.billing_day !== null
  const saved = recurringAmountInput(values.amount, values.split, false)
  const problems = {
    amount: centsOrZero(values.amount) <= 0 ? "Add an amount." : saved.error ?? (saved.amountCents <= 0 ? "Enter your share." : null),
    expense: !values.expense.trim() ? "Add a name." : null,
    day: !hasDay ? "Pick a day." : null,
    tag: !values.tag_id ? "Pick a tag." : null,
  }
  const valid = !Object.values(problems).some(Boolean)
  const thisDate = hasDay ? chargeDate(values, month) : null
  const nextDate = hasDay ? chargeDate(values, next) : null
  const tag = tags.find((item) => item.id === values.tag_id)
  const card = cards.find((item) => item.id === values.card_id)

  const pickDay = (billing_type: RecurringBillingType, billing_day: number | null) => {
    set({ billing_type, billing_day, ...(firstTouched ? {} : { first: defaultFirstCharge({ billing_type, billing_day }) }) })
  }

  const save = async () => {
    if (!valid) { setAttempted(true); return }
    setSaving(true)
    setError(null)
    try {
      await authority.createRecurringExpense({
        expense: values.expense.trim(),
        ...saved.input,
        category: values.category,
        tag_id: values.tag_id,
        card_id: values.card_id || null,
        billing_type: values.billing_type,
        billing_day: values.billing_type === "day_of_month" ? values.billing_day : null,
        starts_month: values.first === "this" ? month : next,
        ends_month: null,
        is_active: true,
      })
      onSaved()
    } catch (err) {
      setError(formatRecurringCommandError(err, "Unable to add this item"))
    } finally {
      setSaving(false)
    }
  }

  const problem = (text: string | null) => attempted && text ? <p className="text-xs text-destructive">{text}</p> : null

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="New recurring"
      description="A bill or transfer that logs itself each month."
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button className="h-12 w-full rounded-xl text-base font-semibold" onClick={() => void save()} disabled={saving} aria-disabled={!valid}>
            {saving ? "Adding…" : addLabel(saved.input.amount)}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="space-y-1">
          <AmountInput id="recurring-new-amount" name="recurring_amount" label={values.split.on ? "Amount you pay" : "Amount"} value={values.amount} onValueChange={(amount) => set({ amount })} ariaInvalid={attempted && !!problems.amount} />
          <div className="text-center">{problem(problems.amount)}</div>
        </div>

        <RecurringSplitField draft={values.split} totalCents={centsOrZero(values.amount)} shareCents={values.split.on ? saved.amountCents || null : null} error={saved.error} onChange={(split) => set({ split })} />

        <div className="space-y-2">
          <Label htmlFor="recurring-new-name">Name</Label>
          <Input id="recurring-new-name" value={values.expense} onChange={(event) => set({ expense: event.target.value })} placeholder="Rent, phone, gym…" className="h-11 rounded-xl" aria-invalid={attempted && !!problems.expense} />
          {problem(problems.expense)}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{hasDay ? `Every month ${billingDayLabel(values)}` : "Every month on…"}</p>
          <DayGrid billingType={values.billing_type} billingDay={values.billing_day} onChange={pickDay} />
          {problem(problems.day)}
        </div>

        {hasDay && thisDate && nextDate && (
          <div className="space-y-2">
            <p className="text-sm font-medium">First charge</p>
            <ChoiceCards
              label="First charge"
              value={values.first}
              onChange={(first) => { setFirstTouched(true); set({ first }) }}
              options={[
                { value: "this", title: shortDate(thisDate), detail: "this month" },
                { value: "next", title: shortDate(nextDate), detail: "next month" },
              ]}
            />
            {values.first === "this" && (
              <p className="text-[13px] text-muted-foreground">Already paid it this month? Start in {monthName(next)} so it isn’t counted twice.</p>
            )}
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm font-medium">Category</p>
          <CategoryChips value={values.category} onChange={(category) => set({ category })} />
        </div>

        <div>
          <FieldRow label="Tag" value={tag?.name ?? "Pick a tag"} open={openRow === "tag"} onToggle={() => setOpenRow(openRow === "tag" ? null : "tag")}>
            <TagPicker tags={tags} value={values.tag_id} onChange={(tag_id) => set({ tag_id })} onCreateTag={onCreateTag} />
          </FieldRow>
          {problem(problems.tag)}
          <FieldRow label="Card" value={card?.name ?? "No card"} open={openRow === "card"} onToggle={() => setOpenRow(openRow === "card" ? null : "card")}>
            <CardPicker cards={cards} value={values.card_id} onChange={(card_id) => set({ card_id })} onCreateCard={onCreateCard} />
          </FieldRow>
        </div>
      </div>
    </ResponsiveDialog>
  )
}
