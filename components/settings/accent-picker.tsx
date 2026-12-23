"use client"

import { Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { ACCENTS, type AccentPreference } from "@/lib/theme/accents"

/**
 * The color themes in Settings → Appearance: pressed buttons in a named group, like
 * `SegmentedControl`. Each shows, for the current light or dark mode, its primary colour with its
 * Needs, Wants and Savings trio underneath, then its name and its mood.
 */
export function AccentPicker({
  labelledBy,
  value,
  dark,
  disabled,
  onChange,
  className,
}: {
  labelledBy: string
  value: AccentPreference | null
  dark: boolean
  disabled?: boolean
  onChange: (accent: AccentPreference) => void
  className?: string
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className={cn("grid grid-cols-5", className)}>
      {ACCENTS.map((accent) => {
        const selected = accent.id === value
        const colors = dark ? accent.dark : accent.light
        return (
          <button
            key={accent.id}
            type="button"
            aria-pressed={selected}
            aria-label={`${accent.label}, ${accent.mood}`}
            disabled={disabled}
            onClick={() => onChange(accent.id)}
            className="flex min-w-0 flex-col items-center gap-1 rounded-xl py-2 transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default"
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-7 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-card",
                selected && "ring-2 ring-foreground/70",
              )}
              style={{ backgroundColor: colors.primary }}
            >
              {selected && <Check className={cn("size-3.5", dark && "text-background")} strokeWidth={3} />}
            </span>
            <span aria-hidden="true" className="flex gap-0.5" data-testid="theme-categories">
              {[colors.needs, colors.wants, colors.savings].map((color, index) => (
                <span key={index} className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
              ))}
            </span>
            <span aria-hidden="true" className={cn("max-w-full truncate text-[13px] leading-tight", selected ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>
              {accent.label}
            </span>
            <span aria-hidden="true" className="max-w-full truncate text-[11px] leading-none text-muted-foreground">{accent.mood}</span>
          </button>
        )
      })}
    </div>
  )
}
