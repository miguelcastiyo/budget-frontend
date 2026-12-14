import { Card } from "@/components/ui/card"
import { formatSavingsCurrency } from "@/lib/formatters"
import { cn } from "@/lib/utils"
import { Amount } from "@/components/privacy/amount"

export const money = (value: string | number) => formatSavingsCurrency(value)

export function amountOf(value: string | number | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number.parseFloat(value ?? "0")
  return Number.isFinite(parsed) ? parsed : 0
}

/** A titled card on Insights. Exposed as a region named by its title. */
export function InsightsSection({ title, aside, description, className, children }: { title: string; aside?: React.ReactNode; description?: string; className?: string; children: React.ReactNode }) {
  return (
    <Card role="region" aria-label={title} className={cn("min-w-0 max-w-full gap-0 overflow-hidden border-0 p-4 shadow-sm sm:p-5", className)}>
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {aside && <span className="shrink-0 text-[13px] text-muted-foreground">{typeof aside === "string" ? <Amount>{aside}</Amount> : aside}</span>}
      </div>
      {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
      {children}
    </Card>
  )
}
