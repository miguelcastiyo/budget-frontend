"use client"

import { useEffect, useRef, useState } from "react"
import { FormChipRail } from "@/components/budget/form-chip-rail"
import { Label } from "@/components/ui/label"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import type { FundListItem } from "@/lib/domain/financial/app-types"
import { parseMoneyCents } from "@/lib/domain/financial/money"
import { formatSavingsCurrency } from "@/lib/formatters"

/** The Add sheet remembers the last fund picked for Savings on this device, like its mode. Only the fund's opaque id is stored. */
const LAST_FUND_KEY = "budget.add-sheet-fund"
export function readLastFund(): string {
  try { return window.localStorage.getItem(LAST_FUND_KEY) ?? "" } catch { return "" }
}
export function rememberLastFund(fundId: string) {
  try { window.localStorage.setItem(LAST_FUND_KEY, fundId) } catch { /* Private browsing: remembered for this page only. */ }
}

const cents = (value: string | null | undefined) => { try { return value ? parseMoneyCents(value) : 0 } catch { return 0 } }

/**
 * Which fund a Savings transaction goes to. For a new transaction it starts on the last pick;
 * for an edit, on the fund the transaction already added money to. Spending paid from a fund
 * keeps its fund and is only shown, not changed here.
 */
export function useTransactionFund({ open, transactionId }: { open: boolean; transactionId: string | null }) {
  const financialAuthority = useFinancialAuthority()
  const [funds, setFunds] = useState<FundListItem[]>([])
  const [fundId, setFundId] = useState("")
  const [initialFundId, setInitialFundId] = useState("")
  const [paidFrom, setPaidFrom] = useState<string | null>(null)
  // The starting pick is set once per opening. Later reloads (another write in the sheet, such as
  // a new tag, gives the authority a new identity) refresh the list but keep the person's pick.
  const initializedFor = useRef<string | null>(null)

  useEffect(() => {
    if (!open) { initializedFor.current = null; return }
    if (financialAuthority.isLoading) return
    let cancelled = false
    Promise.all([financialAuthority.getFunds({ status: "all" }), transactionId ? financialAuthority.getTransactionFundLink(transactionId) : Promise.resolve(null)]).then(
      ([list, link]) => {
        if (cancelled) return
        const linkedIn = link?.direction === "in" ? link.fundId : ""
        setFunds(list.items.filter((fund) => fund.status === "active" || fund.id === linkedIn || fund.id === link?.fundId))
        const key = transactionId ?? "new"
        if (initializedFor.current === key) return
        initializedFor.current = key
        if (transactionId) {
          setFundId(linkedIn)
          setInitialFundId(linkedIn)
          setPaidFrom(link?.direction === "out" ? list.items.find((fund) => fund.id === link.fundId)?.name ?? "a fund" : null)
        } else {
          const last = readLastFund()
          setFundId(list.items.some((fund) => fund.id === last && fund.status === "active") ? last : "")
          setInitialFundId("")
          setPaidFrom(null)
        }
      },
      () => { if (!cancelled) setFunds([]) },
    )
    return () => { cancelled = true }
  }, [financialAuthority, open, transactionId])

  return { funds, fundId, setFundId, initialFundId, paidFrom, changed: fundId !== initialFundId }
}

export function TransactionFundField({ funds, fundId, onChange, amount, showEffect }: { funds: FundListItem[]; fundId: string; onChange: (fundId: string) => void; amount: string; showEffect: boolean }) {
  const active = funds.filter((fund) => fund.status === "active" || fund.id === fundId)
  if (active.length === 0) return null
  const fund = active.find((item) => item.id === fundId)
  const added = cents(amount)
  const balance = cents(fund?.current_balance)
  return (
    <div className="min-w-0 max-w-full space-y-2 sm:col-span-2">
      <Label className="text-sm font-medium">Fund</Label>
      <FormChipRail
        ariaLabel="Fund"
        items={[{ value: "", label: "No fund" }, ...active.map((item) => ({ value: item.id, label: item.name }))]}
        value={fundId}
        onValueChange={onChange}
      />
      <p className="text-xs text-muted-foreground">
        {!fund
          ? "Saved without a fund. You can add it to one later."
          : showEffect && added > 0
            ? `Adds ${formatSavingsCurrency(added / 100)} to ${fund.name} (${formatSavingsCurrency(balance / 100)} → ${formatSavingsCurrency((balance + added) / 100)}).`
            : `Counts toward ${fund.name}.`}
      </p>
    </div>
  )
}
