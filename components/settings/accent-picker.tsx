"use client"

import { Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { ACCENTS, type AccentPreference } from "@/lib/theme/accents"

/** Bar lengths in the preview card, so it reads as a tiny budget rather than three equal stripes. */
const PREVIEW_BARS = [["needs", "86%"], ["wants", "58%"], ["savings", "38%"]] as const

/**
 * The color themes in Settings → Appearance: pressed buttons in a named group, like
 * `SegmentedControl`, four in a row (two by two on phones under 360px wide). Each is a small preview of the theme in the current light or dark mode (its
 * page colour, a card with its Needs, Wants and Savings bars, and its primary button), then its name
 * and its mood.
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
    <div role="group" aria-labelledby={labelledBy} className={cn("grid grid-cols-2 gap-2 min-[360px]:grid-cols-4", className)}>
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
            className="group flex min-w-0 flex-col gap-1.5 rounded-xl p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default"
          >
            <span
              aria-hidden="true"
              className={cn(
                "relative block w-full rounded-[10px] border p-2 ring-offset-2 ring-offset-card transition-shadow",
                selected ? "ring-2 ring-primary" : "group-hover:ring-1 group-hover:ring-border",
              )}
              style={{ backgroundColor: colors.background, borderColor: colors.border }}
            >
              <span className="block rounded-md border px-1.5 pb-1.5 pt-2" style={{ backgroundColor: colors.card, borderColor: colors.border }}>
                <span className="flex flex-col gap-1" data-testid="theme-categories">
                  {PREVIEW_BARS.map(([key, width]) => (
                    <span key={key} className="block h-1.5 rounded-full" style={{ width, backgroundColor: colors[key] }} />
                  ))}
                </span>
                <span className="mt-2 flex justify-end">
                  <span className="block h-2.5 w-6 rounded-full" style={{ backgroundColor: colors.primary }} />
                </span>
              </span>
              {selected && (
                <span
                  className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full shadow-sm"
                  style={{ backgroundColor: colors.primary }}
                >
                  <Check className={cn("size-3", dark ? "text-background" : "text-white")} strokeWidth={3} />
                </span>
              )}
            </span>
            <span aria-hidden="true" className="flex min-w-0 flex-col items-center gap-0.5">
              <span className={cn("max-w-full truncate text-[13px] leading-tight", selected ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>
                {accent.label}
              </span>
              <span className="max-w-full truncate text-[11px] leading-none text-muted-foreground">{accent.mood}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
