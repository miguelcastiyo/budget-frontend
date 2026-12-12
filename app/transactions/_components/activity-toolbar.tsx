"use client"

import { ChevronLeft, ChevronRight, Search, SlidersHorizontal, SquareCheck, X } from "lucide-react"
import { CATEGORIES, CATEGORY_LABELS, type FilterChip } from "@/lib/domain/financial/activity"
import type { Category } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"

const DOTS: Record<Category, string> = { needs: "bg-needs", wants: "bg-wants", savings: "bg-savings" }

const chipClass = (on: boolean) => cn(
  "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors",
  on ? "bg-foreground text-background" : "border border-border bg-card text-foreground hover:bg-accent",
)

/** Steps through months; the forward arrow stops at this month. */
export function MonthPill({ label, onPrevious, onNext, canGoNext }: { label: string; onPrevious: () => void; onNext: () => void; canGoNext: boolean }) {
  const arrow = "flex size-9 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-accent disabled:cursor-default disabled:text-muted-foreground/50 disabled:hover:bg-transparent"
  return (
    <div className="flex items-center gap-0.5 rounded-full border border-border/70 bg-card p-1">
      <button type="button" className={arrow} onClick={onPrevious} aria-label="Previous month"><ChevronLeft className="size-[18px]" aria-hidden="true" /></button>
      <span className="min-w-[86px] text-center text-sm font-semibold" data-testid="activity-month">{label}</span>
      <button type="button" className={arrow} onClick={onNext} disabled={!canGoNext} aria-label="Next month"><ChevronRight className="size-[18px]" aria-hidden="true" /></button>
    </div>
  )
}

/** Search, and beside it the way into selecting several. */
export function SearchField({ value, onChange, onSelectMany }: { value: string; onChange: (value: string) => void; onSelectMany?: () => void }) {
  return (
    <div className="flex gap-2">
      <SearchInput value={value} onChange={onChange} />
      {onSelectMany && (
        <button type="button" onClick={onSelectMany} aria-label="Select transactions" title="Select transactions" className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-card transition-colors hover:bg-accent">
          <SquareCheck className="size-[18px]" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

function SearchInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-card pl-3 pr-1.5 text-muted-foreground focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
      <Search className="size-[18px] shrink-0" aria-hidden="true" />
      <span className="sr-only">Search all activity</span>
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Search all activity"
        className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-secondary text-muted-foreground">
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </label>
  )
}

/**
 * Under search: the Filters button with how many are on, a removable chip for each filter, then quick
 * category chips for the parts not picked yet.
 */
export function FilterChips({ count, chips, categories, onOpen, onRemove, onCategory }: {
  count: number
  chips: FilterChip[]
  categories: Category[]
  onOpen: () => void
  onRemove: (key: string) => void
  onCategory: (category: Category) => void
}) {
  return (
    <div role="toolbar" aria-label="Filter activity" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
      <button type="button" onClick={onOpen} className={chipClass(false)} aria-label={count ? `Filters, ${count} on` : "Filters"}>
        <SlidersHorizontal className="size-[15px]" aria-hidden="true" />
        Filters
        {count > 0 && <span aria-hidden="true" className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[11px] text-primary-foreground">{count}</span>}
      </button>
      {chips.map((chip) => (
        <button key={chip.key} type="button" onClick={() => onRemove(chip.key)} className={chipClass(true)} aria-label={`Remove ${chip.label}`}>
          {chip.category && <span aria-hidden="true" className={cn("size-2 rounded-[2px]", DOTS[chip.category])} />}
          {chip.label}
          <X className="size-[13px]" aria-hidden="true" />
        </button>
      ))}
      {CATEGORIES.filter((category) => !categories.includes(category)).map((category) => (
        <button key={category} type="button" onClick={() => onCategory(category)} className={chipClass(false)} aria-pressed="false">
          <span aria-hidden="true" className={cn("size-2 rounded-[2px]", DOTS[category])} />
          {CATEGORY_LABELS[category]}
        </button>
      ))}
    </div>
  )
}

/** While searching the month: keep to it, or look across all time. */
export function SearchScopeToggle({ monthLabel, scope, onChange }: { monthLabel: string; scope: "month" | "all"; onChange: (scope: "month" | "all") => void }) {
  const option = (value: "month" | "all", label: string) => (
    <button
      type="button"
      aria-pressed={scope === value}
      onClick={() => onChange(value)}
      className={cn("h-[34px] flex-1 cursor-pointer rounded-[9px] text-sm transition-colors", scope === value ? "bg-card font-semibold text-foreground shadow-sm" : "font-medium text-muted-foreground")}
    >
      {label}
    </button>
  )
  return (
    <div role="group" aria-label="Search in" className="flex gap-0.5 rounded-xl bg-secondary p-1">
      {option("month", monthLabel)}
      {option("all", "All time")}
    </div>
  )
}
