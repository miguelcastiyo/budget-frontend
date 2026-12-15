"use client"

import type { ComponentType, ReactNode } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { ChevronLeft } from "lucide-react"
import { parseNavTab, type NavTab } from "@/lib/navigation/origin"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** The tab this page was opened from (`?from=`), or `fallback` when it was opened directly. */
export function useNavOrigin(fallback: NavTab): NavTab {
  return parseNavTab(useSearchParams().get("from")) ?? fallback
}

/**
 * The one header for a page below a tab: "‹ Parent" (named "Back to Parent"), then the page title large.
 * `action` sits at the top right on the back row (+ or ⋯); `titleAside` sits right of the title (a month
 * stepper); `description` goes under the title.
 */
export function SubpageHeader({
  back,
  title,
  description,
  action,
  titleAside,
  className,
}: {
  back: { href: string; label: string }
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  titleAside?: ReactNode
  className?: string
}) {
  return (
    <div className={cn("space-y-1", className)} data-subpage-header="true">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Link
          href={back.href}
          aria-label={`Back to ${back.label}`}
          className="-ml-2 inline-flex h-11 min-w-0 items-center gap-0.5 rounded-full px-2 pr-3 text-[15px] text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <ChevronLeft className="size-5 shrink-0" aria-hidden="true" />
          <span className="truncate">{back.label}</span>
        </Link>
        {action}
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h1 className="min-w-0 truncate px-1 text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
        {titleAside}
      </div>
      {description && <div className="px-1 text-sm text-muted-foreground">{description}</div>}
    </div>
  )
}

/**
 * The page's main action at the top right of `SubpageHeader`: "+ New", "+ Invite", "Edit". `label` is what
 * it says; `name` is what a screen reader hears when the short label needs more ("New tag").
 */
export function HeaderAction({ icon: Icon, label, name, onClick, disabled }: { icon: ComponentType<{ className?: string }>; label: string; name?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <Button type="button" variant="secondary" aria-label={name} disabled={disabled} className="h-9 gap-1.5 rounded-full pl-3 pr-3.5 text-sm font-semibold" onClick={onClick}>
      <Icon className="size-4" aria-hidden="true" />{label}
    </Button>
  )
}
