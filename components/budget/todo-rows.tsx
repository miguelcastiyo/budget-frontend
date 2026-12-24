"use client"

import type { ComponentType } from "react"
import { ChevronRight, ListChecks, Split, X } from "lucide-react"
import Link from "next/link"
import { Amount } from "@/components/privacy/amount"
import { oldSplitsLine } from "@/lib/domain/financial/split"
import { withFrom, type NavTab } from "@/lib/navigation/origin"
import { cn } from "@/lib/utils"

/**
 * To do rows, shared by Overview's To do card and the To do tray Activity's inbox opens, so both read the
 * same. `from` is the tab the row sits on: the page it opens belongs to that tab.
 */

export const TODO_ROW = "flex w-full min-h-11 cursor-pointer items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"

export function TodoRowContent({ icon: Icon, title, detail, chevron = false }: { icon: ComponentType<{ className?: string }>; title: string; detail: string; chevron?: boolean }) {
  return (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent" aria-hidden="true">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium"><Amount>{title}</Amount></span>
        <span className="block truncate text-xs text-muted-foreground"><Amount>{detail}</Amount></span>
      </span>
      {chevron && <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />}
    </>
  )
}

/** "Review 3 transactions": captures waiting for Review. */
export function ReviewTodoRow({ count, from }: { count: number; from: NavTab }) {
  return (
    <Link href={withFrom("/review", from)} className={TODO_ROW}>
      <TodoRowContent icon={ListChecks} title={reviewTodoTitle(count)} detail="Captured on the go, not sorted yet" chevron />
    </Link>
  )
}

/** "12 old splits need a share", with × to dismiss it until there are more. */
export function OldSplitsTodoRow({ count, from, onDismiss }: { count: number; from: NavTab; onDismiss: () => void }) {
  return (
    <div className="flex items-center pr-2">
      <Link href={withFrom("/transactions/splits", from)} className={cn(TODO_ROW, "flex-1 pr-2")}>
        <TodoRowContent icon={Split} title={oldSplitsLine(count)} detail="Marked Split before shares · Finish" chevron />
      </Link>
      <button type="button" onClick={onDismiss} aria-label="Dismiss old splits" className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent/60">
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}

function reviewTodoTitle(count: number): string {
  return `Review ${count} ${count === 1 ? "transaction" : "transactions"}`
}
