"use client"

import { useState } from "react"
import { Folder, Layers, Loader2, Tag as TagGlyph, Trash2, CreditCard } from "lucide-react"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { Button } from "@/components/ui/button"
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/domain/financial/activity"
import { bulkButtonLabel, bulkProgressLabel, bulkTitle, type BulkAction, type BulkKind } from "@/lib/domain/financial/bulk-edit"
import type { Category } from "@/lib/domain/financial/app-types"
import type { FundDelete } from "@/lib/domain/financial/fund-paid"
import { formatCurrencyCents } from "@/lib/formatters"
import { cn } from "@/lib/utils"

type Named = { id: string; name: string }

/** Replaces the title row while selecting: Cancel, how many are selected, and Select all for the current search and filters. */
export function SelectHeader({ count, allSelected, onCancel, onSelectAll, selectingAll }: { count: number; allSelected: boolean; onCancel: () => void; onSelectAll: () => void; selectingAll: boolean }) {
  const text = "h-11 cursor-pointer px-1 text-[15px] font-semibold disabled:cursor-default disabled:opacity-50"
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 pt-1">
      <button type="button" onClick={onCancel} className={text}>Cancel</button>
      <h1 className="text-[17px] font-semibold" aria-live="polite">{count === 0 ? "Select transactions" : `${count.toLocaleString("en-US")} selected`}</h1>
      <button type="button" onClick={onSelectAll} disabled={selectingAll} className={text}>{allSelected ? "Select none" : "Select all"}</button>
    </div>
  )
}

const ACTIONS: Array<{ kind: BulkKind; label: string; icon: typeof TagGlyph }> = [
  { kind: "tag", label: "Tag", icon: TagGlyph },
  { kind: "category", label: "Category", icon: Layers },
  { kind: "card", label: "Card", icon: CreditCard },
  { kind: "context", label: "Context", icon: Folder },
  { kind: "delete", label: "Delete", icon: Trash2 },
]

/** Floats at the bottom while selecting, in place of the nav. */
export function SelectActionBar({ line, disabled, onAction }: { line: string; disabled: boolean; onAction: (kind: BulkKind) => void }) {
  return (
    <div role="toolbar" aria-label="Change selected" className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-40 mx-auto max-w-lg rounded-3xl border border-border/60 bg-card px-2 pb-1.5 pt-2.5 shadow-[0_8px_24px_rgb(31_35_39/0.16),0_1px_3px_rgb(31_35_39/0.08)]">
      <p className="mb-1 text-center text-[13px] tabular-nums text-muted-foreground" data-testid="activity-selection-line">{line}</p>
      <div className="flex">
        {ACTIONS.map(({ kind, label, icon: Icon }) => (
          <button
            key={kind}
            type="button"
            disabled={disabled}
            onClick={() => onAction(kind)}
            className={cn("flex h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-xs font-semibold transition-colors hover:bg-accent disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent", kind === "delete" && "text-destructive")}
          >
            <Icon className="size-5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

function options(kind: BulkKind, tags: Named[], cards: Named[], contexts: Named[]): Array<{ value: string; label: string; category?: Category }> {
  if (kind === "tag") return tags.map((tag) => ({ value: tag.id, label: tag.name }))
  if (kind === "category") return CATEGORIES.map((category) => ({ value: category, label: CATEGORY_LABELS[category], category }))
  if (kind === "card") return [{ value: "", label: "No card" }, ...cards.map((card) => ({ value: card.id, label: card.name }))]
  if (kind === "context") return [{ value: "", label: "No context" }, ...contexts.map((context) => ({ value: context.id, label: context.name }))]
  return []
}

function actionFor(kind: BulkKind, value: string, fundDelete: FundDelete): BulkAction {
  if (kind === "tag") return { kind, tagId: value }
  if (kind === "category") return { kind, category: value as Category }
  if (kind === "card") return { kind, cardId: value || null }
  if (kind === "context") return { kind, contextId: value || null }
  return { kind: "delete", fundDelete }
}

const DOTS: Record<Category, string> = { needs: "bg-needs", wants: "bg-wants", savings: "bg-savings" }

/** Picks the new tag, category, card or context for every selected transaction, or confirms deleting them. */
export function BulkSheet({ kind, count, fundPaid = null, tags, cards, contexts, progress, onOpenChange, onRun }: {
  kind: BulkKind | null
  count: number
  /** The selected purchases a fund paid (`selectedFundPaid`): deleting them asks whether the money came back. */
  fundPaid?: { count: number; cents: number; fundName: string | null } | null
  tags: Named[]
  cards: Named[]
  contexts: Named[]
  /** How many are finished while it runs; null when idle. */
  progress: number | null
  onOpenChange: (open: boolean) => void
  onRun: (action: BulkAction) => void
}) {
  const [choice, setChoice] = useState<{ kind: BulkKind | null; value: string | null }>({ kind: null, value: null })
  const [fundDelete, setFundDelete] = useState<FundDelete>("returned")
  const value = choice.kind === kind ? choice.value : null
  const running = progress !== null
  const shownKind = kind ?? "tag"
  const list = options(shownKind, tags, cards, contexts)
  const canRun = !running && (shownKind === "delete" || value !== null)

  return (
    <ResponsiveDialog
      open={kind !== null}
      onOpenChange={(open) => { if (!running) onOpenChange(open) }}
      closeDisabled={running}
      title={bulkTitle(shownKind, count)}
      description={shownKind === "delete" ? "This permanently deletes them and cannot be undone." : `For ${count.toLocaleString("en-US")} selected ${count === 1 ? "transaction" : "transactions"}.`}
      mobileSize="compact"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),28rem)] sm:max-w-[28rem]"
      bodyClassName="px-4 pb-4 pt-2 sm:px-6"
      footer={
        <div className="space-y-2">
          {running && (
            <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {bulkProgressLabel(shownKind, progress, count)}
            </p>
          )}
          <Button
            type="button"
            variant={shownKind === "delete" ? "destructive" : "default"}
            className="h-12 w-full rounded-full text-base font-semibold"
            disabled={!canRun}
            onClick={() => onRun(actionFor(shownKind, value ?? "", fundDelete))}
          >
            {bulkButtonLabel(shownKind, count)}
          </Button>
        </div>
      }
    >
      {shownKind === "delete" && fundPaid && (
        <fieldset className="grid gap-2" data-testid="bulk-fund-delete">
          <legend className="mb-1 px-1 text-[15px] leading-[22px]">
            {fundPaid.count === 1 ? "1 of these was" : `${fundPaid.count.toLocaleString("en-US")} of these were`} paid from {fundPaid.fundName ?? "funds"} ({formatCurrencyCents(fundPaid.cents)}). Did that money come back?
          </legend>
          {([
            ["returned", "Yes, or I logged them by mistake", `A refund to the account, or purchases that never happened. ${fundPaid.fundName ?? "Each fund"} gets the money back.`],
            ["gone", "No, the money is gone", `${fundPaid.fundName ?? "The funds"} keep${fundPaid.fundName ? "s" : ""} the withdrawals, so ${fundPaid.fundName ? "it still matches" : "they still match"} your bank.`],
          ] as const).map(([key, label, body]) => (
            <label key={key} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border border-border/70 bg-card px-3 py-2.5", fundDelete === key && "border-foreground/30")}>
              <input type="radio" name="bulk-fund-delete" checked={fundDelete === key} disabled={running} onChange={() => setFundDelete(key)} className="mt-0.5 size-5 shrink-0 accent-primary" />
              <span>
                <span className={cn("block text-[15px]", fundDelete === key ? "font-semibold" : "font-medium")}>{label}</span>
                <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{body}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {shownKind !== "delete" && (
        <div role="radiogroup" aria-label={bulkTitle(shownKind, count)} className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
          {list.map((option) => (
            <button
              key={option.value || "none"}
              type="button"
              role="radio"
              aria-checked={value === option.value}
              disabled={running}
              onClick={() => setChoice({ kind: shownKind, value: option.value })}
              className={cn("flex min-h-12 w-full cursor-pointer items-center gap-2.5 px-4 text-left text-[15px] transition-colors hover:bg-accent/50", value === option.value && "font-semibold")}
            >
              {option.category && <span aria-hidden="true" className={cn("size-2.5 rounded-[3px]", DOTS[option.category])} />}
              <span className="flex-1 truncate">{option.label}</span>
              <span aria-hidden="true" className={cn("size-4 rounded-full border-2", value === option.value ? "border-primary bg-primary shadow-[inset_0_0_0_2px_var(--card)]" : "border-muted-foreground/40")} />
            </button>
          ))}
          {list.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">Nothing to choose from yet.</p>}
        </div>
      )}
    </ResponsiveDialog>
  )
}
