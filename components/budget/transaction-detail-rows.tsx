"use client"

import { useRef, type ComponentType, type ReactNode } from "react"
import { CalendarIcon, ChevronDown, ChevronRight } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

type IconType = ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>

/** The card that holds the sheet's detail rows. */
export function DetailRows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-border/60 rounded-2xl bg-card px-4 shadow-sm ring-1 ring-border/40" data-testid="transaction-details">{children}</div>
}

/**
 * One fact about the transaction, Letterboxd-style: an icon, a label and its value. Tapping opens
 * what's under it in place (`children`), or does `onPress` (a sheet of its own).
 */
export function DetailRow({ icon: Icon, label, value, valueMuted = false, expanded, onToggle, onPress, trailing, children, testId }: {
  icon: IconType
  label: string
  value: ReactNode
  valueMuted?: boolean
  expanded?: boolean
  onToggle?: () => void
  onPress?: () => void
  /** Beside the row, outside its button (Remove context). */
  trailing?: ReactNode
  children?: ReactNode
  testId?: string
}) {
  const expandable = onToggle !== undefined
  const Chevron = expandable && expanded ? ChevronDown : ChevronRight
  return (
    <div data-testid={testId}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={expandable ? Boolean(expanded) : undefined}
          onClick={expandable ? onToggle : onPress}
          className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          <Icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="flex-1 text-[15px]">{label}</span>
          <span className={cn("min-w-0 max-w-[55%] truncate text-[15px]", valueMuted ? "text-muted-foreground" : "font-medium")}>{value}</span>
          {!trailing && <Chevron className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
        </button>
        {trailing}
      </div>
      {expandable && expanded && <div className="pb-3.5">{children}</div>}
    </div>
  )
}

/** A detail row that is a switch (Split, Repeat monthly); what it turns on shows under it. */
export function DetailSwitchRow({ icon: Icon, label, ariaLabel, checked, onCheckedChange, children, testId }: {
  icon: IconType
  label: string
  ariaLabel?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  children?: ReactNode
  testId?: string
}) {
  return (
    <div data-testid={testId}>
      <label className="flex min-h-12 cursor-pointer items-center gap-3">
        <Icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="flex-1 text-[15px]">{label}</span>
        <Switch aria-label={ariaLabel ?? label} checked={checked} onCheckedChange={onCheckedChange} />
      </label>
      {children}
    </div>
  )
}

/** A choice chip inside an opened row (Today, Visa, …). */
export function RowChip({ selected, onClick, children, icon, ariaLabel }: { selected: boolean; onClick: () => void; children: ReactNode; icon?: ReactNode; ariaLabel?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={ariaLabel}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors",
        selected ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:bg-muted/50"
      )}
    >
      {icon}{children}
    </button>
  )
}

/**
 * Pick a date: a chip over the phone's own date picker. Tapping it opens the native picker
 * (on a phone the input itself takes the tap; elsewhere `showPicker`).
 */
export function NativeDateChip({ value, onChange, selected, max }: { value: string; onChange: (value: string) => void; selected: boolean; max?: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <span className={cn(
      "relative inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring/50",
      selected ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground"
    )}>
      <CalendarIcon className={cn("size-4", !selected && "text-muted-foreground")} aria-hidden="true" />
      Pick a date
      <input
        ref={inputRef}
        type="date"
        aria-label="Pick a date"
        value={value}
        max={max}
        onChange={(event) => { if (event.target.value) onChange(event.target.value) }}
        onClick={() => { try { inputRef.current?.showPicker?.() } catch { /* Not offered: the input still takes typing. */ } }}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
      />
    </span>
  )
}
