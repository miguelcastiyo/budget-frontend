"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft, Minus, MoreHorizontal, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ResponsiveConfirmDialog } from "@/components/ui/responsive-confirm-dialog"
import { Spinner } from "@/components/ui/spinner"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { ApiError } from "@/lib/api/client"
import type { FundDetail, FundEntry } from "@/lib/api/types"
import { formatMonthLabel } from "@/lib/date-filters"
import { formatCurrency } from "@/lib/formatters"
import { cn } from "@/lib/utils"
import { buildBalanceBreakdownRows, fundProgressWidth, parseAmount, type EntryActionMode, type EntryIntent } from "../_lib/fund-view"
import { handleArchiveRestore, handleDeleteEntry } from "../_lib/fund-actions"
import { FundDialog } from "./fund-dialog"
import { FundEntryDialog } from "./fund-entry-dialog"
import { FundLedger } from "./fund-ledger"
import { FundShell } from "./fund-shell"
import { SavingsPlanFundContext } from "./savings-plan"

export function FundDetailPage() {
  const financialAuthority = useFinancialAuthority()
  const params = useParams<{ fundId: string }>()
  const fundId = typeof params?.fundId === "string" ? params.fundId : ""
  const [fund, setFund] = useState<FundDetail | null>(null)
  const [entries, setEntries] = useState<FundEntry[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [fundDialogOpen, setFundDialogOpen] = useState(false)
  const [entryDialogOpen, setEntryDialogOpen] = useState(false)
  const [entryDialogMode, setEntryDialogMode] = useState<EntryActionMode>("create")
  const [entryIntent, setEntryIntent] = useState<EntryIntent>("add")
  const [selectedEntry, setSelectedEntry] = useState<FundEntry | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FundEntry | null>(null)

  const loadData = useCallback(async () => {
    if (!fundId) {
      return
    }
    if (financialAuthority.isLoading) {
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      const [fundResponse, entriesResponse] = await Promise.all([financialAuthority.getFund(fundId), financialAuthority.getFundEntries(fundId)])
      setFund(fundResponse); setEntries(entriesResponse.items)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.error.message)
      } else {
        setError("Unable to load fund")
      }
    } finally {
      setIsLoading(false)
    }
  }, [financialAuthority, fundId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const savedAmount = fund ? parseAmount(fund.current_balance) : 0
  const goalAmount = fund ? parseAmount(fund.goal_amount) : 0
  const hasGoal = goalAmount > 0
  const percentFunded = fund ? Math.max(0, Math.min(Math.round(parseAmount(fund.percent_funded ?? "0")), 100)) : 0
  const remainingAmount = fund ? Math.max(goalAmount - savedAmount, 0) : 0
  const targetLabel = fund?.target_month ? formatMonthLabel(fund.target_month) ?? fund.target_month : null
  const notesPreview = fund?.notes?.trim()
  const balanceBreakdownRows = fund ? buildBalanceBreakdownRows(fund, entries) : []

  return (
    <FundShell>
      <div className="space-y-6 lg:space-y-8">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" className="rounded-full px-3" asChild>
            <Link href="/insights/funds">
              <ArrowLeft className="size-4" />
              Back
            </Link>
          </Button>
        </div>

        {isLoading && !fund ? (
          <Card className="border-0">
            <CardContent className="flex items-center justify-center gap-3 pt-6">
              <Spinner className="size-5" />
              <span className="text-sm text-muted-foreground">Loading fund...</span>
            </CardContent>
          </Card>
        ) : !fund ? (
          <Card className="border-0">
            <CardContent className="space-y-3 pt-6">
              <p className="font-medium text-foreground">Fund not found</p>
              <p className="text-sm text-muted-foreground">{error ?? "This fund could not be loaded."}</p>
              <Button asChild><Link href="/insights/funds">Return to funds</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {error ? (
              <Card className="border-0">
                <CardContent className="flex items-center justify-between gap-4 pt-6">
                  <p className="text-sm text-destructive">{error}</p>
                  <Button variant="outline" onClick={() => void loadData()}>Retry</Button>
                </CardContent>
              </Card>
            ) : null}

            <Card className="overflow-hidden border border-border/40 bg-card [background-image:radial-gradient(circle_at_top_left,color-mix(in_srgb,var(--primary)_18%,transparent),transparent_42%),linear-gradient(135deg,var(--card),var(--secondary))]">
              <CardContent className="space-y-5 p-5 lg:space-y-6 lg:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-3xl font-semibold tracking-tight text-foreground lg:text-4xl">{fund.name}</h1>
                      {hasGoal ? <Badge variant="outline">Goal</Badge> : null}
                      {fund.status === "archived" ? <Badge variant="outline">Archived</Badge> : null}
                    </div>
                    {notesPreview ? <p className="max-w-2xl text-sm text-muted-foreground">{notesPreview}</p> : null}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="-mr-2 rounded-full text-muted-foreground hover:text-foreground"
                        aria-label={`Fund actions for ${fund.name}`}
                      >
                        <MoreHorizontal className="size-5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="rounded-xl">
                      <DropdownMenuItem onClick={() => setFundDialogOpen(true)}>
                        <Pencil className="size-4" />
                        Edit fund
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => void handleArchiveRestore(fund, fund.status === "active" ? "archive" : "restore", loadData, setError, financialAuthority)}
                      >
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

                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-4xl font-semibold tracking-tight text-foreground lg:text-5xl">
                        {formatCurrency(savedAmount)} <span className="text-base font-medium tracking-normal text-muted-foreground">saved</span>
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {hasGoal ? `of ${formatCurrency(goalAmount)} goal` : "No fixed goal"}
                      </p>
                    </div>
                    {hasGoal ? <p className="pt-2 text-lg font-semibold text-foreground">{percentFunded}%</p> : null}
                  </div>

                  {hasGoal ? (
                    <div className="space-y-3">
                      <div
                        className="h-2 overflow-hidden rounded-full bg-muted/70"
                        role="progressbar"
                        aria-label={`${fund.name}: ${percentFunded} percent funded`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percentFunded}
                      >
                        <div className="h-full rounded-full bg-foreground/80" style={{ width: fundProgressWidth(fund.percent_funded) }} />
                      </div>
                      <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
                        <span className="font-medium text-foreground">
                          {remainingAmount === 0 ? "Goal reached" : `${formatCurrency(remainingAmount)} remaining`}
                        </span>
                        {targetLabel ? <span className="text-muted-foreground">{`Target ${targetLabel}`}</span> : null}
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Button
                    className="h-12 rounded-full"
                    disabled={fund.status !== "active"}
                    onClick={() => {
                      setEntryDialogMode("create")
                      setEntryIntent("add")
                      setSelectedEntry(null)
                      setEntryDialogOpen(true)
                    }}
                  >
                    <Plus className="size-4" />
                    Add money
                  </Button>
                  <Button
                    className="h-12 rounded-full"
                    variant="outline"
                    disabled={fund.status !== "active"}
                    onClick={() => {
                      setEntryDialogMode("create")
                      setEntryIntent("use")
                      setSelectedEntry(null)
                      setEntryDialogOpen(true)
                    }}
                  >
                    <Minus className="size-4" />
                    Use money
                  </Button>
                </div>
              </CardContent>
            </Card>

            <SavingsPlanFundContext fundId={fund.id} />

            <Card className="border-0 bg-transparent shadow-none lg:bg-card lg:shadow-sm">
              <CardContent className="space-y-3 px-0 pt-0 lg:p-6">
                <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">Balance breakdown</p>
                <div className="divide-y divide-border/70 rounded-3xl border border-border/60 bg-card lg:rounded-2xl">
                  {balanceBreakdownRows.map((row) => (
                    <SourceBreakdownRow key={row.label} label={row.label} amount={row.amount} />
                  ))}
                  <SourceBreakdownRow label="Current balance" amount={savedAmount} emphasis />
                </div>
              </CardContent>
            </Card>

            <FundLedger
              entries={entries}
              entriesCount={fund.entries_count}
              onEdit={(entry) => {
                setSelectedEntry(entry)
                setEntryDialogMode("edit")
                setEntryIntent(entry.direction === "out" ? "use" : "add")
                setEntryDialogOpen(true)
              }}
              onDelete={setDeleteTarget}
            />

            <FundDialog
              open={fundDialogOpen}
              mode="edit"
              fund={fund}
              onOpenChange={setFundDialogOpen}
              onSaved={() => {
                setFundDialogOpen(false)
                void loadData()
              }}
            />

            <FundEntryDialog
              open={entryDialogOpen}
              mode={entryDialogMode}
              intent={entryIntent}
              fund={fund}
              entry={selectedEntry}
              onOpenChange={setEntryDialogOpen}
              onSaved={() => {
                setEntryDialogOpen(false)
                void loadData()
              }}
            />

            <ResponsiveConfirmDialog
              open={Boolean(deleteTarget)}
              onOpenChange={(open) => {
                if (!open) {
                  setDeleteTarget(null)
                }
              }}
              title="Delete this entry?"
              description="This only works for manual, starting-balance, and correction entries."
              confirmLabel="Delete entry"
              confirmVariant="destructive"
              onConfirm={() => void handleDeleteEntry(fund.id, deleteTarget, loadData, setDeleteTarget, setError, financialAuthority.deleteFundEntry)}
            >
              <div className="rounded-2xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
                Linked transaction and closeout entries need to be changed from their original workflow.
              </div>
            </ResponsiveConfirmDialog>
          </>
        )}
      </div>
    </FundShell>
  )
}

function SourceBreakdownRow({ label, amount, emphasis = false }: { label: string; amount: number; emphasis?: boolean }) {
  const isNegative = amount < 0

  return (
    <div className={cn("flex items-center justify-between gap-3 px-4 py-3", emphasis ? "bg-muted/30" : null)}>
      <span className={cn("text-sm", emphasis ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</span>
      <span className="font-medium text-foreground">
        {isNegative ? "-" : ""}
        {formatCurrency(Math.abs(amount))}
      </span>
    </div>
  )
}
