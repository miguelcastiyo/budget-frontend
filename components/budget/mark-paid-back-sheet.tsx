"use client"

// Money owed on a split came back: how much (all of it or part), when, and, when a fund paid, where it went.
import { useEffect, useState } from "react"
import { AmountInput } from "@/components/budget/amount-input"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { formatCurrency, formatCurrencyCents } from "@/lib/formatters"
import { getLocalDateKey } from "@/lib/date-filters"
import { formatMoneyCents, parseMoneyCents } from "@/lib/domain/financial/money"
import type { FundChange } from "@/lib/domain/financial/fund-paid"
import type { Transaction } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"
import { useResetOnOpen } from "@/hooks/use-reset-on-open"

type When = "today" | "yesterday" | "pick"

function yesterdayKey(today: string): string {
  const [year, month, day] = today.split("-").map(Number)
  return getLocalDateKey(new Date(year, month - 1, day - 1))
}

function errorText(error: unknown): string {
  const detail = error && typeof error === "object" && "details" in error ? (error as { details?: Array<{ field?: string; message?: string }> }).details?.[0] : undefined
  const apiDetail = error && typeof error === "object" && "error" in error ? (error as { error?: { details?: Array<{ message?: string }>; message?: string } }).error : undefined
  const message = detail?.message ?? apiDetail?.details?.[0]?.message
  return message ? `The amount ${message}.` : "Couldn’t save. Try again."
}

export function MarkPaidBackSheet({ transaction, open, onOpenChange, today, onDone }: { transaction: Transaction | null; open: boolean; onOpenChange: (open: boolean) => void; today: string; onDone: (updated: Transaction) => void }) {
  const authority = useFinancialAuthority()
  const [amount, setAmount] = useState("")
  const [when, setWhen] = useState<When>("today")
  const [picked, setPicked] = useState(today)
  const [fundChange, setFundChange] = useState<FundChange>("fund")
  const [fundBalanceCents, setFundBalanceCents] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fundPaid = transaction?.fund_paid ?? null
  const owed = transaction?.split?.status === "owed" ? transaction.split.owed : "0.00"

  useResetOnOpen(open && transaction !== null, transaction?.id, () => {
    setAmount(owed)
    setWhen("today")
    setPicked(today)
    setFundChange("fund")
    setError(null)
    setFundBalanceCents(null)
  })

  const fundId = open ? fundPaid?.fund_id : undefined
  useEffect(() => {
    if (!fundId) return
    let cancelled = false
    authority.getFunds({ status: "all" }).then((funds) => {
      const balance = funds.items.find((item) => item.id === fundId)?.current_balance
      if (!cancelled && balance != null) setFundBalanceCents(parseMoneyCents(balance))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [fundId, transaction?.id, authority])

  if (!transaction) return null
  const owedCents = parseMoneyCents(owed)
  const cents = amount ? parseMoneyCents(amount) : 0
  const tooMuch = cents > owedCents
  const date = when === "today" ? today : when === "yesterday" ? yesterdayKey(today) : picked
  const fundName = fundPaid?.fund_name ?? ""
  const fundPaidCents = fundPaid ? parseMoneyCents(fundPaid.amount) : 0
  const backCents = Math.min(cents, fundPaidCents)

  const save = async () => {
    if (saving || cents <= 0 || tooMuch || !date) return
    setSaving(true)
    setError(null)
    try {
      const updated = await authority.markSplitPaidBack(transaction, { amount: formatMoneyCents(cents), date, ...(fundPaid ? { fund_change: fundChange } : {}) })
      onDone(updated)
      onOpenChange(false)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next) }}
      title="Mark paid back"
      mobileSize="compact"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),32rem)] sm:max-w-[32rem]"
      headerClassName="px-4 pb-3 pt-2 sm:px-5 sm:py-4"
      bodyClassName="px-4 py-4 sm:px-5"
      footerClassName="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-5 sm:pt-4"
      footer={
        <Button type="button" className="h-12 w-full rounded-full text-base font-semibold" disabled={saving || cents <= 0 || tooMuch || !date} onClick={() => void save()} data-testid="paid-back-save">
          <Amount>{saving ? "Saving…" : cents > 0 ? `Mark ${formatCurrencyCents(cents)} paid back` : "Mark paid back"}</Amount>
        </Button>
      }
    >
      <div className="grid gap-4" data-testid="mark-paid-back">
        <p className="px-1 text-[15px] leading-[22px]">{transaction.expense} · <Amount>{formatCurrency(owed)}</Amount> owed to you</p>
        <div className="space-y-1.5">
          <AmountInput id="paid-back-amount" name="paid_back_amount" label="How much came back" value={amount} onValueChange={setAmount} ariaInvalid={tooMuch} ariaDescribedBy={tooMuch ? "paid-back-error" : undefined} />
          <p className="px-1 text-xs text-muted-foreground"><Amount>{cents > 0 && cents < owedCents ? `${formatCurrencyCents(owedCents - cents)} will still be owed.` : "Part of it is fine. The rest stays owed."}</Amount></p>
          {tooMuch && <p id="paid-back-error" role="alert" className="px-1 text-xs text-destructive">That’s more than the <Amount>{formatCurrencyCents(owedCents)}</Amount> owed.</p>}
        </div>
        <div className="space-y-2">
          <p className="px-1 text-xs font-medium text-muted-foreground" id="paid-back-when">When</p>
          <div role="radiogroup" aria-labelledby="paid-back-when" className="flex flex-wrap gap-2">
            {(["today", "yesterday", "pick"] as const).map((key) => (
              <button key={key} type="button" role="radio" aria-checked={when === key} onClick={() => setWhen(key)} className={cn("h-10 cursor-pointer rounded-full border px-3.5 text-sm font-medium", when === key ? "border-primary bg-primary/10 text-foreground" : "border-border/60 text-muted-foreground")}>
                {key === "today" ? "Today" : key === "yesterday" ? "Yesterday" : "Pick a date"}
              </button>
            ))}
          </div>
          {when === "pick" && <input aria-label="Paid back on" type="date" max={today} min={transaction.date} value={picked} onChange={(event) => setPicked(event.target.value)} className="flex h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base" />}
        </div>
        {fundPaid && (
          <fieldset className="min-w-0">
            <legend className="mb-2 px-1 text-xs font-medium text-muted-foreground">{fundName} paid for this. Where did the money go?</legend>
            <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
              {(["fund", "elsewhere"] as const).map((key) => {
                const on = fundChange === key
                const label = key === "fund" ? `Back into ${fundName}` : "I kept it"
                const body = key === "fund" ? `${fundName} paid that much less for this purchase.` : `${fundName} still paid all of it, as your bank shows.`
                const effect = key === "fund" && fundBalanceCents != null && backCents > 0 ? `${fundName}: ${formatCurrencyCents(fundBalanceCents)} → ${formatCurrencyCents(fundBalanceCents + backCents)}` : null
                return (
                  <label key={key} className={cn("flex cursor-pointer items-start gap-3 px-4 py-3.5", on && "bg-secondary/50")}>
                    <input type="radio" name="paid-back-fund" checked={on} onChange={() => setFundChange(key)} className="mt-0.5 size-5 shrink-0 accent-primary" />
                    <span>
                      <span className={cn("block text-[15px]", on ? "font-semibold" : "font-medium")}>{label}</span>
                      <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{body}</span>
                      {effect && <span className="mt-1.5 block text-xs font-semibold tabular-nums">{effect}</span>}
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        )}
        {error && <p role="alert" className="px-1 text-sm text-destructive">{error}</p>}
      </div>
    </ResponsiveDialog>
  )
}
