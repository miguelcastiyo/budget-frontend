import { cn } from "@/lib/utils"

interface ProgressBarProps {
  /** Fill, 0-100. */
  value: number
  /** Where an even spread of the budget would be today, 0-100. Omit outside the current month. */
  marker?: number | null
  showMarkerLabel?: boolean
  fillClassName: string
  size?: "md" | "sm"
}

/** A budget bar with an optional "today" tick. Decorative: the figures beside it carry the meaning. */
export function ProgressBar({ value, marker = null, showMarkerLabel = false, fillClassName, size = "sm" }: ProgressBarProps) {
  const fill = Math.min(100, Math.max(0, value))
  const hasMarker = marker !== null && marker > 0 && marker < 100
  return (
    <div className={cn("relative rounded-full bg-accent", size === "md" ? "h-2.5" : "h-2", hasMarker && showMarkerLabel && "mt-6")} aria-hidden="true">
      <div className={cn("h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none", fillClassName)} style={{ width: `${fill}%` }} />
      {hasMarker && (
        <>
          <div
            className={cn("absolute w-0.5 -translate-x-1/2 rounded-full", size === "md" ? "-top-1 h-[18px] bg-foreground" : "-top-[3px] h-3.5 bg-foreground/55")}
            style={{ left: `${marker}%` }}
          />
          {showMarkerLabel && (
            <span className="absolute -top-[22px] -translate-x-1/2 text-[11px] font-medium leading-none text-muted-foreground" style={{ left: `${marker}%` }}>
              Today
            </span>
          )}
        </>
      )}
    </div>
  )
}
