"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeftRight, ChevronRight, Link2, Minus, MoreHorizontal, Pencil, Plus, RotateCcw, Archive, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ResponsiveConfirmDialog } from "@/components/ui/responsive-confirm-dialog"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { FundDetail, FundEntry } from "@/lib/domain/financial/app-types"
import { getCurrentMonthKey, getLocalDateKey } from "@/lib/date-filters"
import { useSavingsPlan } from "@/lib/savings-plan"
import { cn } from "@/lib/utils"
import { activityRows, addedInMonth, archiveQuestionCopy, cents, doneCardText, doneKey, entryView, fundRowView, fundSummary, money, monthName, showDoneCard } from "../_lib/fund-copy"
import { canDeleteEntry, canEditEntry, type EntryActionMode, type EntryIntent } from "../_lib/fund-view"
import { handleArchiveRestore, handleDeleteEntry } from "../_lib/fund-actions"
import { FundDialog } from "./fund-dialog"
import { FundEntryDialog } from "./fund-entry-dialog"
import { ArchiveQuestion, MoveMoneySheet } from "./move-money-sheet"
import { PlanSheet } from "./plan-sheet"
import { CARD, FundSection, FundStatus, GoalBar } from "./fund-parts"
import { FundShell } from "./fund-shell"
import { SubpageHeader, useNavOrigin } from "@/components/layout/subpage-header"
import { withFrom } from "@/lib/navigation/origin"
import { Amount } from "@/components/privacy/amount"

export function FundDetailPage() {
  const financialAuthority = useFinancialAuthority()
  const params = useParams<{ fundId: string }>()
  // A fund belongs to the tab Funds was opened from; Back goes to Funds, keeping that tab.
  const origin = useNavOrigin("overview")
  const backToFunds = { label: "Funds", href: withFrom("/funds", origin) }
  const fundId = typeof params?.fundId === "string" ? params.fundId : ""
  const month = getCurrentMonthKey()
  const today = getLocalDateKey()
  const { data: plan, refetch: refetchPlan } = useSavingsPlan(month)
  const [fund, setFund] = useState<FundDetail | null>(null)
  const [entries, setEntries] = useState<FundEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [fundDialogOpen, setFundDialogOpen] = useState(false)
  const [entryDialogOpen, setEntryDialogOpen] = useState(false)
  const [entryDialogMode, setEntryDialogMode] = useState<EntryActionMode>("create")
  const [entryIntent, setEntryIntent] = useState<EntryIntent>("add")
  const [selectedEntry, setSelectedEntry] = useState<FundEntry | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FundEntry | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  // Set when the archive question chose "Move it first": archive once the move is saved.
  const [archiveAfterMove, setArchiveAfterMove] = useState(false)
  const [archiveCopy, setArchiveCopy] = useState<ReturnType<typeof archiveQuestionCopy> | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setAttempt((value) => value + 1)
    await refetchPlan()
  }, [refetchPlan])

  useEffect(() => {
    if (!fundId || financialAuthority.isLoading) return
    let cancelled = false
    Promise.all([financialAuthority.getFund(fundId), financialAuthority.getFundEntries(fundId)]).then(
      ([fundResponse, entriesResponse]) => {
        if (cancelled) return
        setFund(fundResponse)
        setEntries(entriesResponse.items)
        setError(null)
        setLoaded(true)
      },
      (err) => {
        if (cancelled) return
        setError(err instanceof ApiError ? err.error.message : "Unable to load fund")
        setLoaded(true)
      },
    )
    return () => { cancelled = true }
  }, [financialAuthority, fundId, attempt])

  const openEntry = (intent: EntryIntent, entry: FundEntry | null = null) => {
    setEntryIntent(intent)
    setEntryDialogMode(entry ? "edit" : "create")
    setSelectedEntry(entry)
    setEntryDialogOpen(true)
  }

  if (!fund) {
    return (
      <FundShell activeTab={origin}>
        <div className="space-y-3 pb-6">
          <SubpageHeader back={backToFunds} title="Fund" />
          {!loaded ? (
            <div className={cn(CARD, "h-64 animate-pulse")} aria-label="Loading fund" />
          ) : (
            <div className={cn(CARD, "space-y-3 p-5")}>
              <p className="font-medium">Fund not found</p>
              <p className="text-sm text-muted-foreground">{error ?? "This fund could not be loaded."}</p>
              <Button asChild><Link href={backToFunds.href}>Back to Funds</Link></Button>
            </div>
          )}
        </div>
      </FundShell>
    )
  }

  const isActive = fund.status === "active"
  const planned = cents(plan?.funds.find((item) => item.fund.id === fund.id)?.planned_amount)
  const view = fundRowView(fund, planned, today)
  const summary = fundSummary(view, planned, fund.target_month)
  const statusWord = view.pace.status === "on_track" ? "On track" : view.pace.status === "behind" ? `Behind ${money(view.pace.gapCents)}` : ""
  const added = addedInMonth(entries, month)
  const notes = fund.notes?.trim()
  const archive = () => handleArchiveRestore(fund, "archive", reload, setError, financialAuthority)
  // With money left, archiving asks what happens to it first.
  const requestArchive = async () => {
    if (view.balanceCents <= 0) { await archive(); return }
    const active = await financialAuthority.getFunds({ status: "active" }).catch(() => null)
    const total = (active?.items ?? []).reduce((sum, item) => sum + Math.max(cents(item.current_balance), 0), 0)
    setArchiveCopy(archiveQuestionCopy(fund.name, view.balanceCents, total - view.balanceCents))
  }
  const openMove = (thenArchive: boolean) => { setArchiveAfterMove(thenArchive); setMoveOpen(true) }

  return (
    <FundShell activeTab={origin}>
      <div className="space-y-3 pb-6">
        <SubpageHeader
          back={backToFunds}
          title={fund.name}
          titleAside={!isActive && <Badge variant="outline" className="shrink-0">Archived</Badge>}
          action={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="-mr-2 size-11 rounded-full" aria-label={`Fund options for ${fund.name}`}>
                <MoreHorizontal className="size-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="rounded-xl">
              <DropdownMenuItem onClick={() => setFundDialogOpen(true)}><Pencil className="size-4" />Edit fund</DropdownMenuItem>
              {isActive && view.balanceCents > 0 && <DropdownMenuItem onClick={() => openMove(false)}><ArrowLeftRight className="size-4" />Move money</DropdownMenuItem>}
              <DropdownMenuItem onClick={() => void (isActive ? requestArchive() : handleArchiveRestore(fund, "restore", reload, setError, financialAuthority))}>
                {isActive ? <><Archive className="size-4" />Archive fund</> : <><RotateCcw className="size-4" />Restore fund</>}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          }
        />

        {error && <p className={cn(CARD, "p-4 text-sm text-destructive")}>{error}</p>}
        {notice && <p role="status" className={cn(CARD, "flex items-start justify-between gap-3 p-4 text-sm")}>{notice}<button type="button" onClick={() => setNotice(null)} className="shrink-0 font-semibold">Dismiss</button></p>}

        <section aria-label={`${fund.name} balance`} className={cn(CARD, "p-5")}>
          {/* The name is the page title above; the card starts with what it holds. */}
          <div className="flex items-center gap-2">
            <p className="text-[13px] font-medium text-muted-foreground">Balance</p>
            {view.spent && isActive && <span className="ml-auto shrink-0 rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">Spent as planned</span>}
          </div>
          {notes && <p className="mt-0.5 text-[13px] text-muted-foreground">{notes}</p>}
          <p className="mt-1 text-[40px] font-bold leading-[44px] tracking-tight tabular-nums"><Amount>{money(view.balanceCents)}</Amount>{view.spent && <span className="ml-1.5 text-[15px] font-medium tracking-normal text-muted-foreground">left</span>}</p>
          {view.spent ? (
            <>
              <p className="mb-3.5 mt-1 text-sm tabular-nums text-muted-foreground"><Amount>{summary}</Amount></p>
              <GoalBar label={`${fund.name}: ${view.percent} percent of what was saved spent`} percent={view.percent} tone="savings" size="md" />
            </>
          ) : view.goalCents != null ? (
            <>
              <p className="mb-3.5 mt-1 text-sm tabular-nums text-muted-foreground">of <Amount>{money(view.goalCents)}</Amount> goal · {view.percent}%</p>
              <GoalBar label={`${fund.name}: ${view.percent} percent funded`} percent={view.percent} markerPercent={view.markerPercent} size="md" />
              <p className="mt-2.5 text-[13px] leading-[18px] text-muted-foreground">
                {statusWord && <FundStatus text={statusWord} behind={view.behind} className="mr-1.5 align-[1px] text-foreground" />}
                <Amount>{summary}</Amount>
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">saved · no goal</p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <Button className="h-11 rounded-full text-[15px]" disabled={!isActive} onClick={() => openEntry("add")}><Plus className="size-4" />Add money</Button>
            <Button variant="outline" className="h-11 rounded-full bg-card text-[15px]" disabled={!isActive} onClick={() => openEntry("use")}><Minus className="size-4" />Use money</Button>
          </div>
        </section>

        {showDoneCard(fund) && (
          <section aria-label="The trip’s done" className={cn(CARD, "grid gap-2.5 p-4")}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[15px] font-semibold">The trip’s done</h2>
              <button type="button" className="text-[13px] font-semibold text-muted-foreground" onClick={() => void financialAuthority.dismissFundDone(fund.id, doneKey(fund)).then(reload, () => setError("Couldn’t save. Try again."))}>Not yet</button>
            </div>
            <p className="text-[13px] leading-[18px] text-muted-foreground">{doneCardText(fund.name, view.balanceCents)}</p>
            <div className="flex flex-wrap gap-2.5">
              {view.balanceCents > 0 && <Button variant="outline" className="h-10 rounded-full bg-card" onClick={() => openMove(false)}>Move <Amount>{money(view.balanceCents)}</Amount></Button>}
              <Button variant="outline" className="h-10 rounded-full bg-card" onClick={() => void requestArchive()}><Archive className="size-4" />{view.balanceCents > 0 ? "Archive" : `Archive ${fund.name}`}</Button>
            </div>
          </section>
        )}

        {isActive && !view.spent && (
          <FundSection title={monthName(month)} aside="this month" className="pb-4">
            {planned > 0 ? (
              <>
                <div className="mt-2.5 flex items-baseline justify-between gap-3 text-sm">
                  <span className="tabular-nums"><span className="font-semibold"><Amount>{money(added)}</Amount></span><span className="text-muted-foreground"> of <Amount>{money(planned)}</Amount> planned</span></span>
                  <button type="button" onClick={() => setPlanOpen(true)} aria-label={`Change ${monthName(month)} plan`} className="text-[13px] font-semibold">Change</button>
                </div>
                <div className="mt-2"><GoalBar label={`${monthName(month)} plan: ${Math.min(100, Math.round((added / planned) * 100))} percent`} percent={Math.min(100, Math.round((added / planned) * 100))} tone="savings" /></div>
              </>
            ) : (
              <div className="mt-2.5 flex items-baseline justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{added > 0 ? <><span className="font-semibold text-foreground"><Amount>{money(added)}</Amount></span> added · nothing planned</> : "Nothing planned this month"}</span>
                <button type="button" onClick={() => setPlanOpen(true)} aria-label={`Plan ${monthName(month)}`} className="text-[13px] font-semibold">Plan</button>
              </div>
            )}
          </FundSection>
        )}

        <FundSection title="Activity" aside={entries.length === 0 ? undefined : "all months"}>
          {entries.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No activity yet. Add money to get started.</p>
          ) : (
            <ul>
              {activityRows(entries).map((item) => {
                if (item.kind === "context") {
                  return (
                    <li key={item.key} className="border-b border-border/60 last:border-b-0">
                      <Link href={item.href} className="flex min-h-14 items-center justify-between gap-2 py-2" data-testid="fund-context-row">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium">{item.title}</p>
                          <p className="text-xs text-muted-foreground">{item.meta}</p>
                        </div>
                        <span className="shrink-0 text-[15px] font-semibold tabular-nums">−<Amount>{money(Math.abs(item.amountCents))}</Amount></span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </Link>
                    </li>
                  )
                }
                const entry = item.entry
                const row = entryView(entry)
                return (
                  <li key={entry.id} className="flex min-h-14 items-center justify-between gap-2 border-b border-border/60 py-2 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-medium">
                        <span className="truncate">{row.title}</span>
                        {row.linked && <Link2 className="size-3.5 shrink-0 text-muted-foreground" aria-label="Linked to a transaction" />}
                      </p>
                      <p className="text-xs text-muted-foreground">{row.meta}</p>
                    </div>
                    <span className={cn("shrink-0 text-[15px] font-semibold tabular-nums", row.amountCents > 0 && "text-success")}>
                      {row.amountCents > 0 ? "+" : "−"}<Amount>{money(Math.abs(row.amountCents))}</Amount>
                    </span>
                    {canDeleteEntry(entry) && isActive ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" className="-mr-2 size-9 shrink-0 rounded-full text-muted-foreground" aria-label={`Entry actions for ${row.title}`}>
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="rounded-xl">
                          {canEditEntry(entry) && <DropdownMenuItem onClick={() => openEntry(entry.direction === "out" ? "use" : "add", entry)}><Pencil className="size-4" />Edit entry</DropdownMenuItem>}
                          <DropdownMenuItem onClick={() => setDeleteTarget(entry)}><Trash2 className="size-4" />Delete entry</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : (
                      <span className="w-7 shrink-0" aria-hidden="true" />
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </FundSection>
        {entries.some((entry) => !canDeleteEntry(entry)) && (
          <p className="px-1 text-xs text-muted-foreground">Entries tied to a transaction or a month closeout change from that transaction or closeout.</p>
        )}
      </div>

      <MoveMoneySheet
        open={moveOpen}
        onOpenChange={(open) => { setMoveOpen(open); if (!open) setArchiveAfterMove(false) }}
        fund={fund}
        onMoved={async (message) => {
          if (archiveAfterMove) {
            await financialAuthority.setFundStatus(fund.id, "archived")
            setNotice(`${message} ${fund.name} is archived.`)
          } else {
            setNotice(message)
          }
          await reload()
        }}
      />
      {archiveCopy && <ArchiveQuestion
        open
        onOpenChange={(open) => { if (!open) setArchiveCopy(null) }}
        name={fund.name}
        copy={archiveCopy}
        onAnswer={(answer) => {
          setArchiveCopy(null)
          if (answer === "move") openMove(true)
          else void archive()
        }}
      />}
      <PlanSheet open={planOpen} onOpenChange={setPlanOpen} month={month} onSaved={() => void reload()} />
      <FundDialog open={fundDialogOpen} mode="edit" fund={fund} onOpenChange={setFundDialogOpen} onSaved={() => { setFundDialogOpen(false); void reload() }} />
      <FundEntryDialog open={entryDialogOpen} mode={entryDialogMode} intent={entryIntent} fund={fund} entry={selectedEntry} onOpenChange={setEntryDialogOpen} onSaved={() => { setEntryDialogOpen(false); void reload() }} />
      <ResponsiveConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
        title="Delete this entry?"
        description={deleteTarget ? `${entryView(deleteTarget).title}, ${money(cents(deleteTarget.amount))}. ${deleteTarget.source_type === "transfer" ? "Both funds change with it." : "The fund balance changes with it."}` : ""}
        confirmLabel="Delete entry"
        confirmVariant="destructive"
        onConfirm={() => void handleDeleteEntry(fund.id, deleteTarget, reload, setDeleteTarget, setError, financialAuthority.deleteFundEntry)}
      />
    </FundShell>
  )
}
