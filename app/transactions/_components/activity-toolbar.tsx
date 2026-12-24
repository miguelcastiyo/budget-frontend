"use client"

import { Search, SlidersHorizontal, X } from "lucide-react"
import type { FilterChip } from "@/lib/domain/financial/activity"
import type { Category } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"

const DOTS: Record<Category, string> = { needs: "bg-needs", wants: "bg-wants", savings: "bg-savings" }

/** Search, with the Filters button inside it showing how many are on. */
export function SearchField({ value, onChange, filterCount, onFilters }: { value: string; onChange: (value: string) => void; filterCount: number; onFilters: () => void }) {
  return (
    <label className="flex h-11 min-w-0 items-center gap-2 rounded-full border border-border bg-card pl-3.5 pr-1 text-muted-foreground focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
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
        <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-secondary text-muted-foreground">
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        onClick={(event) => { event.preventDefault(); onFilters() }}
        aria-label={filterCount ? `Filters, ${filterCount} on` : "Filters"}
        title="Filters"
        className={cn("relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-accent", filterCount ? "text-foreground" : "text-muted-foreground")}
      >
        <SlidersHorizontal className="size-[18px]" aria-hidden="true" />
        {filterCount > 0 && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold tabular-nums text-primary-foreground">{filterCount}</span>}
      </button>
    </label>
  )
}

/** While filters are on: a chip for each, which removes it. Nothing when no filter is on. */
export function FilterChips({ chips, onRemove }: { chips: FilterChip[]; onRemove: (key: string) => void }) {
  if (chips.length === 0) return null
  return (
    <div role="toolbar" aria-label="Filters on" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
      {chips.map((chip) => (
        <button key={chip.key} type="button" onClick={() => onRemove(chip.key)} className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-3 text-sm font-medium text-background transition-colors" aria-label={`Remove ${chip.label}`}>
          {chip.category && <span aria-hidden="true" className={cn("size-2 rounded-[2px]", DOTS[chip.category])} />}
          {chip.label}
          <X className="size-[13px]" aria-hidden="true" />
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
