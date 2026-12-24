"use client"

import { Check, ChevronRight, X } from "lucide-react"
import { Card } from "@/components/ui/card"
import type { GetStartedItem, GetStartedKey } from "@/lib/onboarding/get-started"

const COPY: Record<GetStartedKey, { title: string; detail: string }> = {
  budget: { title: "Set your monthly budget", detail: "Your income and a starting plan" },
  purchase: { title: "Log a purchase", detail: "The + button, anytime" },
  recurring: { title: "Add bills that repeat", detail: "Rent, phone, subscriptions" },
  import: { title: "Bring in past spending", detail: "From a bank or card CSV" },
}

/** A new account's first steps on Overview. Done steps stay, ticked; × hides the card for good. */
export function GetStartedCard({ items, onOpen, onDismiss }: { items: GetStartedItem[]; onOpen: (key: GetStartedKey) => void; onDismiss: () => void }) {
  const done = items.filter((item) => item.done).length
  return (
    <Card className="gap-0 border-0 px-4 pt-1.5 pb-1" role="region" aria-labelledby="get-started-heading">
      <div className="flex min-h-11 items-center gap-2">
        <h2 id="get-started-heading" className="flex-1 text-[17px] font-semibold">Get started</h2>
        <span className="text-[13px] text-muted-foreground tabular-nums">{done} of {items.length} done</span>
        <button type="button" aria-label="Hide Get started" onClick={onDismiss} className="-mr-3 flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
          <X className="size-[18px]" aria-hidden="true" />
        </button>
      </div>
      <ul>
        {items.map((item) => (
          <li key={item.key} className="border-t border-border/60">
            {item.done ? (
              <div className="flex min-h-14 items-center gap-3">
                <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-[13px]" strokeWidth={3} /></span>
                <span className="flex-1 text-[15px] text-muted-foreground line-through">{COPY[item.key].title}<span className="sr-only"> (done)</span></span>
              </div>
            ) : (
              <button type="button" onClick={() => onOpen(item.key)} className="flex min-h-[60px] w-full items-center gap-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                <span aria-hidden="true" className="size-6 shrink-0 rounded-full border-2 border-border" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{COPY[item.key].title}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{COPY[item.key].detail}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}
