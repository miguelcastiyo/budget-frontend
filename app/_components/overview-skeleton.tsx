import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

const CATEGORIES = [
  { name: "Needs", dot: "bg-needs" },
  { name: "Wants", dot: "bg-wants" },
  { name: "Savings", dot: "bg-savings" },
]

function Block({ className }: { className: string }) {
  return <span className={cn("block animate-pulse rounded-md bg-accent motion-reduce:animate-none", className)} />
}

/** The Overview layout with placeholders where amounts go, shown while the month decrypts and loads. */
export function OverviewSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading this month">
      <Card className="gap-0 border-0 p-5">
        <span className="text-[13px] font-medium text-muted-foreground">Left this month</span>
        <Block className="mt-2.5 h-10 w-40 rounded-lg" />
        <Block className="mt-2.5 h-3.5 w-28" />
        <span className="mt-8 block h-2.5 rounded-full bg-accent" />
        <div className="mt-2.5 flex justify-between"><Block className="h-3 w-20" /><Block className="h-3 w-16" /></div>
      </Card>
      <Card className="gap-0 overflow-hidden border-0 py-0">
        <h2 className="px-5 py-3.5 text-base font-semibold">Budgets</h2>
        {CATEGORIES.map((category) => (
          <div key={category.name} className="border-t border-border/60 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className={cn("size-2.5 rounded-full", category.dot)} aria-hidden="true" />
              <span className="text-[15px] font-semibold">{category.name}</span>
              <Block className="ml-auto h-4 w-20" />
            </div>
            <span className="mt-2.5 block h-2 rounded-full bg-accent" />
            <div className="mt-2 flex justify-between"><Block className="h-3 w-24" /><Block className="h-3 w-14" /></div>
          </div>
        ))}
      </Card>
    </div>
  )
}
