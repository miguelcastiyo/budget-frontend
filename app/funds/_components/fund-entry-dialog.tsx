"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { CalendarIcon, Link2 } from "lucide-react"
import { AmountInput } from "@/components/budget/amount-input"
import { FormChipRail } from "@/components/budget/form-chip-rail"
import { Button } from "@/components/ui/button"
import { Calendar as AppCalendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { Switch } from "@/components/ui/switch"
import { useAuth } from "@/components/auth/auth-provider"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { FundDetail, FundEntry, Tag, Transaction, UpdateFundEntryRequest } from "@/lib/domain/financial/app-types"
import { formatDateValue, parseIsoDate, toIsoDate } from "@/lib/date-filters"
import type { EncryptedFinancialAuthority } from "@/lib/privacy/encrypted-authority/authority"
import { eligibleSavingsTransactions, prepareFundSpending, prepareLinkedSavingsContribution, prepareSavingsContribution, savingsContributionConfirmed, submitSavingsContribution, type PreparedSavingsContribution } from "@/lib/privacy/encrypted-authority/fund-operations"
import { cn } from "@/lib/utils"
import { cents, dayLabel, money, monthName } from "../_lib/fund-copy"
import { addMoneyPayload, getEntryFormState, lastTagFor, linkPayload, parseAmount, type EntryActionMode, type EntryFormState, type EntryIntent } from "../_lib/fund-view"
import { Amount } from "@/components/privacy/amount"

type Prepared = { authority: EncryptedFinancialAuthority; value: PreparedSavingsContribution; uncertain: boolean }

/**
 * Add money and Use money for one fund, and editing a fund-only entry.
 * Add money logs a Savings transaction by default ("Count it in <Month>'s budget"); Use money
 * logs the purchase by default ("Log it as a purchase"), which stays out of the month's budget because the
 * fund paid it. Either can be a fund-only entry instead.
 * Writes that touch a transaction go through prepare → remember ids → submit, so an unclear
 * outcome (lost connection) can be retried or confirmed instead of saved twice.
 */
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
  const preparedRef = useRef<Prepared | null>(null)
  const inFlight = useRef(false)
  const [unresolved, setUnresolved] = useState(false)
  const [values, setValues] = useState<EntryFormState>(getEntryFormState())
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tags, setTags] = useState<Tag[] | null>(null)
  const [newTagName, setNewTagName] = useState("")
  const [linking, setLinking] = useState(false)
  const [transactions, setTransactions] = useState<Transaction[] | null>(null)
  const [transactionSearch, setTransactionSearch] = useState("")
  const [transactionReload, setTransactionReload] = useState(0)

  const creating = mode === "create"
  const using = intent === "use"
  const counted = creating && values.counted
  const entryMonth = values.entry_date.slice(0, 7)

  useEffect(() => {
    if (!open) return
    setValues(getEntryFormState(entry, intent))
    setLinking(false)
    setTransactionSearch("")
    setNewTagName(intent === "add" ? "Savings" : "")
    setError(null)
  }, [open, entry, intent])

  // Tags for the transaction, with the one used last for this kind of money picked.
  useEffect(() => {
    const authority = financialAuthority.authority
    if (!open || !creating || !authority) return
    let active = true
    void financialAuthority.getTransactionReferences().then((refs) => {
      if (!active) return
      setTags(refs.tags)
      const recent = authority.getState().transactions
      setValues((current) => current.tag_id ? current : { ...current, tag_id: lastTagFor(recent, intent === "add" ? ["savings"] : ["needs", "wants"], refs.tags) ?? "" })
    }).catch(() => { if (active) setError("Unable to load tags. Close and reopen to retry.") })
    return () => { active = false }
  }, [financialAuthority, open, creating, intent])

  useEffect(() => {
    const authority = financialAuthority.authority
    if (!open || !linking || !authority) return
    let active = true
    void eligibleSavingsTransactions({ authority, isAuthenticated: true }).then((items) => {
      if (active) setTransactions([...items].sort((a, b) => b.date.localeCompare(a.date)))
    }).catch((err) => { if (active) setError(err instanceof Error ? err.message : "Unable to load savings transactions. Try again.") })
    return () => { active = false }
  }, [financialAuthority.authority, open, linking, transactionReload])

  useEffect(() => {
    if (!open || !account || !financialAuthority.authority) return
    let marker: { fundId: string; transactionId: string; entryId: string } | null = null
    try { marker = JSON.parse(sessionStorage.getItem(recoveryKey) || "null") } catch { setError("Recovery storage is unavailable; entries tied to a transaction cannot be saved safely."); return }
    if (!marker) { setUnresolved(false); return }
    setUnresolved(true)
    const authority = financialAuthority.authority
    let active = true
    void authority.bootstrap().then(() => {
      if (!active || !marker) return
      if (savingsContributionConfirmed({ authority, isAuthenticated: true }, marker)) {
        sessionStorage.removeItem(recoveryKey); preparedRef.current = null; setUnresolved(false)
        setError("The previous entry was saved. Refresh the fund to see it.")
      } else setError("The previous save has an unclear outcome. Retry it or synchronize before adding another.")
    }).catch(() => { if (active) setError("Unable to synchronize the previous save. Try again before continuing.") })
    return () => { active = false }
  }, [account, financialAuthority.authority, open, recoveryKey])

  const selectedDate = parseIsoDate(values.entry_date)
  const tagItems = useMemo(() => (tags ?? []).map((tag) => ({ value: tag.id, label: tag.name })), [tags])
  const visibleTransactions = (transactions ?? []).filter((transaction) => `${transaction.expense} ${transaction.tag.name}`.toLocaleLowerCase().includes(transactionSearch.trim().toLocaleLowerCase()))
  const needsTag = (counted && !linking)

  const resolveTagId = async (): Promise<string> => {
    if (values.tag_id) return values.tag_id
    if ((tags ?? []).length > 0) throw new Error("Choose a tag.")
    const name = newTagName.trim()
    if (!name) throw new Error("Name a tag for the transaction.")
    const created = await financialAuthority.createTag({ name })
    setTags([created])
    setValues((current) => ({ ...current, tag_id: created.id }))
    return created.id
  }

  const submit = async () => {
    if (inFlight.current || (unresolved && (!preparedRef.current || preparedRef.current.authority !== financialAuthority.authority))) return
    const tied = creating && (linking || counted)
    if (tied && !preparedRef.current && account) {
      try { if (sessionStorage.getItem(recoveryKey)) { setUnresolved(true); setError("Synchronize the previous save before continuing."); return } }
      catch { setError("Recovery storage is unavailable. Unable to save safely."); return }
    }
    if (linking && !values.transaction_id) { setError("Choose a Savings transaction."); return }
    if (!linking && parseAmount(values.amount) <= 0) { setError("Enter an amount."); return }
    if (creating && using && counted && !values.description.trim()) { setError("Say what the money was for."); return }

    setIsSubmitting(true)
    inFlight.current = true
    setError(null)
    try {
      if (!creating) {
        if (!entry) return
        const payload: UpdateFundEntryRequest = { entry_date: values.entry_date, entry_type: values.entry_type, direction: using ? "out" : "in", amount: values.amount, note: values.note.trim() || null }
        await financialAuthority.updateFundEntry(fund.id, entry, payload)
      } else if (!tied) {
        await financialAuthority.createFundEntry(fund.id, {
          entry_date: values.entry_date,
          entry_type: using ? "withdrawal" : "contribution",
          direction: using ? "out" : "in",
          amount: values.amount,
          source_type: "manual",
          note: (using ? values.description : values.note).trim() || null,
          budget_tracking: "fund_only",
        })
      } else {
        const authority = financialAuthority.authority
        if (!authority || !account) throw new Error("Unlock the Vault before saving.")
        let prepared = preparedRef.current
        if (!prepared) {
          const deps = { authority, isAuthenticated: true }
          const value = linking
            ? await prepareLinkedSavingsContribution(deps, fund.id, linkPayload(values))
            : using
              ? await prepareFundSpending(deps, fund.id, { entry_date: values.entry_date, amount: values.amount, expense: values.description.trim(), category: values.category, tag_id: await resolveTagId(), notes: values.note.trim() || `Paid from ${fund.name}` })
              : await prepareSavingsContribution(deps, fund.id, addMoneyPayload(values, fund.name, await resolveTagId()))
          // Remember only opaque ids before sending; without storage, don't send a write that a reload could lose.
          sessionStorage.setItem(recoveryKey, JSON.stringify({ fundId: value.fundId, transactionId: value.transactionId, entryId: value.entryId }))
          prepared = { authority, value, uncertain: false }
          preparedRef.current = prepared
        }
        if (prepared.authority !== authority) throw new Error("Synchronize the previous save before continuing.")
        try {
          await submitSavingsContribution({ authority, isAuthenticated: true }, prepared.value)
        } catch (err) {
          if (!prepared.uncertain && err instanceof ApiError && err.status >= 400 && err.status < 500) {
            sessionStorage.removeItem(recoveryKey); preparedRef.current = null; setUnresolved(false)
            if (linking) setTransactionReload((current) => current + 1)
          } else { prepared.uncertain = true; setUnresolved(true) }
          throw err
        }
        sessionStorage.removeItem(recoveryKey); preparedRef.current = null; setUnresolved(false)
      }
      onSaved()
    } catch (err) {
      if (err instanceof ApiError) setError(linking && err.status === 409 ? "The transaction or fund changed on another device. Refresh and choose again." : err.error.message)
      else setError(err instanceof Error ? err.message : "Unable to save")
    } finally {
      inFlight.current = false
      setIsSubmitting(false)
    }
  }

  const synchronize = async () => {
    const authority = financialAuthority.authority
    if (!authority || inFlight.current) return
    inFlight.current = true; setIsSubmitting(true)
    try {
      const marker = JSON.parse(sessionStorage.getItem(recoveryKey) || "null")
      if (!marker) throw new Error("The recovery record is unavailable.")
      await authority.bootstrap()
      if (!savingsContributionConfirmed({ authority, isAuthenticated: true }, marker)) throw new Error("The outcome is still unclear. Don't add a replacement yet.")
      sessionStorage.removeItem(recoveryKey); preparedRef.current = null; setUnresolved(false); setError(null); onSaved()
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to synchronize.") }
    finally { inFlight.current = false; setIsSubmitting(false) }
  }

  const amountText = parseAmount(values.amount) > 0 ? money(cents(values.amount)) : ""
  const saveLabel = isSubmitting ? "Saving..." : unresolved ? "Retry the save" : !creating ? "Save changes" : linking ? "Link transaction" : `${using ? "Use" : "Add"}${amountText ? ` ${amountText}` : " money"}`
  const title = !creating ? "Edit fund entry" : using ? "Use money" : "Add money"

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => { if (!isSubmitting && !unresolved) onOpenChange(next) }}
      title={title}
      description={`${fund.name} · ${money(cents(fund.current_balance))} now`}
      footer={
        <div className="grid gap-2">
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex gap-2">
            {unresolved && <Button type="button" variant="outline" className="h-12 rounded-full" disabled={isSubmitting} onClick={() => void synchronize()}>Synchronize</Button>}
            <Button className="h-12 flex-1 rounded-full text-base" onClick={() => void submit()} disabled={isSubmitting || fund.status !== "active" || (unresolved && !preparedRef.current) || (needsTag && tags === null)}>
              {saveLabel}
            </Button>
          </div>
        </div>
      }
      bodyClassName="space-y-4"
    >
      <fieldset disabled={isSubmitting || unresolved} className="grid min-w-0 gap-4">
        {linking ? (
          <LinkPicker
            fundName={fund.name}
            transactions={transactions}
            visible={visibleTransactions}
            search={transactionSearch}
            onSearch={setTransactionSearch}
            selectedId={values.transaction_id}
            onSelect={(transaction) => setValues((current) => ({ ...current, transaction_id: transaction.id, amount: transaction.amount, entry_date: transaction.date }))}
            onBack={() => { setLinking(false); setValues((current) => ({ ...current, transaction_id: "" })) }}
          />
        ) : (
          <>
            <AmountInput id="fund-entry-amount" name="fund-entry-amount" value={values.amount} onValueChange={(amount) => setValues((current) => ({ ...current, amount }))} label={using ? "Amount to use" : "Amount to add"} />

            {creating && using && (
              <div className="grid gap-2">
                <Label htmlFor="fund-entry-description">What was it for?</Label>
                <Input id="fund-entry-description" className="h-11 rounded-xl" value={values.description} onChange={(event) => setValues((current) => ({ ...current, description: event.target.value }))} placeholder="Vet bill, new tires..." />
              </div>
            )}

            <div className="grid gap-2">
              <Label htmlFor="fund-entry-date">Date</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button id="fund-entry-date" type="button" variant="outline" className="h-11 w-full justify-start rounded-xl border-border/60 px-3 font-normal">
                    <CalendarIcon className="mr-2 size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{selectedDate ? formatDateValue(values.entry_date, { month: "short", day: "numeric", year: "numeric" }) : "Select date"}</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <AppCalendar mode="single" selected={selectedDate ?? undefined} onSelect={(date) => { if (date) setValues((current) => ({ ...current, entry_date: toIsoDate(date) })) }} initialFocus />
                </PopoverContent>
              </Popover>
            </div>

            {creating && (
              <div className="rounded-2xl bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="fund-entry-counted" className="block cursor-pointer">
                    <span className="block text-[15px] font-semibold">{using ? "Log it as a purchase" : `Count it in ${monthName(entryMonth)}’s budget`}</span>
                    <span className="mt-0.5 block text-[13px] font-normal leading-[18px] text-muted-foreground">
                      {counted
                        ? using
                          ? `Logs ${amountText || "it"} as a ${values.category === "needs" ? "Needs" : "Wants"} purchase, marked “paid from ${fund.name}”. It shows in Activity and Insights, not in ${monthName(entryMonth)}’s budget.`
                          : `Also logs ${amountText || "it"} as a Savings transaction, so your Savings budget shows it.`
                        : using
                          ? "Only the fund changes. Nothing shows in Activity."
                          : "Only the fund changes. Your Savings budget doesn’t see it."}
                    </span>
                  </Label>
                  <Switch id="fund-entry-counted" checked={values.counted} onCheckedChange={(checked) => setValues((current) => ({ ...current, counted: checked }))} />
                </div>
                {counted && (
                  <div className="mt-3.5 grid gap-3 border-t border-border/60 pt-3.5">
                    {using && (
                      <FormChipRail
                        ariaLabel="Category"
                        items={[{ value: "needs", label: "Needs" }, { value: "wants", label: "Wants" }]}
                        value={values.category}
                        onValueChange={(category) => setValues((current) => ({ ...current, category: category as EntryFormState["category"] }))}
                        fadeClassName="from-card via-card/80 to-transparent"
                      />
                    )}
                    {tags !== null && tags.length === 0 ? (
                      <div className="grid gap-2">
                        <Label htmlFor="fund-entry-new-tag">Tag</Label>
                        <Input id="fund-entry-new-tag" className="h-11 rounded-xl" value={newTagName} onChange={(event) => setNewTagName(event.target.value)} placeholder="New tag name" />
                      </div>
                    ) : (
                      <FormChipRail ariaLabel="Tag" items={tagItems} value={values.tag_id} onValueChange={(tag_id) => setValues((current) => ({ ...current, tag_id }))} fadeClassName="from-card via-card/80 to-transparent" />
                    )}
                  </div>
                )}
              </div>
            )}

            {!(creating && using) && (
              <div className="grid gap-2">
                <Label htmlFor="fund-entry-note">Note</Label>
                <Input id="fund-entry-note" className="h-11 rounded-xl" value={values.note} onChange={(event) => setValues((current) => ({ ...current, note: event.target.value }))} placeholder="Optional" />
              </div>
            )}

            {creating && !using && (
              <button type="button" className="flex min-h-11 items-center gap-2 text-left text-sm font-medium" onClick={() => setLinking(true)}>
                <Link2 className="size-4" aria-hidden="true" />Already logged it? Pick the transaction
              </button>
            )}
          </>
        )}
      </fieldset>
    </ResponsiveDialog>
  )
}

function LinkPicker({ fundName, transactions, visible, search, onSearch, selectedId, onSelect, onBack }: {
  fundName: string
  transactions: Transaction[] | null
  visible: Transaction[]
  search: string
  onSearch: (value: string) => void
  selectedId: string
  onSelect: (transaction: Transaction) => void
  onBack: () => void
}) {
  return (
    <div className="grid min-w-0 gap-3">
      <p className="text-sm text-muted-foreground">Pick a Savings transaction you already logged. It counts toward {fundName} with its own amount and date.</p>
      <Input aria-label="Search Savings transactions" className="h-11 rounded-xl" value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Search" />
      {transactions === null ? (
        <p className="text-sm text-muted-foreground">Loading Savings transactions...</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">{transactions.length === 0 ? "Every Savings transaction is already in a fund." : "No matches."}</p>
      ) : (
        <div role="radiogroup" aria-label="Savings transaction" className="max-h-72 overflow-y-auto rounded-2xl bg-card px-4 shadow-sm">
          {visible.map((transaction) => (
            <button
              key={transaction.id}
              type="button"
              role="radio"
              aria-checked={transaction.id === selectedId}
              onClick={() => onSelect(transaction)}
              className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-border/60 py-2 text-left last:border-b-0"
            >
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium">{transaction.expense}</span>
                <span className="block text-xs text-muted-foreground">{[dayLabel(transaction.date) + ` ${transaction.date.slice(0, 4)}`, transaction.tag.name].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="text-[15px] font-semibold tabular-nums"><Amount>{money(cents(transaction.amount))}</Amount></span>
                <span className={cn("size-4 rounded-full border", transaction.id === selectedId ? "border-[5px] border-primary" : "border-border")} aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      )}
      <button type="button" className="min-h-11 text-left text-sm font-medium" onClick={onBack}>Enter an amount instead</button>
    </div>
  )
}
