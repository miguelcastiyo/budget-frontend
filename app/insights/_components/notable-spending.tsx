"use client"

import Link from "next/link"
import { format } from "date-fns"
import { ChevronRight, Tag as TagGlyph } from "lucide-react"
import { TransactionPresenceIndicators } from "@/components/budget/transaction-presence-indicators"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import type { Category, InsightsLargestTransactionItem } from "@/lib/domain/financial/app-types"
import { parseIsoDate } from "@/lib/date-filters"
import { formatCurrency, getCategoryColorClass } from "@/lib/formatters"
import { getTagIcon } from "@/lib/tag-icons"
import { TagIcon } from "@/components/common/tag-icon"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"
import { useHideAmounts } from "@/components/privacy/hide-amounts-provider"

export type NotableSpendingItem =
  | {
      type: "single"
      transaction: InsightsLargestTransactionItem
      totalAmount: number
    }
  | {
      type: "group"
      groupKey: string
      expense: string
      amountEach: number
      count: number
      totalAmount: number
      category: Category
      tag: InsightsLargestTransactionItem["tag"]
      cardName: string | null
      isSplit: boolean
      firstDate: string
      lastDate: string
      transactions: InsightsLargestTransactionItem[]
    }

function numberFrom(value: string | number | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number.parseFloat(value ?? "0")
  return Number.isFinite(parsed) ? parsed : 0
}

function formatMoney(value: string | number | null | undefined): string {
  return formatCurrency(numberFrom(value))
}

function dateFromIso(value: string): Date {
  return parseIsoDate(value) ?? new Date(`${value}T00:00:00`)
}

function normalizeGroupKeyPart(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, "")
    .replace(/\s+/g, " ")
}

function notableSpendingGroupKey(item: InsightsLargestTransactionItem): string {
  const tagKey = item.tag.id || item.tag.name

  return [
    normalizeGroupKeyPart(item.expense),
    numberFrom(item.amount).toFixed(2),
    item.category,
    normalizeGroupKeyPart(tagKey),
    normalizeGroupKeyPart(item.card_name),
    item.is_split ? "split" : "single",
  ].join("|")
}

export function buildNotableSpendingItems(items: InsightsLargestTransactionItem[]): NotableSpendingItem[] {
  const groups = new Map<string, InsightsLargestTransactionItem[]>()

  items.forEach((item) => {
    const key = notableSpendingGroupKey(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  })

  return Array.from(groups.entries())
    .map(([groupKey, transactions]) => {
      const sortedTransactions = [...transactions].sort((a, b) => a.date.localeCompare(b.date))
      const first = sortedTransactions[0]
      const amountEach = numberFrom(first.amount)

      if (sortedTransactions.length === 1) {
        return {
          type: "single" as const,
          transaction: first,
          totalAmount: amountEach,
        }
      }

      return {
        type: "group" as const,
        groupKey,
        expense: first.expense,
        amountEach,
        count: sortedTransactions.length,
        totalAmount: sortedTransactions.reduce((total, item) => total + numberFrom(item.amount), 0),
        category: first.category,
        tag: first.tag,
        cardName: first.card_name,
        isSplit: first.is_split,
        firstDate: sortedTransactions[0].date,
        lastDate: sortedTransactions[sortedTransactions.length - 1].date,
        transactions: sortedTransactions,
      }
    })
    .sort((a, b) => Math.abs(b.totalAmount) - Math.abs(a.totalAmount))
}

function formatCompactDateRange(firstDate: string, lastDate: string): string {
  const first = dateFromIso(firstDate)
  const last = dateFromIso(lastDate)

  if (firstDate === lastDate) {
    return format(first, "MMM d, yyyy")
  }

  if (first.getFullYear() === last.getFullYear()) {
    return `${format(first, "MMM d")} - ${format(last, "MMM d, yyyy")}`
  }

  return `${format(first, "MMM d, yyyy")} - ${format(last, "MMM d, yyyy")}`
}

export function NotableSpendingSection({
  items,
  onGroupOpen,
}: {
  items: NotableSpendingItem[]
  onGroupOpen: (group: Extract<NotableSpendingItem, { type: "group" }>) => void
}) {
  return (
    <Card role="region" aria-label="Stood out" className="min-w-0 max-w-full gap-0 overflow-hidden border-0 p-0 shadow-sm">
      <div className="flex min-w-0 items-start justify-between gap-3 border-b border-border/50 px-5 py-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">Stood out</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Largest one-off purchases. Bills are left out.</p>
        </div>
        <Link href="/transactions" className="-my-2 flex min-h-11 shrink-0 items-center text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
          See all
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">Nothing outside your bills in this period.</p>
      ) : (
        <div className="divide-y divide-border/50">
          {items.slice(0, 5).map((item) => (
            item.type === "group" ? (
              <GroupedNotableSpendingRow key={item.groupKey} item={item} onOpen={() => onGroupOpen(item)} />
            ) : (
              <SingleNotableSpendingRow key={item.transaction.transaction_id} item={item.transaction} />
            )
          ))}
        </div>
      )}
    </Card>
  )
}

function SingleNotableSpendingRow({ item }: { item: InsightsLargestTransactionItem }) {

  return (
    <div className="flex min-w-0 items-center gap-3 p-3">
      <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", getCategoryColorClass(item.category))}>
        <TagIcon name={item.tag.name} iconKey={item.tag.icon_key} className="h-4 w-4 text-white" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.expense}</p>
        <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">{item.tag.name}</span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{format(dateFromIso(item.date), "MMM d, yyyy")}</span>
          <TransactionPresenceIndicators hasNotes={Boolean(item.notes)} />
        </div>
      </div>
      <p className="shrink-0 text-right text-sm font-semibold tabular-nums"><Amount>{formatMoney(item.amount)}</Amount></p>
    </div>
  )
}

function GroupedNotableSpendingRow({
  item,
  onOpen,
}: {
  item: Extract<NotableSpendingItem, { type: "group" }>
  onOpen: () => void
}) {
  const { label } = useHideAmounts()

  return (
    <button
      type="button"
      onClick={onOpen}
    className="flex w-full min-w-0 cursor-pointer items-center gap-3 p-3 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      aria-label={label(`Open details for ${item.expense}, ${item.count} payments totaling ${formatMoney(item.totalAmount)}`)}
    >
      <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", getCategoryColorClass(item.category))}>
        <TagIcon name={item.tag.name} iconKey={item.tag.icon_key} className="h-4 w-4 text-white" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.expense}</p>
        <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">{item.tag.name}</span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{item.count} payments</span>
          <TransactionPresenceIndicators hasNotes={item.transactions.some((transaction) => Boolean(transaction.notes))} />
        </div>
      </div>
      <p className="shrink-0 text-right text-sm font-semibold">
        <Amount>{formatMoney(item.totalAmount)}</Amount>
        <span className="block text-[10px] font-medium text-muted-foreground">total</span>
      </p>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/40" />
    </button>
  )
}

export function NotableSpendingGroupSheet({
  group,
  open,
  onOpenChange,
}: {
  group: Extract<NotableSpendingItem, { type: "group" }> | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  if (!group) {
    return null
  }

  const transactionsDescending = [...group.transactions].sort((a, b) => b.date.localeCompare(a.date))

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={group.expense}
      description={`${formatMoney(group.totalAmount)} total`}
      mobileSize="compact"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),42rem)] sm:max-w-[42rem]"
      bodyClassName="pb-6"
    >
      <div className="space-y-4">
        <div className="rounded-2xl bg-secondary/50 p-4">
          <p className="text-sm font-medium">
            {group.count} payments · <Amount>{formatMoney(group.amountEach)}</Amount> each
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatCompactDateRange(group.firstDate, group.lastDate)}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-border/70 bg-background px-2 py-0.5 text-[10px] font-medium">
              <TagGlyph className="h-3 w-3 text-muted-foreground" />
              <span className="truncate">{group.tag.name}</span>
            </span>
            <TransactionPresenceIndicators
              hasCard={Boolean(group.cardName)}
              hasNotes={group.transactions.some((transaction) => Boolean(transaction.notes))}
              className="rounded-full border border-border/70 bg-background px-2 py-1"
              iconClassName="h-3 w-3"
            />
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold">Transactions</h3>
          <div className="mt-2 overflow-hidden rounded-2xl border border-border/60 bg-card divide-y divide-border/50">
            {transactionsDescending.map((transaction) => {
              const TransactionTagIcon = getTagIcon(group.tag.name, group.tag.icon_key)
              return (
                <div key={transaction.transaction_id}>
                  <div className="bg-secondary/40 px-3 py-2">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {format(dateFromIso(transaction.date), "MMM d, yyyy")}
                    </span>
                  </div>
                  <div className="flex min-w-0 items-center gap-3 p-3">
                    <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", getCategoryColorClass(transaction.category))}>
                      <TransactionTagIcon className="h-4 w-4 text-white" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{transaction.expense}</p>
                      <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                        <span className="min-w-0 truncate">{group.tag.name}</span>
                        <TransactionPresenceIndicators
                          hasCard={Boolean(transaction.card_name)}
                          hasNotes={Boolean(transaction.notes)}
                        />
                      </div>
                    </div>
                    <p className="shrink-0 text-right text-sm font-semibold tabular-nums"><Amount>{formatMoney(transaction.amount)}</Amount></p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <Button asChild className="h-11 w-full rounded-xl">
          <Link href="/transactions">View transactions</Link>
        </Button>
      </div>
    </ResponsiveDialog>
  )
}
