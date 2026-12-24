"use client"

import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { OldSplitsTodoRow, ReviewTodoRow } from "@/components/budget/todo-rows"

/**
 * The To do tray Activity's inbox opens when captures and old splits are both waiting: Overview's To do
 * rows for the two things Activity no longer shows. Each opens its page as part of Activity.
 */
export function ActivityTodoTray({ open, onOpenChange, pendingCount, oldSplits, onDismissOldSplits }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  pendingCount: number
  oldSplits: number
  onDismissOldSplits: () => void
}) {
  // With old splits dismissed only captures wait, and the inbox goes straight to Review again.
  const dismissOldSplits = () => { onDismissOldSplits(); onOpenChange(false) }
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="To do"
      mobileSize="compact"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),28rem)] sm:max-w-[28rem]"
      bodyClassName="px-0 pt-0 sm:px-0 sm:pt-0 sm:pb-2"
    >
      <ul className="divide-y divide-border/60" data-testid="activity-todo">
        <li><ReviewTodoRow count={pendingCount} from="activity" /></li>
        <li><OldSplitsTodoRow count={oldSplits} from="activity" onDismiss={dismissOldSplits} /></li>
      </ul>
    </ResponsiveDialog>
  )
}
