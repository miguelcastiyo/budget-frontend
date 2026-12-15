import { BottomNav } from "@/components/layout/bottom-nav"
import { Header } from "@/components/layout/header"
import type { NavTab } from "@/lib/navigation/origin"

/** Funds and a fund's page: they belong to the tab they were opened from (`activeTab`). */
export function FundShell({ children, activeTab }: { children: React.ReactNode; activeTab: NavTab }) {
  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <Header activeTab={activeTab} />
      <main className="mx-auto max-w-lg px-4 pt-standalone-safe-top sm:px-5 lg:max-w-6xl lg:px-8">
        {children}
      </main>
      <BottomNav activeTab={activeTab} />
    </div>
  )
}
