"use client"

import { useRef, useState, type ReactNode } from "react"
import { ChevronDown, CreditCard, Plus, Star } from "lucide-react"
import { FormChipRail, type FormChipRailItem } from "@/components/budget/form-chip-rail"
import { InlineCreateCardControl, InlineCreateTagControl } from "@/components/budget/inline-create-controls"
import { ApiError } from "@/lib/api/client"
import type { Card as CardType, Category, RecurringBillingType, Tag } from "@/lib/domain/financial/app-types"
import { getTagIcon } from "@/lib/tag-icons"
import { cn } from "@/lib/utils"

export const CATEGORY_LABELS: Record<Category, string> = { needs: "Needs", wants: "Wants", savings: "Savings" }

const CATEGORY_TONES: Record<Category, string> = {
  needs: "data-[on=true]:bg-needs/15 data-[on=true]:ring-needs/50",
  wants: "data-[on=true]:bg-wants/15 data-[on=true]:ring-wants/50",
  savings: "data-[on=true]:bg-savings/15 data-[on=true]:ring-savings/50",
}

/** Needs, Wants, Savings as three chips. */
export function CategoryChips({ value, onChange }: { value: Category; onChange: (value: Category) => void }) {
  return (
    <div role="radiogroup" aria-label="Category" className="grid grid-cols-3 gap-2">
      {(["needs", "wants", "savings"] as const).map((category) => (
        <button
          key={category}
          type="button"
          role="radio"
          aria-checked={value === category}
          data-on={value === category}
          onClick={() => onChange(category)}
          className={cn("h-11 rounded-xl bg-accent text-sm font-medium ring-1 ring-transparent transition-colors data-[on=true]:font-semibold", CATEGORY_TONES[category])}
        >
          {CATEGORY_LABELS[category]}
        </button>
      ))}
    </div>
  )
}

/** Days 1–31 in a 7-column grid, then Last day. */
export function DayGrid({ billingType, billingDay, onChange }: { billingType: RecurringBillingType; billingDay: number | null; onChange: (billingType: RecurringBillingType, billingDay: number | null) => void }) {
  return (
    <div role="radiogroup" aria-label="Day of the month" className="grid grid-cols-7 gap-1.5">
      {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => {
        const on = billingType === "day_of_month" && billingDay === day
        return (
          <button
            key={day}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`Day ${day}`}
            onClick={() => onChange("day_of_month", day)}
            className={cn("h-10 rounded-lg text-sm tabular-nums transition-colors", on ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-accent")}
          >
            {day}
          </button>
        )
      })}
      <button
        type="button"
        role="radio"
        aria-checked={billingType === "last_day"}
        onClick={() => onChange("last_day", null)}
        className={cn("col-span-4 h-10 rounded-lg text-sm transition-colors", billingType === "last_day" ? "bg-primary font-semibold text-primary-foreground" : "bg-accent hover:bg-accent/70")}
      >
        Last day
      </button>
    </div>
  )
}

/**
 * A row that shows a value and opens its editor below when tapped, as in Settings lists.
 * Only one row of a group is open at a time: the parent holds which.
 */
export function FieldRow({ label, value, open, onToggle, children }: { label: string; value: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="border-b border-border/60 last:border-b-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-12 w-full items-center gap-3 py-2 text-left">
        <span className="flex-1 text-[15px]">{label}</span>
        <span className="min-w-0 truncate text-[15px] text-muted-foreground">{value}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && <div className="pb-3">{children}</div>}
    </div>
  )
}

function cardChipLabel(card: CardType): ReactNode {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span>{card.name.trim().replace(/\s+/g, " ")}</span>
      {card.is_favorite && <Star className="h-3 w-3 fill-amber-400 text-amber-500" />}
    </span>
  )
}

const errorText = (err: unknown, fallback: string) => err instanceof ApiError ? err.error.message : fallback

/** Tags as a chip rail, with New tag. */
export function TagPicker({ tags, value, onChange, onCreateTag }: { tags: Tag[]; value: string; onChange: (tagId: string) => void; onCreateTag: (name: string, iconKey: string) => Promise<Tag> }) {
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState("")
  const [iconKey, setIconKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const submit = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const created = await onCreateTag(name, iconKey)
      onChangeRef.current(created.id)
      setCreating(false)
      setName("")
      setIconKey("")
    } catch (err) {
      setError(errorText(err, "Unable to create tag"))
    } finally {
      setBusy(false)
    }
  }

  if (creating) {
    return (
      <div className="space-y-2">
        <InlineCreateTagControl
          name={name}
          iconKey={iconKey}
          onNameChange={setName}
          onIconKeyChange={setIconKey}
          onCancel={() => { setCreating(false); setName(""); setIconKey("") }}
          onSubmit={() => void submit()}
          isSubmitting={busy}
          subtitle="It will be selected for this item."
          compact
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-2">
      {tags.length > 0 && (
        <FormChipRail
          items={tags.map((tag) => {
            const TagIcon = getTagIcon(tag.name, tag.icon_key)
            return { value: tag.id, label: tag.name.trim().replace(/\s+/g, " "), icon: <TagIcon className="h-4 w-4 shrink-0" />, ariaLabel: tag.name, title: tag.name } satisfies FormChipRailItem
          })}
          value={value}
          onValueChange={onChange}
          ariaLabel="Choose a tag"
        />
      )}
      <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground">
        <Plus className="size-3.5" aria-hidden="true" />
        New tag
      </button>
    </div>
  )
}

/** Cards as a chip rail with No card first, and New card. */
export function CardPicker({ cards, value, onChange, onCreateCard }: { cards: CardType[]; value: string; onChange: (cardId: string) => void; onCreateCard: (name: string) => Promise<CardType> }) {
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const submit = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const created = await onCreateCard(name)
      onChangeRef.current(created.id)
      setCreating(false)
      setName("")
    } catch (err) {
      setError(errorText(err, "Unable to create card"))
    } finally {
      setBusy(false)
    }
  }

  if (creating) {
    return (
      <div className="space-y-2">
        <InlineCreateCardControl
          name={name}
          onNameChange={setName}
          onCancel={() => { setCreating(false); setName("") }}
          onSubmit={() => void submit()}
          isSubmitting={busy}
          subtitle="It will be selected for this item."
          compact
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-2">
      <FormChipRail
        items={[
          { value: "", label: "No card", icon: <CreditCard className="h-4 w-4 shrink-0" />, selectedTone: "neutral" },
          ...cards.map((card) => ({ value: card.id, label: cardChipLabel(card), icon: <CreditCard className="h-4 w-4 shrink-0" />, ariaLabel: card.name, title: card.name })),
        ]}
        value={value}
        onValueChange={onChange}
        ariaLabel="Choose a card"
      />
      <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground">
        <Plus className="size-3.5" aria-hidden="true" />
        New card
      </button>
    </div>
  )
}

/** Two or three choices as a segmented control of cards: "December · Dec 27 charge". */
export function ChoiceCards<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; title: string; detail: string; disabled?: boolean }[]; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid gap-2", options.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {options.map((option) => {
        const on = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex min-h-14 flex-col items-start justify-center rounded-xl px-3 py-2 text-left ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-45",
              on ? "bg-primary/10 ring-primary" : "bg-card ring-border hover:bg-accent/50",
            )}
          >
            <span className="text-sm font-semibold">{option.title}</span>
            <span className="text-xs text-muted-foreground">{option.detail}</span>
          </button>
        )
      })}
    </div>
  )
}
