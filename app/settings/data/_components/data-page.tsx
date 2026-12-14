"use client"

import { ChevronRight, Download, FileText, Loader2, Unlock, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import type { DataRunItem } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { SettingsIcon } from "../../_components/settings-row"
import { pluralize, runLine, runTitle, undoState, type ExportRange } from "../_lib/import-export"

export function ImportCard({ disabled, busy, onChoose }: { disabled: boolean; busy: boolean; onChoose: () => void }) {
  return (
    <section aria-label="Import" className="space-y-3 rounded-2xl border border-border/70 bg-card px-4 py-4">
      <div className="flex items-center gap-3">
        <SettingsIcon className="bg-success/15 text-success"><Upload /></SettingsIcon>
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold leading-tight">Import a file</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">A CSV from your bank or a spreadsheet</p>
        </div>
      </div>
      <Button type="button" className="h-12 w-full rounded-full text-base font-semibold" disabled={disabled || busy} onClick={onChoose}>
        {busy ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" />Reading the file</> : "Choose a CSV file"}
      </Button>
      <p className="text-xs leading-[17px] text-muted-foreground">You check everything before it’s added. Duplicates of what’s already here are skipped.</p>
    </section>
  )
}

export function ExportRow({ onOpen, disabled }: { onOpen: () => void; disabled: boolean }) {
  return (
    <button type="button" onClick={onOpen} disabled={disabled} className="flex min-h-[60px] w-full items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-1.5 text-left transition-colors hover:bg-accent/40 disabled:opacity-60">
      <SettingsIcon><Download /></SettingsIcon>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium leading-tight">Export</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">Download your transactions as a CSV</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  )
}

function RunRow({ item, onUndo, undoing, disabled }: { item: DataRunItem; onUndo: (item: DataRunItem) => void; undoing: boolean; disabled: boolean }) {
  const state = undoState(item)
  const title = runTitle(item)
  return (
    <li className="flex items-center gap-3 px-4 py-3" data-testid="data-run">
      <SettingsIcon>{item.type === "export" ? <Download /> : <Upload />}</SettingsIcon>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{title}</span>
        <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground">{runLine(item)}</span>
        {state === "too_old" && <span className="mt-1 block text-xs text-muted-foreground">From before Undo existed, so it can’t be undone.</span>}
        {item.error_summary?.startsWith("Rollback status conflicts") && <span className="mt-1 block text-xs text-destructive">This import doesn’t match what’s saved. Reload the page before changing it.</span>}
      </span>
      {(state === "available" || state === "repair_first") && (
        <Button type="button" variant="outline" className="h-9 shrink-0 rounded-full bg-card px-3.5 text-[13px] font-semibold" aria-label={`Undo ${title}`} disabled={disabled || undoing} onClick={() => onUndo(item)}>
          {undoing ? "Undoing…" : "Undo"}
        </Button>
      )}
    </li>
  )
}

export function RunsList({ runs, loading, error, onUndo, undoingId, disabled }: { runs: DataRunItem[]; loading: boolean; error: string | null; onUndo: (item: DataRunItem) => void; undoingId: string | null; disabled: boolean }) {
  const title = runs.some((item) => item.type === "export") ? "Past imports and exports" : "Past imports"
  return (
    <section aria-labelledby="data-runs" className="space-y-1.5">
      <h2 id="data-runs" className="px-1 text-[13px] font-semibold text-muted-foreground">{title}</h2>
      {error && <p role="alert" className="px-1 text-sm text-destructive">{error}</p>}
      {loading && runs.length === 0 ? (
        <p className="rounded-2xl border border-border/70 bg-card px-4 py-6 text-center text-sm text-muted-foreground">Loading…</p>
      ) : runs.length === 0 ? (
        <p className="rounded-2xl border border-border/70 bg-card px-4 py-6 text-center text-sm text-muted-foreground">Nothing imported yet. Imports show up here, with Undo.</p>
      ) : (
        <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
          {runs.slice(0, 20).map((item) => <RunRow key={item.id} item={item} onUndo={onUndo} undoing={undoingId === item.id} disabled={disabled} />)}
        </ul>
      )}
    </section>
  )
}

const RANGES: Array<{ value: ExportRange; label: string }> = [
  { value: "all", label: "All time" },
  { value: "year", label: "This year" },
  { value: "custom", label: "Pick dates" },
]

export function ExportSheet({ open, onOpenChange, range, onRange, from, to, onFrom, onTo, count, error, busy, onDownload }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  range: ExportRange
  onRange: (range: ExportRange) => void
  from: string
  to: string
  onFrom: (value: string) => void
  onTo: (value: string) => void
  count: number | null
  error: string | null
  busy: boolean
  onDownload: () => void
}) {
  const label = count == null ? "Download CSV" : `Download CSV · ${pluralize(count, "transaction")}`
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Export"
      mobileSize="compact"
      bodyClassName="px-4 py-4 sm:px-6"
      footer={<Button type="button" className="h-12 w-full rounded-full text-base font-semibold" disabled={busy || count === 0} onClick={onDownload}>{busy ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" />Preparing</> : label}</Button>}
    >
      <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="px-1 text-[13px] font-semibold text-muted-foreground" id="export-range">Which transactions</p>
        <div role="group" aria-labelledby="export-range" className="flex gap-2">
          {RANGES.map((option) => (
            <button key={option.value} type="button" aria-pressed={range === option.value} onClick={() => onRange(option.value)} className={cn("h-10 flex-1 rounded-full border text-sm font-semibold transition-colors", range === option.value ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-accent/50")}>
              {option.label}
            </button>
          ))}
        </div>
      </div>
      {range === "custom" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-[13px] font-semibold text-muted-foreground">From<input type="date" value={from} onChange={(event) => onFrom(event.target.value)} className="block h-11 w-full rounded-xl border border-border bg-card px-3 text-[15px] font-normal text-foreground" /></label>
          <label className="space-y-1 text-[13px] font-semibold text-muted-foreground">To<input type="date" value={to} onChange={(event) => onTo(event.target.value)} className="block h-11 w-full rounded-xl border border-border bg-card px-3 text-[15px] font-normal text-foreground" /></label>
        </div>
      )}
      {error && <p role="alert" className="px-1 text-sm text-destructive">{error}</p>}
      {count === 0 && !error && <p className="px-1 text-sm text-muted-foreground">{range === "all" ? "There are no transactions to export yet." : "No transactions in those dates."}</p>}
      <p className="px-1 text-[13px] leading-[18px] text-muted-foreground">Includes date, description, amount, budget group, tag, card, context, notes and the split columns (what you paid, owed or settled, paid back). It imports back as-is.</p>
      <div className="flex gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5">
        <Unlock className="mt-0.5 size-[18px] shrink-0 text-warning" aria-hidden="true" />
        <p className="text-[13px] leading-[18px] text-muted-foreground"><span className="font-semibold text-foreground">The file isn’t encrypted.</span> Anyone who has it can read your amounts and notes.</p>
      </div>
      </div>
    </ResponsiveDialog>
  )
}

/** What Undo removes and keeps. The confirm button lives in the dialog footer the page supplies. */
export function UndoDetails({ item }: { item: DataRunItem }) {
  const removed = item.imported_rows ?? 0
  return (
    <div className="space-y-3">
      <p className="px-1 text-[15px] leading-[22px]">This removes the <b className="tabular-nums">{removed.toLocaleString()}</b> {removed === 1 ? "transaction" : "transactions"} that <b>{runTitle(item)}</b> added.</p>
      <dl className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card px-4 text-sm">
        <div className="flex items-center justify-between gap-3 py-3"><dt className="text-muted-foreground">Transactions removed<span className="block text-xs">Including any you’ve edited since</span></dt><dd className="font-medium tabular-nums">{removed.toLocaleString()}</dd></div>
        <div className="flex items-center justify-between gap-3 py-3"><dt className="text-muted-foreground">Tags and cards</dt><dd className="font-medium">Kept</dd></div>
      </dl>
      {undoState(item) === "repair_first" && (
        <div className="flex gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3">
          <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="text-[13px] leading-[18px] text-muted-foreground">This is an older import. Undo first links its transactions to it, then removes them.</p>
        </div>
      )}
    </div>
  )
}
