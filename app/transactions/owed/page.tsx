"use client"

// Owed to you: every split purchase with money still owed, oldest first, across months. Mark one paid back,
// or select several and mark them all paid back in full on one date. Below, what came back in the last 30 days.
import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Check, ChevronRight } from "lucide-react"
import { Header } from "@/components/layout/header"
import { SubpageHeader, useNavOrigin } from "@/components/layout/subpage-header"
import { tabBack, withFrom } from "@/lib/navigation/origin"
import { BottomNav, FloatingAddButton } from "@/components/layout/bottom-nav"
import { Button } from "@/components/ui/button"
import { MarkPaidBackSheet } from "@/components/budget/mark-paid-back-sheet"
import { SplitChip } from "@/components/budget/split-chip"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { getLocalDateKey } from "@/lib/date-filters"
import { shortDate } from "@/lib/domain/financial/activity"
import { daysBetween, oldSplitsLine, owedSummaryLine } from "@/lib/domain/financial/split"
import { formatMoneyCents, parseMoneyCents } from "@/lib/domain/financial/money"
import type { OwedSplits } from "@/lib/domain/financial/view-models"
import type { Transaction } from "@/lib/domain/financial/app-types"
import { formatCurrency, formatCurrencyCents } from "@/lib/formatters"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

function OwedRowItem({ transaction, today, selecting, checked, onToggle, onPaidBack }: { transaction: Transaction; today: string; selecting: boolean; checked: boolean; onToggle: () => void; onPaidBack: () => void }) {
  const days = daysBetween(transaction.date, today)
  const meta = [shortDate(transaction.date), transaction.context?.name, `${days} ${days === 1 ? "day" : "days"}`].filter(Boolean).join(" · ")
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{transaction.expense}</span>
        <span className="block truncate text-xs text-muted-foreground">{meta}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[15px] font-semibold tabular-nums"><Amount>{formatCurrency(transaction.split?.owed ?? "0.00")}</Amount></span>
        <span className="block text-[11px] tabular-nums text-muted-foreground">of <Amount>{formatCurrency(transaction.split?.total ?? "0.00")}</Amount></span>
      </span>
    </>
  )
  if (selecting) {
    return (
      <button type="button" role="checkbox" aria-checked={checked} onClick={onToggle} className={cn("flex min-h-[60px] w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left", checked && "bg-secondary/70")} data-testid="owed-row">
        <span aria-hidden="true" className={cn("flex size-[22px] shrink-0 items-center justify-center rounded-[7px]", checked ? "bg-primary text-primary-foreground" : "border-2 border-muted-foreground/40")}>
          {checked && <Check className="size-3.5" strokeWidth={3} />}
        </span>
        {body}
      </button>
    )
  }
  return (
    <div className="flex min-h-[60px] items-center gap-3 px-4 py-2.5" data-testid="owed-row">
      {body}
      <Button type="button" variant="outline" size="sm" className="shrink-0 rounded-full bg-card" onClick={onPaidBack} aria-label={`Mark ${transaction.expense} paid back`}>Paid back</Button>
    </div>
  )
}

export default function OwedPage() {
  // Owed to you opens from Activity, or from Overview's To do; it belongs to that tab.
  const origin = useNavOrigin("activity")
  const financialAuthority = useFinancialAuthority()
  const today = getLocalDateKey()
  const [owed, setOwed] = useState<OwedSplits | null>(null)
  const [oldCount, setOldCount] = useState(0)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [paidBackFor, setPaidBackFor] = useState<Transaction | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)

  const load = useCallback(async () => {
    try {
      setOwed(await financialAuthority.getOwedSplits())
      setOldCount((await financialAuthority.getOldSplits()).length)
    } catch {
      setOwed(null)
    }
  }, [financialAuthority])

  useEffect(() => { if (financialAuthority.isUnlocked) void load() }, [financialAuthority.isUnlocked, load])

  const toggle = (id: string) => setSelected((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const picked = owed ? owed.waiting.filter((item) => selected.has(item.id)) : []
  const pickedCents = picked.reduce((sum, item) => sum + parseMoneyCents(item.split?.owed ?? "0"), 0)

  const markSelected = async () => {
    if (saving || picked.length === 0) return
    setSaving(true)
    try {
      await financialAuthority.markSplitsPaidBack(picked, today)
      setMessage({ text: `${picked.length} ${picked.length === 1 ? "split" : "splits"} marked paid back · ${formatCurrencyCents(pickedCents)}`, failed: false })
      setSelecting(false)
      setSelected(new Set())
      await load()
    } catch {
      setMessage({ text: "Couldn’t mark them paid back. Try again.", failed: true })
    } finally {
      setSaving(false)
    }
  }

  const waiting = owed?.waiting ?? []
  const recent = owed?.recent ?? []

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <Header activeTab={origin} />
      <main className="mx-auto max-w-lg space-y-3 px-4 pt-standalone-safe-top pb-8">
        <SubpageHeader
          back={tabBack(origin)}
          title="Owed to you"
          action={waiting.length > 1 && (
            <button type="button" onClick={() => { setSelecting((value) => !value); setSelected(new Set()) }} className="h-11 cursor-pointer px-1 text-sm font-semibold">
              {selecting ? "Cancel" : "Select several"}
            </button>
          )}
        />
        <section aria-label="Owed to you" className="rounded-2xl border border-border/70 bg-card px-4 py-4" data-testid="owed-summary">
          <p className="text-[13px] font-medium text-muted-foreground">In total</p>
          <p className="mt-1 text-[34px] font-bold leading-[38px] tracking-tight tabular-nums"><Amount>{formatCurrencyCents(owed?.summary.totalCents ?? 0)}</Amount></p>
          <p className="mt-1 text-[13px] text-muted-foreground">{owed && owed.summary.count > 0 ? owedSummaryLine(owed.summary) : "Nothing is waiting. Split a purchase to keep track of what you’re owed."}</p>
        </section>

        {message && (
          <p role={message.failed ? "alert" : "status"} className={cn("rounded-2xl border px-4 py-3 text-sm", message.failed ? "border-destructive/30 bg-destructive/5" : "border-border/70 bg-card")} data-testid="owed-message">{message.text}</p>
        )}

        {oldCount > 0 && (
          <Link href={withFrom("/transactions/splits", origin)} className="flex min-h-12 items-center justify-between rounded-2xl border border-border/70 bg-card px-4 text-[13px]" data-testid="owed-old-splits">
            <span><span className="font-semibold">{oldSplitsLine(oldCount)}</span><span className="text-muted-foreground"> · Finish</span></span>
            <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </Link>
        )}

        {waiting.length > 0 && (
          <section aria-label="Waiting" className="overflow-hidden rounded-2xl border border-border/70 bg-card">
            <h2 className="bg-secondary/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">Waiting</h2>
            <div className="divide-y divide-border/70">
              {waiting.map((item) => (
                <OwedRowItem key={item.id} transaction={item} today={today} selecting={selecting} checked={selected.has(item.id)} onToggle={() => toggle(item.id)} onPaidBack={() => setPaidBackFor(item)} />
              ))}
            </div>
          </section>
        )}

        {recent.length > 0 && (
          <section aria-label="Paid back recently" className="overflow-hidden rounded-2xl border border-border/70 bg-card">
            <h2 className="bg-secondary/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">Paid back recently</h2>
            <div className="divide-y divide-border/70">
              {recent.map((item) => (
                <div key={item.id} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{item.expense}</span>
                    <span className="block truncate text-xs text-muted-foreground">{shortDate(item.date)} · your share <Amount>{formatCurrency(item.amount)}</Amount></span>
                  </span>
                  <SplitChip split={item.split} />
                </div>
              ))}
            </div>
          </section>
        )}
        {selecting && <div aria-hidden="true" className="h-24" />}
      </main>

      {selecting ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <div className="mx-auto flex max-w-lg items-center gap-3">
            <p className="min-w-0 flex-1 text-sm text-muted-foreground"><Amount>{picked.length ? `${picked.length} selected · ${formatCurrencyCents(pickedCents)}` : "Tap splits to select them"}</Amount></p>
            <Button type="button" className="h-11 rounded-full px-5 font-semibold" disabled={picked.length === 0 || saving} onClick={() => void markSelected()}>
              {saving ? "Saving…" : "Mark paid back today"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <FloatingAddButton />
          <BottomNav activeTab={origin} />
        </>
      )}

      <MarkPaidBackSheet
        transaction={paidBackFor}
        open={!!paidBackFor}
        onOpenChange={(open) => { if (!open) setPaidBackFor(null) }}
        today={today}
        onDone={(updated) => {
          const cents = parseMoneyCents(paidBackFor?.split?.owed ?? "0") - parseMoneyCents(updated.split?.owed ?? "0")
          setMessage({ text: `${updated.expense} · ${formatCurrency(formatMoneyCents(cents))} paid back`, failed: false })
          void load()
        }}
      />
    </div>
  )
}
