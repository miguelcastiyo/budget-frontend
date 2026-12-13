// How each tag, context and card is used, and the words the management pages show for it. Pure;
// dates are "YYYY-MM-DD", months "YYYY-MM", money in cents.
import { formatCurrencyCents } from "@/lib/formatters"
import type { TaxonomyKind } from "./taxonomy-merge"

export type { TaxonomyKind } from "./taxonomy-merge"

export interface TaxonomyUsage {
  count: number
  totalCents: number
  monthCount: number
  monthCents: number
  firstDate: string | null
  lastDate: string | null
  /** Recurring bills that still run (tags only carry meaning here, but every kind is counted). */
  recurringCount: number
}

export type TaxonomyUsageMap = Record<TaxonomyKind, Record<string, TaxonomyUsage>>

export interface UsageTransaction { date: string; amountCents: number; tagId: string | null; contextId: string | null; cardId: string | null }
export interface UsageRule { seriesId: string; tagId: string | null; contextId: string | null; cardId: string | null; active: boolean }

export const EMPTY_USAGE: TaxonomyUsage = { count: 0, totalCents: 0, monthCount: 0, monthCents: 0, firstDate: null, lastDate: null, recurringCount: 0 }

const KINDS: TaxonomyKind[] = ["tag", "context", "card"]

function idFor(item: UsageTransaction | UsageRule, kind: TaxonomyKind): string | null {
  return kind === "tag" ? item.tagId : kind === "context" ? item.contextId : item.cardId
}

/** One pass over the logged transactions and the recurring rules. A bill counts once however many versions it has. */
export function taxonomyUsage(transactions: Iterable<UsageTransaction>, rules: Iterable<UsageRule>, month: string): TaxonomyUsageMap {
  const result: TaxonomyUsageMap = { tag: {}, context: {}, card: {} }
  const entry = (kind: TaxonomyKind, id: string) => (result[kind][id] ??= { ...EMPTY_USAGE })
  for (const item of transactions) {
    for (const kind of KINDS) {
      const id = idFor(item, kind)
      if (!id) continue
      const usage = entry(kind, id)
      usage.count += 1
      usage.totalCents += item.amountCents
      if (item.date.startsWith(month)) {
        usage.monthCount += 1
        usage.monthCents += item.amountCents
      }
      if (!usage.firstDate || item.date < usage.firstDate) usage.firstDate = item.date
      if (!usage.lastDate || item.date > usage.lastDate) usage.lastDate = item.date
    }
  }
  const seen = new Set<string>()
  for (const rule of rules) {
    if (!rule.active) continue
    for (const kind of KINDS) {
      const id = idFor(rule, kind)
      const key = `${kind}:${id}:${rule.seriesId}`
      if (!id || seen.has(key)) continue
      seen.add(key)
      entry(kind, id).recurringCount += 1
    }
  }
  return result
}

export function usageFor(map: TaxonomyUsageMap | null, kind: TaxonomyKind, id: string): TaxonomyUsage {
  return map?.[kind][id] ?? EMPTY_USAGE
}

/** Whether removing it would leave anything pointing at nothing. */
export function isUsed(usage: TaxonomyUsage): boolean {
  return usage.count > 0 || usage.recurringCount > 0
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function parts(date: string): { y: string; label: string } {
  const [y, m, d] = date.split("-")
  return { y, label: `${MONTHS[Number(m) - 1] ?? m} ${Number(d)}` }
}

/** "Dec 9" in the year of `today`, else "Dec 9, 2025". */
export function shortDate(date: string, today: string): string {
  const { y, label } = parts(date)
  return y === today.slice(0, 4) ? label : `${label}, ${y}`
}

/** "Mar 4, 2025": always with the year. */
export function longDate(date: string): string {
  const { y, label } = parts(date)
  return `${label}, ${y}`
}

/** "Oct 3 – 17" within a month, "Oct 3 – Nov 2" across months, one date when they match. */
export function dateSpan(first: string, last: string, today: string): string {
  if (first === last) return shortDate(first, today)
  if (first.slice(0, 7) === last.slice(0, 7)) {
    const year = first.slice(0, 4) === today.slice(0, 4) ? "" : `, ${first.slice(0, 4)}`
    return `${parts(first).label} – ${Number(last.slice(8, 10))}${year}`
  }
  return `${shortDate(first, today)} – ${shortDate(last, today)}`
}

export function countLabel(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

const money = formatCurrencyCents

/** The line under each row's name. */
export function rowLine(kind: TaxonomyKind, usage: TaxonomyUsage, today: string, options: { isDefault?: boolean } = {}): string {
  if (kind === "card") {
    const prefix = options.isDefault ? "Default · " : ""
    if (usage.monthCount > 0) return `${prefix}${money(usage.monthCents)} this month`
    if (usage.lastDate) return `${prefix}Not used this month · last ${shortDate(usage.lastDate, today)}`
    return `${prefix}Not used yet`
  }
  if (kind === "context") {
    if (usage.count > 0 && usage.firstDate && usage.lastDate) return `${money(usage.totalCents)} · ${countLabel(usage.count, "transaction")} · ${dateSpan(usage.firstDate, usage.lastDate, today)}`
    return "Not used yet"
  }
  if (usage.count > 0 && usage.lastDate) return `${countLabel(usage.count, "transaction")} · last ${shortDate(usage.lastDate, today)}`
  if (usage.recurringCount > 0) return countLabel(usage.recurringCount, "recurring bill")
  return "Not used yet"
}

/** The detail sheet's facts, in order; rows with nothing to say are left out. */
export function detailRows(kind: TaxonomyKind, usage: TaxonomyUsage): Array<{ label: string; value: string }> {
  if (!isUsed(usage)) return []
  const rows = [
    { label: "This month", value: usage.monthCount > 0 ? `${money(usage.monthCents)} · ${countLabel(usage.monthCount, "transaction")}` : "Nothing yet" },
    { label: "All time", value: `${money(usage.totalCents)} · ${countLabel(usage.count, "transaction")}` },
  ]
  if (usage.firstDate) rows.push({ label: "First used", value: longDate(usage.firstDate) })
  if (kind === "tag" && usage.recurringCount > 0) rows.push({ label: "Recurring bills", value: String(usage.recurringCount) })
  return rows
}

interface Named { id: string; name: string }

const byName = (a: Named, b: Named) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id)

/** Tags A–Z. Contexts by most recent use, unused last. Cards are ordered by the caller (default first, then A–Z). */
export function orderItems<T extends Named>(kind: TaxonomyKind, items: T[], usage: TaxonomyUsageMap | null): T[] {
  if (kind !== "context") return kind === "tag" ? [...items].sort(byName) : items
  return [...items].sort((a, b) => {
    const left = usageFor(usage, kind, a.id).lastDate
    const right = usageFor(usage, kind, b.id).lastDate
    if (left && right && left !== right) return right.localeCompare(left)
    if (left && !right) return -1
    if (!left && right) return 1
    return byName(a, b)
  })
}

/** Where a used item's references can go: every other item, most used first. */
export function moveTargets<T extends Named>(kind: TaxonomyKind, items: T[], fromId: string, usage: TaxonomyUsageMap | null): T[] {
  return items
    .filter((item) => item.id !== fromId)
    .sort((a, b) => usageFor(usage, kind, b.id).count - usageFor(usage, kind, a.id).count || byName(a, b))
}

const NOUN: Record<TaxonomyKind, string> = { tag: "tag", context: "context", card: "card" }

/** What the remove step says about what is still attached. */
export function attachedLine(kind: TaxonomyKind, name: string, usage: TaxonomyUsage): string {
  const parts: string[] = []
  if (usage.count > 0) parts.push(countLabel(usage.count, "transaction"))
  if (usage.recurringCount > 0) parts.push(countLabel(usage.recurringCount, "recurring bill"))
  const subject = parts.join(" and ")
  const verb = usage.count + usage.recurringCount === 1 ? "uses" : "use"
  if (kind === "tag") return `${subject} ${verb} ${name}. Every transaction needs a tag, so pick where they go.`
  return `${subject} ${verb} ${name}. Move them to another ${NOUN[kind]}, or leave them without one.`
}

/** The remove step's button. `target` undefined: nothing picked yet; null: leave them without one. */
export function removeButtonLabel(kind: TaxonomyKind, usage: TaxonomyUsage, target: { name: string } | null | undefined): string {
  if (!isUsed(usage)) return `Remove ${NOUN[kind]}`
  const count = usage.count + usage.recurringCount
  if (target === undefined) return kind === "tag" ? "Pick a tag" : `Pick a ${NOUN[kind]} or none`
  if (target === null) return `Clear ${count} and remove`
  return `Move ${count} to ${target.name} and remove`
}

/** "No context", "No card". */
export function noneLabel(kind: TaxonomyKind): string {
  return `No ${NOUN[kind]}`
}

/** The Activity link for one item: every date, filtered to it. */
export function activityHref(kind: TaxonomyKind, id: string): string {
  const key = kind === "tag" ? "tag_id" : kind === "context" ? "context_id" : "card_id"
  return `/transactions?${key}=${encodeURIComponent(id)}&when=all`
}
