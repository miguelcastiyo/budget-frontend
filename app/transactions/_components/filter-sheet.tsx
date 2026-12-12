"use client"

import { useEffect, useState, type ReactNode } from "react"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { Button } from "@/components/ui/button"
import {
  CATEGORIES,
  CATEGORY_LABELS,
  EMPTY_ACTIVITY_FILTERS,
  MARKS,
  MARK_LABELS,
  activityRange,
  showButtonLabel,
  toggle,
  whenLabel,
  type ActivityFilters,
  type ActivityWhen,
} from "@/lib/domain/financial/activity"
import type { Category } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"

const DOTS: Record<Category, string> = { needs: "bg-needs", wants: "bg-wants", savings: "bg-savings" }
const WHENS: ActivityWhen[] = ["month", "last_30_days", "this_year", "all", "custom"]
const COLLAPSED_TAGS = 6

type Named = { id: string; name: string }

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors",
        on ? "bg-foreground text-background" : "border border-border bg-card text-foreground hover:bg-accent",
      )}
    >
      {children}
    </button>
  )
}

function Group({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-baseline justify-between px-1">
        <h3 className="text-[13px] font-semibold text-muted-foreground">{title}</h3>
        {action}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  )
}

/**
 * One sheet for every filter: When, Category, Tag, Card, Context and Marked. Changes stay in the sheet
 * until its button, which says what you'll get, applies them.
 */
export function FilterSheet({
  open,
  onOpenChange,
  filters,
  month,
  today,
  tags,
  cards,
  contexts,
  preview,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  filters: ActivityFilters
  month: string
  today: string
  /** Most used first. */
  tags: Named[]
  cards: Named[]
  contexts: Named[]
  preview: (draft: ActivityFilters) => Promise<{ count: number; total: string }>
  onApply: (draft: ActivityFilters) => void
}) {
  const [draft, setDraft] = useState(filters)
  const [showAllTags, setShowAllTags] = useState(false)
  const [result, setResult] = useState<{ count: number; total: string } | null>(null)

  // Start from the filters on the page each time the sheet opens.
  const [openedWith, setOpenedWith] = useState<ActivityFilters | null>(null)
  if (open && openedWith !== filters) {
    setOpenedWith(filters)
    setDraft(filters)
    setShowAllTags(false)
  }
  if (!open && openedWith !== null) setOpenedWith(null)

  useEffect(() => {
    if (!open) return
    let current = true
    const timeout = window.setTimeout(() => {
      preview(draft).then((next) => { if (current) setResult(next) }).catch(() => { if (current) setResult(null) })
    }, 120)
    return () => { current = false; window.clearTimeout(timeout) }
  }, [draft, open, preview])

  const set = (patch: Partial<ActivityFilters>) => setDraft((current) => ({ ...current, ...patch }))
  const pickWhen = (when: ActivityWhen) => {
    if (when === "custom") {
      const range = activityRange("month", month, null, today)
      set({ when, custom: draft.custom ?? { from: range.from ?? today, to: range.to ?? today } })
    } else {
      set({ when, custom: null, sort: "date_desc" })
    }
  }

  const selectedTags = tags.filter((tag) => draft.tagIds.includes(tag.id))
  const visibleTags = showAllTags ? tags : [...tags.slice(0, COLLAPSED_TAGS), ...selectedTags.filter((tag) => tags.indexOf(tag) >= COLLAPSED_TAGS)]

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Filters"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),34rem)] sm:max-w-[34rem]"
      contentClassName="sm:max-h-[min(90dvh,46rem)]"
      bodyClassName="px-4 pb-6 pt-2 sm:px-6"
      footer={
        <div className="flex gap-2.5">
          <Button type="button" variant="ghost" className="h-12 flex-1 rounded-full text-base font-semibold" onClick={() => setDraft(EMPTY_ACTIVITY_FILTERS)}>Clear all</Button>
          <Button type="button" className="h-12 flex-[2] rounded-full text-base font-semibold" onClick={() => onApply(draft)} data-testid="activity-filters-apply">
            {showButtonLabel(result?.count ?? null, result?.total ?? null)}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <Group title="When">
          {WHENS.map((when) => (
            <Chip key={when} on={draft.when === when} onClick={() => pickWhen(when)}>
              {when === "custom" ? "Pick dates…" : whenLabel(when, month, null, today)}
            </Chip>
          ))}
        </Group>
        {draft.when === "custom" && draft.custom && (
          <div className="space-y-3 rounded-2xl border border-border/70 bg-card p-3">
            <div className="grid grid-cols-2 gap-3">
              {(["from", "to"] as const).map((edge) => (
                <label key={edge} className="space-y-1 text-[13px] font-medium text-muted-foreground">
                  <span>{edge === "from" ? "From" : "To"}</span>
                  <input
                    type="date"
                    value={draft.custom![edge]}
                    max={today}
                    onChange={(event) => event.target.value && set({ custom: { ...draft.custom!, [edge]: event.target.value } })}
                    className="h-11 w-full rounded-xl border border-border bg-background px-3 text-base text-foreground"
                  />
                </label>
              ))}
            </div>
            <div role="radiogroup" aria-label="Order" className="flex gap-2">
              {([["date_desc", "Newest first"], ["date_asc", "Oldest first"]] as const).map(([sort, label]) => (
                <button
                  key={sort}
                  type="button"
                  role="radio"
                  aria-checked={draft.sort === sort}
                  onClick={() => set({ sort })}
                  className={cn("h-9 flex-1 cursor-pointer rounded-full text-sm font-medium", draft.sort === sort ? "bg-foreground text-background" : "border border-border bg-background")}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <Group title="Category">
          {CATEGORIES.map((category) => (
            <Chip key={category} on={draft.categories.includes(category)} onClick={() => set({ categories: toggle(draft.categories, category) })}>
              <span aria-hidden="true" className={cn("size-2 rounded-[2px]", DOTS[category])} />
              {CATEGORY_LABELS[category]}
            </Chip>
          ))}
        </Group>
        {tags.length > 0 && (
          <Group
            title="Tag"
            action={tags.length > COLLAPSED_TAGS ? (
              <button type="button" onClick={() => setShowAllTags((value) => !value)} className="-my-1.5 cursor-pointer py-1.5 text-[13px] font-semibold">
                {showAllTags ? "Fewer" : `All ${tags.length}`}
              </button>
            ) : null}
          >
            {visibleTags.map((tag) => <Chip key={tag.id} on={draft.tagIds.includes(tag.id)} onClick={() => set({ tagIds: toggle(draft.tagIds, tag.id) })}>{tag.name}</Chip>)}
          </Group>
        )}
        {cards.length > 0 && (
          <Group title="Card">
            {cards.map((card) => <Chip key={card.id} on={draft.cardIds.includes(card.id)} onClick={() => set({ cardIds: toggle(draft.cardIds, card.id) })}>{card.name}</Chip>)}
          </Group>
        )}
        {contexts.length > 0 && (
          <Group title="Context">
            {contexts.map((context) => <Chip key={context.id} on={draft.contextIds.includes(context.id)} onClick={() => set({ contextIds: toggle(draft.contextIds, context.id) })}>{context.name}</Chip>)}
          </Group>
        )}
        <Group title="Marked">
          {MARKS.map((mark) => <Chip key={mark} on={draft.marks.includes(mark)} onClick={() => set({ marks: toggle(draft.marks, mark) })}>{MARK_LABELS[mark]}</Chip>)}
        </Group>
      </div>
    </ResponsiveDialog>
  )
}
