"use client"

import { useEffect, useRef, useState, type RefObject } from "react"
import { Check, Plus, Search } from "lucide-react"
import type { Category, Tag } from "@/lib/domain/financial/app-types"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { Input } from "@/components/ui/input"
import { InlineCreateTagControl } from "@/components/budget/inline-create-controls"
import { getTagIcon } from "@/lib/tag-icons"
import { cn } from "@/lib/utils"
import { CATEGORY_CONFIG } from "./transaction-editor-types"
import { TransactionCategoryPicker } from "./transaction-category-picker"

/** How many tags the form shows before More. */
export const TAG_FIELD_QUICK_COUNT = 5

const CATEGORY_DOT: Record<Category, string> = { needs: "bg-needs", wants: "bg-wants", savings: "bg-savings" }

export interface TagCreateState {
  open: boolean
  name: string
  iconKey: string
  submitting: boolean
  onOpenChange: (open: boolean) => void
  onNameChange: (value: string) => void
  onIconKeyChange: (value: string) => void
  onSubmit: () => void
}

interface TransactionTagFieldProps {
  /** Every tag, most used first. */
  tags: Tag[]
  value: string
  onChange: (tagId: string) => void
  category: Category
  /** A category picked by hand with Change. */
  onCategoryPick: (category: Category) => void
  /** Show "Counts as …": once a tag is picked, and always when editing. */
  showCategory: boolean
  tagCategories: Record<string, Category>
  pickerOpen: boolean
  onPickerOpenChange: (open: boolean) => void
  create: TagCreateState
  loading: boolean
  highlight: boolean
  sectionRef: RefObject<HTMLDivElement | null>
}

function CategoryDot({ category }: { category: Category }) {
  return <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-[2px]", CATEGORY_DOT[category])} />
}

/**
 * The sheet's Tag field: the five tags you use most as chips on one row that scrolls sideways,
 * with More pinned at the right for the rest. A tag picked from More goes first, so it shows. Under it, "Counts as Wants · Change": the category follows the tag, and Change picks
 * another one by hand.
 */
export function TransactionTagField({ tags, value, onChange, category, onCategoryPick, showCategory, tagCategories, pickerOpen, onPickerOpenChange, create, loading, highlight, sectionRef }: TransactionTagFieldProps) {
  const [changingCategory, setChangingCategory] = useState(false)
  const quick = tags.slice(0, TAG_FIELD_QUICK_COUNT)
  const selected = tags.find((tag) => tag.id === value)
  const chips = selected && !quick.some((tag) => tag.id === selected.id) ? [selected, ...quick] : quick
  const hasMore = tags.length > quick.length
  const rowRef = useRef<HTMLDivElement>(null)

  // Keep the picked chip in view, for a tag filled in by Log again or picked from More.
  useEffect(() => {
    const row = rowRef.current
    const chip = row?.querySelector<HTMLElement>('[aria-checked="true"]')
    if (!row || !chip) return
    const fade = 32
    const left = chip.offsetLeft - row.offsetLeft
    const right = left + chip.offsetWidth
    if (left < row.scrollLeft) row.scrollTo({ left: Math.max(0, left - 4), behavior: "smooth" })
    else if (right > row.scrollLeft + row.clientWidth - fade) row.scrollTo({ left: right - row.clientWidth + fade, behavior: "smooth" })
  }, [value])

  return (
    <div
      ref={sectionRef}
      data-highlight={highlight || undefined}
      className="-mx-2 min-w-0 scroll-mt-4 space-y-2 rounded-2xl px-2 py-1 transition-colors duration-500 data-[highlight]:bg-primary/10 data-[highlight]:ring-1 data-[highlight]:ring-primary/40"
    >
      <div className="mx-1 flex items-center justify-between">
        <p className="text-sm font-medium text-muted-foreground">Tag</p>
        {!(create.open && !pickerOpen) && (
          <button type="button" onClick={() => { create.onNameChange(""); create.onIconKeyChange(""); create.onOpenChange(true) }} className="flex min-h-8 cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
            <Plus className="size-3.5" aria-hidden="true" />New tag
          </button>
        )}
      </div>
      {create.open && !pickerOpen ? (
        <InlineCreateTagControl
          name={create.name}
          iconKey={create.iconKey}
          onNameChange={create.onNameChange}
          onIconKeyChange={create.onIconKeyChange}
          onCancel={() => create.onOpenChange(false)}
          onSubmit={create.onSubmit}
          isSubmitting={create.submitting}
          subtitle="It will be selected for this transaction."
        />
      ) : tags.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border/60 px-3 py-2.5 text-sm text-muted-foreground">{loading ? "Loading tags…" : "Create a tag to use it for this transaction."}</p>
      ) : (
        // One row: the chips scroll sideways under a fade, and More stays put at the right.
        <div className="flex min-w-0 items-center gap-1" data-testid="tag-chips">
          <div
            ref={rowRef}
            role="radiogroup"
            aria-label="Choose a tag"
            className="-ml-1 flex min-w-0 flex-1 gap-2 overflow-x-auto py-0.5 pl-1 pr-6 [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {chips.map((tag) => {
              const Icon = getTagIcon(tag.name, tag.icon_key)
              const checked = tag.id === value
              return (
                <button
                  key={tag.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  aria-label={tag.name}
                  title={tag.name}
                  onClick={() => onChange(tag.id)}
                  className={cn(
                    "inline-flex h-10 max-w-[14rem] shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors",
                    checked ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:bg-muted/50"
                  )}
                >
                  <Icon className={cn("size-4 shrink-0", !checked && "text-muted-foreground")} aria-hidden="true" />
                  <span className="truncate">{tag.name.trim().replace(/\s+/g, " ")}</span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            aria-label={hasMore ? `All ${tags.length} tags` : "All tags"}
            onClick={() => onPickerOpenChange(true)}
            className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-dashed border-border px-3.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <Search className="size-4" aria-hidden="true" />More
          </button>
        </div>
      )}
      {showCategory && (
        <div className="mx-1 space-y-2">
          <div className="flex min-h-8 items-center gap-2 text-sm text-muted-foreground">
            <CategoryDot category={category} />
            <span>Counts as <b className="font-semibold text-foreground">{CATEGORY_CONFIG[category].label}</b></span>
            <button
              type="button"
              aria-expanded={changingCategory}
              onClick={() => setChangingCategory((current) => !current)}
              className="ml-auto min-h-8 cursor-pointer px-1 text-sm font-semibold text-primary"
            >
              {changingCategory ? "Done" : "Change"}
            </button>
          </div>
          {changingCategory && (
            <TransactionCategoryPicker
              value={category}
              onChange={(next) => {
                onCategoryPick(next)
                setChangingCategory(false)
              }}
            />
          )}
        </div>
      )}
      <TagPickerSheet
        open={pickerOpen}
        onOpenChange={onPickerOpenChange}
        tags={tags}
        value={value}
        tagCategories={tagCategories}
        onSelect={(tagId) => {
          onChange(tagId)
          onPickerOpenChange(false)
        }}
        create={create}
      />
    </div>
  )
}

/** More: every tag, most used first, with search, each tag's usual category, and New tag. */
function TagPickerSheet({ open, onOpenChange, tags, value, tagCategories, onSelect, create }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tags: Tag[]
  value: string
  tagCategories: Record<string, Category>
  onSelect: (tagId: string) => void
  create: TagCreateState
}) {
  const [query, setQuery] = useState("")
  // Each opening starts with an empty search.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setQuery("")
  }
  const normalized = query.trim().toLocaleLowerCase()
  const shown = normalized ? tags.filter((tag) => tag.name.toLocaleLowerCase().includes(normalized)) : tags
  const startCreate = () => {
    create.onNameChange(query.trim())
    create.onIconKeyChange("")
    create.onOpenChange(true)
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={(next) => { if (!next) create.onOpenChange(false); onOpenChange(next) }} title="Choose tag" preventInitialFocus bodyClassName="space-y-3">
      <label className="flex h-11 items-center gap-2.5 rounded-xl border border-border bg-card px-3 text-muted-foreground focus-within:border-ring">
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={`Search ${tags.length} ${tags.length === 1 ? "tag" : "tags"}`}
          aria-label="Search tags"
          enterKeyHint="search"
          className="h-auto border-0 bg-transparent p-0 text-base text-foreground shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
      </label>
      {!normalized && <p className="mx-1 text-sm font-medium text-muted-foreground">Most used first</p>}
      {shown.length > 0 ? (
        <ul role="list" aria-label="Tags" className="divide-y divide-border/60 rounded-2xl bg-card px-4 shadow-sm ring-1 ring-border/40">
          {shown.map((tag) => {
            const Icon = getTagIcon(tag.name, tag.icon_key)
            const checked = tag.id === value
            const usual = tagCategories[tag.id]
            return (
              <li key={tag.id}>
                <button type="button" aria-pressed={checked} onClick={() => onSelect(tag.id)} className="flex min-h-[3.25rem] w-full cursor-pointer items-center gap-3 text-left">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-muted"><Icon className="size-4 text-muted-foreground" aria-hidden="true" /></span>
                  <span className={cn("min-w-0 flex-1 truncate text-[15px]", checked && "font-semibold")}>{tag.name}</span>
                  {usual && <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><CategoryDot category={usual} />{CATEGORY_CONFIG[usual].label}</span>}
                  <span className="flex w-6 justify-end">{checked && <Check className="size-[18px] text-primary" aria-hidden="true" />}</span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="mx-1 text-sm text-muted-foreground">No tag called “{query.trim()}”.</p>
      )}
      {create.open ? (
        <InlineCreateTagControl
          name={create.name}
          iconKey={create.iconKey}
          onNameChange={create.onNameChange}
          onIconKeyChange={create.onIconKeyChange}
          onCancel={() => create.onOpenChange(false)}
          onSubmit={create.onSubmit}
          isSubmitting={create.submitting}
          subtitle="It will be selected for this transaction."
        />
      ) : (
        <button type="button" onClick={startCreate} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border text-[15px] font-medium hover:bg-muted/40">
          <Plus className="size-4" aria-hidden="true" />{normalized && shown.length === 0 ? `New tag “${query.trim()}”` : "New tag"}
        </button>
      )}
    </ResponsiveDialog>
  )
}
