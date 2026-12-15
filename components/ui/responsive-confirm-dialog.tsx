"use client"

import { useRef, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { ResponsiveDialogFrame, TrayHeader } from "@/components/ui/responsive-dialog"
import { cn } from "@/lib/utils"

interface ResponsiveConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  confirmLabel: string
  onConfirm: () => void
  cancelLabel?: string
  confirmVariant?: "default" | "destructive"
  confirmDisabled?: boolean
  closeDisabled?: boolean
  desktopClassName?: string
  contentClassName?: string
  headerClassName?: string
  bodyClassName?: string
  footerClassName?: string
}

export function ResponsiveConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  onConfirm,
  cancelLabel = "Cancel",
  confirmVariant = "default",
  confirmDisabled = false,
  closeDisabled = false,
  desktopClassName = "sm:w-[min(calc(100dvw-2rem),32rem)] sm:max-w-[32rem]",
  contentClassName,
  headerClassName,
  bodyClassName,
  footerClassName,
}: ResponsiveConfirmDialogProps) {
  const scrollRef = useRef<HTMLDivElement>(null)

  return (
    <ResponsiveDialogFrame
      open={open}
      onOpenChange={onOpenChange}
      scrollRef={scrollRef}
      dismissDisabled={closeDisabled}
      className={cn(
        "h-auto max-h-[min(calc(100dvh-env(safe-area-inset-top)-0.75rem),30rem)] sm:max-h-[min(90dvh,30rem)]",
        desktopClassName,
        contentClassName
      )}
    >
      <TrayHeader title={title} description={description} closeDisabled={closeDisabled} className={headerClassName} />

      {children && (
        <div ref={scrollRef} className={cn("min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5", bodyClassName)}>
          {children}
        </div>
      )}

      <div
        className={cn(
          "shrink-0 border-t border-border/50 bg-background/95 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:p-6 sm:pt-4",
          footerClassName
        )}
      >
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
          <Button
            type="button"
            variant="ghost"
            className="h-12 rounded-xl px-4"
            onClick={() => onOpenChange(false)}
            disabled={closeDisabled}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={confirmVariant === "destructive" ? "destructive" : "default"}
            className="h-12 rounded-xl"
            onClick={onConfirm}
            disabled={confirmDisabled}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </ResponsiveDialogFrame>
  )
}
