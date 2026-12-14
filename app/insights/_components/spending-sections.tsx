"use client"

import { useState } from "react"
import { ChevronRight } from "lucide-react"
import type { InsightsChangeItem, InsightsFlexibleSpend, InsightsMetricsResponse, InsightsTagBreakdownItem } from "@/lib/domain/financial/app-types"
import { cn } from "@/lib/utils"
import { changeDetail } from "../_lib/insights-copy"
import { amountOf, InsightsSection, money } from "./insights-section"
import type { TagDetailTarget } from "./tag-detail-sheet"
import { Amount } from "@/components/privacy/amount"

const rowButton = "flex w-full cursor-pointer text-left transition-colors hover:bg-accent/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

const TAGS_SHOWN = 6

/** Tags that moved most from usual. Hidden when nothing moved enough to mention. */
export function WhatChangedSection({ items, status, throughDay, onOpen }: { items: InsightsChangeItem[]; status: InsightsMetricsResponse["status"]; throughDay: number | null; onOpen: (target: TagDetailTarget) => void }) {
  if (items.length === 0) return null
  const description = throughDay == null ? "Compared with your usual month" : `Compared with your usual by day ${throughDay}`
  return (
    <InsightsSection title="What changed" description={description}>
      <ul className="mt-1">
        {items.map((item) => {
          const change = amountOf(item.change)
          return (
            <li key={item.tag_id || "untagged"} className="border-b border-border/60 last:border-b-0">
              <button type="button" onClick={() => onOpen({ tagId: item.tag_id, name: item.tag_name })} className={cn(rowButton, "min-h-[52px] items-center justify-between gap-3 py-1.5")}>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium">{item.tag_name}</span>
                <span className="block text-xs text-muted-foreground">{changeDetail(item.transactions_count, item.usual_transactions_count, status)}</span>
              </span>
              <span className={cn("shrink-0 text-[15px] font-semibold tabular-nums", change > 0 ? "text-destructive" : "text-success")}>
                <span className="sr-only">{change > 0 ? "More than usual by " : "Less than usual by "}</span>
                <span aria-hidden="true">{change > 0 ? "+" : "−"}</span>
                <Amount>{money(Math.abs(change))}</Amount>
                <ChevronRight className="ml-1 inline size-4 text-muted-foreground" aria-hidden="true" />
              </span>
              </button>
            </li>
          )
        })}
      </ul>
    </InsightsSection>
  )
}

/** Spending by tag; in a single month each bar also marks the usual amount. */
export function WhereMoneyWentSection({ tags, usualLabel, onOpen }: { tags: InsightsTagBreakdownItem[]; usualLabel: string; onOpen: (target: TagDetailTarget) => void }) {
  const [showAll, setShowAll] = useState(false)
  const hasUsual = tags.some((tag) => tag.usual_spend != null)
  const scale = Math.max(0, ...tags.map((tag) => Math.max(amountOf(tag.spend), amountOf(tag.usual_spend))))
  const visible = showAll ? tags : tags.slice(0, TAGS_SHOWN)

  return (
    <InsightsSection title="Where the money went" aside="by tag">
      {tags.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No spending in this period.</p>
      ) : (
        <>
          {hasUsual && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-2.5 w-0.5 rounded-[1px] bg-foreground" aria-hidden="true" />
              {usualLabel}
            </p>
          )}
          <ul className="mt-1">
            {visible.map((tag) => {
              const spend = amountOf(tag.spend)
              const usual = tag.usual_spend == null ? null : amountOf(tag.usual_spend)
              return (
                <li key={tag.tag_id || "untagged"} className="border-b border-border/60 last:border-b-0">
                  <button type="button" onClick={() => onOpen({ tagId: tag.tag_id, name: tag.tag_name })} className={cn(rowButton, "flex-col py-2.5")}>
                  <div className="flex w-full min-w-0 items-center justify-between gap-3 text-sm">
                    <span className="truncate font-medium">{tag.tag_name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      <Amount>{money(tag.spend)}</Amount>
                      {usual != null && <span className="sr-only">, usually <Amount>{money(usual)}</Amount></span>}
                    </span>
                  </div>
                  <div className="relative mt-1.5 h-1.5 w-full rounded-full bg-muted" aria-hidden="true">
                    <div className="h-full rounded-full bg-primary/75" style={{ width: `${scale > 0 ? (spend / scale) * 100 : 0}%` }} />
                    {usual != null && usual > 0 && (
                      <div className="absolute -top-[3px] h-3 w-0.5 -translate-x-1/2 rounded-[1px] bg-foreground" style={{ left: `${(usual / scale) * 100}%` }} />
                    )}
                  </div>
                  </button>
                </li>
              )
            })}
          </ul>
          {tags.length > TAGS_SHOWN && (
            <button
              type="button"
              onClick={() => setShowAll((current) => !current)}
              className="mt-1 h-11 cursor-pointer rounded-full px-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {showAll ? "Show less" : `Show all ${tags.length}`}
            </button>
          )}
        </>
      )}
    </InsightsSection>
  )
}

/** Day-to-day spending: what a day costs outside bills, and how much lands on weekends. */
export function HabitsSection({ flexible }: { flexible: InsightsFlexibleSpend }) {
  const amount = amountOf(flexible.amount)
  if (amount <= 0 || flexible.days === 0) return null
  const weekendShare = Math.round((amountOf(flexible.weekend_amount) / amount) * 100)
  return (
    <InsightsSection title="Habits">
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Tile value={money(flexible.per_day)} label="a day, outside bills" />
        <Tile value={`${weekendShare}%`} label={`of it on weekends (${flexible.weekend_days} of ${flexible.days} days)`} />
      </div>
    </InsightsSection>
  )
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-secondary/60 p-3">
      <p className="text-[22px] font-bold leading-7 tabular-nums"><Amount>{value}</Amount></p>
      <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{label}</p>
    </div>
  )
}
