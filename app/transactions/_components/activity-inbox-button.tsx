"use client"

import { useState } from "react"
import Link from "next/link"
import { Inbox } from "lucide-react"
import { withFrom } from "@/lib/navigation/origin"
import { cn } from "@/lib/utils"
import { activityInbox } from "../_lib/activity-inbox"
import { ActivityTodoTray } from "./activity-todo-tray"

const BUTTON = "relative flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"

/**
 * Activity's inbox, beside the title: what the page no longer shows. Captures waiting open Review, old
 * splits open Finish old splits, and both open the To do tray. A dot shows while either waits.
 */
export function ActivityInboxButton({ unlocked, captureEnabled, pendingCount, oldSplits, onDismissOldSplits, className }: {
  unlocked: boolean
  captureEnabled: boolean
  pendingCount: number
  oldSplits: number
  onDismissOldSplits: () => void
  className?: string
}) {
  const [trayOpen, setTrayOpen] = useState(false)
  const inbox = activityInbox({ unlocked, captureEnabled, pendingCount, oldSplits })
  // Once both no longer wait, the tray is gone; don't let it open by itself when they wait again.
  if (inbox.kind !== "tray" && trayOpen) setTrayOpen(false)
  if (inbox.kind === "hidden") return null

  const content = (
    <>
      <Inbox className="size-5" aria-hidden="true" />
      {inbox.dot && <span aria-hidden="true" className="absolute right-2.5 top-2.5 size-2 rounded-full bg-primary ring-2 ring-background" />}
    </>
  )
  if (inbox.kind === "tray") {
    return (
      <>
        <button type="button" onClick={() => setTrayOpen(true)} aria-label={inbox.label} title={inbox.label} aria-haspopup="dialog" className={cn(BUTTON, className)} data-testid="activity-inbox">
          {content}
        </button>
        <ActivityTodoTray open={trayOpen} onOpenChange={setTrayOpen} pendingCount={pendingCount} oldSplits={oldSplits} onDismissOldSplits={onDismissOldSplits} />
      </>
    )
  }
  const href = inbox.kind === "review" ? withFrom("/review", "activity") : withFrom("/transactions/splits", "activity")
  return (
    <Link href={href} aria-label={inbox.label} title={inbox.label} className={cn(BUTTON, className)} data-testid="activity-inbox">
      {content}
    </Link>
  )
}
