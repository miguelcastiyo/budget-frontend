"use client"

// Asked when the amount of a purchase a fund paid changes: did the difference go through the fund?
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { amountChangeCopy, type FundChange } from "@/lib/domain/financial/fund-paid"
import { cn } from "@/lib/utils"

export interface FundChangeQuestionState {
  kind: "lowered" | "raised"
  fundName: string
  fundPaidCents: number
  oldCents: number
  newCents: number
  balanceCents: number
}

export function FundChangeQuestion({ question, onAnswer, onCancel }: { question: FundChangeQuestionState | null; onAnswer: (change: FundChange) => void; onCancel: () => void }) {
  const [choice, setChoice] = useState<FundChange>("elsewhere")
  if (!question) return null
  const copy = amountChangeCopy(question.kind, question.fundName, question.fundPaidCents, question.oldCents, question.newCents, question.balanceCents)
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => { if (!open) onCancel() }}
      title={copy.title}
      mobileSize="compact"
      desktopClassName="sm:w-[min(calc(100dvw-2rem),32rem)] sm:max-w-[32rem]"
      headerClassName="px-4 pb-3 pt-2 sm:px-5 sm:py-4"
      bodyClassName="px-4 py-4 sm:px-5"
      footerClassName="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-5 sm:pt-4"
      footer={<Button type="button" className="h-12 w-full rounded-full text-base font-semibold" onClick={() => onAnswer(choice)}>Save</Button>}
    >
      <div className="grid gap-4">
        <p className="px-1 text-[15px] leading-[22px]">{copy.intro}</p>
        <fieldset className="min-w-0">
          <legend className="sr-only">{copy.title}</legend>
          <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
            {(["elsewhere", "fund"] as const).map((key) => {
              const option = copy[key]
              const on = choice === key
              return (
                <label key={key} className={cn("flex cursor-pointer items-start gap-3 px-4 py-3.5", on && "bg-secondary/50")}>
                  <input type="radio" name="fund-change" checked={on} onChange={() => setChoice(key)} className="mt-0.5 size-5 shrink-0 accent-primary" />
                  <span>
                    <span className={cn("block text-[15px]", on ? "font-semibold" : "font-medium")}>{option.label}</span>
                    <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{option.body}</span>
                    <span className="mt-1.5 block text-xs font-semibold tabular-nums">{option.effect}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        {question.kind === "lowered" && question.fundPaidCents >= question.oldCents && <p className="px-1 text-[13px] text-muted-foreground">Either way, your share stays out of the month’s budget.</p>}
      </div>
    </ResponsiveDialog>
  )
}
