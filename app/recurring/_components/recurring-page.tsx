"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Check, ChevronDown, ChevronLeft, ChevronRight, Plus, Repeat, Sparkles } from "lucide-react"
import { BottomNav } from "@/components/layout/bottom-nav"
import { Header } from "@/components/layout/header"
import { Button } from "@/components/ui/button"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import type { Card as CardType, Category, DetectedSubscriptionItem, Tag } from "@/lib/domain/financial/app-types"
import { sortCards } from "@/lib/cards"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { dismissedKeys, dismissKey } from "@/lib/recurring-dismissals"
import { recurringPrefillFromParams, type RecurringPrefill } from "@/lib/recurring-prefill"
import { cn } from "@/lib/utils"
import { useRecurringData } from "../_hooks/use-recurring-data"
import { formatRecurringCommandError } from "../_lib/recurring-errors"
import { groupRecurringRulesBySeries } from "../_lib/recurring-series"
import {
  cents, money, monthLabel, monthName, namesLine, recurringMonthView, seriesDetail, soonLabel, suggestionLine,
  type RecurringMonthView, type RecurringRowView,
} from "../_lib/recurring-view"
import { DateTile, RecurringDetailSheet } from "./recurring-detail-sheet"
import { RecurringEditSheet } from "./recurring-edit-sheet"
import { RecurringNewSheet } from "./recurring-new-sheet"
import { RecurringStopSheet } from "./recurring-stop-sheet"
import { Amount } from "@/components/privacy/amount"

const CARD = "rounded-2xl bg-card text-card-foreground shadow-sm"
const CATEGORY_BAR: Record<Category, string> = { needs: "bg-needs", wants: "bg-wants", savings: "bg-savings" }
const CATEGORY_NAMES: Record<Category, string> = { needs: "Needs", wants: "Wants", savings: "Savings" }

type Sheet = "detail" | "edit" | "stop" | null

export function RecurringPage() {
  const router = useRouter()
  const params = useSearchParams()
  const authority = useFinancialAuthority()
  const month = getCurrentMonthKey()
  const pausedView = params.get("view") === "paused"
  const { data, tags, cards, isLoading, error, setTags, setCards, loadData } = useRecurringData(month)
  const [suggestions, setSuggestions] = useState<DetectedSubscriptionItem[]>([])
  const [newOpen, setNewOpen] = useState(false)
  const [prefill, setPrefill] = useState<Partial<RecurringPrefill> | null>(null)
  const [seriesId, setSeriesId] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const items = useMemo(() => data?.items ?? [], [data?.items])
  const view = useMemo(() => recurringMonthView(items, month), [items, month])
  const versionsBySeries = useMemo(() => groupRecurringRulesBySeries(items), [items])
  const detail = useMemo(
    () => seriesId ? seriesDetail(versionsBySeries.get(seriesId) ?? [], data?.charges ?? [], month) : null,
    [data?.charges, month, seriesId, versionsBySeries],
  )

  const loadSuggestions = useCallback(async () => {
    if (authority.isLoading || !authority.isUnlocked) return
    try {
      const commitments = await authority.getCommitments()
      const active = commitments.subscriptions.filter((item) => item.active)
      const hidden = await dismissedKeys(active.map((item) => item.key))
      setSuggestions(active.filter((item) => !hidden.has(item.key)))
    } catch {
      setSuggestions([])
    }
  }, [authority])

  useEffect(() => { void loadSuggestions() }, [loadSuggestions])

  // A bill filled in elsewhere (Overview's to-do, a subscription Insights found) opens New.
  useEffect(() => {
    if (params.get("start") !== "1") return
    setPrefill(recurringPrefillFromParams(params))
    setNewOpen(true)
    router.replace("/recurring")
  }, [params, router])

  const reload = async () => {
    await loadData()
    await loadSuggestions()
  }

  const openNew = (fill: Partial<RecurringPrefill> | null = null) => {
    setPrefill(fill)
    setNewOpen(true)
  }
  const openDetail = (row: RecurringRowView) => {
    setActionError(null)
    setSeriesId(row.seriesId)
    setSheet("detail")
  }
  const run = async (action: () => Promise<void>, fallback: string, after: Sheet) => {
    setBusy(true)
    setActionError(null)
    try {
      await action()
      await reload()
      setSheet(after)
    } catch (err) {
      setActionError(formatRecurringCommandError(err, fallback))
    } finally {
      setBusy(false)
    }
  }
  const undo = () => {
    if (!detail?.next) return
    const { current, next } = detail
    void run(() => authority.cancelRecurringExpenseChange(current.id, next.id), "Unable to undo the change", sheet)
  }
  const handleCreateTag = async (name: string, iconKey: string): Promise<Tag> => {
    const created = await authority.createTag({ name: name.trim(), icon_key: iconKey || null })
    setTags((previous) => [...previous.filter((tag) => tag.id !== created.id), created])
    return created
  }
  const handleCreateCard = async (name: string): Promise<CardType> => {
    const created = await authority.createCard({ name: name.trim() })
    setCards((previous) => sortCards([...previous.filter((card) => card.id !== created.id), created]))
    return created
  }
  const addSuggestion = (item: DetectedSubscriptionItem) => openNew({
    expense: item.expense, amount: item.amount, category: item.category, tag_id: item.tag_id, card_id: item.card_id, billing_day: String(item.billing_day), starts_month: item.starts_month,
  })
  const dismissSuggestion = async (item: DetectedSubscriptionItem) => {
    setSuggestions((current) => current.filter((candidate) => candidate.key !== item.key))
    await dismissKey(item.key)
  }

  const empty = !isLoading && data !== null && versionsBySeries.size === 0

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <Header />
      <main className="mx-auto max-w-lg px-5 pt-standalone-safe-top lg:max-w-2xl lg:px-8">
        <div className="space-y-3 pb-6">
          {pausedView ? (
            <div className="-ml-3 flex items-center gap-1">
              <Link href="/recurring" aria-label="Back to Recurring" className="flex size-11 items-center justify-center rounded-full hover:bg-accent">
                <ChevronLeft className="size-[22px]" />
              </Link>
              <h1 className="text-lg font-semibold">Paused and ended</h1>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <h1 className="text-[28px] font-bold tracking-tight">Recurring</h1>
              {!empty && (
                <Button variant="outline" size="icon" className="size-11 rounded-full bg-card" aria-label="New recurring" onClick={() => openNew()}>
                  <Plus className="size-5" />
                </Button>
              )}
            </div>
          )}

          {error && (
            <div className={cn(CARD, "flex items-center justify-between gap-4 p-4")}>
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" onClick={() => void loadData()} disabled={isLoading}>{isLoading ? "Retrying…" : "Retry"}</Button>
            </div>
          )}

          {data === null ? (
            isLoading && <RecurringLoading />
          ) : pausedView ? (
            <InactiveList view={view} month={month} onOpen={openDetail} />
          ) : empty ? (
            <RecurringEmpty suggestions={suggestions.slice(0, 3)} onNew={() => openNew()} onAdd={addSuggestion} />
          ) : (
            <>
              <RecurringHero view={view} month={month} income={data.income ? cents(data.income) : null} />
              <ComingUp view={view} onOpen={openDetail} />
              <LoggedRow view={view} month={month} onOpen={openDetail} />
              <LaterSection view={view} month={month} onOpen={openDetail} />
              {suggestions[0] && <SuggestionCard item={suggestions[0]} onAdd={addSuggestion} onDismiss={(item) => void dismissSuggestion(item)} />}
              {view.inactive.length > 0 && (
                <Link href="/recurring?view=paused" className="flex min-h-11 items-center justify-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                  <span className="truncate">{inactiveLabel(view)} · {namesLine(view.inactive, 2)}</span>
                  <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              )}
            </>
          )}
        </div>
      </main>
      <BottomNav />

      <RecurringNewSheet
        open={newOpen}
        prefill={prefill}
        tags={tags}
        cards={cards}
        onOpenChange={setNewOpen}
        onCreateTag={handleCreateTag}
        onCreateCard={handleCreateCard}
        onSaved={() => { setNewOpen(false); void reload() }}
      />
      <RecurringDetailSheet
        open={sheet === "detail" && detail !== null}
        detail={detail}
        busy={busy}
        error={actionError}
        onOpenChange={(open) => { if (!open) setSheet(null) }}
        onEdit={() => { setActionError(null); setSheet("edit") }}
        onPause={() => detail && void run(() => authority.pauseRecurringExpense(detail.current.id), "Unable to pause", "detail")}
        onResume={() => detail && void run(() => authority.resumeRecurringExpense(detail.current.id), "Unable to resume", "detail")}
        onUndo={undo}
        onMore={() => { setActionError(null); setSheet("stop") }}
      />
      <RecurringEditSheet
        open={sheet === "edit" && detail !== null}
        item={detail?.current ?? null}
        next={detail?.next ?? null}
        loggedThisMonth={detail?.status === "logged"}
        notStarted={detail?.notStarted ?? false}
        tags={tags}
        cards={cards}
        onOpenChange={(open) => { if (!open) setSheet("detail") }}
        onCreateTag={handleCreateTag}
        onCreateCard={handleCreateCard}
        onSaved={() => { void reload().then(() => setSheet("detail")) }}
      />
      <RecurringStopSheet
        open={sheet === "stop" && detail !== null}
        detail={detail}
        busy={busy}
        error={actionError}
        onOpenChange={(open) => { if (!open) setSheet("detail") }}
        onEnd={() => detail && void run(() => authority.endRecurringExpense(detail.current.id), "Unable to end this item", "detail")}
        onPause={() => detail && void run(() => authority.pauseRecurringExpense(detail.current.id), "Unable to pause", "detail")}
        onDelete={() => detail && void run(() => authority.deleteRecurringExpense(detail.current.id), "Unable to delete this item", null)}
        onUndo={undo}
      />
    </div>
  )
}

function inactiveLabel(view: RecurringMonthView): string {
  const paused = view.inactive.some((row) => row.status === "paused")
  const ended = view.inactive.some((row) => row.status === "ended")
  return paused && ended ? "Paused and ended" : paused ? "Paused" : "Ended"
}

function RecurringHero({ view, month, income }: { view: RecurringMonthView; month: string; income: number | null }) {
  const paidPercent = view.monthlyCents > 0 ? Math.round((view.paidCents / view.monthlyCents) * 100) : 0
  const categories = (["needs", "wants", "savings"] as const).filter((category) => view.byCategory[category] > 0)
  const count = `${view.activeCount} ${view.activeCount === 1 ? "bill or transfer" : "bills and transfers"}`
  const share = income && income > 0 ? ` · ${Math.round((view.monthlyCents / income) * 100)}% of your income` : ""
  return (
    <section aria-label="Every month" className={cn(CARD, "p-5")}>
      <p className="text-[13px] font-medium text-muted-foreground">Every month</p>
      <p className="mt-1.5 text-[40px] font-bold leading-[44px] tracking-tight tabular-nums"><Amount>{money(view.monthlyCents)}</Amount></p>
      <p className="mt-1 text-[13px] text-muted-foreground">{count}{share}</p>
      {view.monthlyCents > 0 && (
        <>
          <div className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {categories.map((category) => (
              <span key={category} className={CATEGORY_BAR[category]} style={{ width: `${(view.byCategory[category] / view.monthlyCents) * 100}%` }} />
            ))}
          </div>
          <ul aria-label="By category" className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            {categories.map((category) => (
              <li key={category} className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", CATEGORY_BAR[category])} aria-hidden="true" />
                <span className="text-muted-foreground">{CATEGORY_NAMES[category]}</span>
                <span className="font-semibold tabular-nums"><Amount>{money(view.byCategory[category])}</Amount></span>
              </li>
            ))}
          </ul>
          <div className="mt-4 border-t border-border/60 pt-3.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold">{monthName(month)}</span>
              <span className="tabular-nums"><span className="font-semibold"><Amount>{money(view.paidCents)}</Amount></span><span className="text-muted-foreground"> paid · <Amount>{money(view.toComeCents)}</Amount> to come</span></span>
            </div>
            <div role="progressbar" aria-label={`${monthName(month)}: ${paidPercent} percent logged`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={paidPercent} className="mt-2 h-1.5 rounded-full bg-accent">
              <div className="h-full rounded-full bg-primary" style={{ width: `${paidPercent}%` }} />
            </div>
          </div>
        </>
      )}
    </section>
  )
}

function Section({ title, aside, children }: { title: string; aside?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={cn(CARD, "px-4 pb-1 pt-4")}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {aside && <span className="text-[13px] text-muted-foreground tabular-nums"><Amount>{aside}</Amount></span>}
      </div>
      <ul className="mt-1">{children}</ul>
    </section>
  )
}

function ItemRow({ row, meta, note, muted = false, onOpen }: { row: RecurringRowView; meta?: string; note?: string | null; muted?: boolean; onOpen: (row: RecurringRowView) => void }) {
  return (
    <li className="border-b border-border/60 last:border-b-0">
      <button type="button" onClick={() => onOpen(row)} aria-label={`Open ${row.name}`} className="flex w-full items-center gap-3 py-3 text-left">
        <DateTile date={row.date} muted={muted} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{row.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{meta ?? row.meta}</span>
          {row.change && <span className="block truncate text-xs font-medium text-warning">{row.change}</span>}
        </span>
        <span className="shrink-0 text-right">
          <span className={cn("block text-[15px] font-semibold tabular-nums", muted && "text-muted-foreground")}><Amount>{money(row.amountCents)}</Amount></span>
          {note && <span className="block text-[11px] text-muted-foreground">{note}</span>}
        </span>
      </button>
    </li>
  )
}

function ComingUp({ view, onOpen }: { view: RecurringMonthView; onOpen: (row: RecurringRowView) => void }) {
  if (view.comingUp.length === 0) {
    if (view.logged.length === 0) return null
    return (
      <section aria-label="Coming up" className={cn(CARD, "flex items-center gap-3 p-4")}>
        <span className="flex size-9 items-center justify-center rounded-full bg-success/15 text-success" aria-hidden="true"><Check className="size-4" /></span>
        <p className="text-sm">Everything for this month has logged.</p>
      </section>
    )
  }
  return (
    <Section title="Coming up" aside={`${view.comingUp.length} · ${money(view.toComeCents)}`}>
      {view.comingUp.map((row) => (
        <ItemRow key={row.seriesId} row={row} onOpen={onOpen} note={row.status === "due" ? "Due" : soonLabel(row.item.projected_date_for_month)} />
      ))}
    </Section>
  )
}

function LoggedRow({ view, month, onOpen }: { view: RecurringMonthView; month: string; onOpen: (row: RecurringRowView) => void }) {
  const [open, setOpen] = useState(false)
  if (view.logged.length === 0) return null
  return (
    <section aria-label="Logged this month" className={cn(CARD, "px-4")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 py-3.5 text-left">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success/15 text-success" aria-hidden="true"><Check className="size-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">Logged this month</span>
          <span className="block truncate text-xs text-muted-foreground">{namesLine(view.logged)}</span>
        </span>
        <span className="text-[15px] font-semibold tabular-nums"><Amount>{money(view.paidCents)}</Amount></span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <ul aria-label={`Logged in ${monthName(month)}`} className="border-t border-border/60">
          {view.logged.map((row) => <ItemRow key={row.seriesId} row={row} muted onOpen={onOpen} />)}
        </ul>
      )}
    </section>
  )
}

function LaterSection({ view, month, onOpen }: { view: RecurringMonthView; month: string; onOpen: (row: RecurringRowView) => void }) {
  if (view.later.length === 0) return null
  return (
    <Section title="Starting later" aside={String(view.later.length)}>
      {view.later.map((row) => <ItemRow key={row.seriesId} row={row} meta={`Starts in ${monthLabel(row.item.starts_month, month)}${row.meta ? ` · ${row.meta}` : ""}`} onOpen={onOpen} />)}
    </Section>
  )
}

function InactiveList({ view, month, onOpen }: { view: RecurringMonthView; month: string; onOpen: (row: RecurringRowView) => void }) {
  const paused = view.inactive.filter((row) => row.status === "paused")
  const ended = view.inactive.filter((row) => row.status === "ended")
  if (paused.length === 0 && ended.length === 0) {
    return <p className={cn(CARD, "p-4 text-sm text-muted-foreground")}>Nothing is paused or ended.</p>
  }
  return (
    <>
      {paused.length > 0 && (
        <Section title="Paused" aside={String(paused.length)}>
          {paused.map((row) => <ItemRow key={row.seriesId} row={row} muted meta={`Paused${row.meta ? ` · ${row.meta}` : ""}`} onOpen={onOpen} />)}
        </Section>
      )}
      {ended.length > 0 && (
        <Section title="Ended" aside={String(ended.length)}>
          {ended.map((row) => <ItemRow key={row.seriesId} row={row} muted meta={`Ended after ${monthLabel(row.item.ends_month ?? month, month)}`} onOpen={onOpen} />)}
        </Section>
      )}
    </>
  )
}

function SuggestionCard({ item, onAdd, onDismiss }: { item: DetectedSubscriptionItem; onAdd: (item: DetectedSubscriptionItem) => void; onDismiss: (item: DetectedSubscriptionItem) => void }) {
  return (
    <section aria-label="Looks recurring" className={cn(CARD, "p-4")}>
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground"><Sparkles className="size-3.5" aria-hidden="true" />Looks recurring</p>
      <div className="mt-2 flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{item.expense}</span>
          <span className="block truncate text-xs text-muted-foreground"><Amount>{suggestionLine(item)}</Amount></span>
        </span>
        <Button className="h-10 rounded-lg" onClick={() => onAdd(item)} aria-label={`Add ${item.expense}`}>Add</Button>
      </div>
      <button type="button" onClick={() => onDismiss(item)} className="mt-2 text-[13px] font-medium text-muted-foreground hover:text-foreground">Not recurring</button>
    </section>
  )
}

function RecurringEmpty({ suggestions, onNew, onAdd }: { suggestions: DetectedSubscriptionItem[]; onNew: () => void; onAdd: (item: DetectedSubscriptionItem) => void }) {
  return (
    <>
      <section aria-label="No recurring items yet" className={cn(CARD, "p-6 text-center")}>
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-accent" aria-hidden="true"><Repeat className="size-5" /></span>
        <h2 className="mt-4 text-lg font-semibold">Bills that repeat, in one place</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">Add rent, subscriptions and transfers once. Each logs itself on its day, so your budget already knows what’s coming.</p>
        <Button className="mt-5 h-12 w-full rounded-xl text-base font-semibold" onClick={onNew}>
          <Plus className="size-4" aria-hidden="true" />New recurring
        </Button>
      </section>
      {suggestions.length > 0 && (
        <Section title="Found in your activity">
          {suggestions.map((item) => (
            <li key={item.key} className="flex items-center gap-3 border-b border-border/60 py-3 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{item.expense}</span>
                <span className="block truncate text-xs text-muted-foreground"><Amount>{suggestionLine(item)}</Amount></span>
              </span>
              <Button variant="outline" className="h-10 rounded-lg" onClick={() => onAdd(item)} aria-label={`Add ${item.expense}`}>Add</Button>
            </li>
          ))}
        </Section>
      )}
    </>
  )
}

function RecurringLoading() {
  return (
    <div className="space-y-3" aria-label="Loading recurring">
      <div className={cn(CARD, "h-48 animate-pulse")} />
      <div className={cn(CARD, "h-64 animate-pulse")} />
    </div>
  )
}

