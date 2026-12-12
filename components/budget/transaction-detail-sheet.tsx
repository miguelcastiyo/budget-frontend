"use client"

import { useRef, useState } from "react"
import { DialogClose, DialogTitle } from "@/components/ui/dialog"
import { ResponsiveDialogFrame, ResponsiveDialogHandle } from "@/components/ui/responsive-dialog"
import { Button } from "@/components/ui/button"
import { formatCurrency, formatCategory, getCategoryColorClass } from "@/lib/formatters"
import { getContextIcon, getTagIcon } from "@/lib/tag-icons"
import type { Transaction } from "@/lib/domain/financial/app-types"
import { CalendarDays, Tag as TagGlyph, CreditCard, Folder, Users, Pencil, Trash2, FileText, X } from "lucide-react"
import { formatDateValue } from "@/lib/date-filters"

interface TransactionDetailSheetProps {
  transaction: Transaction | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onEdit?: (transaction: Transaction) => void
  onDelete: (transactionId: string) => void
  isDeleting?: boolean
}

function formatDate(dateStr: string): string {
  return formatDateValue(dateStr, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  })
}

export function TransactionDetailSheet({
  transaction,
  open,
  onOpenChange,
  onEdit,
  onDelete,
  isDeleting = false,
}: TransactionDetailSheetProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  // The id of the transaction whose delete is being confirmed, so the confirm step never carries over to another one.
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null)

  const handleOpenChange = (next: boolean) => {
    if (!next) setConfirmingDeleteId(null)
    onOpenChange(next)
  }

  if (!transaction) return null
  const confirmingDelete = open && confirmingDeleteId === transaction.id
  const TagIcon = getTagIcon(transaction.tag.name, transaction.tag.icon_key)
  const ContextIcon = transaction.context ? getContextIcon(transaction.context.name, transaction.context.icon_key) : null

  const handleDelete = () => {
    onDelete(transaction.id)
    handleOpenChange(false)
  }

  return (
    <ResponsiveDialogFrame
      open={open}
      onOpenChange={handleOpenChange}
      scrollRef={scrollContainerRef}
      dismissDisabled={isDeleting}
      className="h-auto max-h-[min(calc(100dvh-env(safe-area-inset-top)-0.75rem),46rem)] sm:max-h-[min(90dvh,46rem)] sm:w-[min(calc(100dvw-2rem),32rem)] sm:max-w-[32rem]"
    >
      <div
        ref={scrollContainerRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:px-6 sm:pt-6"
      >
        <ResponsiveDialogHandle className="mt-1 mb-2" />
        <div className="relative pb-6">
          <DialogClose
            disabled={isDeleting}
            className="absolute -right-2 -top-1 inline-flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
          >
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </DialogClose>
          <div className="flex items-center gap-4 pr-10">
            <div className={`w-14 h-14 rounded-2xl ${getCategoryColorClass(transaction.category)} flex items-center justify-center`}>
              <TagIcon className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1">
              <DialogTitle className="text-xl text-left">{transaction.expense}</DialogTitle>
              <p className="text-3xl font-bold mt-1">
                -{formatCurrency(transaction.amount)}
              </p>
            </div>
          </div>
        </div>
        
        <div className="space-y-4 pb-6">
          {/* Details Grid */}
          <div className="bg-secondary/50 rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-background flex items-center justify-center">
                <CalendarDays className="w-5 h-5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Date</p>
                <p className="font-medium">{formatDate(transaction.date)}</p>
              </div>
            </div>

            {transaction.context && ContextIcon && (
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-background flex items-center justify-center">
                  <ContextIcon className="w-5 h-5 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Context</p>
                  <p className="font-medium">{transaction.context.name}</p>
                </div>
              </div>
            )}
            
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-background flex items-center justify-center">
                <Folder className="w-5 h-5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Category</p>
                <p className="font-medium">{formatCategory(transaction.category)}</p>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-background flex items-center justify-center">
                <TagGlyph className="w-5 h-5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Tag</p>
                <p className="font-medium">{transaction.tag.name}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-background flex items-center justify-center">
                <Users className="w-5 h-5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Split</p>
                <p className="font-medium">{transaction.is_split ? "Yes" : "No"}</p>
              </div>
            </div>
            
            {transaction.card && (
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-background flex items-center justify-center">
                  <CreditCard className="w-5 h-5 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Card</p>
                  <p className="font-medium">{transaction.card.name}</p>
                </div>
              </div>
            )}
          </div>

          {transaction.notes && (
            <div className="bg-secondary/50 rounded-2xl p-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-background flex items-center justify-center">
                  <FileText className="w-5 h-5 text-muted-foreground" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">Note</p>
                  <p className="mt-1 whitespace-pre-wrap font-medium leading-6 text-foreground">{transaction.notes}</p>
                </div>
              </div>
            </div>
          )}
          {transaction.is_projected && (
            <p className="rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
              Projected recurring commitment. It will become a posted transaction on its due date.
            </p>
          )}
          
          {/* Actions */}
          {!transaction.is_projected && (confirmingDelete ? (
            <div role="group" aria-label="Confirm delete" className="space-y-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
              <div>
                <p className="font-medium">Delete this transaction?</p>
                <p className="mt-1 text-sm text-muted-foreground">This permanently deletes it and cannot be undone.</p>
              </div>
              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
                <Button type="button" variant="ghost" className="h-12 rounded-xl px-4" disabled={isDeleting} onClick={() => setConfirmingDeleteId(null)}>
                  Cancel
                </Button>
                <Button type="button" variant="destructive" className="h-12 rounded-xl" disabled={isDeleting} onClick={handleDelete}>
                  {isDeleting ? "Deleting..." : "Delete transaction"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <Button
                variant="outline"
                className="h-12 rounded-xl w-full"
                onClick={() => onEdit?.(transaction)}
              >
                <Pencil className="w-4 h-4 mr-2" />
                Edit
              </Button>
              <Button
                variant="outline"
                className="h-12 rounded-xl w-full text-destructive hover:text-destructive"
                onClick={() => setConfirmingDeleteId(transaction.id)}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Delete
              </Button>
            </div>
          ))}
        </div>
      </div>
    </ResponsiveDialogFrame>
  )
}
