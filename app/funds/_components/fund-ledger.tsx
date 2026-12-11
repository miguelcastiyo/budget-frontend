"use client"

import { MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { FundEntry } from "@/lib/api/types"
import { formatDateTimeValue, formatMonthLabel } from "@/lib/date-filters"
import { formatCurrency } from "@/lib/formatters"
import { cn } from "@/lib/utils"
import { canEditEntry, entryTypeLabel, numberLabel } from "../_lib/fund-view"

export function FundLedger({
  entries,
  entriesCount,
  onEdit,
  onDelete,
}: {
  entries: FundEntry[]
  entriesCount: number
  onEdit: (entry: FundEntry) => void
  onDelete: (entry: FundEntry) => void
}) {
  return (
    <section className="space-y-4 lg:rounded-3xl lg:bg-card lg:p-6 lg:shadow-sm">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-[0.24em] text-muted-foreground">Ledger</p>
          <span className="text-sm text-muted-foreground">{numberLabel(entriesCount, "entry")}</span>
        </div>
        <p className="text-sm text-muted-foreground">Every contribution and withdrawal from this fund.</p>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/70 px-4 py-8 text-center">
          <p className="font-medium text-foreground">No entries yet</p>
          <p className="mt-2 text-sm text-muted-foreground">Add money to start tracking progress.</p>
        </div>
      ) : (
        <div className="divide-y divide-border/70">
          {entries.map((entry) => (
            <div key={entry.id} className="flex items-center gap-3 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <p className="truncate font-medium text-foreground">{entry.note?.trim() || entryTypeLabel(entry)}</p>
                  {entry.source_month ? (
                    <Badge variant="outline" className="shrink-0">
                      {formatMonthLabel(entry.source_month) ?? entry.source_month}
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatDateTimeValue(entry.entry_date, { month: "short", day: "numeric", year: "numeric" })}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <p className={cn("text-base font-semibold tracking-tight", entry.direction === "in" ? "text-success" : "text-foreground")}>
                  {entry.direction === "in" ? "+" : "-"}
                  {formatCurrency(entry.amount)}
                </p>
                {canEditEntry(entry) ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="rounded-full text-muted-foreground hover:text-foreground"
                        aria-label={`Entry actions for ${entryTypeLabel(entry)}`}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="rounded-xl">
                      <DropdownMenuItem
                        onClick={() => onEdit(entry)}
                      >
                        <Pencil className="size-4" />
                        Edit entry
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onDelete(entry)}>
                        <Trash2 className="size-4" />
                        Delete entry
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
