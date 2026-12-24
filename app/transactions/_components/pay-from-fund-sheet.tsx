"use client"

// Pay part of a context (a trip, an event) from a fund: pick the fund, optionally the amount from the
// statement, then the purchases. Picked purchases leave their months' budgets.
import { useEffect, useMemo, useState } from "react"
import { Check, PiggyBank } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { formatCurrency, formatCurrencyCents, getCategoryColorClass } from "@/lib/formatters"
import { getTagIcon } from "@/lib/tag-icons"
import { monthName } from "@/lib/month-labels"
import { shortDate } from "@/lib/domain/financial/taxonomy-usage"
import { fitPicks, leaveBudgetLine, payButtonLabel, payPickCents, pickStatusLine } from "@/lib/domain/financial/fund-paid"
import { parseMoneyCents, parseTypedMoneyCents, TYPED_MONEY_HINT } from "@/lib/domain/financial/money"
import type { FundListItem, Transaction } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

const cents = (value: string | null | undefined) => {
  try { return parseMoneyCents(String(value ?? "0").replace(/[$,\s]/g, "") || "0") } catch { return 0 }
}

interface PayFromFundSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  context: { id: string; name: string }
  today: string
  onPaid: (message: string) => void
}

export function PayFromFundSheet({ open, onOpenChange, context, today, onPaid }: PayFromFundSheetProps) {
  const authority = useFinancialAuthority()
  const [step, setStep] = useState<"fund" | "purchases">("fund")
  const [funds, setFunds] = useState<FundListItem[]>([])
  const [purchases, setPurchases] = useState<Transaction[]>([])
  const [fundId, setFundId] = useState("")
  const [statement, setStatement] = useState("")
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setStep("fund")
    setStatement("")
    setError(null)
    setLoading(true)
    Promise.all([
      authority.getFunds({ status: "active" }),
      authority.getTransactionsPage({ context_ids: context.id, projected: "exclude", sort: "date_asc", page_size: 1000 }, 1),
    ]).then(([fundList, page]) => {
      if (cancelled) return
      const items = (page.items as Transaction[]).filter((item) => item.category !== "savings" && !item.is_projected)
      setFunds(fundList.items)
      setPurchases(items)
      // Change: start on the fund already paying for some of these, with what it pays picked.
      const current = items.find((item) => item.fund_paid)?.fund_paid?.fund_id ?? ""
      setFundId(fundList.items.some((fund) => fund.id === current) ? current : "")
      setPicked(new Set(items.filter((item) => item.fund_paid?.fund_id === current && current).map((item) => item.id)))
    }).catch(() => { if (!cancelled) setError("Couldn’t load your funds and purchases.") })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [authority, context.id, open])

  const fund = funds.find((item) => item.id === fundId) ?? null
  const eligible = useMemo(() => purchases.filter((item) => !item.fund_paid || item.fund_paid.fund_id === fundId), [fundId, purchases])
  const hadPayments = eligible.some((item) => item.fund_paid?.fund_id === fundId)
  const targetCents = statement.trim() ? parseTypedMoneyCents(statement) : null
  const statementInvalid = statement.trim() !== "" && targetCents === null
  // A purchase this fund pays already keeps what it pays (a partial payment, or a payback), so Change only
  // adds and removes purchases.
  const pickCents = (item: Transaction) => payPickCents({ amountCents: cents(item.amount), fundPaidCents: item.fund_paid ? cents(item.fund_paid.amount) : undefined, fundPaidFundId: item.fund_paid?.fund_id ?? null, splitTotalCents: item.split?.total ? cents(item.split.total) : null, splitSettle: item.split?.status === "owed" ? "owed" : null }, fundId)
  const result = fitPicks(eligible.filter((item) => picked.has(item.id)).map((item) => ({ id: item.id, date: item.date, amountCents: pickCents(item) })), targetCents)
  const names = Object.fromEntries(purchases.map((item) => [item.id, item.expense]))
  const status = pickStatusLine(result, names)
  const months = [...new Set(eligible.filter((item) => picked.has(item.id)).map((item) => item.date.slice(0, 7)))].sort().map((month) => monthName(month))
  // What the fund would hold in the app afterwards: its balance plus what it pays now, less the new total.
  const alreadyPaid = eligible.reduce((sum, item) => sum + (item.fund_paid?.fund_id === fundId ? cents(item.fund_paid.amount) : 0), 0)
  const after = fund ? cents(fund.current_balance) + alreadyPaid - result.totalCents : 0
  const cards = [...new Map(eligible.filter((item) => item.card).map((item) => [item.card!.id, item.card!.name])).entries()].slice(0, 3)

  const pickAll = (ids: string[]) => setPicked(new Set(ids))
  const toggle = (id: string) => setPicked((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  const pay = async () => {
    if (!fund) return
    setSaving(true)
    setError(null)
    try {
      await authority.setFundPayments(fund.id, {
        candidates: eligible.map((item) => item.id),
        payments: result.payments.map((item) => ({ transaction_id: item.id, amount: (item.cents / 100).toFixed(2) })),
      })
      onPaid(result.payments.length > 0 ? `${formatCurrencyCents(result.totalCents)} of ${context.name} paid from ${fund.name}.` : `${context.name} is no longer paid from ${fund.name}.`)
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t save. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const canPay = fund !== null && result.status !== "over" && (result.payments.length > 0 || hadPayments)
  const footer = step === "fund" ? (
    <Button type="button" className="h-12 w-full rounded-full text-base font-semibold" disabled={!fund || loading || statementInvalid} onClick={() => setStep("purchases")}>
      Pick the purchases
    </Button>
  ) : (
    <div className="grid gap-2.5">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {fund && after < 0 && result.payments.length > 0 && (
        <p className="text-center text-[13px] text-warning">{fund.name} would be at −<Amount>{formatCurrencyCents(-after)}</Amount> in the app. Its balance there may be behind your bank.</p>
      )}
      {result.payments.length > 0 && <p className="text-center text-[13px] leading-[18px] text-muted-foreground">{leaveBudgetLine(result.payments.length, months)}</p>}
      <Button type="button" className="h-12 w-full rounded-full text-base font-semibold" disabled={!canPay || saving} onClick={() => void pay()}>
        {saving ? "Saving..." : result.payments.length === 0 && hadPayments ? `Stop paying from ${fund?.name ?? "the fund"}` : payButtonLabel(result.totalCents, fund?.name ?? "")}
      </Button>
    </div>
  )

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next) }}
      title={step === "fund" ? "Pay from a fund" : "Pick the purchases"}
      mobileSize="full"
      closeDisabled={saving}
      desktopClassName="sm:w-[min(calc(100dvw-2rem),35rem)] sm:max-w-[35rem]"
      headerClassName="px-4 pb-3 pt-2 sm:px-5 sm:py-4"
      bodyClassName="px-4 py-4 sm:px-5"
      footerClassName="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-5 sm:pt-4"
      footer={footer}
    >
      {loading ? (
        <div aria-busy="true" aria-label="Loading" className="h-48 animate-pulse rounded-2xl bg-card" />
      ) : step === "fund" ? (
        <div className="grid gap-4">
          <p className="px-1 text-[15px]">Which fund paid for part of <span className="font-semibold">{context.name}</span>?</p>
          {funds.length === 0 ? (
            <p className="rounded-2xl border border-border/70 bg-card p-4 text-sm text-muted-foreground">No active funds yet. Make one in Funds first.</p>
          ) : (
            <fieldset className="min-w-0">
              <legend className="sr-only">Fund</legend>
              <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
                {funds.map((item) => (
                  <label key={item.id} className="flex min-h-16 cursor-pointer items-center gap-3 px-4 py-2.5">
                    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-secondary/70"><PiggyBank className="size-[18px]" /></span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[15px]", fundId === item.id ? "font-semibold" : "font-medium")}>{item.name}</span>
                      <span className="block text-xs tabular-nums text-muted-foreground"><Amount>{formatCurrency(item.current_balance)}</Amount><Amount>{item.goal_amount ? ` of ${formatCurrency(item.goal_amount)}` : " · open-ended"}</Amount></span>
                    </span>
                    <input type="radio" name="pay-fund" checked={fundId === item.id} onChange={() => { setFundId(item.id); setPicked(new Set(purchases.filter((purchase) => purchase.fund_paid?.fund_id === item.id).map((purchase) => purchase.id))) }} className="size-5 shrink-0 accent-primary" />
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <label className="grid gap-1.5">
            <span className="px-1 text-[13px] font-semibold text-muted-foreground">How much came out of it? <span className="font-normal">Optional</span></span>
            <Input value={statement} onChange={(event) => setStatement(event.target.value)} inputMode="decimal" placeholder="$0.00" aria-label="Amount from your statement" aria-invalid={statementInvalid} className="h-12 rounded-xl text-base tabular-nums" />
            {statementInvalid
              ? <span className="px-1 text-xs text-destructive">{TYPED_MONEY_HINT}</span>
              : <span className="px-1 text-xs text-muted-foreground">From your statement. The next step checks your picks add up to it.</span>}
          </label>
        </div>
      ) : (
        <div className="grid gap-3.5">
          <div className="grid gap-1 rounded-2xl border border-border/70 bg-card px-4 py-3" data-testid="pay-from-fund-total">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] text-muted-foreground">{result.payments.length} of {eligible.length} picked</span>
              {status && (
                <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", result.status === "match" || result.status === "partial" ? "bg-success/15 text-success" : "bg-warning/15 text-warning")}>
                  {(result.status === "match" || result.status === "partial") && <Check className="size-3" aria-hidden="true" />}
                  {result.status === "partial" ? "Matches your statement" : status}
                </span>
              )}
            </div>
            <p className="text-2xl font-bold tabular-nums">
              <Amount>{formatCurrencyCents(result.totalCents)}</Amount>
              {targetCents !== null && <span className="text-sm font-medium text-muted-foreground"> of <Amount>{formatCurrencyCents(targetCents)}</Amount></span>}
            </p>
            {result.status === "partial" && <p className="text-xs text-muted-foreground">{status?.replace(/^Matches your statement\. /, "")}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <QuickPick onClick={() => pickAll(eligible.map((item) => item.id))}>All</QuickPick>
            <QuickPick onClick={() => pickAll([])}>None</QuickPick>
            {cards.map(([id, name]) => <QuickPick key={id} onClick={() => pickAll(eligible.filter((item) => item.card?.id === id).map((item) => item.id))}>All on {name}</QuickPick>)}
          </div>
          <section aria-label={`${context.name} purchases`} className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
            {purchases.map((item) => {
              const other = item.fund_paid && item.fund_paid.fund_id !== fundId
              const on = picked.has(item.id) && !other
              const Icon = getTagIcon(item.tag.name, item.tag.icon_key)
              return (
                <label key={item.id} className={cn("flex min-h-[60px] items-center gap-3 px-4 py-2.5", other ? "opacity-60" : "cursor-pointer", on && "bg-secondary/50")}>
                  <input type="checkbox" checked={on} disabled={Boolean(other)} onChange={() => toggle(item.id)} aria-label={`${item.expense}, ${formatCurrency(item.amount)}`} className="size-5 shrink-0 accent-primary" />
                  <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-[10px]", getCategoryColorClass(item.category))}><Icon className="size-4 text-white" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{item.expense}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      <Amount>{other ? `Paid from ${item.fund_paid!.fund_name}` : [shortDate(item.date, today), item.tag.name, item.card?.name, !other && item.fund_paid && pickCents(item) !== cents(item.amount) ? `fund pays ${formatCurrencyCents(pickCents(item))}` : null].filter(Boolean).join(" · ")}</Amount>
                    </span>
                  </span>
                  <span className="text-[15px] font-semibold tabular-nums"><Amount>{formatCurrency(item.amount)}</Amount></span>
                </label>
              )
            })}
          </section>
        </div>
      )}
    </ResponsiveDialog>
  )
}

function QuickPick({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="h-9 cursor-pointer rounded-full border border-border bg-card px-3.5 text-sm font-medium">
      {children}
    </button>
  )
}
