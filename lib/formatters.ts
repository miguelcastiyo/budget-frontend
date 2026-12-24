import { parseDisplayMoney } from "./domain/financial/money"

export function formatCurrency(amount: string | number): string {
  const num = parseDisplayMoney(amount)
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(num)
}

export function formatCurrencyCents(cents: number): string {
  return formatCurrency(cents / 100)
}

/** Whole dollars for a line that has to stay short, rounded to the nearest dollar: $536, $1,491. */
export function formatWholeDollars(amount: string | number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(parseDisplayMoney(amount))
}

/** `formatSavingsCurrency` from cents: $1,500 or $12.50. */
export function formatSavingsCents(cents: number): string {
  return formatSavingsCurrency(cents / 100)
}

/** Compact money for glanceable planning copy; preserves cents when they matter. */
export function formatSavingsCurrency(amount: string | number): string {
  const num = parseDisplayMoney(amount)
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num)
}

export function formatCategory(category: string): string {
  switch (category) {
    case "needs":
      return "Needs"
    case "wants":
      return "Wants"
    case "savings":
      return "Savings"
    default:
      return category
  }
}

export function getCategoryColorClass(category: string): string {
  switch (category) {
    case "needs":
      return "bg-needs"
    case "wants":
      return "bg-wants"
    case "savings":
      return "bg-savings"
    default:
      return "bg-muted"
  }
}
