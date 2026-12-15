"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { LayoutDashboard, Receipt, LineChart, Settings, ListChecks } from "lucide-react"
import { cn } from "@/lib/utils"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { useAuth } from "@/components/auth/auth-provider"
import { useFinancialAuthority } from "@/components/privacy/financial-authority-provider"
import { hasTransactionViewState } from "@/lib/transaction-view-state"
import { activeNavTab } from "@/components/layout/bottom-nav"
import type { NavTab } from "@/lib/navigation/origin"

const navItems: { href: string; icon: typeof Receipt; label: string; tab: NavTab | null }[] = [
  { href: "/", icon: LayoutDashboard, label: "Overview", tab: "overview" },
  { href: "/transactions", icon: Receipt, label: "Transactions", tab: "activity" },
  { href: "/insights", icon: LineChart, label: "Insights", tab: "insights" },
  { href: "/settings", icon: Settings, label: "Settings", tab: "settings" },
]

/** `activeTab`: for a sub-page, the tab it was opened from (see `BottomNav`). */
export function Header({ activeTab }: { activeTab?: NavTab } = {}) {
  const { profile } = useAuth()
  const pathname = usePathname()
  const authority = useFinancialAuthority()
  const reviewEnabled = authority.pendingCaptureEnabled || (authority.isUnlocked && authority.pendingGlobalCount > 0)
  const [transactionsHref, setTransactionsHref] = useState("/transactions")

  useEffect(() => {
    setTransactionsHref(hasTransactionViewState(profile?.id ?? "")
      ? "/transactions?resume=1"
      : `/transactions?month=${getCurrentMonthKey()}`)
  }, [profile?.id])

  return (
    <header className="sticky top-0 z-40 hidden lg:block bg-background/80 backdrop-blur-xl border-b border-border/50">
      <div className="max-w-lg lg:max-w-6xl mx-auto px-5 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex-1">
          <nav className="hidden lg:flex items-center gap-1">
            {(reviewEnabled ? [...navItems.slice(0, 2), { href: "/review", icon: ListChecks, label: "Review", tab: null }, ...navItems.slice(2)] : navItems).map((item) => {
              // Review has its own item here (not in the phone's tab bar), so on Review only Review is lit.
              const onReview = reviewEnabled && pathname === "/review"
              const isActive = item.href === "/review" ? onReview : !onReview && item.tab === activeNavTab(pathname, activeTab)
              const href = item.href === "/transactions" ? transactionsHref : item.href
              
              return (
                <Link
                  key={item.href}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors",
                    isActive 
                      ? "bg-secondary text-foreground" 
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                  )}
                >
                  <item.icon className="w-4 h-4" />
                  {item.label}
                  {item.href === "/review" && authority.isUnlocked && !authority.isLoading && authority.pendingGlobalCount > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground" aria-label={`${authority.pendingGlobalCount} pending`}>{authority.pendingGlobalCount}</span>}
                </Link>
              )
            })}
          </nav>
        </div>
      </div>
    </header>
  )
}
