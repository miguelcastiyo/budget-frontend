"use client"

import { CalendarCheck, HandCoins, Repeat } from "lucide-react"
import Link from "next/link"
import { withFrom } from "@/lib/navigation/origin"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { OldSplitsTodoRow, ReviewTodoRow, TODO_ROW, TodoRowContent } from "@/components/budget/todo-rows"
import { formatCurrencyCents, formatSavingsCurrency } from "@/lib/formatters"
import type { TodoItem } from "../_lib/overview-view"
import { monthName } from "@/lib/month-labels"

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
              <ReviewTodoRow count={item.count} from="overview" />
            ) : item.kind === "close_previous" ? (
              <button type="button" className={TODO_ROW} onClick={() => onOpenMonth(item.month)}>
                <TodoRowContent
                  icon={CalendarCheck}
                  title={`Close ${monthName(item.month)}`}
                  detail={previousDetail(item)}
                  chevron
                />
              </button>
            ) : item.kind === "owed" ? (
              <Link href={withFrom("/transactions/owed", "overview")} className={TODO_ROW}>
                <TodoRowContent icon={HandCoins} title={`Owed to you · ${formatCurrencyCents(item.totalCents)}`} detail={`From ${item.count} ${item.count === 1 ? "split" : "splits"}`} chevron />
              </Link>
            ) : item.kind === "old_splits" ? (
              <OldSplitsTodoRow count={item.count} from="overview" onDismiss={onDismissOldSplits} />
            ) : (
              <div className={TODO_ROW}>
                <TodoRowContent icon={Repeat} title="Recurring items couldn't post" detail="Showing the last saved totals" />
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

function itemKey(item: TodoItem): string {
  return item.kind === "close_previous" ? `close:${item.month}` : item.kind
}

function previousDetail(item: Extract<TodoItem, { kind: "close_previous" }>): string {
  if (!item.result || item.result.type === "balanced") return "Ready to close"
  const amount = formatSavingsCurrency(item.result.amountCents / 100)
  return `Ready to close · ${amount} ${item.result.type === "surplus" ? "under plan" : "over plan"}`
}
