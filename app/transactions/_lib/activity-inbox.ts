import { oldSplitsLine } from "@/lib/domain/financial/split"

/**
 * Activity's inbox holds only what the page itself no longer shows: captures waiting for Review and old
 * splits that need a share. One of them waiting opens its page; both open the To do tray.
 */
export type ActivityInbox =
  | { kind: "hidden" }
  | { kind: "review"; label: string; dot: boolean }
  | { kind: "old_splits"; label: string; dot: true }
  | { kind: "tray"; label: string; dot: true }

export interface ActivityInboxInput {
  unlocked: boolean
  captureEnabled: boolean
  pendingCount: number
  /** Old splits still needing a share and not dismissed (`useOldSplits().waiting`). */
  oldSplits: number
}

export function activityInbox({ unlocked, captureEnabled, pendingCount, oldSplits }: ActivityInboxInput): ActivityInbox {
  if (!unlocked) return { kind: "hidden" }
  if (pendingCount > 0 && oldSplits > 0) return { kind: "tray", label: "To do, 2 items", dot: true }
  if (pendingCount > 0) return { kind: "review", label: `Review ${pendingCount} pending ${pendingCount === 1 ? "transaction" : "transactions"}`, dot: true }
  if (oldSplits > 0) return { kind: "old_splits", label: oldSplitsLine(oldSplits), dot: true }
  if (captureEnabled) return { kind: "review", label: "Open Review", dot: false }
  return { kind: "hidden" }
}
