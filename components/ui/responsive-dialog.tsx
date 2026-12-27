"use client"

import { useRef, type ComponentProps, type CSSProperties, type ReactNode, type RefObject } from "react"
import { X } from "lucide-react"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useReturnFocus } from "@/hooks/use-return-focus"
import { useSwipeDismiss } from "@/hooks/use-swipe-dismiss"
import { mobileDrawerDialogClassName, mobileDrawerHandleClassName } from "@/lib/mobile-drawer"
import { cn } from "@/lib/utils"
import { AmountText } from "@/components/privacy/amount"

interface ResponsiveDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  headerAccessory?: ReactNode
  showCloseButton?: boolean
  closeDisabled?: boolean
  contentClassName?: string
  headerClassName?: string
  bodyClassName?: string
  footerClassName?: string
  desktopClassName?: string
  bodyMaxWidthClassName?: string
  mobileSize?: "full" | "compact"
  preventInitialFocus?: boolean
}

type DialogContentProps = ComponentProps<typeof DialogContent>

interface ResponsiveDialogFrameProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
  className?: string
  style?: CSSProperties
  /** The element that scrolls inside the tray. Swiping down only dismisses while it is scrolled to the top. */
  scrollRef?: RefObject<HTMLElement | null>
  /** Turns off swipe and handle-tap dismissal, for example while a save is pending. */
  dismissDisabled?: boolean
  onOpenAutoFocus?: DialogContentProps["onOpenAutoFocus"]
}

/**
 * The shared tray frame: a bottom tray with swipe-to-dismiss on mobile and a centered modal on desktop.
 * Closing it gives focus back to the button that opened it.
 * Every tray in the app is built on this so iOS fixes land in one place. Prefer `ResponsiveDialog` or
 * `ResponsiveConfirmDialog`; use the frame directly only when the header/body/footer layout does not fit.
 * Put a `ResponsiveDialogHandle` at the top of the content so the tray can be dragged.
 */
export function ResponsiveDialogFrame({
  open,
  onOpenChange,
  children,
  className,
  style,
  scrollRef,
  dismissDisabled = false,
  onOpenAutoFocus,
}: ResponsiveDialogFrameProps) {
  const fallbackScrollRef = useRef<HTMLElement>(null)
  const { contentRef, onCloseAutoFocus } = useReturnFocus(open)
  const { style: swipeStyle, ...swipeHandlers } = useSwipeDismiss({
    open: open && !dismissDisabled,
    onDismiss: () => onOpenChange(false),
    scrollRef: scrollRef ?? fallbackScrollRef,
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        {...swipeHandlers}
        ref={contentRef}
        data-responsive-tray="true"
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        showCloseButton={false}
        style={swipeStyle ? { ...style, ...swipeStyle } : style}
        className={cn(
          "flex w-full grid-rows-none flex-col gap-0 overflow-hidden p-0 sm:bottom-auto sm:rounded-2xl sm:border",
          mobileDrawerDialogClassName,
          className
        )}
      >
        {children}
      </DialogContent>
    </Dialog>
  )
}

/** The drag handle shown at the top of a tray on mobile. Dragging or tapping it dismisses the tray. */
export function ResponsiveDialogHandle({ className }: { className?: string }) {
  return <div data-swipe-handle="true" className={cn(mobileDrawerHandleClassName, "sm:hidden", className)} aria-hidden="true" />
}

/**
 * The close button every tray uses: on the right, in line with the title. A 44px target with an 18px ×.
 */
export function TrayCloseButton({ disabled = false, className }: { disabled?: boolean; className?: string }) {
  return (
    <DialogClose
      disabled={disabled}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
        className
      )}
    >
      <X className="size-[18px]" aria-hidden="true" />
      <span className="sr-only">Close</span>
    </DialogClose>
  )
}

/**
 * The one tray header: the drag handle, then the title on the left (a description under it), and × on the
 * right in line with the title. `leading` puts a back button before the title for a tray opened from
 * another tray; `accessory` goes under the title row (a step indicator, for example).
 */
export function TrayHeader({
  title,
  description,
  leading,
  accessory,
  showClose = true,
  closeDisabled = false,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  leading?: ReactNode
  accessory?: ReactNode
  showClose?: boolean
  closeDisabled?: boolean
  className?: string
}) {
  return (
    <DialogHeader
      data-tray-header="true"
      className={cn(
        "shrink-0 gap-0 border-b border-border/50 bg-background/95 px-4 pb-3 pt-2 text-left backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-6 sm:py-4 sm:text-left",
        className
      )}
    >
      <ResponsiveDialogHandle className="mb-2" />
      <div className="flex min-h-11 min-w-0 items-center gap-1">
        {leading}
        <div className="min-w-0 flex-1 py-1">
          <DialogTitle className="truncate text-lg font-semibold leading-6"><AmountText>{title}</AmountText></DialogTitle>
          {description && (
            <DialogDescription className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground sm:text-sm">
              <AmountText>{description}</AmountText>
            </DialogDescription>
          )}
        </div>
        {showClose && <TrayCloseButton disabled={closeDisabled} className="-mr-2.5 self-start" />}
      </div>
      {accessory && <div className="mt-3">{accessory}</div>}
    </DialogHeader>
  )
}

export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  headerAccessory,
  showCloseButton = true,
  closeDisabled = false,
  contentClassName,
  headerClassName,
  bodyClassName,
  footerClassName,
  desktopClassName = "sm:w-[min(calc(100dvw-2rem),38rem)] sm:max-w-[38rem]",
  bodyMaxWidthClassName,
  mobileSize = "full",
  preventInitialFocus = false,
}: ResponsiveDialogProps) {
  const scrollRef = useRef<HTMLDivElement>(null)

  return (
    <ResponsiveDialogFrame
      open={open}
      onOpenChange={onOpenChange}
      scrollRef={scrollRef}
      dismissDisabled={closeDisabled}
      onOpenAutoFocus={(event) => {
        if (preventInitialFocus) event.preventDefault()
      }}
      className={cn(
        "sm:h-auto sm:max-h-[min(90dvh,46rem)]",
        mobileSize === "full"
          ? "h-[min(calc(100dvh-env(safe-area-inset-top)-0.75rem),46rem)]"
          : "h-auto max-h-[min(calc(100dvh-env(safe-area-inset-top)-0.75rem),46rem)]",
        desktopClassName,
        contentClassName
      )}
    >
      <TrayHeader
        title={title}
        description={description}
        accessory={headerAccessory}
        showClose={showCloseButton}
        closeDisabled={closeDisabled}
        className={headerClassName}
      />

      <div
        ref={scrollRef}
        className={cn(
          "min-h-0 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:px-6 sm:py-5",
          mobileSize === "full" ? "flex-1" : "flex-initial",
          bodyClassName
        )}
      >
        <div className={cn(bodyMaxWidthClassName)}>{children}</div>
      </div>

      {footer && (
        <div
          className={cn(
            "shrink-0 border-t border-border/50 bg-background/95 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:p-6 sm:pt-4",
            footerClassName
          )}
        >
          {footer}
        </div>
      )}
    </ResponsiveDialogFrame>
  )
}
