"use client"

import Link from "next/link"
import { ChevronRight, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { FundListItem } from "@/lib/api/types"
import { formatMonthLabel } from "@/lib/date-filters"
import { formatCurrency } from "@/lib/formatters"
import { fundProgressWidth, getFundPresentationState, numberLabel, parseAmount } from "../_lib/fund-view"

export function FundListCard({
  fund,
  onEdit,
  onArchiveRestore,
}: {
  fund: FundListItem
  onEdit: () => void
  onArchiveRestore: () => void
}) {
  const savedAmount = parseAmount(fund.current_balance)
  const goalAmount = parseAmount(fund.goal_amount)
  const hasGoal = goalAmount > 0
  const presentationState = getFundPresentationState(fund)
  const isNotStarted = presentationState === "not_started"
  const isGoalReached = presentationState === "goal_reached"
  const percentFunded = Math.max(0, Math.min(Math.round(parseAmount(fund.percent_funded ?? "0")), 100))
  const remainingAmount = Math.max(goalAmount - savedAmount, 0)
  const targetLabel = fund.target_month ? formatMonthLabel(fund.target_month) ?? fund.target_month : null

  return (
    <Card className="overflow-hidden border border-border/50 shadow-sm transition-colors hover:border-border hover:bg-muted/20">
      <CardContent className="relative p-3.5 lg:p-4">
        <div className="absolute right-4 top-3 z-10 lg:right-5 lg:top-4">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="rounded-full text-muted-foreground hover:text-foreground"
                aria-label={`Fund actions for ${fund.name}`}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="rounded-xl">
              <DropdownMenuItem onClick={onEdit}>
                <Pencil className="size-4" />
                Edit fund
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onArchiveRestore}>
                {fund.status === "active" ? (
                  <>
                    <Trash2 className="size-4" />
                    Archive fund
                  </>
                ) : (
                  <>
                    <RotateCcw className="size-4" />
                    Restore fund
                  </>
                )}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <Link
          href={`/insights/funds/${fund.id}`}
          aria-label={`Open ${fund.name}`}
          className="block space-y-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:space-y-3"
        >
          <div className="pr-12">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">{fund.name}</h2>
              {isGoalReached ? <Badge variant="outline">Goal reached</Badge> : hasGoal ? <Badge variant="outline">Goal</Badge> : null}
              {fund.status === "archived" ? <Badge variant="outline">Archived</Badge> : null}
            </div>
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-2xl font-semibold tracking-tight text-foreground lg:text-3xl">{formatCurrency(savedAmount)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {isGoalReached ? `Goal ${formatCurrency(goalAmount)}` : hasGoal ? `of ${formatCurrency(goalAmount)} goal` : "saved"}
              </p>
            </div>
            {hasGoal ? (
              <p className="pt-1 text-sm font-medium text-foreground">
              {isGoalReached ? "100%" : isNotStarted ? "Not started" : `${percentFunded}%`}
              </p>
            ) : null}
          </div>

          {hasGoal ? (
            <div className="space-y-2 lg:space-y-2.5">
              <div
                className="h-1.5 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-label={`${fund.name}: ${percentFunded} percent funded`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percentFunded}
              >
                <div className="h-full rounded-full bg-primary" style={{ width: fundProgressWidth(fund.percent_funded) }} />
              </div>
              {isGoalReached ? null : (
                <div className="space-y-0.5 text-sm">
                  <span className="font-medium text-foreground">{`${formatCurrency(remainingAmount)} remaining`}</span>
                  {targetLabel ? <p className="text-muted-foreground">{`Target ${targetLabel}`}</p> : null}
                </div>
              )}
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{numberLabel(fund.entries_count, "contribution")}</span>
            <span className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground" aria-hidden="true">
              <ChevronRight className="size-4" />
            </span>
          </div>
        </Link>
      </CardContent>
    </Card>
  )
}
