"use client"

import { useState } from "react"
import Link from "next/link"
import { Header } from "@/components/layout/header"
import { BottomNav } from "@/components/layout/bottom-nav"
import { useTransactionSheet } from "@/components/budget/transaction-sheet-provider"
import { useReviewQueue } from "./_hooks/use-review-queue"
import { ReviewCard } from "./_components/review-card"
import { ReviewDone } from "./_components/review-done"
import { ReviewHeader, ReviewProgress, ReviewViewSwitch, type ReviewView } from "./_components/review-header"
import { ReviewList } from "./_components/review-list"
import { ReviewNotice } from "./_components/review-alerts"
import { ReviewToast } from "./_components/review-toast"

export default function ReviewPage() {
  const review = useReviewQueue()
  const { openCreate } = useTransactionSheet()
  const [view, setView] = useState<ReviewView>("stack")
  const onCapture = review.captureEnabled ? () => openCreate({ capture: true }) : undefined

  if (!review.enabled) {
    return <main className="mx-auto max-w-lg p-6"><p>Review is unavailable.</p><Link href="/" className="underline">Back to Overview</Link></main>
  }

  const { queue, skipped, current, currentDraft, filed, toast } = review
  const skippedCount = queue.filter((item) => skipped.has(item.id)).length
  const total = filed.length + queue.length
  const position = Math.min(total, filed.length + skippedCount + 1)
  const showQueue = !review.loading && queue.length > 0
  const listView = view === "list" && showQueue

  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <Header />
      <main className="mx-auto max-w-lg space-y-3 px-4 pt-standalone-safe-top pb-8">
        <ReviewHeader onCapture={onCapture}>
          {showQueue && (
            <div className="flex items-center justify-between gap-3">
              {listView
                ? <p className="min-w-0 flex-1 text-[13px] tabular-nums text-muted-foreground"><span className="font-semibold text-foreground">{queue.length} waiting</span><span aria-label="Review progress" className="sr-only">{filed.length} filed · {skippedCount} skipped</span></p>
                : <ReviewProgress position={current ? position : total} total={total} filed={filed.length} skipped={skippedCount} />}
              <ReviewViewSwitch view={view} onChange={setView} count={queue.length} />
            </div>
          )}
        </ReviewHeader>

        {!review.recoveryEnabled && review.pendingCount > 0 && (
          <ReviewNotice>Review is temporarily unavailable. Your pending expenses remain encrypted; reconnect or contact support to restore Review.</ReviewNotice>
        )}
        {review.recoveryId && (
          <ReviewNotice>A previous review has an uncertain outcome. <button type="button" className="font-semibold underline" disabled={review.busy} onClick={() => void review.checkRecovery()}>Check previous review</button></ReviewNotice>
        )}
        {review.error && (
          <ReviewNotice tone="error">{review.error} <button type="button" className="font-semibold underline" onClick={review.syncNow}>Sync</button></ReviewNotice>
        )}
        {review.notice && !toast && (
          <ReviewNotice tone="info" role="status">{review.notice}</ReviewNotice>
        )}

        {review.loading ? (
          <ReviewNotice tone="info" role="status">Unlock your Vault to view pending transactions.</ReviewNotice>
        ) : listView ? (
          <ReviewList review={review} onOpen={(id) => { review.open(id); setView("stack") }} onReviewInOrder={() => setView("stack")} />
        ) : current && currentDraft && review.reviewAvailable ? (
          <ReviewCard key={current.id} review={review} item={current} draft={currentDraft} behind={Math.max(0, review.visible.length - 1)} />
        ) : !current ? (
          <ReviewDone filed={filed} skipped={queue.filter((item) => skipped.has(item.id))} onReviewSkipped={review.reviewSkipped} onCapture={onCapture} />
        ) : null}
        {toast && (
          <ReviewToast
            toast={toast}
            busy={review.busy}
            undoDisabled={toast.kind === "filed" ? (!review.canUndo || review.prepared || !review.recoveryEnabled) : !review.recoveryEnabled}
            onUndo={() => { if (toast.kind === "filed") void review.undoFiled(); else void review.undoDelete(toast.pending) }}
          />
        )}
      </main>
      <BottomNav />
    </div>
  )
}
