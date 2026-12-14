"use client"

// Finish old splits: purchases marked Split before splits had a share. For each, half is yours and the rest is
// owed to you (the note that kept track of it can go), or it was already your share. The ones with no note can
// all be marked already your share at once.
import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ChevronLeft } from "lucide-react"
import { Header } from "@/components/layout/header"
import { BottomNav, FloatingAddButton } from "@/components/layout/bottom-nav"
import { Button } from "@/components/ui/button"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { shortDate } from "@/lib/domain/financial/activity"
import { halfShareCents, oldSplitsLine } from "@/lib/domain/financial/split"
import { parseMoneyCents } from "@/lib/domain/financial/money"
import type { Transaction } from "@/lib/domain/financial/app-types"
import { formatCurrency, formatCurrencyCents } from "@/lib/formatters"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

function OldSplitRow({ transaction, busy, onFinish }: { transaction: Transaction; busy: boolean; onFinish: (choice: "half_owed" | "mine", removeNote: boolean) => void }) {
  const note = transaction.notes?.trim() ?? ""
  // The note was the reminder ("still not split"): once half is owed, it can go.
  const [removeNote, setRemoveNote] = useState(true)
  const paid = parseMoneyCents(transaction.amount)
  const half = halfShareCents(paid)
  return (
    <li className="space-y-2.5 px-4 py-3" data-testid="old-split-row">
      <div className="flex items-start gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{transaction.expense}</span>
          <span className="block truncate text-xs text-muted-foreground">{[shortDate(transaction.date), transaction.tag.name, transaction.context?.name].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="shrink-0 text-[15px] font-semibold tabular-nums"><Amount>{formatCurrency(transaction.amount)}</Amount></span>
      </div>
      {note && <p className="rounded-lg bg-secondary/60 px-3 py-2 text-[13px] italic leading-[18px]">“{note}”</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="h-9 rounded-full" disabled={busy} onClick={() => onFinish("half_owed", Boolean(note) && removeNote)} aria-label={`${transaction.expense}: half is mine, ${formatCurrencyCents(paid - half)} owed`}>
          Half is mine · <Amount>{formatCurrencyCents(paid - half)}</Amount> owed
        </Button>
        <Button type="button" size="sm" variant="outline" className="h-9 rounded-full bg-card" disabled={busy} onClick={() => onFinish("mine", false)} aria-label={`${transaction.expense}: already my share`}>
          Already my share
        </Button>
      </div>
      {note && (
        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={removeNote} onChange={(event) => setRemoveNote(event.target.checked)} className="size-4 accent-primary" />
          Remove the note when half is owed
        </label>
      )}
    </li>
  )
}

export default function OldSplitsPage() {
  const financialAuthority = useFinancialAuthority()
  const [items, setItems] = useState<Transaction[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)

  const load = useCallback(async () => {
    try {
      setItems(await financialAuthority.getOldSplits())
    } catch {
      setItems(null)
    }
  }, [financialAuthority])

  useEffect(() => { if (financialAuthority.isUnlocked) void load() }, [financialAuthority.isUnlocked, load])

  const run = async (choices: Parameters<typeof financialAuthority.finishOldSplits>[0], done: string) => {
    if (busy) return
    setBusy(true)
    try {
      await financialAuthority.finishOldSplits(choices)
      setMessage({ text: done, failed: false })
      await load()
    } catch {
      setMessage({ text: "Couldn’t save. Try again.", failed: true })
    } finally {
      setBusy(false)
    }
  }

  const list = items ?? []
  const noNote = list.filter((item) => !item.notes?.trim())

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <Header />
      <main className="mx-auto max-w-lg space-y-3 px-4 pt-standalone-safe-top pb-8">
        <div className="pt-2">
          <Link href="/transactions?resume=1" className="-ml-2 inline-flex h-10 items-center gap-1 rounded-full px-2 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" aria-hidden="true" />Activity
          </Link>
        </div>
        <section aria-label="Finish old splits" className="rounded-2xl border border-border/70 bg-card px-4 py-4" data-testid="old-splits-summary">
          <h1 className="text-[17px] font-semibold">Finish old splits</h1>
          <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">
            {items === null ? "Unlock your Vault to see them." : list.length > 0 ? `${oldSplitsLine(list.length)}. These were marked Split before splits had a share. Pick what each one is, so Owed to you can keep track.` : "All done. Every split has its share."}
          </p>
          {noNote.length > 0 && (
            <Button type="button" variant="outline" className="mt-3 h-10 w-full rounded-full bg-card font-semibold" disabled={busy} onClick={() => void run(noNote.map((transaction) => ({ transaction, choice: "mine" as const })), `${noNote.length} marked already your share`)}>
              Mark the {noNote.length} with no note as already my share
            </Button>
          )}
        </section>

        {message && (
          <p role={message.failed ? "alert" : "status"} className={cn("rounded-2xl border px-4 py-3 text-sm", message.failed ? "border-destructive/30 bg-destructive/5" : "border-border/70 bg-card")} data-testid="old-splits-message">{message.text}</p>
        )}

        {list.length > 0 && (
          <section aria-label="Old splits" className="overflow-hidden rounded-2xl border border-border/70 bg-card">
            <ul className="divide-y divide-border/70">
              {list.map((item) => (
                <OldSplitRow
                  key={item.id}
                  transaction={item}
                  busy={busy}
                  onFinish={(choice, removeNote) => void run([{ transaction: item, choice, remove_note: removeNote }], choice === "half_owed" ? `${item.expense}: half is owed to you` : `${item.expense}: already your share`)}
                />
              ))}
            </ul>
          </section>
        )}
      </main>
      <FloatingAddButton />
      <BottomNav />
    </div>
  )
}
