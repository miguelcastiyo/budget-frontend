import { FinancialDomainError } from "@/lib/domain/financial/errors"
import { isClosedCloseout, pendingMonthSummary } from "./pending-summary"
import type { EncryptedFinancialAuthority } from "./authority"
import { createEncryptedRecordId } from "../encrypted-records/crypto"
import { parseMoneyCents } from "@/lib/domain/financial/money"
import { resolvedBudget } from "@/lib/domain/financial/budgets"
import { getNextMonthKey } from "@/lib/date-filters"
import { closeoutTotalsCents, encryptedCloseout } from "./derived"

export type CloseoutPayload = {
  notes?: string | null
  allocations?: Array<{
    allocation_type: string
    fund_id?: string | null
    amount: string
    label?: string | null
    target_month?: string | null
    /** Rollovers only: the target month's budget category the amount is added to. */
    category?: string | null
    notes?: string | null
  }>
}

export interface CloseoutCommitOptions {
  /**
   * Edit a closed month's allocations and note without recalculating it: the result, amounts and
   * closed date are copied from the current closeout. Without it, the month is closed from live totals.
   */
  keepSnapshot?: boolean
}

/**
 * Writes a month's closeout as one batch: the closeout, its allocations and the fund entries for
 * fund allocations, replacing (deleting) any earlier closeout of that month with its allocations
 * and entries. The month's budget record rides along unchanged as the compare-and-swap boundary,
 * so two devices closing the same month at once cannot both succeed: the second gets a conflict.
 */
export async function commitEncryptedCloseout(
  authority: EncryptedFinancialAuthority,
  month: string,
  payload: CloseoutPayload,
  options: CloseoutCommitOptions = {},
) {
  await authority.bootstrap()
  const state = authority.getState()
  if (pendingMonthSummary(state.pendingTransactions, month).count > 0) throw new FinancialDomainError("MONTH_HAS_PENDING_TRANSACTIONS", "Resolve pending transactions before closing this month")
  // A rollover adds to the next month's budget, so it has to name that month and a category.
  for (const allocation of payload.allocations ?? []) {
    if (allocation.allocation_type !== "rollover") continue
    if (allocation.target_month !== getNextMonthKey(month)) throw new FinancialDomainError("VALIDATION_FAILED", "A rollover goes to the next month", [{ field: "target_month", message: "A rollover goes to the next month" }])
    if (!["needs", "wants", "savings"].includes(String(allocation.category ?? ""))) throw new FinancialDomainError("VALIDATION_FAILED", "Choose the budget the rollover adds to", [{ field: "category", message: "Choose the budget the rollover adds to" }])
  }
  const priorCloseouts = authority.store.values().filter((record) =>
    record.family === "month_closeout" && String(record.data.month ?? "") === month,
  )
  const priorCloseoutIds = new Set(priorCloseouts.map((record) => String(record.data.id ?? record.sourceId)))
  const priorAllocations = authority.store.values().filter((record) =>
    record.family === "closeout_allocation" &&
    (String(record.data.month ?? record.data.closeout_month ?? "") === month || priorCloseoutIds.has(String(record.data.closeout_id ?? ""))),
  )
  const priorAllocationIds = new Set(priorAllocations.map((record) => String(record.data.id ?? record.sourceId)))
  const priorLedgerEntries = authority.store.values().filter((record) =>
    record.family === "fund_ledger_entry" &&
    (priorCloseoutIds.has(String(record.data.source_closeout_id ?? "")) || priorAllocationIds.has(String(record.data.source_closeout_allocation_id ?? ""))),
  )

  const closeoutId = createEncryptedRecordId()
  let snapshot: Record<string, unknown>
  if (options.keepSnapshot) {
    const current = priorCloseouts.find((record) => isClosedCloseout(record.data))
    if (!current) throw new Error("MONTH_CLOSEOUT_NOT_CLOSED")
    snapshot = {
      result_type: current.data.result_type,
      surplus_amount_cents: current.data.surplus_amount_cents ?? null,
      deficit_amount_cents: current.data.deficit_amount_cents ?? null,
      notes: payload.notes !== undefined ? payload.notes : current.data.notes ?? null,
      closed_at: current.data.closed_at ?? null,
      snapshot_totals_cents: current.data.snapshot_totals_cents ?? null,
      reviewed_totals_cents: current.data.reviewed_totals_cents ?? null,
    }
  } else {
    const computed = encryptedCloseout(state, month).computed
    if (!computed) throw new Error("MONTH_CLOSEOUT_NOT_CLOSEABLE")
    snapshot = {
      result_type: computed.result_type,
      surplus_amount_cents: parseMoneyCents(computed.surplus_amount),
      deficit_amount_cents: parseMoneyCents(computed.deficit_amount),
      notes: payload.notes ?? null,
      // Shown as "Closed Jan 2" on Overview and in the closeout tray. Older closeouts have none.
      closed_at: new Date().toISOString(),
      // Category totals at close; a later difference marks the closeout "Changed since closing".
      snapshot_totals_cents: closeoutTotalsCents(state, month),
      reviewed_totals_cents: null,
    }
  }
  const closeoutData = { id: closeoutId, month, status: "closed", ...snapshot, is_reopened: false, is_deleted: false }
  const creates: Array<{ id: string; family: string; data: Record<string, unknown> }> = [
    { id: closeoutId, family: "month_closeout", data: closeoutData },
  ]
  for (const allocation of payload.allocations ?? []) {
    const allocationId = createEncryptedRecordId()
    const amountCents = parseMoneyCents(allocation.amount)
    creates.push({
      id: allocationId,
      family: "closeout_allocation",
      data: {
        id: allocationId,
        closeout_id: closeoutId,
        month,
        allocation_type: allocation.allocation_type,
        fund_id: allocation.fund_id ?? null,
        amount_cents: amountCents,
        label: allocation.label ?? null,
        target_month: allocation.target_month ?? null,
        category: allocation.allocation_type === "rollover" ? allocation.category ?? null : null,
        notes: allocation.notes ?? null,
        is_deleted: false,
      },
    })
    if (allocation.allocation_type === "fund" && allocation.fund_id) {
      const entryId = createEncryptedRecordId()
      creates.push({
        id: entryId,
        family: "fund_ledger_entry",
        data: {
          id: entryId,
          fund_id: allocation.fund_id,
          entry_date: `${month}-28`,
          entry_type: "contribution",
          direction: "in",
          amount_cents: amountCents,
          source_type: "month_closeout",
          source_closeout_id: closeoutId,
          source_closeout_allocation_id: allocationId,
          is_voided: false,
          is_deleted: false,
        },
      })
    }
  }

  await authority.commitSourceDiff({
    creates,
    updates: budgetBoundary(authority, month),
    tombstones: [...priorCloseouts, ...priorAllocations, ...priorLedgerEntries].map((record) => ({
      id: record.envelope.record_id,
      family: record.family,
      data: record.data,
    })),
  })
  return encryptedCloseout(authority.getState(), month)
}

/** The budget record the month resolves to, unchanged, so a concurrent closeout of the month conflicts. */
function budgetBoundary(authority: EncryptedFinancialAuthority, month: string) {
  let budgetId: string
  try { budgetId = resolvedBudget(authority.getState().budgets, month).settings.id } catch { return [] }
  const record = authority.store.values().find((item) => item.family === "budget_version" && item.sourceId === budgetId)
  return record ? [{ id: record.envelope.record_id, family: record.family, data: record.data }] : []
}

/**
 * "Keep current closeout": the closed result stands, and the month's current totals become the
 * baseline for change detection, so it stops showing "Changed since closing" until it changes again.
 */
export async function keepEncryptedCloseout(authority: EncryptedFinancialAuthority, month: string) {
  await authority.bootstrap()
  const state = authority.getState()
  const closeout = authority.store.values().find((record) => record.family === "month_closeout" && String(record.data.month ?? "") === month && isClosedCloseout(record.data))
  const totals = closeoutTotalsCents(state, month)
  if (!closeout || !totals) throw new Error("MONTH_CLOSEOUT_NOT_CLOSED")
  await authority.commitSourceDiff({
    creates: [],
    updates: [{ id: closeout.envelope.record_id, family: "month_closeout", data: { ...closeout.data, reviewed_totals_cents: totals } }],
    tombstones: [],
  })
  return encryptedCloseout(authority.getState(), month)
}

export async function reopenEncryptedCloseout(authority: EncryptedFinancialAuthority, month: string) {
  const closeout = authority.store.values().find((record) =>
    record.family === "month_closeout" && String(record.data.month ?? "") === month && record.data.is_deleted !== true,
  )
  if (!closeout) return encryptedCloseout(authority.getState(), month)
  const closeoutId = String(closeout.data.id ?? closeout.sourceId)
  const ledgerEntries = authority.store.values().filter((record) =>
    record.family === "fund_ledger_entry" && String(record.data.source_closeout_id ?? "") === closeoutId && record.data.is_deleted !== true,
  )
  await authority.commitSourceDiff({
    creates: [],
    updates: [
      { id: closeout.envelope.record_id, family: "month_closeout", data: { ...closeout.data, status: "reopened", is_reopened: true } },
      ...ledgerEntries.map((record) => ({ id: record.envelope.record_id, family: "fund_ledger_entry", data: { ...record.data, is_voided: true } })),
    ],
    tombstones: [],
  })
  return encryptedCloseout(authority.getState(), month)
}
