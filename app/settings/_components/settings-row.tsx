import Link from "next/link"
import { ChevronRight, Lock } from "lucide-react"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

const rowClass = "flex min-h-[52px] w-full items-center gap-3 px-4 py-1.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"

export function SettingsIcon({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-secondary/70 text-muted-foreground [&_svg]:size-[18px]", className)}>
      {children}
    </span>
  )
}

type SettingsRowProps = {
  icon: React.ReactNode
  label: string
  /** A second line under the label. */
  description?: string
  /** The value at the right, such as a count. */
  value?: string | null
  /** Shows a lock in place of the value while the Vault is locked. */
  locked?: boolean
  /** Replaces the value, such as a status pill. */
  trailing?: React.ReactNode
} & (
  | { href: string; onClick?: never }
  /** Opens a tray instead of a page. */
  | { href?: never; onClick: () => void }
)

export function SettingsRow({ icon, label, href, onClick, description, value, locked, trailing }: SettingsRowProps) {
  const className = cn(rowClass, description && "min-h-[60px]")
  const content = (
    <>
      <SettingsIcon>{icon}</SettingsIcon>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium leading-tight">{label}</span>
        {description && <span className="mt-0.5 block truncate text-xs text-muted-foreground"><Amount>{description}</Amount></span>}
      </span>
      {trailing ?? (locked
        ? <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Locked" />
        : value && <span className="shrink-0 text-sm tabular-nums text-muted-foreground" data-testid="settings-row-value"><Amount>{value}</Amount></span>)}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </>
  )
  return href === undefined
    ? <button type="button" aria-haspopup="dialog" onClick={onClick} className={className}>{content}</button>
    : <Link href={href} className={className}>{content}</Link>
}

export function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  const id = `settings-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h2 id={id} className="px-1 text-[13px] font-semibold text-muted-foreground">{title}</h2>
      <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
        {children}
      </div>
    </section>
  )
}

export function StatusPill({ tone, children }: { tone: "ok" | "warn"; children: React.ReactNode }) {
  return (
    <span className={cn(
      "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-foreground",
      tone === "ok" ? "bg-success/15" : "bg-warning/20",
    )}>
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", tone === "ok" ? "bg-success" : "bg-warning")} />
      {children}
    </span>
  )
}

/** "No tags yet" and one line on how to add one: every empty list in Settings. */
export function EmptyCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-5" data-testid="settings-empty">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  )
}
