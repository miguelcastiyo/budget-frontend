"use client"

// Move money from one fund to another. Only the funds change: nothing reaches Activity or the budget.
import { useEffect, useState } from "react"
import { PiggyBank } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import type { FundListItem } from "@/lib/domain/financial/app-types"
import { parseTypedMoneyCents, TYPED_MONEY_HINT } from "@/lib/domain/financial/money"
import { cn } from "@/lib/utils"
import { cents, money, moveButtonLabel, moveEffect } from "../_lib/fund-copy"
import { Amount } from "@/components/privacy/amount"
import { useResetOnOpen } from "@/hooks/use-reset-on-open"


export function MoveMoneySheet({ open, onOpenChange, fund, onMoved }: { open: boolean; onOpenChange: (open: boolean) => void; fund: { id: string; name: string; current_balance: string }; onMoved: (message: string) => void | Promise<void> }) {
  const financialAuthority = useFinancialAuthority()
  const balanceCents = cents(fund.current_balance)
  const [funds, setFunds] = useState<FundListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [toId, setToId] = useState<string | null>(null)
  const [amount, setAmount] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useResetOnOpen(open, fund.id, () => {
    setLoading(true)
    setError(null)
    setAmount(balanceCents > 0 ? (balanceCents / 100).toFixed(2) : "")
  })

  useEffect(() => {
    if (!open) return
    let cancelled = false
    financialAuthority.getFunds({ status: "active" }).then(
      (response) => {
        if (cancelled) return
        const others = response.items.filter((item) => item.id !== fund.id)
        setFunds(others)
        setToId(others[0]?.id ?? null)
        setLoading(false)
      },
      () => { if (!cancelled) { setError("Couldn’t load your funds."); setLoading(false) } },
    )
    return () => { cancelled = true }
  }, [open, fund.id, financialAuthority])

  const to = funds.find((item) => item.id === toId) ?? null
  const typedCents = parseTypedMoneyCents(amount)
  const invalid = amount.trim() !== "" && typedCents === null
  const amountCents = typedCents ?? 0
  const tooMuch = amountCents > balanceCents
  const canMove = Boolean(to) && amountCents > 0 && !tooMuch && !saving
  const [fromLine, toLine] = to ? moveEffect(fund.name, balanceCents, to.name, cents(to.current_balance), amountCents) : ["", ""]

  const move = async () => {
    if (!to || !canMove) return
    setSaving(true)
    setError(null)
    try {
      await financialAuthority.moveFundMoney(fund.id, to.id, (amountCents / 100).toFixed(2))
      await onMoved(`Moved ${money(amountCents)} to ${to.name}.`)
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t move the money. Try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next) }}
      title="Move money"
      mobileSize="full"
      closeDisabled={saving}
      desktopClassName="sm:w-[min(calc(100dvw-2rem),32rem)] sm:max-w-[32rem]"
      headerClassName="px-4 pb-3 pt-2 sm:px-5 sm:py-4"
      bodyClassName="px-4 py-4 sm:px-5"
      footerClassName="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-5 sm:pt-4"
      footer={
        <div className="grid gap-2.5">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <p className="text-center text-[13px] text-muted-foreground">Only the funds change. Nothing shows in Activity or your budget.</p>
          <Button type="button" className="h-12 w-full rounded-full text-base font-semibold" disabled={!canMove} onClick={() => void move()}>
            {saving ? "Moving..." : moveButtonLabel(amountCents, to?.name ?? null)}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        <div className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-secondary/70"><PiggyBank className="size-[18px]" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted-foreground">From</span>
            <span className="block truncate text-[15px] font-semibold">{fund.name}</span>
          </span>
          <span className="text-[15px] font-semibold tabular-nums"><Amount>{money(balanceCents)}</Amount></span>
        </div>
        <label className="grid gap-1.5">
          <span className="px-1 text-[13px] font-semibold text-muted-foreground">Amount</span>
          <span className="relative">
            <Input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="$0.00" aria-label="Amount to move" aria-invalid={invalid || tooMuch} className="h-12 rounded-xl pr-24 text-base tabular-nums" />
            <button type="button" onClick={() => setAmount((balanceCents / 100).toFixed(2))} className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-xs font-semibold text-muted-foreground">All of it</button>
          </span>
          {invalid && <span className="px-1 text-xs text-destructive">{TYPED_MONEY_HINT}</span>}
          {tooMuch && <span className="px-1 text-xs text-destructive">{fund.name} has only <Amount>{money(balanceCents)}</Amount>.</span>}
        </label>
        {loading ? (
          <div aria-busy="true" aria-label="Loading" className="h-40 animate-pulse rounded-2xl bg-card" />
        ) : funds.length === 0 ? (
          <p className="rounded-2xl border border-border/70 bg-card p-4 text-sm text-muted-foreground">No other active funds. Make one in Funds first.</p>
        ) : (
          <fieldset className="min-w-0">
            <legend className="px-1 pb-1.5 text-[13px] font-semibold text-muted-foreground">To</legend>
            <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
              {funds.map((item) => (
                <label key={item.id} className="flex min-h-16 cursor-pointer items-center gap-3 px-4 py-2.5">
                  <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-secondary/70"><PiggyBank className="size-[18px]" /></span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[15px]", toId === item.id ? "font-semibold" : "font-medium")}>{item.name}</span>
                    <span className="block text-xs tabular-nums text-muted-foreground"><Amount>{money(cents(item.current_balance))}</Amount><Amount>{item.goal_amount ? ` of ${money(cents(item.goal_amount))}` : " · open-ended"}</Amount></span>
                  </span>
                  <input type="radio" name="move-to" checked={toId === item.id} onChange={() => setToId(item.id)} className="size-5 shrink-0 accent-primary" />
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {to && amountCents > 0 && !tooMuch && (
          <p className="px-1 text-[13px] leading-[19px] tabular-nums" data-testid="move-effect">{fromLine}<br />{toLine}</p>
        )}
      </div>
    </ResponsiveDialog>
  )
}

export function ArchiveQuestion({ open, onOpenChange, name, copy, onAnswer }: { open: boolean; onOpenChange: (open: boolean) => void; name: string; copy: { intro: string; move: { label: string; body: string; effect: string }; keep: { label: string; body: string; effect: string } } | null; onAnswer: (answer: "move" | "keep") => void }) {
  // Mounted only while open, so each time starts on "Move it first".
  const [choice, setChoice] = useState<"move" | "keep">("move")
  if (!copy) return null
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Archive ${name}?`}
      mobileSize="compact"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),32rem)] sm:max-w-[32rem]"
      headerClassName="px-4 pb-3 pt-2 sm:px-5 sm:py-4"
      bodyClassName="px-4 py-4 sm:px-5"
      footerClassName="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-5 sm:pt-4"
      footer={<Button type="button" className="h-12 w-full rounded-full text-base font-semibold" onClick={() => onAnswer(choice)}>Continue</Button>}
    >
      <div className="grid gap-4">
        <p className="px-1 text-[15px] leading-[22px]">{copy.intro}</p>
        <fieldset className="min-w-0">
          <legend className="sr-only">The money left</legend>
          <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
            {(["move", "keep"] as const).map((key) => {
              const option = copy[key]
              const on = choice === key
              return (
                <label key={key} className={cn("flex cursor-pointer items-start gap-3 px-4 py-3.5", on && "bg-secondary/50")}>
                  <input type="radio" name="archive-left" checked={on} onChange={() => setChoice(key)} className="mt-0.5 size-5 shrink-0 accent-primary" />
                  <span>
                    <span className={cn("block text-[15px]", on ? "font-semibold" : "font-medium")}>{option.label}</span>
                    <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{option.body}</span>
                    <span className="mt-1.5 block text-xs font-semibold tabular-nums">{option.effect}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        <p className="px-1 text-[13px] text-muted-foreground">Archived funds keep their history. Nothing changes in Activity or your budget.</p>
      </div>
    </ResponsiveDialog>
  )
}
