"use client"

import { ChevronRight, ListChecks, Loader2, Sparkles, StickyNote, Unlock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { SettingsIcon } from "../../_components/settings-row"
import type { AssistantSnapshotState } from "../_hooks/use-assistant-snapshot"
import { SNAPSHOT_COVERS, snapshotContentsLine, snapshotDatesLabel, snapshotSizeLabel } from "../_lib/assistant-snapshot"
import { pluralize } from "../_lib/import-export"

export function AssistantRow({ onOpen, disabled }: { onOpen: () => void; disabled: boolean }) {
  return (
    <button type="button" onClick={onOpen} disabled={disabled} className="flex min-h-[60px] w-full items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-1.5 text-left transition-colors hover:bg-accent/40 disabled:opacity-60">
      <SettingsIcon><Sparkles /></SettingsIcon>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium leading-tight">Copy for AI</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">A summary to paste into an AI assistant</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  )
}

function SwitchRow({ id, icon, label, description, checked, onChange }: { id: string; icon: React.ReactNode; label: string; description: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex min-h-[60px] w-full items-center gap-3 px-4 py-1.5">
      <SettingsIcon>{icon}</SettingsIcon>
      <span className="min-w-0 flex-1">
        <span id={`${id}-label`} className="block text-[15px] font-medium leading-tight">{label}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{description}</span>
      </span>
      <Switch aria-labelledby={`${id}-label`} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}

export function AssistantSnapshotSheet({ state }: { state: AssistantSnapshotState }) {
  const { result, error, building, dates, cover } = state
  const ready = result !== null && !error
  const selectedContext = state.contexts.find((item) => item.id === state.contextId)
  const datesLine = dates
    ? `${snapshotDatesLabel(dates.from, dates.to)}${cover === "context" && selectedContext ? ` · ${pluralize(selectedContext.count, "transaction")}` : ""}`
    : null
  return (
    <ResponsiveDialog
      open={state.open}
      onOpenChange={state.setOpen}
      title="Copy for AI"
      description="For Claude, ChatGPT or another assistant"
      mobileSize="compact"
      bodyClassName="px-4 pb-2 pt-1 sm:px-6"
      footer={(
        <Button type="button" className="h-12 w-full rounded-full text-base font-semibold" disabled={!ready} onClick={state.copy}>
          {building ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" />Preparing</> : "Copy snapshot"}
        </Button>
      )}
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <p className="px-1 text-[13px] font-semibold text-muted-foreground" id="snapshot-cover">Covers</p>
          <SegmentedControl labelledBy="snapshot-cover" options={state.hasContexts ? SNAPSHOT_COVERS : SNAPSHOT_COVERS.filter((item) => item.value !== "context")} value={cover} onChange={state.setCover} />
          {cover === "context" && (
            <Select value={state.contextId} onValueChange={state.setContextId}>
              <SelectTrigger aria-label="Context" className="mt-1 h-11 w-full rounded-xl bg-card text-[15px]">
                <SelectValue placeholder="Pick a context" />
              </SelectTrigger>
              <SelectContent>
                {state.contexts.filter((item) => item.count > 0).map((item) => (
                  <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {datesLine && <p className="px-1 text-[13px] tabular-nums text-muted-foreground" data-testid="snapshot-dates">{datesLine}</p>}
        </div>

        <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
          <SwitchRow id="snapshot-transactions" icon={<ListChecks />} label="Transactions" description="To check a statement against them" checked={state.includeTransactions} onChange={state.setIncludeTransactions} />
          <SwitchRow id="snapshot-notes" icon={<StickyNote />} label="Notes" description="Can name people" checked={state.includeNotes} onChange={state.setIncludeNotes} />
        </div>

        <div className="flex gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5">
          <Unlock className="mt-0.5 size-[18px] shrink-0 text-warning" aria-hidden="true" />
          <p className="text-[13px] leading-[18px] text-muted-foreground"><span className="font-semibold text-foreground">It’s plain text.</span> Any app you paste it into can read all of it and may keep it.</p>
        </div>

        {error ? (
          <p role="alert" className="px-1 text-sm text-destructive">{error}</p>
        ) : (
          <div className="flex min-h-11 items-start justify-between gap-3 px-1">
            <p className="min-w-0 text-[13px] leading-[18px] text-muted-foreground" data-testid="snapshot-size">
              {result ? `${snapshotContentsLine(cover, state.includeTransactions, result.transactionCount)} · ${snapshotSizeLabel(result.bytes)}` : "Putting it together…"}
            </p>
            <Button type="button" variant="ghost" className="-mr-2 -mt-2 h-11 shrink-0 rounded-full px-3 text-[13px] font-semibold text-primary" disabled={!ready} onClick={state.download}>Download</Button>
          </div>
        )}
      </div>
    </ResponsiveDialog>
  )
}
