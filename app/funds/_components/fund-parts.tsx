import { cn } from "@/lib/utils"

export const CARD = "rounded-2xl bg-card text-card-foreground shadow-sm"

/** A titled card, exposed as a region named by its title. */
export function FundSection({ title, aside, className, children }: { title: string; aside?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={cn(CARD, "px-4 pb-1 pt-4", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {aside != null && <span className="text-[13px] text-muted-foreground">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

/** Progress toward a goal, with an optional mark where the balance should be by now. */
export function GoalBar({ label, percent, markerPercent, tone = "primary", size = "sm" }: { label: string; percent: number; markerPercent?: number | null; tone?: "primary" | "savings"; size?: "sm" | "md" }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cn("relative rounded-full bg-accent", size === "md" ? "h-2" : "h-1.5")}
    >
      <div className={cn("h-full rounded-full", tone === "savings" ? "bg-savings" : "bg-primary")} style={{ width: `${percent}%` }} />
      {markerPercent != null && (
        <span title="Where you should be by now" className={cn("absolute w-0.5 rounded-full bg-foreground", size === "md" ? "-top-[3px] h-3.5" : "-top-[3px] h-3")} style={{ left: `${markerPercent}%` }} aria-hidden="true" />
      )}
    </div>
  )
}

/** "On track", "Behind $250" and so on, with a coloured dot. */
export function FundStatus({ text, behind, className }: { text: string; behind: boolean; className?: string }) {
  if (!text) return null
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground", className)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", behind ? "bg-warning" : "bg-success")} aria-hidden="true" />
      {text}
    </span>
  )
}
