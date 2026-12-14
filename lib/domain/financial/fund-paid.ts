// Purchases paid from a fund. A purchase can be paid wholly or partly by one fund through a withdrawal
// linked to it; the month's budget counts only the part the fund didn't pay. The money still shows as
// spending in Activity and Insights. Pure; money in cents.
import { formatCurrencyCents } from "@/lib/formatters"
import { owedCents, type SplitFields } from "./split"

export interface FundPaidAmounts extends Partial<Omit<SplitFields, "amountCents">> { amountCents: number; fundPaidCents?: number }

/** What a purchase puts on its month's budget: the part no fund paid. */
export function budgetCents(record: FundPaidAmounts): number {
  return Math.max(record.amountCents - (record.fundPaidCents ?? 0), 0)
}

/**
 * A purchase paid back to you after the fund paid it: what the fund paid beyond your share. For a split,
 * the part still owed to you hasn't come back yet, so it isn't counted as paid back.
 */
export function paidBackCents(record: FundPaidAmounts): number {
  const owed = record.splitTotalCents == null ? 0 : owedCents({ isSplit: true, ...record })
  return Math.max((record.fundPaidCents ?? 0) - record.amountCents - owed, 0)
}

/**
 * The records as the budget sees them: each amount less what a fund paid. Purchases a fund paid in full
 * are left out, since none of them reaches the budget.
 */
export function budgetRecords<T extends FundPaidAmounts>(records: T[]): T[] {
  return records.flatMap((record) => {
    if (!record.fundPaidCents) return [record]
    const cents = budgetCents(record)
    return cents > 0 ? [{ ...record, amountCents: cents }] : []
  })
}

export function isFundPaid(record: { fundPaidCents?: number }): boolean {
  return (record.fundPaidCents ?? 0) > 0
}

/** The fund side of a purchase for the screens, or null when no fund paid it. */
export function fundPaidView(record: { amountCents: number; fundPaidCents?: number; fundPaidFundId?: string | null }, funds: Array<Record<string, unknown>>): { fund_id: string; fund_name: string; amount: string; paid_back: string } | null {
  if (!isFundPaid(record)) return null
  const fundId = record.fundPaidFundId ?? ""
  const fund = funds.find((item) => String(item.id ?? "") === fundId)
  return { fund_id: fundId, fund_name: String(fund?.name ?? "a fund"), amount: ((record.fundPaidCents ?? 0) / 100).toFixed(2), paid_back: (paidBackCents(record) / 100).toFixed(2) }
}

/**
 * Sets what each purchase's fund paid from the fund's withdrawals linked to it (`resolve` finds the purchase
 * an entry names). Savings transactions are never paid from a fund.
 */
export function applyFundWithdrawals<T extends { category: string; fundPaidCents?: number; fundPaidFundId?: string | null }>(entries: Array<Record<string, unknown>>, resolve: (id: string) => T | undefined): void {
  for (const entry of entries) {
    if (entry.direction !== "out" || entry.source_type !== "transaction" || entry.is_voided === true || entry.is_deleted === true || entry.source_transaction_id == null) continue
    const item = resolve(String(entry.source_transaction_id))
    if (!item || item.category === "savings") continue
    const raw = entry.amount_cents ?? entry.amount
    const cents = entry.amount_cents != null ? Number(raw) : Math.round(Number(String(raw ?? "0").replace(/,/g, "")) * 100)
    if (!Number.isFinite(cents)) continue
    item.fundPaidCents = (item.fundPaidCents ?? 0) + cents
    item.fundPaidFundId = entry.fund_id == null ? null : String(entry.fund_id)
  }
}

// --- Editing and deleting ---------------------------------------------------------------

/**
 * Where the difference went when a fund-paid purchase's amount changes.
 * Lowered: "fund" means the money went back to the fund, "elsewhere" that you kept it.
 * Raised: "fund" means the fund paid the extra too, "elsewhere" that another account did.
 */
export type FundChange = "fund" | "elsewhere"

/**
 * How much a raise adds beyond what the fund paid. After a payback the purchase is below what the fund paid,
 * so raising it back up to that point only means less came back to you: nothing new was paid.
 */
export function raisedExtraCents(fundPaidCents: number, oldCents: number, newCents: number): number {
  return Math.max(newCents - Math.max(oldCents, fundPaidCents), 0)
}

/** Which question an amount change asks, or null when it asks none. */
export function amountChangeQuestion(fundPaidCents: number, oldCents: number, newCents: number): "lowered" | "raised" | null {
  if (fundPaidCents <= 0 || oldCents === newCents) return null
  if (newCents < oldCents) return "lowered"
  return raisedExtraCents(fundPaidCents, oldCents, newCents) > 0 ? "raised" : null
}

/**
 * The fund's withdrawal after the change: it moves only when the money moved through the fund. Lowered, by
 * the difference; raised, by the extra beyond what the fund paid. A change that asks nothing keeps it.
 */
export function withdrawalAfterChange(fundPaidCents: number, oldCents: number, newCents: number, change: FundChange): number {
  const kind = amountChangeQuestion(fundPaidCents, oldCents, newCents)
  if (!kind || change === "elsewhere") return fundPaidCents
  if (kind === "raised") return fundPaidCents + raisedExtraCents(fundPaidCents, oldCents, newCents)
  return Math.max(fundPaidCents + (newCents - oldCents), 0)
}

/**
 * What the fund pays for a purchase picked in Pay from a fund: what it pays already, when this fund pays it
 * (a partial payment or a payback stays as it is), otherwise the whole purchase.
 */
export function payPickCents(purchase: { amountCents: number; fundPaidCents?: number; fundPaidFundId?: string | null; splitTotalCents?: number | null; splitSettle?: string | null }, fundId: string): number {
  if (purchase.fundPaidFundId === fundId && (purchase.fundPaidCents ?? 0) > 0) return purchase.fundPaidCents!
  // A split still owed to you: the whole charge left your account, so the fund can pay all of it.
  return purchase.splitTotalCents != null && purchase.splitSettle === "owed" ? purchase.splitTotalCents : purchase.amountCents
}

/** Deleting a fund-paid purchase: the money came back to the fund (or it never happened), or it is gone. */
export type FundDelete = "returned" | "gone"

// --- Picking purchases to pay ------------------------------------------------------------

export interface PayPick { id: string; date: string; amountCents: number }

export interface PickResult {
  /** What the fund pays for each picked purchase, in cents. */
  payments: Array<{ id: string; cents: number }>
  totalCents: number
  status: "none" | "match" | "short" | "over" | "partial"
  /** "short" and "over": how far from the statement amount. */
  differenceCents: number
  /** "partial": the purchase paid only partly so the total matches. */
  partialId: string | null
}

/**
 * What the fund pays for the picked purchases. With a statement amount and picks over it, the latest picked
 * purchase is paid only partly so the total matches, as long as that leaves it something; past that the
 * picks are over and nothing is trimmed.
 */
export function fitPicks(picks: PayPick[], targetCents: number | null): PickResult {
  const ordered = [...picks].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const payments = ordered.map((pick) => ({ id: pick.id, cents: pick.amountCents }))
  const sum = payments.reduce((total, item) => total + item.cents, 0)
  if (payments.length === 0) return { payments, totalCents: 0, status: "none", differenceCents: 0, partialId: null }
  if (targetCents == null || targetCents <= 0) return { payments, totalCents: sum, status: "none", differenceCents: 0, partialId: null }
  if (sum === targetCents) return { payments, totalCents: sum, status: "match", differenceCents: 0, partialId: null }
  if (sum < targetCents) return { payments, totalCents: sum, status: "short", differenceCents: targetCents - sum, partialId: null }
  const over = sum - targetCents
  const last = payments[payments.length - 1]
  if (over < last.cents) {
    last.cents -= over
    return { payments, totalCents: targetCents, status: "partial", differenceCents: 0, partialId: last.id }
  }
  return { payments, totalCents: sum, status: "over", differenceCents: over, partialId: null }
}

// --- Words -------------------------------------------------------------------------------

const money = formatCurrencyCents

export function pickStatusLine(result: PickResult, names: Record<string, string> = {}): string | null {
  if (result.status === "match") return "Matches your statement"
  if (result.status === "short") return `${money(result.differenceCents)} short of your statement`
  if (result.status === "over") return `${money(result.differenceCents)} over your statement. Unpick a purchase.`
  if (result.status === "partial" && result.partialId) {
    const payment = result.payments.find((item) => item.id === result.partialId)
    return `Matches your statement. ${names[result.partialId] ?? "The latest"} is paid ${money(payment?.cents ?? 0)} from the fund.`
  }
  return null
}

/** "Pay $3,466.08 from Emergency Fund". */
export function payButtonLabel(totalCents: number, fundName: string): string {
  return totalCents > 0 ? `Pay ${money(totalCents)} from ${fundName}` : "Pick purchases"
}

/** "These 18 leave October’s budget." */
export function leaveBudgetLine(count: number, monthNames: string[]): string {
  const months = monthNames.length === 1 ? `${monthNames[0]}’s budget` : monthNames.length === 2 ? `${monthNames[0]}’s and ${monthNames[1]}’s budgets` : "their months’ budgets"
  const subject = count === 1 ? "This one leaves" : `These ${count} leave`
  return `${subject} ${months}. They stay in Activity and Insights, marked paid from the fund.`
}

/** The question when a fund-paid purchase's amount changes. */
export function amountChangeCopy(kind: "lowered" | "raised", fundName: string, fundPaidCents: number, oldCents: number, newCents: number, balanceCents: number) {
  const difference = kind === "raised" ? raisedExtraCents(fundPaidCents, oldCents, newCents) : Math.abs(newCents - oldCents)
  if (kind === "lowered") {
    return {
      title: `Where did ${money(difference)} go?`,
      intro: `${fundName} paid ${money(fundPaidCents)} for this. You’ve lowered it to ${money(newCents)}.`,
      elsewhere: { label: "I kept it", body: `Someone paid you back, into checking or cash. ${fundName} still paid ${money(fundPaidCents)}, so it keeps matching your bank.`, effect: `${fundName} stays at ${money(balanceCents)}` },
      fund: { label: `It went back to ${fundName}`, body: "You moved the money back to the account.", effect: `${fundName} goes up to ${money(balanceCents + Math.min(difference, fundPaidCents))}` },
    }
  }
  return {
    title: `Who paid the extra ${money(difference)}?`,
    intro: `${fundName} paid ${money(fundPaidCents)} for this. You’ve raised it to ${money(newCents)}.`,
    elsewhere: { label: "Another account", body: "Checking, cash or a card you pay from your budget.", effect: `${money(difference)} counts toward the month’s budget` },
    fund: { label: fundName, body: "Take the extra from the fund too.", effect: `${fundName} goes down to ${money(balanceCents - difference)}` },
  }
}
