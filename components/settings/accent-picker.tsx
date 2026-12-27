"use client"

import { cn } from "@/lib/utils"
import { ACCENTS, type AccentPreference } from "@/lib/theme/accents"

/**
 * The color themes in the Appearance tray: pressed buttons in a named group, like `SegmentedControl`,
 * four in a row. Each is a circle in the theme's page colour with its primary colour in the middle, for
 * the current light or dark mode, then its name.
 */
export function AccentPicker({
  value,
  dark,
  disabled,
  onChange,
}: {
  value: AccentPreference | null
  dark: boolean
  disabled?: boolean
  onChange: (accent: AccentPreference) => void
}) {
  return (
    <div role="group" aria-label="Color theme" className="grid grid-cols-4 gap-1">
      {ACCENTS.map((accent) => {
        const selected = accent.id === value
        const colors = dark ? accent.dark : accent.light
        return (
          <button
            key={accent.id}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(accent.id)}
            className="group flex min-w-0 flex-col items-center gap-2.5 rounded-xl pb-1 pt-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default"
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-[52px] items-center justify-center rounded-full border ring-offset-[3px] ring-offset-background transition-shadow",
                selected ? "ring-2 ring-primary" : "group-hover:ring-1 group-hover:ring-border",
              )}
              style={{ backgroundColor: colors.background, borderColor: colors.border }}
            >
              <span className="size-6 rounded-full" style={{ backgroundColor: colors.primary }} />
            </span>
            <span className={cn("max-w-full truncate text-[13px] leading-4", selected ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>
              {accent.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
