import { BottomNav } from "@/components/layout/bottom-nav"
import { Header } from "@/components/layout/header"

export function FundShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background pb-mobile-nav">
      <Header />
      <main className="mx-auto max-w-lg px-5 pt-standalone-safe-top lg:max-w-6xl lg:px-8">
        {children}
      </main>
      <BottomNav />
    </div>
  )
}
