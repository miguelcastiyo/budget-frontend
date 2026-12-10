"use client"

import { useEffect, useState, type ComponentType } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LayoutDashboard, LineChart, Plus, Receipt, Settings } from "lucide-react"
import { cn } from "@/lib/utils"
import { getCurrentMonthKey } from "@/lib/date-filters"
import { useAuth } from "@/components/auth/auth-provider"
import { hasTransactionViewState } from "@/lib/transaction-view-state"

type MobileNavRouteItem = {
  type: "route"
  href: string
  label: string
  icon: ComponentType<{ className?: string }>
}

type MobileNavActionItem = {
  type: "action"
  label: string
  action: "log-transaction"
  icon: ComponentType<{ className?: string }>
}

type MobileNavItem = MobileNavRouteItem | MobileNavActionItem

const mobileNavItems: MobileNavItem[] = [
  { type: "route", href: "/", icon: LayoutDashboard, label: "Overview" },
  { type: "route", href: "/transactions", icon: Receipt, label: "Activity" },
  { type: "action", action: "log-transaction", icon: Plus, label: "Add" },
  { type: "route", href: "/insights", icon: LineChart, label: "Insights" },
  { type: "route", href: "/settings", icon: Settings, label: "Settings" },
]

function isRouteActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/" && pathname.startsWith(href))
}

interface MobileBottomNavItemProps {
  item: MobileNavItem
  href?: string
  isActive?: boolean
  onAction?: () => void
}

function MobileBottomNavItem({ item, href, isActive = false, onAction }: MobileBottomNavItemProps) {
  const Icon = item.icon
  const className = cn(
    "mobile-nav-item",
    item.type === "action" && "mobile-nav-item-primary",
    item.type === "route" && item.href === "/transactions" && "mobile-nav-item-transactions",
    item.type === "route" && isActive && "mobile-nav-item-active"
  )
  const content = (
    <>
      <span className={cn("mobile-nav-icon relative", item.type === "route" && isActive && "mobile-nav-icon-active")}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="mobile-nav-label">{item.label}</span>
    </>
  )

  if (item.type === "route") {
    return (
      <Link href={href ?? item.href} className={className} aria-current={isActive ? "page" : undefined}>
        {content}
      </Link>
    )
  }

  return (
    <button type="button" onClick={onAction} className={className} aria-label="Log transaction">
      {content}
    </button>
  )
}

interface BottomNavProps {
  onAddClick?: () => void
  addLabel?: string
  addHref?: string
}

export function BottomNav({
  onAddClick,
  addLabel = "Add",
  addHref = "/transactions?add=1",
}: BottomNavProps) {
  const { profile } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const [transactionsHref, setTransactionsHref] = useState("/transactions")

  useEffect(() => {
    try {
      setTransactionsHref(hasTransactionViewState(profile?.id ?? "") ? "/transactions?resume=1" : `/transactions?month=${getCurrentMonthKey()}`)
    } catch { setTransactionsHref(`/transactions?month=${getCurrentMonthKey()}`) }
  }, [profile?.id])

  const handleAddClick = () => {
    if (onAddClick) {
      onAddClick()
      return
    }
    router.push(addHref)
  }

  return (
    <nav className="mobile-bottom-nav lg:hidden" aria-label="Primary">
      <div className="mx-auto grid h-full max-w-lg grid-cols-5 items-center gap-0.5 px-1.5 py-1">
        {mobileNavItems.map((item) => {
          if (item.type === "action") {
            return (
              <div key={item.action} className="relative flex h-full items-center justify-center">
                <MobileBottomNavItem item={item} onAction={handleAddClick} />
              </div>
            )
          }

          const isActive = isRouteActive(pathname, item.href)
          const href = item.href === "/transactions" ? transactionsHref : item.href
          return <MobileBottomNavItem key={item.href} item={item} href={href} isActive={isActive} />
        })}
      </div>
    </nav>
  )
}

interface FloatingAddButtonProps {
  onClick?: () => void
  label?: string
}

export function FloatingAddButton({
  onClick,
  label = "Add Transaction",
}: FloatingAddButtonProps) {
  return (
    <div className="fixed bottom-8 right-6 z-50 hidden lg:block">
      <button
        type="button"
        onClick={onClick}
        className="inline-flex h-14 w-14 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 active:scale-95 lg:w-auto lg:px-5"
      >
        <Plus className="size-7 lg:size-5" aria-hidden="true" />
        <span aria-hidden className="hidden text-sm font-semibold lg:inline">{label}</span>
        <span className="sr-only">{label}</span>
      </button>
    </div>
  )
}
