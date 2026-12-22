"use client"

import { ChevronRight, ListChecks, Loader2, Sparkles, StickyNote, Unlock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { SettingsIcon } from "../../_components/settings-row"
import type { AssistantSnapshotState } from "../_hooks/use-assistant-snapshot"
import { SNAPSHOT_RANGES, SNAPSHOT_SCOPES, snapshotSizeLine } from "../_lib/assistant-snapshot"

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
        <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
      </span>
      <Switch aria-labelledby={`${id}-label`} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}

const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })

export function AssistantSnapshotSheet({ state }: { state: AssistantSnapshotState }) {
  const { result, error, contexts } = state
  const ready = result !== null && !error
  return (
    <ResponsiveDialog
      open={state.open}
      onOpenChange={state.setOpen}
      title="Copy for AI"
      bodyClassName="px-4 py-4 sm:px-6"
      footer={(
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-12 rounded-full bg-card px-5" disabled={!ready} onClick={state.download}>Download .md</Button>
          <Button type="button" className="h-12 flex-1 rounded-full text-base font-semibold" disabled={!ready} onClick={state.copy}>
            {result === null && !error ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" />Preparing</> : "Copy"}
          </Button>
        </div>
      )}
    >
      <div className="space-y-4">
        <p className="px-1 text-[13px] leading-[18px] text-muted-foreground">Paste it into an assistant like Claude or ChatGPT to ask about your spending, or to check a statement against your transactions. It carries the totals Budget shows, so the answers match what you see here.</p>

        <div className="space-y-1.5">
          <p className="px-1 text-[13px] font-semibold text-muted-foreground" id="snapshot-scope">What to include</p>
          <SegmentedControl labelledBy="snapshot-scope" options={contexts.length > 0 ? SNAPSHOT_SCOPES : SNAPSHOT_SCOPES.filter((item) => item.value === "all")} value={state.scope} onChange={state.setScope} />
        </div>

        {state.scope === "all" ? (
          <div className="space-y-1.5">
            <p className="px-1 text-[13px] font-semibold text-muted-foreground" id="snapshot-range">Dates</p>
            <SegmentedControl labelledBy="snapshot-range" options={SNAPSHOT_RANGES} value={state.range} onChange={state.setRange} />
            {state.range === "custom" && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="space-y-1 text-[13px] font-semibold text-muted-foreground">From<input type="date" value={state.from} onChange={(event) => state.setFrom(event.target.value)} className="block h-11 w-full rounded-xl border border-border bg-card px-3 text-[15px] font-normal text-foreground" /></label>
                <label className="space-y-1 text-[13px] font-semibold text-muted-foreground">To<input type="date" value={state.to} onChange={(event) => state.setTo(event.target.value)} className="block h-11 w-full rounded-xl border border-border bg-card px-3 text-[15px] font-normal text-foreground" /></label>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="px-1 text-[13px] font-semibold text-muted-foreground" id="snapshot-context">Context</p>
            <Select value={state.contextId} onValueChange={state.setContextId}>
              <SelectTrigger aria-labelledby="snapshot-context" className="h-11 w-full rounded-xl bg-card text-[15px]">
                <SelectValue placeholder="Pick a context" />
              </SelectTrigger>
              <SelectContent>
                {contexts.map((item) => (
                  <SelectItem key={item.id} value={item.id}>{item.firstDate && item.lastDate ? `${item.name} · ${shortDate(item.firstDate)} – ${shortDate(item.lastDate)}` : `${item.name} · no transactions`}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
          <SwitchRow id="snapshot-transactions" icon={<ListChecks />} label="Transactions" description="Needed to check a statement" checked={state.includeTransactions} onChange={state.setIncludeTransactions} />
          <SwitchRow id="snapshot-notes" icon={<StickyNote />} label="Notes" description="Notes can name people. Off unless you need them" checked={state.includeNotes} onChange={state.setIncludeNotes} />
        </div>

        {error ? (
          <p role="alert" className="px-1 text-sm text-destructive">{error}</p>
        ) : result ? (
          <p className="px-1 text-[13px] tabular-nums text-muted-foreground" data-testid="snapshot-size">{snapshotSizeLine(result, state.includeTransactions)}</p>
        ) : null}

        <div className="flex gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5">
          <Unlock className="mt-0.5 size-[18px] shrink-0 text-warning" aria-hidden="true" />
          <p className="text-[13px] leading-[18px] text-muted-foreground"><span className="font-semibold text-foreground">It’s plain text.</span> Whatever you paste it into can read your amounts, descriptions and names, and may keep them.</p>
        </div>
      </div>
    </ResponsiveDialog>
  )
}
