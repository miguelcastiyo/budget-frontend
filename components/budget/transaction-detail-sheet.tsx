"use client"

import { useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { DialogClose, DialogTitle } from "@/components/ui/dialog"
import { ResponsiveDialogFrame, ResponsiveDialogHandle } from "@/components/ui/responsive-dialog"
import { Button } from "@/components/ui/button"
import { formatCurrency, formatCategory, getCategoryColorClass } from "@/lib/formatters"
import { getTagIcon } from "@/lib/tag-icons"
import type { Card, Tag, Transaction } from "@/lib/domain/financial/app-types"
import { ChevronRight, HandCoins, Pencil, PiggyBank, Trash2, X } from "lucide-react"
import { SplitChip, SplitOfLine } from "@/components/budget/split-chip"
import { waitingText } from "@/lib/domain/financial/split"
import { getLocalDateKey } from "@/lib/date-filters"
import type { FundDelete } from "@/lib/domain/financial/fund-paid"
import { formatDateValue } from "@/lib/date-filters"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

interface TransactionDetailSheetProps {
  transaction: Transaction | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onEdit?: (transaction: Transaction) => void
  /** For a purchase a fund paid, whether the money came back to the fund. */
  onDelete: (transactionId: string, fundDelete?: FundDelete) => void
  isDeleting?: boolean
  /** Tag and Card link to those filters when these are given. */
  onFilterTag?: (tag: Tag) => void
  onFilterCard?: (card: Card) => void
  /** "Dining out · 6 this month · $265.30": filters to the tag for the month. */
  moreLikeThis?: { line: string; onSelect: () => void } | null
  /** "Logs on the 27th", for a recurring one; links to Recurring. */
  recurringLine?: string | null
  /** For a split with money owed: opens Mark paid back. */
  onMarkPaidBack?: (transaction: Transaction) => void
}

function formatDate(dateStr: string): string {
  return formatDateValue(dateStr, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  })
}

function Field({ label, children, onClick, href }: { label: string; children: ReactNode; onClick?: () => void; href?: string }) {
  const className = "flex min-h-12 w-full items-center justify-between gap-3 py-1.5 text-left"
  const value = (
    <>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-1 text-[15px] font-medium">
        <span className="truncate text-right">{children}</span>
        {(onClick || href) && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </span>
    </>
  )
  if (href) return <Link href={href} className={className} aria-label={`${label}: ${String(children)}`}>{value}</Link>
  if (onClick) return <button type="button" onClick={onClick} className={cn(className, "cursor-pointer")} aria-label={`Show ${String(children)} transactions`}>{value}</button>
  return <div className={className}>{value}</div>
}

export function TransactionDetailSheet({
  transaction,
  open,
  onOpenChange,
  onEdit,
  onDelete,
  isDeleting = false,
  onFilterTag,
  onFilterCard,
  moreLikeThis,
  recurringLine,
  onMarkPaidBack,
}: TransactionDetailSheetProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  // The id of the transaction whose delete is being confirmed, so the confirm step never carries over to another one.
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null)
  const [fundDelete, setFundDelete] = useState<FundDelete>("returned")

  const handleOpenChange = (next: boolean) => {
    if (!next) setConfirmingDeleteId(null)
    onOpenChange(next)
  }

  if (!transaction) return null
  const confirmingDelete = open && confirmingDeleteId === transaction.id
  const TagIcon = getTagIcon(transaction.tag.name, transaction.tag.icon_key)
  const isRecurring = Boolean(transaction.recurring_expense_id) || transaction.source === "recurring"

  const fundPaid = transaction.fund_paid ?? null
  const hasSplitShare = Boolean(transaction.split && transaction.split.status !== "legacy")
  const handleDelete = () => {
    onDelete(transaction.id, fundPaid ? fundDelete : undefined)
    handleOpenChange(false)
  }

  return (
    <ResponsiveDialogFrame
      open={open}
      onOpenChange={handleOpenChange}
      scrollRef={scrollContainerRef}
      dismissDisabled={isDeleting}
      className="h-auto max-h-[min(calc(100dvh-env(safe-area-inset-top)-0.75rem),46rem)] sm:max-h-[min(90dvh,46rem)] sm:w-[min(calc(100dvw-2rem),32rem)] sm:max-w-[32rem]"
    >
      <div
        ref={scrollContainerRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:px-6 sm:pt-4"
      >
        <ResponsiveDialogHandle className="mt-1 mb-1" />
        <div className="relative pt-1 pb-4 text-center">
          <DialogClose
            disabled={isDeleting}
            className="absolute -left-2 -top-1 inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
          >
            <X className="h-5 w-5" />
            <span className="sr-only">Close</span>
          </DialogClose>
          <div aria-hidden="true" className={cn("mx-auto mt-2 flex size-12 items-center justify-center rounded-[14px]", getCategoryColorClass(transaction.category))}>
            <TagIcon className="size-6 text-white" />
          </div>
          <DialogTitle className="mt-3 text-[17px] font-semibold">{transaction.expense}</DialogTitle>
          <p className="mt-0.5 text-[36px] font-bold leading-10 tracking-tight tabular-nums"><Amount>{formatCurrency(transaction.amount)}</Amount></p>
          <SplitOfLine split={transaction.split} className="text-[13px]" />
          <p className="mt-1 text-[13px] text-muted-foreground">{formatDate(transaction.date)}</p>
        </div>

        <div className="space-y-3 pb-4">
          <div className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card px-4 py-0.5">
            <Field label="Category">{formatCategory(transaction.category)}</Field>
            <Field label="Tag" onClick={onFilterTag ? () => onFilterTag(transaction.tag) : undefined}>{transaction.tag.name}</Field>
            <Field label="Card" onClick={transaction.card && onFilterCard ? () => onFilterCard(transaction.card!) : undefined}>{transaction.card?.name ?? "None"}</Field>
            <Field label="Context">{transaction.context?.name ?? "None"}</Field>
            {!hasSplitShare && <Field label="Split">{transaction.is_split ? "Yes" : "No"}</Field>}
            {isRecurring && <Field label="Recurring" href="/recurring">{recurringLine ?? "Recurring bill"}</Field>}
            {transaction.source === "import" && <Field label="Added">Imported</Field>}
          </div>

          {hasSplitShare && <SplitCard transaction={transaction} onMarkPaidBack={onMarkPaidBack} onChange={onEdit} />}

          {fundPaid && <FundPaidCard transaction={transaction} />}

          {transaction.notes && (
            <div className="rounded-2xl border border-border/70 bg-card px-4 py-3">
              <p className="text-[13px] font-semibold text-muted-foreground">Note</p>
              <p className="mt-1 whitespace-pre-wrap text-[15px] leading-[21px]">{transaction.notes}</p>
            </div>
          )}

          {moreLikeThis && !transaction.is_projected && (
            <button type="button" onClick={moreLikeThis.onSelect} className="flex min-h-[52px] w-full cursor-pointer items-center justify-between rounded-2xl border border-border/70 bg-card px-4 py-2 text-left">
              <span className="min-w-0">
                <span className="block text-[15px] font-medium">More like this</span>
                <span className="block truncate text-xs text-muted-foreground"><Amount>{moreLikeThis.line}</Amount></span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          )}

          {transaction.is_projected && (
            <p className="rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
              Projected recurring commitment. It will become a posted transaction on its due date.
            </p>
          )}

          {/* Actions */}
          {!transaction.is_projected && (confirmingDelete ? (
            <div role="group" aria-label="Confirm delete" className="space-y-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
              <div>
                <p className="font-medium">Delete this transaction?</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  <Amount>{fundPaid ? `${fundPaid.fund_name} paid ${formatCurrency(fundPaid.amount)} for it. Did that money come back?` : "This permanently deletes it and cannot be undone."}</Amount>
                </p>
              </div>
              {fundPaid && (
                <fieldset className="grid gap-2">
                  <legend className="sr-only">Did the money come back?</legend>
                  <DeleteChoice checked={fundDelete === "returned"} onSelect={() => setFundDelete("returned")} label="Yes, or I logged it by mistake" body={`A refund to the account, or a purchase that never happened. ${fundPaid.fund_name} gets the money back.`} />
                  <DeleteChoice checked={fundDelete === "gone"} onSelect={() => setFundDelete("gone")} label="No, the money is gone" body={`${fundPaid.fund_name} keeps the withdrawal, so it still matches your bank.`} />
                </fieldset>
              )}
              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
                <Button type="button" variant="ghost" className="h-12 rounded-xl px-4" disabled={isDeleting} onClick={() => setConfirmingDeleteId(null)}>
                  Cancel
                </Button>
                <Button type="button" variant="destructive" className="h-12 rounded-xl" disabled={isDeleting} onClick={handleDelete}>
                  {isDeleting ? "Deleting..." : "Delete transaction"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2.5 pt-1">
              <Button
                variant="outline"
                className="h-12 flex-1 rounded-full bg-card text-base font-semibold text-destructive hover:text-destructive"
                onClick={() => { setFundDelete("returned"); setConfirmingDeleteId(transaction.id) }}
              >
                <Trash2 className="mr-1 size-[18px]" />
                Delete
              </Button>
              <Button
                className="h-12 flex-[2] rounded-full text-base font-semibold"
                onClick={() => onEdit?.(transaction)}
              >
                <Pencil className="mr-1 size-[18px]" />
                Edit
              </Button>
            </div>
          ))}
        </div>
      </div>
    </ResponsiveDialogFrame>
  )
}

/** A split: what you paid, your share, what's owed and the way to mark it paid back. */
function SplitCard({ transaction, onMarkPaidBack, onChange }: { transaction: Transaction; onMarkPaidBack?: (transaction: Transaction) => void; onChange?: (transaction: Transaction) => void }) {
  const split = transaction.split!
  const owed = split.status === "owed"
  const paidBack = Number(split.paid_back) > 0
  return (
    <section aria-label="Split" className="rounded-2xl border border-border/70 bg-card px-4 pt-3" data-testid="transaction-split">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-muted-foreground"><HandCoins className="size-3.5" aria-hidden="true" />Split</p>
        {owed ? <span className="text-xs text-muted-foreground">{waitingText(transaction.date, getLocalDateKey())}</span> : <SplitChip split={split} />}
      </div>
      <div className="divide-y divide-border/70">
        <Field label="You paid"><Amount>{formatCurrency(split.total)}</Amount></Field>
        <Field label="Your share"><Amount>{formatCurrency(transaction.amount)}</Amount></Field>
        {owed && <Field label="Owed to you"><Amount>{formatCurrency(split.owed)}</Amount></Field>}
        {paidBack && <Field label="Paid back"><Amount>{formatCurrency(split.paid_back)}</Amount></Field>}
        {!owed && !paidBack && <Field label="The rest">Settled</Field>}
      </div>
      {!transaction.is_projected && (
        <div className="flex gap-2 pb-3 pt-1">
          {owed && onMarkPaidBack && <Button type="button" className="h-10 flex-1 rounded-full font-semibold" onClick={() => onMarkPaidBack(transaction)}>Mark paid back</Button>}
          {onChange && <Button type="button" variant="outline" className="h-10 flex-1 rounded-full bg-card font-semibold" onClick={() => onChange(transaction)}>Change split</Button>}
        </div>
      )}
    </section>
  )
}

/** What the fund paid for a purchase, and how much of it reached the budget. */
function FundPaidCard({ transaction }: { transaction: Transaction }) {
  const fundPaid = transaction.fund_paid!
  const paid = Number(fundPaid.amount)
  const amount = Number(transaction.amount)
  const paidBack = Number(fundPaid.paid_back)
  const inBudget = Math.max(amount - paid, 0)
  return (
    <section aria-label={`Paid from ${fundPaid.fund_name}`} className="rounded-2xl border border-border/70 bg-card px-4 pt-3" data-testid="transaction-fund-paid">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-savings"><PiggyBank className="size-3.5" aria-hidden="true" />Paid from {fundPaid.fund_name}</p>
      <div className="divide-y divide-border/70">
        <Field label="The fund paid"><Amount>{formatCurrency(fundPaid.amount)}</Amount></Field>
        {inBudget > 0 && <Field label="In the budget"><Amount>{formatCurrency(inBudget.toFixed(2))}</Amount></Field>}
        {paidBack > 0 && <Field label="Your share"><Amount>{formatCurrency(transaction.amount)}</Amount></Field>}
        {paidBack > 0 && <Field label="Paid back to you"><Amount>{formatCurrency(fundPaid.paid_back)}</Amount></Field>}
      </div>
      <p className="pb-3 text-xs text-muted-foreground">{inBudget > 0 ? "Only the part the fund didn’t pay counts toward the month’s budget." : "Not in the month’s budget. It still shows in Activity and Insights."}</p>
    </section>
  )
}

function DeleteChoice({ checked, onSelect, label, body }: { checked: boolean; onSelect: () => void; label: string; body: string }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-xl border border-border/70 bg-card px-3 py-2.5", checked && "border-foreground/30")}>
      <input type="radio" name="fund-delete" checked={checked} onChange={onSelect} className="mt-0.5 size-5 shrink-0 accent-primary" />
      <span>
        <span className={cn("block text-[15px]", checked ? "font-semibold" : "font-medium")}>{label}</span>
        <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{body}</span>
      </span>
    </label>
  )
}
