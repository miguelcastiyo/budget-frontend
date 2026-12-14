"use client"

import { useEffect, useState } from "react"
import { format } from "date-fns"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import type { InsightsTagDetailResponse } from "@/lib/domain/financial/app-types"
import { parseIsoDate } from "@/lib/date-filters"
import { cn } from "@/lib/utils"
import { compareWithUsual, monthShortLabel, tagReasonText } from "../_lib/insights-copy"
import { amountOf, money } from "./insights-section"
import { Amount } from "@/components/privacy/amount"
import { useHideAmounts } from "@/components/privacy/hide-amounts-provider"

const CHART_HEIGHT = 112

export interface TagDetailTarget { tagId: string; name: string }

/** One tag over the period: how it compares with usual, why, month by month, and its transactions. */
export function TagDetailSheet({ target, from, to, onClose }: { target: TagDetailTarget | null; from: string; to: string; onClose: () => void }) {
  const authority = useFinancialAuthority()
  const [detail, setDetail] = useState<InsightsTagDetailResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = target ? `${target.tagId}|${from}|${to}` : null
  const shown = detail && target && `${detail.tag_id}|${detail.date_from}|${detail.date_to}` === key ? detail : null

  useEffect(() => {
    if (!target) return
    let cancelled = false
    authority.getInsightsTag(target.tagId, from, to)
      .then((response) => { if (!cancelled) { setDetail(response); setError(null) } })
      .catch(() => { if (!cancelled) setError("This tag could not load.") })
    return () => { cancelled = true }
  }, [authority, target, from, to])

  return (
    <ResponsiveDialog
      open={target !== null}
      onOpenChange={(open) => { if (!open) onClose() }}
      title={target?.name ?? ""}
      description={shown ? `${money(shown.spend)} · ${shown.transactions_count} transaction${shown.transactions_count === 1 ? "" : "s"}` : undefined}
      mobileSize="compact"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),36rem)] sm:max-w-[36rem]"
      bodyClassName="pb-6"
    >
      {!shown ? (
        error ? <p className="text-sm text-destructive">{error}</p> : <div className="flex justify-center py-10"><Spinner className="size-5" /></div>
      ) : (
        <TagDetailBody detail={shown} />
      )}
    </ResponsiveDialog>
  )
}

function TagDetailBody({ detail }: { detail: InsightsTagDetailResponse }) {
  const { label } = useHideAmounts()
  const spend = amountOf(detail.spend)
  const usual = detail.usual_spend == null ? null : amountOf(detail.usual_spend)
  const comparison = usual == null ? null : compareWithUsual(spend, usual)
  const months = detail.months
  const usualMonth = detail.usual_month == null ? null : amountOf(detail.usual_month)
  const scale = Math.max(...months.map((month) => amountOf(month.spend)), usualMonth ?? 0)
  const columns = { gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }

  return (
    <div className="space-y-4">
      {comparison && usual != null && (
        <div className="rounded-2xl bg-secondary/60 p-4">
          <p className="text-[15px] leading-snug">
            {comparison.kind === "same" ? (
              <>About your usual (<Amount>{money(usual)}</Amount>).</>
            ) : (
              <>
                <span className={cn("font-semibold tabular-nums", comparison.kind === "less" ? "text-success" : "text-destructive")}><Amount>{money(comparison.amount)}</Amount> {comparison.kind}</span>{" "}
                than your usual (<Amount>{money(usual)}</Amount>).
              </>
            )}
          </p>
          {detail.reason && <p className="mt-1.5 text-sm text-muted-foreground">{tagReasonText(detail.reason)}</p>}
        </div>
      )}

      <section aria-label="Month by month">
        <h3 className="text-sm font-semibold">Month by month</h3>
        <div role="img" aria-label={label(months.map((month) => `${monthShortLabel(month.month)} ${money(month.spend)}`).join(", "))} className="mt-3">
          <div className="relative grid items-end gap-2.5" style={{ ...columns, height: CHART_HEIGHT }}>
            {usualMonth != null && scale > 0 && (
              <span className="absolute inset-x-0 h-0 border-t-[1.5px] border-dashed border-muted-foreground/70" style={{ bottom: (usualMonth / scale) * CHART_HEIGHT }} aria-hidden="true" />
            )}
            {months.map((month) => (
              <span
                key={month.month}
                className={cn("rounded-t-md rounded-b-[2px]", month.in_progress ? "bg-primary" : "bg-primary/30")}
                style={{ height: scale > 0 ? (amountOf(month.spend) / scale) * CHART_HEIGHT : 0 }}
              />
            ))}
          </div>
          <div className="mt-1.5 grid gap-2.5" style={columns} aria-hidden="true">
            {months.map((month) => (
              <span key={month.month} className={cn("text-center text-[11px] leading-[14px] tabular-nums", month.in_progress ? "font-semibold" : "text-muted-foreground")}>
                {monthShortLabel(month.month)}<br /><Amount>{money(Math.round(amountOf(month.spend)))}</Amount>
              </span>
            ))}
          </div>
        </div>
        {usualMonth != null && (
          <p className="mt-2.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="w-3.5 border-t-[1.5px] border-dashed border-muted-foreground/70" aria-hidden="true" />
            Your usual for a whole month: <Amount>{money(Math.round(usualMonth))}</Amount>
          </p>
        )}
      </section>

      <section aria-label="Transactions">
        <h3 className="text-sm font-semibold">Transactions</h3>
        {detail.transactions.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">None in this period.</p>
        ) : (
          <ul className="mt-1">
            {detail.transactions.map((item) => (
              <li key={item.transaction_id} className="flex min-h-[52px] items-center justify-between gap-3 border-b border-border/60 py-1.5 last:border-b-0">
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-medium">{item.expense}</span>
                    {item.is_large && <span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-foreground">Large</span>}
                    {item.is_recurring && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Bill</span>}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {format(parseIsoDate(item.date) ?? new Date(`${item.date}T00:00:00`), "MMM d")}{item.card_name ? ` · ${item.card_name}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-[15px] font-semibold tabular-nums"><Amount>{money(item.amount)}</Amount></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
