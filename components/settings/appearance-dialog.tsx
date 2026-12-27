"use client"

import { Moon, Sun, SunMoon } from "lucide-react"
import { useTheme } from "next-themes"
import { AccentPicker } from "@/components/settings/accent-picker"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { SegmentedControl } from "@/components/ui/segmented-control"
import type { AccentPreference, ThemePreference } from "@/lib/api/types"

export const THEME_OPTIONS: { value: ThemePreference; label: string; icon: React.ReactNode }[] = [
  { value: "system", label: "System", icon: <SunMoon /> },
  { value: "light", label: "Light", icon: <Sun /> },
  { value: "dark", label: "Dark", icon: <Moon /> },
]

/** Grows with the 50/30/20 split, so the bar reads as a budget. */
const CATEGORIES = [
  { label: "Needs", grow: "grow-[5]", color: "bg-needs" },
  { label: "Wants", grow: "grow-[3]", color: "bg-wants" },
  { label: "Savings", grow: "grow-[2]", color: "bg-savings" },
]

/**
 * Settings → Appearance: light or dark, and the color theme. Every choice shows and saves at once, so
 * there is no Save button; `error` is the message of a save that failed and was put back.
 */
export function AppearanceDialog({
  open,
  onOpenChange,
  theme,
  accent,
  disabled,
  error,
  onThemeChange,
  onAccentChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  theme: ThemePreference
  accent: AccentPreference
  disabled: boolean
  error: string | null
  onThemeChange: (theme: ThemePreference) => void
  onAccentChange: (accent: AccentPreference) => void
}) {
  const { resolvedTheme } = useTheme()

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Appearance"
      mobileSize="compact"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),28rem)] sm:max-w-[28rem]"
    >
      <div className="space-y-6 pb-2 pt-1">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {/* A tray is in the page colour, like the control's usual pressed segment, which would look sunken here. */}
        <SegmentedControl
          label="Light or dark"
          className="bg-accent [&_[aria-pressed=true]]:bg-card dark:[&_[aria-pressed=true]]:bg-foreground/15"
          options={THEME_OPTIONS}
          value={theme}
          disabled={disabled}
          onChange={onThemeChange}
        />
        <AccentPicker value={accent} dark={resolvedTheme === "dark"} disabled={disabled} onChange={onAccentChange} />
        <div aria-hidden="true" data-testid="theme-categories">
          <div className="flex gap-[3px]">
            {CATEGORIES.map((item) => <span key={item.label} className={`h-2 basis-0 rounded-full ${item.grow} ${item.color}`} />)}
          </div>
          <div className="mt-2.5 flex justify-center gap-4 text-xs text-muted-foreground">
            {CATEGORIES.map((item) => (
              <span key={item.label} className="flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${item.color}`} />
                {item.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </ResponsiveDialog>
  )
}
