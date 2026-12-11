"use client"

import { useEffect, useRef, useState } from "react"
import { CalendarIcon } from "lucide-react"
import { AmountInput } from "@/components/budget/amount-input"
import { Button } from "@/components/ui/button"
import { Calendar as AppCalendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/components/auth/auth-provider"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { Card as BudgetCard, FundDetail, FundEntry, Tag, Transaction, UpdateFundEntryRequest } from "@/lib/api/types"
import { formatDateValue, parseIsoDate, toIsoDate } from "@/lib/date-filters"
import { formatCurrency } from "@/lib/formatters"
import type { EncryptedFinancialAuthority } from "@/lib/privacy/encrypted-authority/authority"
import { eligibleSavingsTransactions, prepareLinkedSavingsContribution, prepareSavingsContribution, savingsContributionConfirmed, submitSavingsContribution, type PreparedSavingsContribution } from "@/lib/privacy/encrypted-authority/fund-operations"
import { cn } from "@/lib/utils"
import { budgetTrackingOptions, buildEntryPayload, getEntryFormState, NO_CARD_SELECT_VALUE, parseAmount, type EntryActionMode, type EntryFormState, type EntryIntent } from "../_lib/fund-view"

export function FundEntryDialog({
  open,
  mode,
  intent,
  fund,
  entry,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  mode: EntryActionMode
  intent: EntryIntent
  fund: FundDetail
  entry: FundEntry | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const financialAuthority = useFinancialAuthority()
  const { profile } = useAuth()
  const account = profile?.id == null ? "" : String(profile.id)
  const recoveryKey = `budget.fund-contribution-recovery.${encodeURIComponent(account)}`
  const preparedRef = useRef<{ authority: EncryptedFinancialAuthority; value: PreparedSavingsContribution; uncertain: boolean } | null>(null)
  const inFlight = useRef(false)
  const [unresolved, setUnresolved] = useState(false)
  const [referencesLoading, setReferencesLoading] = useState(false)
  const [values, setValues] = useState<EntryFormState>(getEntryFormState())
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tags, setTags] = useState<Tag[]>([])
  const [cards, setCards] = useState<BudgetCard[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [transactionsLoading, setTransactionsLoading] = useState(false)
  const [transactionSearch, setTransactionSearch] = useState("")
  const [transactionReload, setTransactionReload] = useState(0)

  useEffect(() => {
    if (!open) {
      return
    }

    setValues(getEntryFormState(entry, intent))
    setError(null)
  }, [open, entry, intent])

  useEffect(() => {
    if (!open || mode !== "create" || intent === "use") {
      return
    }
    let active = true
    setReferencesLoading(true)
    void financialAuthority.getTransactionReferences().then((refs) => {
      if (active) { setTags(refs.tags); setCards(refs.cards); setReferencesLoading(false) }
    }).catch(() => { if (active) { setError("Unable to load Tags and Cards. Close and reopen to retry."); setReferencesLoading(false) } })
    return () => { active = false }
  }, [financialAuthority.authority, open, mode, intent])

  useEffect(() => {
    const authority = financialAuthority.authority
    if (!open || mode !== "create" || intent !== "add" || values.budget_tracking !== "link_existing_transaction" || !authority) return
    let active = true
    setTransactionsLoading(true)
    void eligibleSavingsTransactions({ authority, isAuthenticated: true }).then((items) => {
      if (active) { setTransactions(items); setTransactionsLoading(false) }
    }).catch((error) => { if (active) { setError(error instanceof Error ? error.message : "Unable to load savings transactions. Try again."); setTransactionsLoading(false) } })
    return () => { active = false }
  }, [financialAuthority.authority, open, mode, intent, values.budget_tracking, transactionReload])

  useEffect(() => {
    if (!open || !account || !financialAuthority.authority) return
    let marker: { fundId: string; transactionId: string; entryId: string } | null = null
    try { marker = JSON.parse(sessionStorage.getItem(recoveryKey) || "null") } catch { setError("Recovery storage is unavailable; savings transaction contributions cannot be safely saved."); return }
    if (!marker) { setUnresolved(false); return }
    setUnresolved(true)
    const authority = financialAuthority.authority
    let active = true
    void authority.bootstrap().then(() => {
      if (!active || !marker) return
      if (savingsContributionConfirmed({ authority, isAuthenticated: true }, marker)) {
        sessionStorage.removeItem(recoveryKey); preparedRef.current = null; setUnresolved(false)
        setError("Previous contribution confirmed. Refresh the Fund to see it.")
      } else setError("The previous contribution outcome is unresolved. Retry the original request or synchronize before making another contribution.")
    }).catch(() => { if (active) setError("Unable to synchronize the previous contribution. Try again before continuing.") })
    return () => { active = false }
  }, [account, financialAuthority.authority, open, recoveryKey])

  const isLinkMode = values.budget_tracking === "link_existing_transaction"
  const isCreateTransactionMode = values.budget_tracking === "create_transaction"
  const selectedEntryDate = parseIsoDate(values.entry_date)

  const submit = async () => {
    if (inFlight.current || (unresolved && (!preparedRef.current || preparedRef.current.authority !== financialAuthority.authority))) return
    if (!preparedRef.current && account) {
      try { if (sessionStorage.getItem(recoveryKey)) { setUnresolved(true); setError("Synchronize the previous contribution before continuing."); return } }
      catch { if (isCreateTransactionMode || isLinkMode) { setError("Recovery storage is unavailable. Unable to safely submit a contribution."); return } }
    }
    if (!values.amount) {
      setError("Amount is required.")
      return
    }
    if (isCreateTransactionMode && parseAmount(values.amount) <= 0) {
      setError("Amount must be greater than zero.")
      return
    }

    if (mode === "create" && intent === "add" && isLinkMode && !values.transaction_id) {
      setError("Choose a savings transaction to link.")
      return
    }

    if (mode === "create" && intent === "add" && isCreateTransactionMode) {
      if (!values.transaction_expense.trim()) {
        setError("Expense name is required for the savings transaction.")
        return
      }
      if (!values.transaction_tag_id) {
        setError("Choose a tag for the savings transaction.")
        return
      }
    }

    setIsSubmitting(true)
    inFlight.current = true
    setError(null)

    try {
      if (mode === "create") {
        if (isCreateTransactionMode || isLinkMode) {
          const authority = financialAuthority.authority
          if (!authority || !account) throw new Error("Unlock the Vault before saving.")
          let prepared = preparedRef.current
          if (!prepared) {
            const input = buildEntryPayload(values, intent)
            const value = isLinkMode ? await prepareLinkedSavingsContribution({ authority, isAuthenticated: true }, fund.id, input) : await prepareSavingsContribution({ authority, isAuthenticated: true }, fund.id, input)
            // Persist only opaque IDs before submitting; if storage is unavailable,
            // do not send a write that could be lost across a reload.
            sessionStorage.setItem(recoveryKey, JSON.stringify({ fundId: value.fundId, transactionId: value.transactionId, entryId: value.entryId }))
            prepared = { authority, value, uncertain: false }
            preparedRef.current = prepared
          }
          if (prepared.authority !== authority) throw new Error("Synchronize the previous contribution before continuing.")
          try {
            await submitSavingsContribution({ authority, isAuthenticated: true }, prepared.value)
          } catch (err) {
            if (!prepared.uncertain && err instanceof ApiError && err.status >= 400 && err.status < 500) {
              sessionStorage.removeItem(recoveryKey); preparedRef.current = null; setUnresolved(false)
              if (isLinkMode) setTransactionReload((current) => current + 1)
            } else { prepared.uncertain = true; setUnresolved(true) }
            throw err
          }
          sessionStorage.removeItem(recoveryKey); preparedRef.current = null; setUnresolved(false)
        } else await financialAuthority.createFundEntry(fund.id, buildEntryPayload(values, intent))
      } else if (entry) {
        const payload: UpdateFundEntryRequest = {
          entry_date: values.entry_date,
          entry_type: values.entry_type,
          direction: intent === "use" ? "out" : "in",
          amount: values.amount,
          note: values.note.trim() || null,
        }
        await financialAuthority.updateFundEntry(fund.id, entry, payload)
      }
      onSaved()
    } catch (err) {
      if (err instanceof ApiError) {
        setError(isLinkMode && err.status === 409 ? "The transaction or Fund changed on another device. Refresh transactions and choose an available entry." : err.error.message)
      } else {
        setError(err instanceof Error ? err.message : "Unable to save fund entry")
      }
    } finally {
      inFlight.current = false
      setIsSubmitting(false)
    }
  }

  const synchronizeContribution = async () => {
    const authority = financialAuthority.authority
    if (!authority || inFlight.current) return
    inFlight.current = true; setIsSubmitting(true)
    try {
      const marker = JSON.parse(sessionStorage.getItem(recoveryKey) || "null")
      if (!marker) throw new Error("The recovery record is unavailable.")
      await authority.bootstrap()
      if (!savingsContributionConfirmed({ authority, isAuthenticated: true }, marker)) throw new Error("The contribution outcome is still unresolved. Do not create a replacement.")
      sessionStorage.removeItem(recoveryKey); preparedRef.current = null; setUnresolved(false); setError(null); onSaved()
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to synchronize the contribution.") }
    finally { inFlight.current = false; setIsSubmitting(false) }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => { if (!isSubmitting && !unresolved) onOpenChange(next) }}
      title={mode === "create" ? (intent === "add" ? "Add money" : "Use money") : "Edit fund entry"}
      description={fund.name}
      footer={
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="text-sm text-muted-foreground">{error ?? "Every fund move goes through the ledger."}</div>
          {unresolved ? <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => void synchronizeContribution()}>Synchronize</Button> : null}
          <Button className="h-12 rounded-xl px-6" onClick={() => void submit()} disabled={isSubmitting || fund.status !== "active" || (unresolved && !preparedRef.current) || (isCreateTransactionMode && referencesLoading) || (isLinkMode && transactionsLoading)}>
            {isSubmitting ? "Saving..." : unresolved ? "Retry original save" : mode === "create" ? "Save entry" : "Save changes"}
          </Button>
        </div>
      }
      bodyClassName="space-y-5"
    >
      <fieldset disabled={isSubmitting || unresolved} className="grid min-w-0 gap-4">
        <AmountInput
          id="fund-entry-amount"
          name="fund-entry-amount"
          value={values.amount}
          onValueChange={(amount) => setValues((current) => ({ ...current, amount }))}
          label={intent === "add" ? "Amount to add" : "Amount to use"}
        />

        <div className="grid gap-2">
          <Label>Date</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                id="fund-entry-date"
                type="button"
                variant="outline"
                className="h-11 w-full justify-start rounded-xl border-border/60 px-3 font-normal hover:border-foreground/20"
              >
                <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">
                  {selectedEntryDate
                    ? formatDateValue(values.entry_date, { month: "short", day: "numeric", year: "numeric" })
                    : "Select date"}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <AppCalendar
                mode="single"
                selected={selectedEntryDate ?? undefined}
                onSelect={(date) => {
                  if (date) {
                    setValues((current) => ({ ...current, entry_date: toIsoDate(date) }))
                  }
                }}
                initialFocus
              />
            </PopoverContent>
          </Popover>
        </div>

        {mode === "create" && intent === "add" ? (
          <div className="grid gap-3">
            <Label>Budget tracking</Label>
            <div className="grid gap-3">
              {budgetTrackingOptions.map((option) => {
                const isSelected = values.budget_tracking === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={cn(
                      "min-w-0 overflow-hidden rounded-2xl border px-4 py-4 text-left transition-colors",
                      isSelected
                        ? "border-foreground/20 bg-muted/40"
                        : "border-border/60 bg-background hover:bg-muted/20"
                    )}
                    onClick={() => setValues((current) => ({ ...current, budget_tracking: option.value }))}
                  >
                    <p className="text-balance font-medium leading-tight text-foreground">{option.label}</p>
                    <p className="mt-1 text-pretty text-sm leading-snug text-muted-foreground">{option.helper}</p>
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {mode === "create" && intent === "add" && isCreateTransactionMode ? (
          <div className="space-y-4 rounded-2xl border border-border/60 bg-muted/20 p-4">
            <div className="grid gap-2">
              <Label htmlFor="fund-transaction-expense">Savings transaction label</Label>
              <Input
                id="fund-transaction-expense"
                value={values.transaction_expense}
                onChange={(event) => setValues((current) => ({ ...current, transaction_expense: event.target.value }))}
                placeholder="Emergency fund transfer"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="fund-transaction-tag">Tag</Label>
              <Select
                value={values.transaction_tag_id}
                onValueChange={(value) => setValues((current) => ({ ...current, transaction_tag_id: value }))}
              >
                <SelectTrigger id="fund-transaction-tag" className="h-11 w-full rounded-xl border-border/60">
                  <SelectValue placeholder="Choose a tag" />
                </SelectTrigger>
                <SelectContent>
                  {tags.map((tag) => (
                    <SelectItem key={tag.id} value={tag.id}>
                      {tag.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="fund-transaction-card">Card</Label>
              <Select
                value={values.transaction_card_id || NO_CARD_SELECT_VALUE}
                onValueChange={(value) =>
                  setValues((current) => ({
                    ...current,
                    transaction_card_id: value === NO_CARD_SELECT_VALUE ? "" : value,
                  }))
                }
              >
                <SelectTrigger id="fund-transaction-card" className="h-11 w-full rounded-xl border-border/60">
                  <SelectValue placeholder="No card" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CARD_SELECT_VALUE}>No card</SelectItem>
                  {cards.map((card) => (
                    <SelectItem key={card.id} value={card.id}>
                      {card.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="fund-transaction-notes">Transaction note</Label>
              <Textarea
                id="fund-transaction-notes"
                rows={2}
                value={values.transaction_notes}
                onChange={(event) => setValues((current) => ({ ...current, transaction_notes: event.target.value }))}
                placeholder="Optional transaction note"
              />
            </div>
          </div>
        ) : null}

        {mode === "create" && intent === "add" && isLinkMode ? (
          <div className="grid min-w-0 gap-2">
            <p className="text-sm text-muted-foreground">Link a finalized Savings transaction to {fund.name}. Its amount and date will be used for the Fund entry.</p>
            <Label htmlFor="fund-transaction-search">Search savings transactions</Label>
            <Input id="fund-transaction-search" value={transactionSearch} onChange={(event) => setTransactionSearch(event.target.value)} placeholder="Search description or tag" />
            <Label htmlFor="fund-transaction-link">Savings transaction</Label>
            <Select
              value={values.transaction_id}
              onValueChange={(transactionId) => {
                const selectedTransaction = transactions.find((transaction) => transaction.id === transactionId)

                setValues((current) => ({
                  ...current,
                  transaction_id: transactionId,
                  amount: selectedTransaction?.amount ?? current.amount,
                  entry_date: selectedTransaction?.date ?? current.entry_date,
                }))
              }}
            >
              <SelectTrigger id="fund-transaction-link" className="h-11 w-full rounded-xl border-border/60">
                <SelectValue placeholder="Choose a transaction" />
              </SelectTrigger>
              <SelectContent>
                {transactions.filter((transaction) => transaction.id === values.transaction_id || `${transaction.expense} ${transaction.tag.name}`.toLocaleLowerCase().includes(transactionSearch.trim().toLocaleLowerCase())).map((transaction) => (
                  <SelectItem key={transaction.id} value={transaction.id}>
                    {`${transaction.expense} • ${formatCurrency(transaction.amount)} • ${transaction.date} • ${transaction.tag.name || "No tag"}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {transactionsLoading ? <p className="text-sm text-muted-foreground">Loading savings transactions...</p> : transactions.length === 0 ? <p className="text-sm text-muted-foreground">No eligible savings transactions found.</p> : null}
            <Button type="button" variant="ghost" size="sm" disabled={transactionsLoading} onClick={() => setTransactionReload((current) => current + 1)}>Refresh transactions</Button>
          </div>
        ) : null}

        <div className="grid gap-2">
          <Label htmlFor="fund-entry-note">Fund note</Label>
          <Textarea
            id="fund-entry-note"
            rows={3}
            value={values.note}
            onChange={(event) => setValues((current) => ({ ...current, note: event.target.value }))}
            placeholder={intent === "add" ? "Why you added this money." : "What this money was used for."}
          />
        </div>
      </fieldset>
    </ResponsiveDialog>
  )
}
