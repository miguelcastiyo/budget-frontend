"use client"

import type { ComponentType } from "react"
import { CalendarCheck, ChevronRight, HandCoins, ListChecks, Repeat, Split, X } from "lucide-react"
import Link from "next/link"
import { withFrom } from "@/lib/navigation/origin"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

import { Amount } from "@/components/privacy/amount"
import { formatCurrencyCents, formatSavingsCurrency } from "@/lib/formatters"
import type { TodoItem } from "../_lib/overview-view"
import { monthName } from "@/lib/month-labels"
import { oldSplitsLine } from "@/lib/domain/financial/split"
import { cn } from "@/lib/utils"

interface TodoCardProps {
  items: TodoItem[]
  isRetrying: boolean
  onOpenMonth: (month: string) => void
  onRetryRecurring: () => void
  onDismissOldSplits: () => void
}

/** Things that need the user, most urgent first. Renders nothing when there are none. */
export function TodoCard({ items, isRetrying, onOpenMonth, onRetryRecurring, onDismissOldSplits }: TodoCardProps) {
  if (items.length === 0) return null
  return (
    <Card className="gap-0 overflow-hidden border-0 py-0" role="region" aria-label="To do">
      <div className="border-b border-border/60 px-5 py-3.5">
        <h2 className="text-base font-semibold">To do</h2>
      </div>
      <ul className="divide-y divide-border/60">
        {items.map((item) => (
          <li key={itemKey(item)}>
            {item.kind === "review" ? (
              <Link href={withFrom("/review", "overview")} className={ROW}>
                <Row icon={ListChecks} title={`Review ${item.count} ${item.count === 1 ? "transaction" : "transactions"}`} detail="Captured on the go, not sorted yet" chevron />
              </Link>
            ) : item.kind === "close_previous" ? (
              <button type="button" className={ROW} onClick={() => onOpenMonth(item.month)}>
                <Row
                  icon={CalendarCheck}
                  title={`Close ${monthName(item.month)}`}
                  detail={previousDetail(item)}
                  chevron
                />
              </button>
            ) : item.kind === "owed" ? (
              <Link href={withFrom("/transactions/owed", "overview")} className={ROW}>
                <Row icon={HandCoins} title={`Owed to you · ${formatCurrencyCents(item.totalCents)}`} detail={`From ${item.count} ${item.count === 1 ? "split" : "splits"}`} chevron />
              </Link>
            ) : item.kind === "old_splits" ? (
              <div className="flex items-center pr-2">
                <Link href={withFrom("/transactions/splits", "overview")} className={cn(ROW, "flex-1 pr-2")}>
                  <Row icon={Split} title={oldSplitsLine(item.count)} detail="Marked Split before shares · Finish" chevron />
                </Link>
                <button type="button" onClick={onDismissOldSplits} aria-label="Dismiss old splits" className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent/60">
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className={ROW}>
                <Row icon={Repeat} title="Recurring items couldn't post" detail="Showing the last saved totals" />
                <Button type="button" variant="outline" className="h-11 shrink-0 rounded-full px-4" disabled={isRetrying} onClick={onRetryRecurring}>
                  Retry
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}

const ROW = "flex w-full min-h-11 cursor-pointer items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"

function Row({ icon: Icon, title, detail, chevron = false }: { icon: ComponentType<{ className?: string }>; title: string; detail: string; chevron?: boolean }) {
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

function itemKey(item: TodoItem): string {
  return item.kind === "close_previous" ? `close:${item.month}` : item.kind
}

function previousDetail(item: Extract<TodoItem, { kind: "close_previous" }>): string {
  if (!item.result || item.result.type === "balanced") return "Ready to close"
  const amount = formatSavingsCurrency(item.result.amountCents / 100)
  return `Ready to close · ${amount} ${item.result.type === "surplus" ? "under plan" : "over plan"}`
}
