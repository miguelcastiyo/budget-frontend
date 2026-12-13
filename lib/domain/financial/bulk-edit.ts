// Activity's Select several: what one change does to each selected transaction, running the changes one
// at a time and stopping at the first failure, and the words around it. Pure apart from the `apply` it is given.
import { formatCurrency } from "@/lib/formatters"
import type { Category, Transaction, UpdateTransactionRequest } from "./app-types"
import type { FundDelete } from "./fund-paid"

export type BulkAction =
  | { kind: "tag"; tagId: string }
  | { kind: "category"; category: Category }
  | { kind: "card"; cardId: string | null }
  | { kind: "context"; contextId: string | null }
  /** `fundDelete`: for purchases a fund paid, whether the money came back (see `FundDelete`). */
  | { kind: "delete"; fundDelete?: FundDelete }

export type BulkKind = BulkAction["kind"]

const cents = (value: string) => Math.round(Number(String(value).replace(/,/g, "")) * 100) || 0
const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`

/** The update one change sends; null for delete. */
export function bulkUpdateInput(action: BulkAction): UpdateTransactionRequest | null {
  if (action.kind === "tag") return { tag_id: action.tagId }
  if (action.kind === "category") return { category: action.category }
  if (action.kind === "card") return { card_id: action.cardId }
  if (action.kind === "context") return { context_id: action.contextId }
  return null
}

/** False when the transaction already has what the change sets, so it is not written again. */
export function changesTransaction(transaction: Transaction, action: BulkAction): boolean {
  if (action.kind === "tag") return transaction.tag.id !== action.tagId
  if (action.kind === "category") return transaction.category !== action.category
  if (action.kind === "card") return (transaction.card?.id ?? null) !== action.cardId
  if (action.kind === "context") return (transaction.context?.id ?? null) !== action.contextId
  return true
}

export interface BulkResult {
  /** Changed, or already as asked. */
  done: string[]
  /** The transaction that failed and why; the run stops there. */
  failed: { id: string; reason: string } | null
  /** Not reached because the run stopped. */
  notReached: string[]
}

/**
 * Applies the change to each transaction in order, one at a time, so a failure leaves every earlier one
 * changed and every later one untouched. `onProgress` gets how many are finished.
 */
export async function runBulk(
  items: Transaction[],
  action: BulkAction,
  apply: (transaction: Transaction) => Promise<void>,
  onProgress: (finished: number) => void = () => undefined,
  describeError: (error: unknown) => string = (error) => (error instanceof Error && error.message ? error.message : "Something went wrong"),
): Promise<BulkResult> {
  const done: string[] = []
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]
    if (changesTransaction(item, action)) {
      try {
        await apply(item)
      } catch (error) {
        return { done, failed: { id: item.id, reason: describeError(error) }, notReached: items.slice(index + 1).map((next) => next.id) }
      }
    }
    done.push(item.id)
    onProgress(done.length)
  }
  return { done, failed: null, notReached: [] }
}

/** "4 transactions · $86.20". */
export function selectionLine(items: Transaction[]): string {
  const total = items.reduce((sum, item) => sum + cents(item.amount), 0)
  return `${plural(items.length, "transaction")} · ${formatCurrency(total / 100)}`
}

const NOUNS: Record<Exclude<BulkKind, "delete">, string> = { tag: "tag", category: "category", card: "card", context: "context" }

/** The picker's title: "Change tag", or "Delete 4 transactions?". */
export function bulkTitle(kind: BulkKind, count: number): string {
  return kind === "delete" ? `Delete ${plural(count, "transaction")}?` : `Change ${NOUNS[kind]}`
}

/** The picker's button: "Apply to 4", "Delete 4". */
export function bulkButtonLabel(kind: BulkKind, count: number): string {
  return kind === "delete" ? `Delete ${count.toLocaleString("en-US")}` : `Apply to ${count.toLocaleString("en-US")}`
}

/** "Changing 2 of 4…" while it runs. */
export function bulkProgressLabel(kind: BulkKind, finished: number, total: number): string {
  return `${kind === "delete" ? "Deleting" : "Changing"} ${Math.min(finished + 1, total)} of ${total}…`
}

/**
 * What happened: "Changed the tag on 4 transactions." or, after a failure, "Changed 2 of 4, then stopped:
 * This month is closed. The other 2 are selected and were not changed."
 */
export function bulkResultMessage(kind: BulkKind, result: BulkResult, total: number): string {
  if (!result.failed) {
    return kind === "delete" ? `Deleted ${plural(total, "transaction")}.` : `Changed the ${NOUNS[kind]} on ${plural(total, "transaction")}.`
  }
  const left = total - result.done.length
  const verb = kind === "delete" ? "Deleted" : "Changed"
  const reason = result.failed.reason.replace(/\.?$/, ".")
  return `${verb} ${result.done.length} of ${total}, then stopped: ${reason} The other ${left} ${left === 1 ? "is" : "are"} still selected and ${left === 1 ? "was" : "were"} not ${kind === "delete" ? "deleted" : "changed"}.`
}

/** The fund-paid purchases in a selection: how many, what their funds paid, and the one fund when it is one. */
export function selectedFundPaid(items: Array<{ fund_paid?: { fund_name: string; amount: string } | null }>): { count: number; cents: number; fundName: string | null } | null {
  const paid = items.filter((item) => item.fund_paid)
  if (paid.length === 0) return null
  const names = new Set(paid.map((item) => item.fund_paid!.fund_name))
  return { count: paid.length, cents: paid.reduce((sum, item) => sum + cents(item.fund_paid!.amount), 0), fundName: names.size === 1 ? [...names][0] : null }
}
