"use client"

import { useRef, useState, type ReactNode } from "react"
import { Eye, EyeOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { HIDDEN_AMOUNT, HIDDEN_AMOUNT_LABEL, PEEK_HOLD_MS, splitAmounts } from "@/lib/privacy/hide-amounts"
import { cn } from "@/lib/utils"
import { useHideAmounts } from "./hide-amounts-provider"

/** One amount while amounts are hidden: four dots. Press and hold to see it; let go and it hides again. */
function HiddenAmount({ value }: { value: string }) {
  const [peeking, setPeeking] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const peeked = useRef(false)
  const end = () => {
    window.clearTimeout(timer.current)
    setPeeking(false)
  }
  return (
    <span
      data-hidden-amount=""
      className="select-none [-webkit-touch-callout:none]"
      onPointerDown={() => {
        peeked.current = false
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => { peeked.current = true; setPeeking(true) }, PEEK_HOLD_MS)
      }}
      onPointerUp={end}
      onPointerLeave={end}
      onPointerCancel={end}
      onContextMenu={(event) => event.preventDefault()}
      onClickCapture={(event) => {
        // A peek is not a tap: the row or link around the amount stays put.
        if (!peeked.current) return
        peeked.current = false
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      {peeking
        ? <span data-amount-peek="">{value}</span>
        : <><span aria-hidden="true" className="tracking-[0.04em]">{HIDDEN_AMOUNT}</span><span className="sr-only">{HIDDEN_AMOUNT_LABEL}</span></>}
    </span>
  )
}

/**
 * Shows text that holds amounts: one amount ("$1,575") or a sentence ("$50 over today's pace").
 * While amounts are hidden each amount becomes four dots; a sign and the words around it stay.
 */
export function Amount({ children }: { children: string | number | null | undefined }) {
  const { hidden } = useHideAmounts()
  if (children === null || children === undefined) return null
  const text = String(children)
  if (!hidden) return <>{text}</>
  return <>{splitAmounts(text).map((part, index) => part.amount ? <HiddenAmount key={index} value={part.text} /> : part.text)}</>
}

/** For a prop that may be plain text or an element (a sheet's title or description): text goes through Amount. */
export function AmountText({ children }: { children: ReactNode }) {
  return typeof children === "string" || typeof children === "number" ? <Amount>{children}</Amount> : <>{children}</>
}

/** The eye on Overview and Activity: hides or shows every amount. */
export function HideAmountsButton({ className }: { className?: string }) {
  const { hidden, setHidden } = useHideAmounts()
  return (
    <Button type="button" variant="ghost" size="icon" aria-label="Hide amounts" aria-pressed={hidden} title={hidden ? "Show amounts" : "Hide amounts"} className={cn("size-11 shrink-0 rounded-full", className)} onClick={() => setHidden(!hidden)}>
      {hidden ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
    </Button>
  )
}
