"use client"

import { useState } from "react"
import { AmountInput } from "@/components/budget/amount-input"
import { RecurringSplitField } from "./recurring-split-field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import type { Card as CardType, RecurringExpense, Tag } from "@/lib/domain/financial/app-types"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { formatRecurringCommandError } from "../_lib/recurring-errors"
import { centsOrZero } from "@/lib/domain/financial/money"
import {
  addMonths,
  chargeDate,
  editPreview,
  editValuesFrom,
  hasEditChanges,
  money,
  monthLabel,
  monthName,
  recurringAmountInput,
  repeatsLabel,
  saveLabel,
  shortDate,
  startMonthFor,
  type EditValues,
  type StartChoice,
} from "../_lib/recurring-view"
import { CardPicker, CATEGORY_LABELS, CategoryChips, ChoiceCards, DayGrid, FieldRow, TagPicker } from "./recurring-fields"
import { MonthPicker } from "./month-picker"
import { Amount } from "@/components/privacy/amount"
import { useResetOnOpen } from "@/hooks/use-reset-on-open"

type Row = "name" | "repeats" | "category" | "tag" | "card"

/**
 * One Edit (board 3). Starting this month changes the current version; next month or later
 * schedules a change. This month is off once its charge has logged: logged months never change.
 */
export function RecurringEditSheet({
  open,
  item,
  next,
  loggedThisMonth,
  notStarted,
  tags,
  cards,
  onOpenChange,
  onCreateTag,
  onCreateCard,
  onSaved,
}: {
  open: boolean
  item: RecurringExpense | null
  /** A change, pause or resume already scheduled. */
  next: RecurringExpense | null
  loggedThisMonth: boolean
  /** The item starts in a later month: edits change it in place. */
  notStarted: boolean
  tags: Tag[]
  cards: CardType[]
  onOpenChange: (open: boolean) => void
  onCreateTag: (name: string, iconKey: string) => Promise<Tag>
  onCreateCard: (name: string) => Promise<CardType>
  onSaved: () => void
}) {
  const authority = useFinancialAuthority()
  const month = getCurrentMonthKey()
  const [values, setValues] = useState<EditValues | null>(null)
  const [choice, setChoice] = useState<StartChoice>("this")
  const [laterMonth, setLaterMonth] = useState(addMonths(month, 2))
  const [openRow, setOpenRow] = useState<Row | null>(null)
  // What was scheduled when the sheet opened: a save that schedules a change mustn't flip the
  // sheet to "already scheduled" while it closes.
  const [scheduled, setScheduled] = useState<RecurringExpense | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useResetOnOpen(open && item !== null, item?.id, () => {
    if (!item) return
    setValues(editValuesFrom(item))
    setChoice(loggedThisMonth ? "next" : "this")
    setLaterMonth(addMonths(month, 2))
    setOpenRow(null)
    setScheduled(next)
    setError(null)
  })

  if (!item || !values) return null

  const set = (patch: Partial<EditValues>) => setValues((current) => current ? { ...current, ...patch } : current)
  const toggle = (row: Row) => setOpenRow(openRow === row ? null : row)
  const changed = hasEditChanges(item, values)
  // Split: the field holds what you pay; the rule's amount is your share.
  const saved = recurringAmountInput(values.amount, values.split, Boolean(item.split))
  const valid = saved.amountCents > 0 && !saved.error && values.expense.trim() !== "" && values.tag_id !== ""
  const blocked = scheduled !== null
  const startMonth = notStarted ? item.starts_month : startMonthFor(choice, month, laterMonth)
  const amountChanged = saved.amountCents !== centsOrZero(item.amount)
  const dayChanged = values.billing_type !== item.billing_type || (values.billing_type === "day_of_month" && values.billing_day !== item.billing_day)
  const tag = tags.find((candidate) => candidate.id === values.tag_id)
  const card = cards.find((candidate) => candidate.id === values.card_id)

  const save = async () => {
    if (!changed || !valid || blocked) return
    setSaving(true)
    setError(null)
    const input = {
      expense: values.expense.trim(),
      ...saved.input,
      category: values.category,
      tag_id: values.tag_id,
      card_id: values.card_id || null,
      billing_type: values.billing_type,
      billing_day: values.billing_type === "day_of_month" ? values.billing_day : null,
    }
    try {
      if (notStarted || startMonth <= month) await authority.updateRecurringExpense(item.id, input)
      else await authority.scheduleRecurringExpenseChange(item.id, { ...input, effective_month: startMonth })
      onSaved()
    } catch (err) {
      setError(formatRecurringCommandError(err, "Unable to save this change"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Edit ${item.expense}`}
      description={blocked ? undefined : notStarted ? `Starts in ${monthLabel(item.starts_month, month)}.` : "Choose when the change starts."}
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button className="h-12 w-full rounded-xl text-base font-semibold" onClick={() => void save()} disabled={saving || blocked || !changed || !valid}>
            {saving ? "Saving…" : notStarted ? "Save" : saveLabel(startMonth, month)}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {scheduled && (
          <p className="rounded-xl bg-accent px-4 py-3 text-sm">
            A change is scheduled for {monthLabel(scheduled.starts_month, month)}. Undo it first to make another.
          </p>
        )}

        <div className="space-y-1 text-center">
          <AmountInput id="recurring-edit-amount" name="recurring_amount" label={values.split.on ? "Amount you pay" : "Amount"} value={values.amount} onValueChange={(amount) => set({ amount })} />
          {amountChanged && <p className="text-[13px] text-muted-foreground">{values.split.on ? "Your share was" : "Was"} <Amount>{money(centsOrZero(item.amount))}</Amount></p>}
        </div>

        <RecurringSplitField draft={values.split} totalCents={centsOrZero(values.amount)} shareCents={values.split.on ? saved.amountCents || null : null} error={saved.error} onChange={(split) => set({ split })} />

        <div>
          <FieldRow label="Name" value={values.expense || "Add a name"} open={openRow === "name"} onToggle={() => toggle("name")}>
            <Input aria-label="Name" value={values.expense} onChange={(event) => set({ expense: event.target.value })} className="h-11 rounded-xl" />
          </FieldRow>
          <FieldRow label="Repeats" value={repeatsLabel(values)} open={openRow === "repeats"} onToggle={() => toggle("repeats")}>
            <DayGrid billingType={values.billing_type} billingDay={values.billing_day} onChange={(billing_type, billing_day) => set({ billing_type, billing_day })} />
          </FieldRow>
          <FieldRow label="Category" value={CATEGORY_LABELS[values.category]} open={openRow === "category"} onToggle={() => toggle("category")}>
            <CategoryChips value={values.category} onChange={(category) => set({ category })} />
          </FieldRow>
          <FieldRow label="Tag" value={tag?.name ?? "Pick a tag"} open={openRow === "tag"} onToggle={() => toggle("tag")}>
            <TagPicker tags={tags} value={values.tag_id} onChange={(tag_id) => set({ tag_id })} onCreateTag={onCreateTag} />
          </FieldRow>
          <FieldRow label="Card" value={card?.name ?? "No card"} open={openRow === "card"} onToggle={() => toggle("card")}>
            <CardPicker cards={cards} value={values.card_id} onChange={(card_id) => set({ card_id })} onCreateCard={onCreateCard} />
          </FieldRow>
        </div>

        {!notStarted && !blocked && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Starting</p>
            <ChoiceCards
              label="Starting"
              value={choice}
              onChange={setChoice}
              options={[
                { value: "this", title: monthName(month), detail: loggedThisMonth ? "Already logged" : `${shortDate(chargeDate(item, month))} charge`, disabled: loggedThisMonth },
                { value: "next", title: monthName(addMonths(month, 1)), detail: `${shortDate(chargeDate(values, addMonths(month, 1)))} on` },
                { value: "later", title: "Later", detail: choice === "later" ? monthLabel(laterMonth, month) : "Pick a month" },
              ]}
            />
            {choice === "later" && (
              <MonthPicker id="recurring-edit-later" value={laterMonth} onChange={setLaterMonth} placeholder="Pick a month" minMonth={addMonths(month, 1)} className="w-full" />
            )}
            {changed && (amountChanged || dayChanged) && (
              <ul aria-label="What changes" className="divide-y divide-border/60 rounded-xl bg-accent/60 px-4">
                {editPreview(item, { ...values, amount: saved.input.amount }, startMonth, month).map((line) => (
                  <li key={line.label} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="text-muted-foreground">{line.label}</span>
                    <span className="font-semibold tabular-nums"><Amount>{money(line.amountCents)}</Amount></span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[13px] text-muted-foreground">Months already logged never change. If this month’s charge is logged, the change starts next month.</p>
          </div>
        )}
      </div>
    </ResponsiveDialog>
  )
}
