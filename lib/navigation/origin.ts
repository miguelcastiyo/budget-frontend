/**
 * Which tab a sub-page belongs to. A sub-page (Funds, Recurring, Review, Owed to you...) belongs to the tab it
 * was opened from, like a stack on iOS: that tab stays lit and Back returns to it. Links into a sub-page
 * carry `?from=<tab>`; a page opened without one belongs to its default tab.
 */
export type NavTab = "overview" | "activity" | "insights" | "settings"

const TABS: Record<NavTab, { label: string; href: string }> = {
  overview: { label: "Overview", href: "/" },
  // Back to Activity brings back the view you left: month, filters and search.
  activity: { label: "Activity", href: "/transactions?resume=1" },
  insights: { label: "Insights", href: "/insights" },
  settings: { label: "Settings", href: "/settings" },
}

export function parseNavTab(value: string | null | undefined): NavTab | null {
  return value === "overview" || value === "activity" || value === "insights" || value === "settings" ? value : null
}

/** The tab a top-level route belongs to; null for sub-pages, which belong to where they were opened from. */
export function tabForPath(pathname: string): NavTab | null {
  if (pathname === "/") return "overview"
  if (pathname === "/transactions") return "activity"
  if (pathname === "/insights" || pathname.startsWith("/insights/")) return "insights"
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings"
  return null
}

/** "‹ Insights": where Back goes for a page that belongs to `tab`. */
export function tabBack(tab: NavTab): { label: string; href: string } {
  return TABS[tab]
}

/** Adds `from=<tab>` to a link, keeping its other parameters. */
export function withFrom(href: string, from: NavTab): string {
  const [path, query = ""] = href.split("?")
  const params = new URLSearchParams(query)
  params.set("from", from)
  return `${path}?${params.toString()}`
}
