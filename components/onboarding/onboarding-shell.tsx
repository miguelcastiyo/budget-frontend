"use client"

import { ChevronLeft } from "lucide-react"
import { cn } from "@/lib/utils"
import { ONBOARDING_STEP_COUNT } from "@/lib/onboarding/flow"

/** A full-screen setup page: content at the top, actions pinned to the bottom. */
export function OnboardingScreen({ children, actions, className, testId }: { children: React.ReactNode; actions: React.ReactNode; className?: string; testId?: string }) {
  return (
    <main data-testid={testId} className={cn("mx-auto flex min-h-[100svh] w-full max-w-md flex-col gap-5 px-5 pt-standalone-safe-top pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] lg:pt-12 print:hidden", className)}>
      <div className="flex flex-col gap-5">{children}</div>
      <div className="mt-auto flex flex-col gap-2 pt-2">{actions}</div>
    </main>
  )
}

/** Back button and the "1 of 2" progress bar along the top of a counted step. */
export function OnboardingProgressHeader({ step, onBack }: { step: number; onBack?: () => void }) {
  return (
    <div className="flex h-11 items-center gap-3">
      {onBack
        ? <button type="button" aria-label="Back" onClick={onBack} className="-ml-3 flex size-11 items-center justify-center rounded-full text-foreground hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"><ChevronLeft className="size-5" aria-hidden="true" /></button>
        : <span className="-ml-3 size-11" aria-hidden="true" />}
      <span role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={ONBOARDING_STEP_COUNT} aria-valuenow={step} className="flex flex-1 gap-1.5">
        {Array.from({ length: ONBOARDING_STEP_COUNT }, (_, index) => <span key={index} className={cn("h-1 flex-1 rounded-full", index < step ? "bg-primary" : "bg-border")} />)}
      </span>
      <span className="w-11 text-right text-[13px] tabular-nums text-muted-foreground">{step} of {ONBOARDING_STEP_COUNT}</span>
    </div>
  )
}

export function OnboardingHeading({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h1 className="text-[28px] font-bold leading-[34px] tracking-tight">{title}</h1>
      <p className="mt-2 text-[15px] leading-[22px] text-muted-foreground">{children}</p>
    </div>
  )
}

export const PRIMARY_ACTION = "h-[52px] w-full rounded-full text-base font-semibold"
export const SECONDARY_ACTION = "h-12 w-full rounded-full text-[15px] font-semibold"
