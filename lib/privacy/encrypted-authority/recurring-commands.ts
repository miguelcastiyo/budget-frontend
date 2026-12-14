import { getCurrentMonthKey, getLocalDateKey } from "@/lib/date-filters"
import { dueDate, previousMonth, recurringRuleFromRaw, sameRecurringReference } from "@/lib/domain/financial/recurring"
import { parseMoneyCents } from "@/lib/domain/financial/money"
import { createEncryptedRecordId } from "../encrypted-records/crypto"
import type { EncryptedFinancialAuthority } from "./authority"
import { validateRecurringRule } from "@/lib/domain/financial/recurring-validation"
import { FinancialDomainError } from "@/lib/domain/financial/errors"
import { transactionFundDiff, transactionFundState, type SourceRecord } from "@/lib/domain/financial/transaction-fund-diff"

function recurringRecord(authority: EncryptedFinancialAuthority, id: string) {
  return authority.store.get(id) ?? authority.store.values().find((record) => record.family === "recurring_series" && (record.sourceId === id || String(record.data.id ?? "") === id))
}

/** A request's `split` as rule fields: null clears them, absent keeps them. */
function splitData(split: unknown): Record<string, unknown> {
  if (split === undefined) return {}
  if (split === null) return { split_total_cents: null, split_settle: null, split_paid_back_each_month: null }
  const value = split as { total?: unknown; settle?: unknown; paid_back_each_month?: unknown }
  const settle = value.settle === "settled" ? "settled" : "owed"
  return { split_total_cents: parseMoneyCents(String(value.total ?? "0")), split_settle: settle, split_paid_back_each_month: settle === "owed" && value.paid_back_each_month === true }
}

function withAmount(data: Record<string, unknown>, input: Record<string, unknown>): Record<string, unknown> {
  const { split, ...rest } = input
  return { ...data, ...rest, amount_cents: input.amount == null ? data.amount_cents : parseMoneyCents(String(input.amount)), ...splitData(split) }
}

function validate(authority: EncryptedFinancialAuthority, data: Record<string, unknown>): void {
  validateRecurringRule(recurringRuleFromRaw(data, getCurrentMonthKey()), authority.getState())
}

function validateScheduledVersion(
  authority: EncryptedFinancialAuthority,
  current: { sourceId: string; data: Record<string, unknown> },
  prior: Record<string, unknown>,
  next: Record<string, unknown>
): void {
  const state = authority.getState()
  const currentId = current.sourceId
  const rules = state.recurringRules.map((raw) => {
    const rawId = String(raw.id ?? raw.source_id ?? raw.sourceId ?? "")
    return rawId === currentId || sameRecurringReference(rawId, currentId) ? prior : raw
  })
  validateRecurringRule(recurringRuleFromRaw(next, getCurrentMonthKey()), { ...state, recurringRules: rules })
}

function assertEffectiveMonthAvailable(authority: EncryptedFinancialAuthority, rule: ReturnType<typeof recurringRuleFromRaw>, month: string): void {
  const conflict = authority.getState().recurringOccurrences.some((occurrence) => {
    if (String(occurrence.occurrence_month ?? "").slice(0, 7) !== month || !occurrence.transaction_id) return false
    const source = authority.getState().recurringRules.find((raw) => sameRecurringReference(String(raw.id ?? raw.source_id ?? ""), String(occurrence.recurring_expense_id ?? "")))
    return source != null && String(source.series_id ?? source.seriesId ?? source.id ?? source.source_id) === rule.seriesId
  })
  if (conflict) throw new FinancialDomainError("RECURRING_EFFECTIVE_MONTH_ALREADY_MATERIALIZED")
}

function nextMonth(month: string): string {
  const [year, monthNumber] = month.slice(0, 7).split("-").map(Number)
  const date = new Date(Date.UTC(year, monthNumber, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}

function sameValue(left: unknown, right: unknown): boolean { return JSON.stringify(left ?? null) === JSON.stringify(right ?? null) }

export async function updateEncryptedRecurringTransaction(authority: EncryptedFinancialAuthority, transactionRecord: SourceRecord, nextTransactionData: Record<string, unknown>, linked?: { previous: SourceRecord; next: SourceRecord } | null): Promise<void> {
  const recurringId = String(transactionRecord.data.recurring_expense_id ?? "")
  const currentRecurring = recurringId ? recurringRecord(authority, recurringId) : undefined
  if (!currentRecurring) throw new FinancialDomainError("RECURRING_SOURCE_NOT_FOUND")
  const currentRule = recurringRuleFromRaw(currentRecurring.data, getCurrentMonthKey())
  const occurrenceMonth = String(transactionRecord.data.date ?? transactionRecord.data.transaction_date ?? "").slice(0, 7)
  const futureRules = authority.getState().recurringRules.map((raw) => ({ raw, rule: recurringRuleFromRaw(raw, getCurrentMonthKey()) })).filter(({ rule }) => rule.seriesId === currentRule.seriesId && rule.id !== currentRule.id && rule.startsMonth > occurrenceMonth && !rule.isDeleted && rule.isActive).sort((a, b) => a.rule.startsMonth.localeCompare(b.rule.startsMonth) || a.rule.id.localeCompare(b.rule.id))
  const future = futureRules[0]
  if (future && authority.getState().recurringOccurrences.some((occurrence) => sameRecurringReference(String(occurrence.recurring_expense_id ?? ""), future.rule.id) && Boolean(occurrence.transaction_id))) throw new FinancialDomainError("RECURRING_FUTURE_VERSION_ALREADY_MATERIALIZED")
  const templateFields: Array<[string, string]> = [["expense", "expense"], ["amount_cents", "amount_cents"], ["category", "category"], ["tag_id", "tag_id"], ["card_id", "card_id"], ["split_total_cents", "split_total_cents"], ["split_settle", "split_settle"]]
  const changed = templateFields.filter(([, key]) => !sameValue(transactionRecord.data[key], nextTransactionData[key]))
  if (changed.length === 0) throw new FinancialDomainError("RECURRING_NO_TEMPLATE_CHANGES")
  const patch = Object.fromEntries(changed.map(([ruleKey, transactionKey]) => [ruleKey, nextTransactionData[transactionKey] ?? null]))
  const transactionDiff = transactionFundDiff(transactionFundState(transactionRecord, linked?.previous), transactionFundState({ ...transactionRecord, data: nextTransactionData }, linked?.next))
  const updates: SourceRecord[] = [...transactionDiff.updates]
  const creates: SourceRecord[] = [...transactionDiff.creates]
  if (future) {
    const futureRecord = recurringRecord(authority, future.rule.id)
    if (!futureRecord) throw new FinancialDomainError("RECURRING_PROPAGATION_CONFLICT")
    updates.push({ id: futureRecord.envelope.record_id, family: futureRecord.family, data: { ...futureRecord.data, ...patch } })
  } else {
    const effectiveMonth = nextMonth(occurrenceMonth)
    if (currentRule.endsMonth && currentRule.endsMonth < effectiveMonth) throw new FinancialDomainError("RECURRING_PROPAGATION_CONFLICT")
    const nextId = createEncryptedRecordId()
    const prior = { ...currentRecurring.data, ends_month: previousMonth(effectiveMonth) }
    const next = { ...currentRecurring.data, ...patch, id: nextId, series_id: currentRecurring.data.series_id ?? currentRecurring.data.id, starts_month: effectiveMonth, ends_month: null }
    validateScheduledVersion(authority, currentRecurring, prior, next)
    updates.push({ id: currentRecurring.envelope.record_id, family: currentRecurring.family, data: prior })
    creates.push({ id: nextId, family: "recurring_series", data: next })
  }
  await authority.commitSourceDiff({ creates, updates, tombstones: transactionDiff.tombstones })
}

export async function updateEncryptedRecurringExpense(authority: EncryptedFinancialAuthority, id: string, input: Record<string, unknown>): Promise<void> {
  const current = recurringRecord(authority, id)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")

  const currentRule = recurringRuleFromRaw(current.data, getCurrentMonthKey())
  const hasPriorVersion = authority.getState().recurringRules.some((raw) => {
    const rule = recurringRuleFromRaw(raw, getCurrentMonthKey())
    return rule.seriesId === currentRule.seriesId && rule.id !== currentRule.id && rule.startsMonth < currentRule.startsMonth && !rule.isDeleted
  })
  const hasPostedOccurrence = authority.getState().recurringOccurrences.some((occurrence) =>
    sameRecurringReference(String(occurrence.recurring_expense_id ?? ""), currentRule.id)
    && Boolean(occurrence.transaction_id)
  )
  const currentMonth = getCurrentMonthKey()
  const hasHistoricalOccurrence = authority.getState().recurringOccurrences.some((occurrence) => sameRecurringReference(String(occurrence.recurring_expense_id ?? ""), currentRule.id) && String(occurrence.occurrence_month ?? "").slice(0, 7) < currentMonth)
  const requestedStart = String(input.starts_month ?? currentRule.startsMonth).slice(0, 7)
  const inPlace = !hasHistoricalOccurrence || requestedStart > currentMonth
  // A later version that has posted is history: it may be split from this month, never rewritten in place.
  if (inPlace && hasPriorVersion && hasPostedOccurrence) throw new FinancialDomainError("RECURRING_VERSION_ALREADY_MATERIALIZED")

  if (inPlace) {
    const next = withAmount(current.data, input)
    validate(authority, next)
    await authority.update(current.envelope.record_id, next)
    return
  }

  const effectiveMonth = currentRule.startsMonth > currentMonth ? currentRule.startsMonth : currentMonth
  const nextId = createEncryptedRecordId()
  const prior = { ...current.data, ends_month: previousMonth(effectiveMonth) }
  // The new version keeps the rule's end month (set by End) unless the edit names one.
  const endsMonth = "ends_month" in input ? input.ends_month ?? null : current.data.ends_month ?? null
  const next: Record<string, unknown> = { ...withAmount(current.data, input), id: nextId, series_id: current.data.series_id ?? current.data.id, starts_month: effectiveMonth, ends_month: endsMonth }
  validateScheduledVersion(authority, current, prior, next)
  await authority.commitSourceDiff({ creates: [{ id: nextId, family: "recurring_series", data: next }], updates: [{ id: current.envelope.record_id, family: current.family, data: prior }], tombstones: [] })
}

export async function scheduleEncryptedRecurringExpenseChange(authority: EncryptedFinancialAuthority, id: string, input: Record<string, unknown>): Promise<void> {
  const current = recurringRecord(authority, id)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  const effectiveMonth = String(input.effective_month).slice(0, 7)
  if (effectiveMonth <= getCurrentMonthKey()) throw new FinancialDomainError("RECURRING_EFFECTIVE_MONTH_IN_PAST")
  const sourceRule = recurringRuleFromRaw(current.data, getCurrentMonthKey())
  const hasScheduledChange = authority.getState().recurringRules.some((raw) => {
    const rule = recurringRuleFromRaw(raw, getCurrentMonthKey())
    return rule.seriesId === sourceRule.seriesId && rule.id !== sourceRule.id && rule.startsMonth > sourceRule.startsMonth && rule.isActive && !rule.isDeleted
  })
  if (hasScheduledChange) throw new FinancialDomainError("RECURRING_CHANGE_ALREADY_SCHEDULED")
  if (effectiveMonth <= sourceRule.startsMonth || (sourceRule.endsMonth !== null && effectiveMonth > sourceRule.endsMonth)) throw new FinancialDomainError("RECURRING_VERSION_CONFLICT")
  const requestedAmountCents = input.amount == null ? sourceRule.amountCents : parseMoneyCents(String(input.amount))
  const requestedBillingType = String(input.billing_type ?? sourceRule.billingType) as typeof sourceRule.billingType
  const requestedBillingDay = requestedBillingType === "last_day" ? null : input.billing_day == null ? sourceRule.billingDay : Number(input.billing_day)
  const templateChanged = (["expense", "category", "tag_id", "card_id"] as const).some((key) => key in input && !sameValue(key === "card_id" ? input[key] || null : input[key], key === "card_id" ? current.data[key] || null : current.data[key]))
    || ("split" in input && Object.entries(splitData(input.split)).some(([key, value]) => !sameValue(value, current.data[key])))
  if (!templateChanged && requestedAmountCents === sourceRule.amountCents && requestedBillingType === sourceRule.billingType && requestedBillingDay === sourceRule.billingDay) {
    throw new FinancialDomainError("RECURRING_NO_OP_CHANGE")
  }
  assertEffectiveMonthAvailable(authority, sourceRule, effectiveMonth)
  const nextId = createEncryptedRecordId()
  const prior = { ...current.data, ends_month: previousMonth(effectiveMonth) }
  const next: Record<string, unknown> = { ...withAmount(current.data, input), id: nextId, series_id: current.data.series_id ?? current.data.id, starts_month: effectiveMonth, ends_month: null }
  delete next.effective_month
  validateScheduledVersion(authority, current, prior, next)
  await authority.commitSourceDiff({ creates: [{ id: nextId, family: "recurring_series", data: next }], updates: [{ id: current.envelope.record_id, family: current.family, data: prior }], tombstones: [] })
}

export async function cancelEncryptedRecurringExpenseChange(authority: EncryptedFinancialAuthority, currentId: string, scheduledId: string): Promise<void> {
  const current = recurringRecord(authority, currentId)
  const scheduled = recurringRecord(authority, scheduledId)
  if (!current || !scheduled) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")

  const currentRule = recurringRuleFromRaw(current.data, getCurrentMonthKey())
  const scheduledRule = recurringRuleFromRaw(scheduled.data, getCurrentMonthKey())
  if (currentRule.seriesId !== scheduledRule.seriesId || scheduledRule.startsMonth <= currentRule.startsMonth) {
    throw new FinancialDomainError("RECURRING_VERSION_CONFLICT")
  }

  const hasMaterializedOccurrence = authority.getState().recurringOccurrences.some((occurrence) =>
    sameRecurringReference(String(occurrence.recurring_expense_id ?? ""), scheduledRule.id)
    && Boolean(occurrence.transaction_id)
  )
  if (hasMaterializedOccurrence) throw new FinancialDomainError("RECURRING_SCHEDULE_ALREADY_MATERIALIZED")

  const expectedEnd = previousMonth(scheduledRule.startsMonth)
  if (String(current.data.ends_month ?? "") !== expectedEnd) {
    throw new FinancialDomainError("RECURRING_VERSION_CONFLICT")
  }

  await authority.commitSourceDiff({
    creates: [],
    updates: [{ id: current.envelope.record_id, family: current.family, data: { ...current.data, ends_month: null } }],
    tombstones: [{ id: scheduled.envelope.record_id, family: scheduled.family, data: scheduled.data }],
  })
}

export async function createEncryptedRecurringExpense(authority: EncryptedFinancialAuthority, input: Record<string, unknown>): Promise<void> {
  const id = createEncryptedRecordId()
  const { split, ...rest } = input
  const data = { id, series_id: id, ...rest, ...splitData(split), amount_cents: parseMoneyCents(String(input.amount ?? "0")), starts_month: input.starts_month ?? getCurrentMonthKey(), ends_month: input.ends_month ?? null, is_active: input.is_active ?? true, is_deleted: false }
  validate(authority, data)
  await authority.createSource("recurring_series", "recurring_series_v1", id, data)
}

/** True when the series has a version after this one: a scheduled change or a scheduled pause. */
function hasLaterVersion(authority: EncryptedFinancialAuthority, currentRule: ReturnType<typeof recurringRuleFromRaw>): boolean {
  return authority.getState().recurringRules.some((raw) => {
    const rule = recurringRuleFromRaw(raw, getCurrentMonthKey())
    return rule.seriesId === currentRule.seriesId && rule.id !== currentRule.id && rule.startsMonth > currentRule.startsMonth && !rule.isDeleted
  })
}

/** True when the series' charge for `month` has been written as a transaction. */
function seriesLoggedIn(authority: EncryptedFinancialAuthority, seriesId: string, month: string): boolean {
  const state = authority.getState()
  return state.recurringOccurrences.some((occurrence) => {
    if (String(occurrence.occurrence_month ?? "").slice(0, 7) !== month || !occurrence.transaction_id) return false
    const source = state.recurringRules.find((raw) => sameRecurringReference(String(raw.id ?? raw.source_id ?? ""), String(occurrence.recurring_expense_id ?? "")))
    return source != null && String(source.series_id ?? source.seriesId ?? source.id ?? source.source_id) === seriesId
  })
}

/** Ends the version at `fromMonth - 1` and starts a copy with `changes` from `fromMonth`, or changes it in place when it starts on or after `fromMonth`. */
async function changeFrom(authority: EncryptedFinancialAuthority, current: NonNullable<ReturnType<typeof recurringRecord>>, fromMonth: string, changes: Record<string, unknown>): Promise<void> {
  const rule = recurringRuleFromRaw(current.data, getCurrentMonthKey())
  if (rule.startsMonth >= fromMonth) {
    const next = { ...current.data, ...changes }
    validate(authority, next)
    await authority.update(current.envelope.record_id, next)
    return
  }
  const nextId = createEncryptedRecordId()
  const prior = { ...current.data, ends_month: previousMonth(fromMonth) }
  const next: Record<string, unknown> = { ...current.data, ...changes, id: nextId, series_id: current.data.series_id ?? current.data.id, starts_month: fromMonth, ends_month: current.data.ends_month ?? null }
  validateScheduledVersion(authority, current, prior, next)
  await authority.commitSourceDiff({ creates: [{ id: nextId, family: "recurring_series", data: next }], updates: [{ id: current.envelope.record_id, family: current.family, data: prior }], tombstones: [] })
}

/**
 * Ends a recurring item after this month: this month's charge still logs, nothing after it.
 * Refused while a change or pause is scheduled, and for an item that hasn't started yet (delete it instead).
 */
export async function endEncryptedRecurringExpense(authority: EncryptedFinancialAuthority, id: string): Promise<void> {
  const current = recurringRecord(authority, id)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  const month = getCurrentMonthKey()
  const rule = recurringRuleFromRaw(current.data, month)
  if (hasLaterVersion(authority, rule)) throw new FinancialDomainError("RECURRING_SCHEDULE_MUST_BE_CANCELED")
  if (rule.startsMonth > month || (rule.endsMonth !== null && rule.endsMonth < month)) throw new FinancialDomainError("RECURRING_VERSION_CONFLICT")
  const next = { ...current.data, ends_month: month }
  validate(authority, next)
  await authority.update(current.envelope.record_id, next)
}

/**
 * Pauses from the next charge not yet logged: this month when its charge hasn't logged, otherwise next month.
 * Months already logged keep their version. Refused while a change or pause is scheduled.
 */
export async function pauseEncryptedRecurringExpense(authority: EncryptedFinancialAuthority, id: string): Promise<void> {
  const current = recurringRecord(authority, id)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  const month = getCurrentMonthKey()
  const rule = recurringRuleFromRaw(current.data, month)
  if (hasLaterVersion(authority, rule)) throw new FinancialDomainError("RECURRING_SCHEDULE_MUST_BE_CANCELED")
  if (!rule.isActive) return
  const fromMonth = seriesLoggedIn(authority, rule.seriesId, month) ? nextMonth(month) : month
  if (rule.endsMonth !== null && rule.endsMonth < fromMonth) throw new FinancialDomainError("RECURRING_VERSION_CONFLICT")
  await changeFrom(authority, current, fromMonth, { is_active: false })
}

/** The first month a resumed item charges: this month while its day is still ahead, otherwise next month. */
export function resumeMonthFor(data: Record<string, unknown>, today: string): string {
  const month = today.slice(0, 7)
  const rule = recurringRuleFromRaw(data, month)
  return dueDate(rule, month) >= today ? month : nextMonth(month)
}

/** Resumes a paused item from `resumeMonthFor`. The paused months stay paused. */
export async function resumeEncryptedRecurringExpense(authority: EncryptedFinancialAuthority, id: string, today = getLocalDateKey()): Promise<void> {
  const current = recurringRecord(authority, id)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  const rule = recurringRuleFromRaw(current.data, getCurrentMonthKey())
  if (hasLaterVersion(authority, rule)) throw new FinancialDomainError("RECURRING_SCHEDULE_MUST_BE_CANCELED")
  if (rule.isActive) return
  const fromMonth = resumeMonthFor(current.data, today)
  if (rule.endsMonth !== null && rule.endsMonth < fromMonth) throw new FinancialDomainError("RECURRING_VERSION_CONFLICT")
  await changeFrom(authority, current, fromMonth, { is_active: true })
}

/**
 * Deletes a recurring item: every version of its series is tombstoned, so it leaves Recurring entirely.
 * Charges already logged stay in Activity. Refused while a change or pause is scheduled.
 */
export async function deleteEncryptedRecurringExpense(authority: EncryptedFinancialAuthority, id: string): Promise<void> {
  const current = recurringRecord(authority, id)
  if (!current) throw new Error("ENCRYPTED_RECORD_NOT_FOUND")
  const currentRule = recurringRuleFromRaw(current.data, getCurrentMonthKey())
  if (hasLaterVersion(authority, currentRule)) throw new FinancialDomainError("RECURRING_SCHEDULE_MUST_BE_CANCELED")
  const versions = authority.store.values().filter((record) => {
    if (record.family !== "recurring_series" || record.data.is_deleted === true) return false
    return recurringRuleFromRaw(record.data, getCurrentMonthKey()).seriesId === currentRule.seriesId
  })
  const tombstones = (versions.some((record) => record.envelope.record_id === current.envelope.record_id) ? versions : [...versions, current])
    .map((record) => ({ id: record.envelope.record_id, family: record.family, data: record.data }))
  await authority.commitSourceDiff({ creates: [], updates: [], tombstones })
}
