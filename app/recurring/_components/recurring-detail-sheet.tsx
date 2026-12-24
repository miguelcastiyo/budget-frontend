"use client"

import Link from "next/link"
import { MoreHorizontal, Pause, Pencil, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { cn } from "@/lib/utils"
import { centsOrZero } from "@/lib/domain/financial/money"
import {
  billingDayLabel,
  changeLine,
  money,
  monthLabel,
  monthName,
  nextChargeLabel,
  percentLabel,
  shortDate,
  type SeriesDetail,
} from "../_lib/recurring-view"
import { CATEGORY_LABELS } from "./recurring-fields"
import { Amount } from "@/components/privacy/amount"

function scheduledNote(detail: SeriesDetail, month: string): string {
  const { current, next } = detail
  if (!next) return ""
  if (current.is_active && !next.is_active) return "Nothing logs while it’s paused."
  if (!current.is_active && next.is_active) return `It logs again from ${shortDate(detail.nextCharge?.date ?? next.projected_date_for_month)}.`
  return `${monthName(month)} stays ${money(centsOrZero(current.amount))}.`
}

/** The detail sheet (board 2): next charge, a scheduled change with Undo, details, price history and logged charges. */
export function RecurringDetailSheet({
  open,
  detail,
  busy,
  error,
  onOpenChange,
  onEdit,
  onPause,
  onResume,
  onUndo,
  onMore,
}: {
  open: boolean
  detail: SeriesDetail | null
  busy: boolean
  error: string | null
  onOpenChange: (open: boolean) => void
  onEdit: () => void
  onPause: () => void
  onResume: () => void
  onUndo: () => void
  onMore: () => void
}) {
  const month = getCurrentMonthKey()
  if (!detail) return null
  const { current, next, status } = detail
  const amount = money(centsOrZero(current.amount))
  const canEdit = status !== "ended"
  const canPause = status === "upcoming" || status === "due" || status === "logged"

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={current.expense}
      description={`${CATEGORY_LABELS[current.category]}${current.tag.name ? ` · ${current.tag.name}` : ""}`}
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
            {canEdit ? (
              <Button variant="outline" className="h-12 rounded-xl" onClick={onEdit} disabled={busy}>
                <Pencil className="size-4" aria-hidden="true" />Edit
              </Button>
            ) : <span />}
            {status === "paused" ? (
              <Button variant="outline" className="h-12 rounded-xl" onClick={onResume} disabled={busy || next !== null}>
                <Play className="size-4" aria-hidden="true" />Resume
              </Button>
            ) : canPause ? (
              <Button variant="outline" className="h-12 rounded-xl" onClick={onPause} disabled={busy || next !== null}>
                <Pause className="size-4" aria-hidden="true" />Pause
              </Button>
            ) : <span />}
            <Button variant="outline" size="icon" className="size-12 rounded-xl" onClick={onMore} disabled={busy} aria-label={`More for ${current.expense}`}>
              <MoreHorizontal className="size-5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-[15px]">
          <span className="text-[28px] font-bold tracking-tight tabular-nums"><Amount>{amount}</Amount></span>
          <span className="text-muted-foreground"> every month {billingDayLabel(current)}</span>
        </p>
        {current.split && (
          <p className="-mt-2 text-[13px] text-muted-foreground" data-testid="recurring-split">
            Your share of <Amount>{money(centsOrZero(current.split.total))}</Amount>
            {current.split.settle === "settled" ? " · the rest is settled" : current.split.paid_back_each_month ? " · the rest counts as paid back each month" : " · the rest is owed to you each month"}
          </p>
        )}

        <section aria-label="Next charge" className="flex items-center gap-3 rounded-2xl bg-accent/70 p-3">
          {detail.nextCharge ? (
            <>
              <DateTile date={detail.nextCharge.date} />
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">Next: {nextChargeLabel(detail.nextCharge.date)}</p>
                <p className="text-[13px] text-muted-foreground">Logs itself on the day as a {CATEGORY_LABELS[current.category]} transaction</p>
              </div>
            </>
          ) : (
            <p className="px-1 py-1.5 text-sm text-muted-foreground">
              {status === "paused" ? "Paused. Nothing logs while it’s paused." : `Ended after ${monthLabel(current.ends_month ?? month, month)}. Nothing logs anymore.`}
            </p>
          )}
        </section>

        {next && (
          <section aria-label="Scheduled change" className="flex items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold"><Amount>{changeLine(current, next)}</Amount></p>
              <p className="text-[13px] text-muted-foreground">{scheduledNote(detail, month)}</p>
            </div>
            <Button variant="ghost" className="h-10 shrink-0 rounded-lg font-semibold" onClick={onUndo} disabled={busy}>Undo</Button>
          </section>
        )}

        <dl className="divide-y divide-border/60 rounded-2xl bg-card px-4 shadow-sm">
          <InfoRow label="Category" value={CATEGORY_LABELS[current.category]} />
          <InfoRow label="Tag" value={current.tag.name || "None"} />
          <InfoRow label="Card" value={current.card?.name ?? "No card"} />
          <InfoRow label={detail.notStarted ? "Starts" : "Started"} value={`${monthName(detail.started)} ${detail.started.slice(0, 4)}`} />
        </dl>

        {detail.priceHistory.length > 0 && (
          <section aria-label="Price history" className="rounded-2xl bg-card px-4 pb-1 pt-3 shadow-sm">
            <h3 className="text-[15px] font-semibold">Price history</h3>
            <ul>
              {detail.priceHistory.map((step) => (
                <li key={step.label} className="flex items-center justify-between gap-3 border-b border-border/60 py-2.5 text-sm last:border-b-0">
                  <span className="text-muted-foreground">{step.label}</span>
                  <span className="flex items-baseline gap-2">
                    <span className="font-semibold tabular-nums"><Amount>{money(step.amountCents)}</Amount></span>
                    {step.changePercent !== null && (
                      <span className={cn("text-xs tabular-nums", step.changePercent > 0 ? "text-warning" : "text-success")}>{percentLabel(step.changePercent)}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {detail.logged.length > 0 && (
          <section aria-label="Logged" className="rounded-2xl bg-card px-4 pb-1 pt-3 shadow-sm">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[15px] font-semibold">Logged</h3>
              {current.tag.id && (
                <Link href={`/transactions?tag_id=${encodeURIComponent(current.tag.id)}`} className="text-[13px] font-medium text-muted-foreground hover:text-foreground">
                  {current.tag.name} in Activity
                </Link>
              )}
            </div>
            <ul>
              {detail.logged.map((charge) => (
                <li key={charge.transactionId} className="flex items-center justify-between border-b border-border/60 py-2.5 text-sm last:border-b-0">
                  <span className="text-muted-foreground">{shortDate(charge.date)}</span>
                  <span className="font-semibold tabular-nums"><Amount>{money(charge.amountCents)}</Amount></span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </ResponsiveDialog>
  )
}

export function DateTile({ date, muted = false }: { date: string; muted?: boolean }) {
  return (
    <span aria-hidden="true" className={cn("flex size-11 shrink-0 flex-col items-center justify-center rounded-xl bg-card leading-none shadow-sm", muted && "opacity-60")}>
      <span className="text-[10px] font-semibold tracking-wide text-muted-foreground">{monthName(date.slice(0, 7)).slice(0, 3).toUpperCase()}</span>
      <span className="mt-0.5 text-[17px] font-semibold tabular-nums">{Number(date.slice(8, 10))}</span>
    </span>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-2 text-[15px]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate font-medium">{value}</dd>
    </div>
  )
}
