"use client"

import { useState } from "react"
import { CircleStop, Pause, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ResponsiveConfirmDialog } from "@/components/ui/responsive-confirm-dialog"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { cn } from "@/lib/utils"
import { monthLabel, monthName, shortDate, type SeriesDetail } from "../_lib/recurring-view"

/**
 * Stop (board 5), from More: End after this month, Pause, or Delete. With a change scheduled,
 * the sheet offers to undo it first, since none of the three can run alongside one.
 */
export function RecurringStopSheet({
  open,
  detail,
  busy,
  error,
  onOpenChange,
  onEnd,
  onPause,
  onDelete,
  onUndo,
}: {
  open: boolean
  detail: SeriesDetail | null
  busy: boolean
  error: string | null
  onOpenChange: (open: boolean) => void
  onEnd: () => void
  onPause: () => void
  onDelete: () => void
  onUndo: () => void
}) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const month = getCurrentMonthKey()
  if (!detail) return null
  const { current, next, status } = detail
  const running = status === "upcoming" || status === "due" || status === "logged"
  // A scheduled change also ends this version this month; only an End with nothing after it counts.
  const endsThisMonth = current.ends_month === month && next === null
  const charge = shortDate(current.projected_date_for_month)

  return (
    <>
      <ResponsiveDialog
        open={open && !confirmDelete}
        onOpenChange={onOpenChange}
        title={`Stop ${current.expense}?`}
        description="Choose what happens next"
        mobileSize="compact"
          footer={
          <div className="space-y-2">
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button variant="ghost" className="h-12 w-full rounded-xl" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          </div>
        }
      >
        <div className="space-y-2">
          {next && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-accent px-4 py-3">
              <p className="text-sm">A change is scheduled for {monthLabel(next.starts_month, month)}. Undo it to stop this item.</p>
              <Button variant="outline" className="h-10 shrink-0 rounded-lg" onClick={onUndo} disabled={busy}>Undo it</Button>
            </div>
          )}
          {running && !endsThisMonth && (
            <StopOption
              icon={<CircleStop className="size-5" />}
              title={`End after ${monthName(month)}`}
              detail={status === "logged" ? `The ${charge} charge has logged. Nothing after that. It moves to Ended.` : `The ${charge} charge still logs. Nothing after that. It moves to Ended.`}
              disabled={busy || next !== null}
              onClick={onEnd}
            />
          )}
          {running && (
            <StopOption
              icon={<Pause className="size-5" />}
              title="Pause"
              detail="Nothing logs while it’s paused. Resume it from Recurring any time."
              disabled={busy || next !== null}
              onClick={onPause}
            />
          )}
          <StopOption
            icon={<Trash2 className="size-5" />}
            title="Delete"
            detail={`Removes ${current.expense} from Recurring. Charges already logged stay in Activity.`}
            destructive
            disabled={busy || next !== null}
            onClick={() => setConfirmDelete(true)}
          />
        </div>
      </ResponsiveDialog>

      <ResponsiveConfirmDialog
        open={open && confirmDelete}
        onOpenChange={(value) => { if (!value && !busy) setConfirmDelete(false) }}
        title={`Delete ${current.expense}?`}
        description="It leaves Recurring, with its price history. Charges already logged stay in Activity."
        confirmLabel={busy ? "Deleting…" : "Delete"}
        confirmVariant="destructive"
        confirmDisabled={busy}
        closeDisabled={busy}
        onConfirm={() => { onDelete(); setConfirmDelete(false) }}
      />
    </>
  )
}

function StopOption({ icon, title, detail, destructive = false, disabled, onClick }: { icon: React.ReactNode; title: string; detail: string; destructive?: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn("flex w-full items-start gap-3 rounded-xl bg-card p-3.5 text-left ring-1 ring-border transition-colors hover:bg-accent/50 disabled:cursor-not-allowed disabled:opacity-50", destructive && "text-destructive")}
    >
      <span className="mt-0.5 shrink-0" aria-hidden="true">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className={cn("block text-[13px]", destructive ? "text-destructive/80" : "text-muted-foreground")}>{detail}</span>
      </span>
    </button>
  )
}
