"use client"

import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * A small set of choices where exactly one is on: light or dark, an export's range, how long an invite
 * link works. Pressed buttons in a named group; the one that's on is the raised white segment.
 */
export function SegmentedControl<T extends string | number>({
  label,
  labelledBy,
  options,
  value,
  onChange,
  disabled,
  className,
}: {
  /** The group's name, when no visible heading names it. */
  label?: string
  labelledBy?: string
  options: ReadonlyArray<{ value: T; label: string; icon?: ReactNode }>
  value: T | null
  onChange: (value: T) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <div role="group" aria-label={label} aria-labelledby={labelledBy} data-segmented-control="" className={cn("flex gap-0.5 rounded-xl bg-secondary/70 p-1", className)}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-9 min-w-0 flex-1 truncate rounded-[9px] px-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default",
              selected ? "bg-background font-semibold text-foreground shadow-sm" : "font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {option.icon ? (
              <span className="flex items-center justify-center gap-1.5 [&_svg]:size-4 [&_svg]:shrink-0">
                <span aria-hidden="true">{option.icon}</span>
                {option.label}
              </span>
            ) : option.label}
          </button>
        )
      })}
    </div>
  )
}
