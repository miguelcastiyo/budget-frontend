"use client"

import { RefreshCw } from "lucide-react"
import { useTransactionSheet } from "@/components/budget/transaction-sheet-provider"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export function InsightSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
      <div className="space-y-4">
        <SkeletonCard tall />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
      <div className="hidden space-y-4 lg:block">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  )
}

function SkeletonCard({ tall = false }: { tall?: boolean }) {
  return (
    <Card className="gap-0 border-0 p-5 shadow-sm">
      <div className="animate-pulse space-y-4">
        <div className="h-4 w-32 rounded-full bg-muted" />
        <div className={cn("rounded-2xl bg-muted", tall ? "h-24" : "h-16")} />
        <div className="h-3 w-2/3 rounded-full bg-muted" />
      </div>
    </Card>
  )
}

export function InsightEmptyState() {
  const { openCreate } = useTransactionSheet()
  return (
    <Card className="gap-0 border-0 p-8 text-center shadow-sm">
      <h2 className="text-lg font-semibold">No spending found for this range.</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">Try a different date range or add a transaction.</p>
      <Button type="button" className="mt-5 rounded-full" onClick={openCreate}>
        Add transaction
      </Button>
    </Card>
  )
}

export function InsightErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card className="gap-0 border-destructive/20 bg-destructive/5 p-6 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">Insights could not load.</h2>
          <p className="mt-1 text-sm text-muted-foreground">{message}</p>
        </div>
        <Button type="button" variant="outline" className="rounded-full" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </div>
    </Card>
  )
}
