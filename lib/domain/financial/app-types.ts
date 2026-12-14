// Financial shapes the UI reads and the commands it issues. They are built in the browser
// from decrypted Vault records (see lib/privacy/encrypted-authority/derived.ts); the backend
// never sees them. Wire types for the backend API live in lib/api/types.ts.

export type Category = "needs" | "wants" | "savings"
export type AllocationMode = "percent" | "amount"
export type IncomeSourceType = "monthly" | "hourly"
export type SideIncomeType = "none" | "monthly" | "hourly"
export type Preset = "last_7_days" | "last_30_days" | "month_to_date" | "last_month" | "quarter_to_date"
export type SortOrder = "date_desc" | "date_asc"
export type SplitFilter = "all" | "split" | "not_split"

// Tags
export interface Tag {
  id: string
  name: string
  icon_key: string | null
}

export interface Context {
  id: string
  name: string
  icon_key: string | null
}

// Cards
export interface Card {
  id: string
  name: string
  is_favorite: boolean
}

// Recurring expenses
export type RecurringBillingType = "day_of_month" | "last_day"

export interface RecurringExpense {
  id: string
  series_id: string
  expense: string
  amount: string
  category: Category
  tag: Tag
  card: Card | null
  billing_type: RecurringBillingType
  billing_day: number | null
  projected_date_for_month: string
  starts_month: string
  ends_month: string | null
  is_active: boolean
  generated_for_month: boolean
  created_at: string
  updated_at: string
  /** A split bill: what you pay; `amount` is your share. */
  split?: RecurringSplit | null
}

export interface RecurringSplit {
  total: string
  settle: "owed" | "settled"
  /** Each month's charge is written already paid back. */
  paid_back_each_month: boolean
}

/** A charge a recurring rule wrote as a transaction. */
export interface RecurringCharge {
  recurring_expense_id: string
  transaction_id: string
  date: string
  amount: string
}

export interface RecurringExpensesResponse {
  month: string
  committed_total: string
  items_count: number
  items: RecurringExpense[]
  /** Logged charges, newest first. */
  charges?: RecurringCharge[]
  /** The month's income from the budget settings, or null without a budget. */
  income?: string | null
}

export interface RecurringExpenseSeriesResponse {
  series_id: string
  items: RecurringExpense[]
}

// Budget Settings
export interface BudgetSettings {
  monthly_income: string
  income_source_type: IncomeSourceType
  primary_monthly_income: string | null
  primary_hourly_rate: string | null
  primary_weekly_hours: string | null
  side_income_type: SideIncomeType
  side_income_label: string | null
  side_monthly_income: string | null
  side_hourly_rate: string | null
  side_weekly_hours: string | null
  allocation_mode: AllocationMode
  needs_percent?: string
  wants_percent?: string
  savings_percent?: string
  needs_amount?: string
  wants_amount?: string
  savings_amount?: string
}

export interface BudgetSettingsResolvedResponse {
  requested_month: string
  resolved_effective_month: string | null
  is_exact_match: boolean
  settings: BudgetSettings
  /** Rolled into this month from the previous month's closeout, on top of the settings. */
  rollover_in?: { from_month: string; needs: string; wants: string; savings: string; total: string } | null
}

export interface BudgetSettingsVersionsResponse {
  items: BudgetSettingsVersionItem[]
}

export interface BudgetSettingsVersionItem {
  effective_month: string
  applies_from_month: string
  applies_until_month: string | null

  monthly_income: string
  income_source_type: IncomeSourceType
  primary_monthly_income: string | null
  primary_hourly_rate: string | null
  primary_weekly_hours: string | null

  side_income_type: SideIncomeType
  side_income_label: string | null
  side_monthly_income: string | null
  side_hourly_rate: string | null
  side_weekly_hours: string | null

  allocation_mode: AllocationMode

  needs_percent: string | null
  wants_percent: string | null
  savings_percent: string | null

  needs_amount: string | null
  wants_amount: string | null
  savings_amount: string | null

  resolved_amounts: {
    needs: string
    wants: string
    savings: string
  }

  created_at: string
  updated_at: string
}

export interface BudgetSettingsIncomeInput {
  effective_month?: string
  monthly_income: string
  income_source_type?: IncomeSourceType
  primary_monthly_income?: string | null
  primary_hourly_rate?: string | null
  primary_weekly_hours?: string | null
  side_income_type?: SideIncomeType
  side_income_label?: string | null
  side_monthly_income?: string | null
  side_hourly_rate?: string | null
  side_weekly_hours?: string | null
}

export interface BudgetSettingsPercentInput extends BudgetSettingsIncomeInput {
  allocation_mode: "percent"
  needs_percent: string
  wants_percent: string
  savings_percent: string
}

export interface BudgetSettingsAmountInput extends BudgetSettingsIncomeInput {
  allocation_mode: "amount"
  needs_amount: string
  wants_amount: string
  savings_amount: string
}

// Transactions
export interface Transaction {
  id: string
  date: string
  expense: string
  amount: string
  category: Category
  is_split: boolean
  notes: string | null
  source: "manual" | "import" | "recurring"
  recurring_expense_id: string | null
  tag: Tag
  context: Context | null
  card: Card | null
  created_at: string
  updated_at: string
  is_projected?: boolean
  /** A fund paid all or part of it: that part stays out of the month's budget. */
  fund_paid?: TransactionFundPaid | null
  /** A split purchase: `amount` is your share. Null when not split; status "legacy" for a split from before shares. */
  split?: TransactionSplit | null
}

export interface TransactionSplit {
  status: "legacy" | "owed" | "settled"
  /** What you paid. Empty for a legacy split. */
  total: string
  /** Still owed to you. */
  owed: string
  /** Paid back so far, and the date of the last payback. */
  paid_back: string
  paid_back_on: string | null
  settle: "owed" | "settled" | null
  /** An old split confirmed as already your share: it no longer asks for one. */
  legacy_checked?: boolean
}

/** A split as the Add and Edit sheets send it; `amount` is your share. */
export interface SplitRequest {
  total: string
  settle: "owed" | "settled"
}

export interface TransactionFundPaid {
  fund_id: string
  fund_name: string
  /** What the fund paid; more than the amount when you were paid back. */
  amount: string
  /** What the fund paid beyond the amount: money paid back to you. */
  paid_back: string
}

export interface CreateTransactionRequest {
  date: string
  expense: string
  amount: string
  category: Category
  is_split?: boolean
  notes?: string | null
  tag_id?: string
  tag?: { name: string }
  context_id?: string | null
  context?: { name: string; icon_key?: string | null }
  card_id?: string | null
  card?: { name: string }
  /** Savings only: the fund this money goes to. Saved together with the fund entry. */
  fund_id?: string | null
  /** A split: `amount` is then your share. */
  split?: SplitRequest | null
}

export interface UpdateTransactionRequest {
  date?: string
  expense?: string
  amount?: string
  category?: Category
  is_split?: boolean
  notes?: string | null
  tag_id?: string
  tag?: { name: string }
  context_id?: string | null
  context?: { name: string; icon_key?: string | null } | null
  card_id?: string | null
  card?: { name: string }
  /** Savings only: move the money to this fund, or out of any fund with null. Leave out to keep the current fund. */
  fund_id?: string | null
  /** Paid from a fund and the amount changed: whether the difference went through the fund ("fund") or not ("elsewhere"). */
  fund_change?: "fund" | "elsewhere"
  /** Set a split, or clear it with null. Leave out to keep the current one. */
  split?: SplitRequest | null
}

export interface TransactionsPage {
  items: Transaction[]
  page: number
  page_size: number
  total_items: number
  summary: TransactionSummary
}

export interface TransactionGroupTotal {
  /** A date (YYYY-MM-DD), a month (YYYY-MM) or a category. */
  key: string
  count: number
  total: string
}

export interface TransactionSummary {
  total_spent: string
  count: number
  avg_transaction: string
  split_count: number
  /** The oldest matching date, or null with no matches. */
  first_date?: string | null
  by_day?: TransactionGroupTotal[]
  by_month?: TransactionGroupTotal[]
  by_category?: TransactionGroupTotal[]
  /** The same purchases as the budget sees them: less what a fund paid. */
  budget_total?: string
  budget_by_category?: TransactionGroupTotal[]
  /** What funds paid for the matches, and for how many. */
  fund_paid_total?: string
  fund_paid_count?: number
  /** The names of the funds that paid any of the matches. */
  fund_paid_funds?: string[]
}

export type TransactionMark = "split" | "note" | "recurring" | "imported" | "fund" | "owed"

export interface TransactionFilters {
  date_from?: string
  date_to?: string
  preset?: Preset
  q?: string
  categories?: string
  tag_ids?: string
  context_ids?: string
  card_ids?: string
  is_split?: Exclude<SplitFilter, "all">
  /** Comma-separated TransactionMark values; a transaction with any of them matches. */
  marks?: string
  /** Recurring bills not logged yet, in a one-month range: listed with the rest by default, left out, or alone. */
  projected?: "exclude" | "only"
  page?: number
  page_size?: number
  sort?: SortOrder
}

export interface TransactionSuggestion {
  expense: string
  category: Category
  tag: Tag
  card: Card | null
  is_split: boolean
  confidence: "high" | "medium" | "low"
  last_used_at: string
  usage_count: number
}

export interface TransactionSuggestionsResponse {
  items: TransactionSuggestion[]
}

export type MonthOverviewStatus = "past" | "current" | "future"
export type MonthOverviewCategoryStatus = "under" | "near" | "over"
export type MonthOverviewStatusCardTone = "good" | "neutral" | "warning" | "danger"

export interface MonthOverviewBudget {
  monthly_income: string | null
  resolved_effective_month: string | null
  is_exact_match: boolean
  has_budget: boolean
}

export interface MonthOverviewSummary {
  total_spent: string
  total_budget: string | null
  left_this_month: string | null
  percent_spent: string | null
}

export interface MonthOverviewMonthProgress {
  status: MonthOverviewStatus
  days_in_month: number
  day_of_month: number
  days_elapsed: number
  days_remaining: number
  percent_elapsed: string
  daily_available_remaining: string | null
  projected_month_end_spend: string | null
}

export interface MonthOverviewCategoryItem {
  category: Category
  /** Includes rollover_amount. */
  budget_amount: string
  /** Rolled in from an earlier month's closeout; "0.00" when none. */
  rollover_amount: string
  rollover_from_month: string | null
  actual_spend: string
  remaining_amount: string
  percent_used: string
  status: MonthOverviewCategoryStatus
}

export interface MonthOverviewTag {
  tag_id: string
  tag_name: string
  icon_key: string | null
  spend: string
  percent_of_monthly_spend: string
}

export interface MonthOverviewRecurringSummary {
  committed_total: string
  generated_total: string
  upcoming_total: string
  items_count: number
  generated_count: number
  upcoming_count: number
}

export interface MonthOverviewStatusCard {
  id: string
  tone: MonthOverviewStatusCardTone
  title: string
  value: string
  detail: string
}

export type FundStatus = "active" | "archived"
export type FundType = "goal" | "emergency" | "buffer" | "debt" | "investment" | "other"
export type FundEntryType = "contribution" | "withdrawal" | "adjustment" | "starting_balance"
export type FundEntryDirection = "in" | "out"
export type FundEntrySourceType = "manual" | "transaction" | "month_closeout" | "starting_balance" | "correction" | "transfer"
export type FundBudgetTracking = "fund_only" | "create_transaction" | "link_existing_transaction"

export interface Fund {
  id: string
  name: string
  fund_type: FundType
  goal_amount: string | null
  target_month: string | null
  notes: string | null
  status: FundStatus
  sort_order: number
  current_balance: string
  remaining_amount: string | null
  percent_funded: string | null
  is_goal_met: boolean
  created_at: string
  updated_at: string
  archived_at: string | null
}

export interface FundListItem extends Fund {
  entries_count: number
  /** Date of the earliest entry (YYYY-MM-DD), the start of the goal's pace line. */
  first_entry_date?: string | null
  /** Everything put in, and what it paid for purchases (see `fundFlows`). */
  saved_in_amount?: string
  purchases_paid_amount?: string
  purchases_paid_count?: number
  /** The context every purchase it paid shares, when they share one ("Japan 2026"). */
  purchases_context?: string | null
  /** Saved to its goal and then used (`isFundSpent`). */
  is_spent?: boolean
  /** "Not yet" on "The trip’s done": the fund's state when it was dismissed (`doneKey`). */
  done_dismissed_key?: string | null
}

export interface FundEntry {
  id: string
  fund_id: string
  entry_date: string
  entry_type: FundEntryType
  direction: FundEntryDirection
  amount: string
  source_type: FundEntrySourceType
  source_month: string | null
  source_transaction_id: string | null
  source_closeout_id: string | null
  note: string | null
  created_at: string
  updated_at: string
  /** Description of the linked transaction, when there is one. */
  transaction_expense?: string | null
  transaction_date?: string | null
  /** The linked purchase's context: withdrawals that share one show as one row. */
  transaction_context?: { id: string; name: string } | null
  /** A move between funds: the shared id of its two entries, and the other fund. */
  transfer_id?: string | null
  transfer_fund_id?: string | null
  transfer_fund_name?: string | null
}

export interface FundDetail extends Fund {
  source_breakdown: {
    month_closeout: string
    transaction: string
    manual: string
    starting_balance: string
    correction: string
    transfer?: string
  }
  entries_count: number
  recent_entries: FundEntry[]
}

export interface FundsListResponse {
  items: FundListItem[]
}

export interface FundEntriesPage {
  items: FundEntry[]
  page: number
  page_size: number
  total_items: number
}

export type SavingsPlanPaceStatus =
  | "unavailable"
  | "no_goal"
  | "no_target"
  | "overdue"
  | "goal_met"
  | "spent"
  | "on_track_calculable"

export interface SavingsPlanFundPace {
  status: SavingsPlanPaceStatus
  planning_basis_balance: string | null
  goal_shortfall: string | null
  months_remaining: number | null
  recommended_amount: string | null
}

export interface SavingsPlanFundItem {
  fund: {
    id: string
    name: string
    status: FundStatus
    goal_amount: string | null
    target_month: string | null
    current_balance: string
  }
  planned_amount: string
  transaction_contributed: string
  closeout_contributed: string
  progress_amount: string
  remaining_planned: string
  over_plan_amount: string
  pace: SavingsPlanFundPace
}

export interface SavingsPlanResponse {
  month: string
  status: "missing_budget" | "active" | "closed"
  is_editable: boolean
  has_plan: boolean
  budget: {
    has_budget: boolean
    resolved_effective_month: string | null
    savings_budget: string | null
  }
  summary: {
    saved_amount: string
    remaining_to_save: string
    over_saved_amount: string
    planned_to_funds: string
    unassigned_budget: string
    transaction_directed_to_funds: string
    saved_outside_funds: string
    closeout_directed_to_funds: string
    is_overallocated: boolean
    overallocation_amount: string
  }
  goal_pacing: {
    status: "unavailable" | "historical" | "available"
    recommended_total: string | null
    gap_to_savings_budget: string | null
    headroom_vs_savings_budget: string | null
  }
  funds: SavingsPlanFundItem[]
}

export interface ReplaceSavingsPlanRequest {
  allocations: Array<{ fund_id: string; amount: string }>
}

export interface CreateFundRequest {
  name: string
  /** Deprecated compatibility field. New UI derives goal behavior from goal_amount. */
  fund_type?: FundType
  goal_amount?: string | null
  target_month?: string | null
  notes?: string | null
  starting_balance?: string | null
  sort_order?: number
}

export interface UpdateFundRequest {
  name?: string
  /** Deprecated compatibility field. New UI derives goal behavior from goal_amount. */
  fund_type?: FundType
  goal_amount?: string | null
  target_month?: string | null
  notes?: string | null
  sort_order?: number
}

export interface CreateFundEntryTransactionDetails {
  expense: string
  tag_id: string
  card_id: string | null
  notes: string | null
}

export interface CreateFundEntryRequest {
  entry_date?: string
  entry_type: FundEntryType
  direction: FundEntryDirection
  amount: string
  source_type: Extract<FundEntrySourceType, "manual" | "transaction" | "starting_balance" | "correction">
  note?: string | null
  budget_tracking?: FundBudgetTracking
  transaction_id?: string | null
  transaction?: CreateFundEntryTransactionDetails | null
}

export interface UpdateFundEntryRequest {
  entry_date?: string
  entry_type?: FundEntryType
  direction?: FundEntryDirection
  amount?: string
  note?: string | null
}

export interface FundCloseoutSummaryFund {
  id: string
  name: string
  fund_type: FundType
  goal_amount: string | null
  current_balance: string
  percent_funded: string | null
}

export interface FundCloseoutSummaryFundRow {
  fund: FundCloseoutSummaryFund
  closeout_contributed: string
  closeout_count: number
}

export interface FundCloseoutSummaryMonthAllocation {
  fund_id: string
  fund_name: string
  amount: string
}

export interface FundCloseoutSummaryMonth {
  month: string
  result_type: MonthCloseoutResultType
  surplus_amount: string
  allocated_to_funds: string
  unassigned_amount: string
  fund_allocations: FundCloseoutSummaryMonthAllocation[]
}

export interface FundCloseoutSummaryResponse {
  year: number
  total_closeout_contributed: string
  funds: FundCloseoutSummaryFundRow[]
  unassigned_closeout_total: string
  months: FundCloseoutSummaryMonth[]
}

export interface MonthOverviewResponse {
  month: string
  budget: MonthOverviewBudget
  /** Purchases this month that funds paid for, left out of the budget. */
  fund_paid?: { total: string; count: number }
  summary: MonthOverviewSummary
  month_progress: MonthOverviewMonthProgress
  categories: MonthOverviewCategoryItem[]
  tags: MonthOverviewTag[]
  recurring: MonthOverviewRecurringSummary
  savings_plan: {
    has_budget: boolean
    has_plan: boolean
    budget_amount: string | null
    saved_amount: string
    remaining_to_save: string
    over_saved_amount: string
    planned_to_funds: string
    unassigned_budget: string
    transaction_directed_to_funds: string
    saved_outside_funds: string
    is_overallocated: boolean
    overallocation_amount: string
    needs_attention: boolean
  }
  recent_transactions: Transaction[]
  status_cards: MonthOverviewStatusCard[]
}

export type MonthCloseoutStatus =
  | "open"
  | "future"
  | "missing_budget"
  | "ready_to_close"
  | "closed"
  | "reopened"

export type MonthCloseoutResultType = "surplus" | "deficit" | "balanced"

export type MonthCloseoutAllocationType =
  | "fund"
  | "savings"
  | "investment"
  | "debt"
  | "rollover"
  | "buffer"
  | "covered_by_buffer"
  | "ignored"
  | "other"

export interface MonthCloseoutPlannedActual {
  needs: string
  wants: string
  savings: string
  total: string
}

export interface MonthCloseoutComputed {
  budget_effective_month: string | null
  budget_allocation_mode: AllocationMode
  monthly_income: string
  planned: MonthCloseoutPlannedActual
  actual: MonthCloseoutPlannedActual
  result_type: MonthCloseoutResultType
  surplus_amount: string
  deficit_amount: string
  spending_surplus_amount: string
  spending_deficit_amount: string
}

export interface MonthCloseoutAllocation {
  id: string
  allocation_type: MonthCloseoutAllocationType
  fund_id: string | null
  fund_name: string | null
  label: string | null
  amount: string
  target_month: string | null
  category: Category | null
  notes: string | null
}

export interface MonthCloseoutSaved {
  id: string
  status: "closed" | "reopened"
  result_type: MonthCloseoutResultType
  surplus_amount: string
  deficit_amount: string
  allocated_amount: string
  unallocated_amount: string
  is_stale: boolean
  stale_reasons: string[]
  closed_at: string
  reopened_at: string | null
  notes: string | null
  allocations: MonthCloseoutAllocation[]
}

export interface MonthCloseoutResponse {
  month: string
  status: MonthCloseoutStatus
  is_closeable: boolean
  pending_count?: number
  computed: MonthCloseoutComputed | null
  closeout: MonthCloseoutSaved | null
}

export interface MonthCloseoutAllocationInput {
  allocation_type: MonthCloseoutAllocationType
  fund_id?: string | null
  label?: string | null
  amount: string
  target_month?: string | null
  /** Rollovers only: the next month's budget the amount is added to. */
  category?: Category | null
  notes?: string | null
}

export interface CloseMonthRequest {
  notes?: string | null
  allocations?: MonthCloseoutAllocationInput[]
}

export interface UpdateMonthCloseoutRequest {
  notes?: string | null
  allocations?: MonthCloseoutAllocationInput[]
}

export interface InsightsMonthlySpendPoint {
  month: string
  total_spend: string
}

export interface InsightsTagBreakdownItem {
  // "" for spending without a tag.
  tag_id: string
  tag_name: string
  icon_key: string | null
  spend: string
  transactions_count: number
  // Only for a single month with earlier months to compare with.
  usual_spend: string | null
  percent_of_total_spend: string
}

export interface InsightsChangeItem {
  tag_id: string
  tag_name: string
  icon_key: string | null
  spend: string
  usual_spend: string
  // Positive when more than usual.
  change: string
  transactions_count: number
  usual_transactions_count: number
}

export interface InsightsUsual {
  amount: string
  transactions_count: number
  months: number
  // Usual covers days 1 to this day of each earlier month; null means whole months.
  through_day: number | null
}

export interface InsightsFlexibleSpend {
  amount: string
  days: number
  per_day: string
  weekend_amount: string
  weekend_days: number
}

export interface InsightsDayOfWeekSpendItem {
  day: "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday"
  avg_spend: string
  total_spend: string
  transactions_count: number
}

export interface InsightsLargestTransactionItem {
  transaction_id: string
  date: string
  expense: string
  amount: string
  category: Category
  is_split: boolean
  notes: string | null
  tag: Tag
  card_name: string | null
}

export interface InsightsMetricsResponse {
  date_from: string
  date_to: string
  // The last day counted: today while the range is running, null before it starts.
  through: string | null
  status: "current" | "past" | "upcoming"
  months_in_range: number
  // Spending: on or before today, not Savings, each bill once.
  total_spend: string
  total_transactions: number
  savings: string
  upcoming: string
  usual: InsightsUsual | null
  monthly_spend_trend: InsightsMonthlySpendPoint[]
  tag_breakdown: InsightsTagBreakdownItem[]
  changes: InsightsChangeItem[]
  flexible: InsightsFlexibleSpend
  // The largest spending transactions, without recurring bills.
  largest_transactions: InsightsLargestTransactionItem[]
  // Single month: the 6 months ending with it; longer periods: each month in it.
  // Months after the current one are left out.
  month_bars: InsightsMonthBar[]
  // Finished months in a longer period that have a budget, newest first.
  money_kept: InsightsKeptMonth[]
  contexts: InsightsContextItem[]
  // Empty unless at least one card was used in the period.
  cards: InsightsCardItem[]
  // Bills and active subscriptions this month.
  commitments_monthly: string
}

export interface InsightsMonthBar {
  month: string
  needs: string
  wants: string
  // Planned Needs + Wants for the month; null without a budget.
  budget: string | null
  in_progress: boolean
}

export interface InsightsKeptMonth {
  month: string
  income: string
  spend: string
  // Income minus spending; negative when spending went over income.
  kept: string
  closed: boolean
  destinations: { name: string; amount: string }[]
}

export interface InsightsContextItem {
  context_id: string
  name: string
  spend: string
  transactions_count: number
  first_date: string
  last_date: string
  top_tags: { tag_name: string; spend: string }[]
}

export interface InsightsCardItem {
  // "" for spending without a card.
  card_id: string
  name: string
  spend: string
  transactions_count: number
  percent_of_total_spend: string
}

export type InsightsTagReason =
  | { kind: "large_purchases"; count: number; over: string }
  | { kind: "more_often" | "less_often"; count: number; usual_count: number }
  | { kind: "bigger" | "smaller"; average: string; usual_average: string }

export interface InsightsTagDetailResponse {
  tag_id: string
  tag_name: string
  date_from: string
  date_to: string
  spend: string
  transactions_count: number
  usual_spend: string | null
  usual_transactions_count: number | null
  // Average whole month before the period, for the chart line.
  usual_month: string | null
  months: { month: string; spend: string; in_progress: boolean }[]
  transactions: { transaction_id: string; date: string; expense: string; amount: string; category: Category; card_name: string | null; is_recurring: boolean; is_large: boolean }[]
  reason: InsightsTagReason | null
}

export interface CommitmentsResponse {
  month: string
  monthly_total: string
  yearly_total: string
  bills_total: string
  subscriptions_total: string
  income: string | null
  percent_of_income: string | null
  bills: { id: string; expense: string; amount: string; category: Category; tag_name: string | null; due_label: string }[]
  subscriptions: DetectedSubscriptionItem[]
}

export interface DetectedSubscriptionItem {
  key: string
  expense: string
  amount: string
  months: number
  last_date: string
  active: boolean
  months_since_last: number
  category: Category
  tag_id: string
  tag_name: string | null
  card_id: string
  billing_day: number
  starts_month: string
}

// Import/Export
export interface CsvImportErrorItem {
  row: number
  field: string
  message: string
}

export type CsvImportField = "date" | "expense" | "amount" | "category" | "tag" | "card" | "context" | "is_split" | "notes" | "split_total" | "split_settle" | "split_paid_back" | "split_paid_back_on"

export type CsvImportMapping = Partial<Record<CsvImportField, string>>

export interface CsvImportColumnProfileValue {
  value: string
  count: number
}

export interface CsvImportColumnProfile {
  header: string
  blank_count: number
  unique_values_truncated: boolean
  unique_values: CsvImportColumnProfileValue[]
}

export interface CsvImportDateProfile {
  header: string
  full_date_count: number
  yearless_date_count: number
  yearless_examples: string[]
  invalid_examples: string[]
}

export interface CsvImportAmountStrategy {
  blank_mapped_amount: "error" | "skip"
}

export type CsvImportTagStrategyEntry =
  | { mode: "existing"; tag_id: string }
  | { mode: "new"; name: string }

export interface CsvImportPreviewResponse {
  mode: "preview"
  headers: string[]
  sample_rows: Record<string, string>[]
  column_profiles: CsvImportColumnProfile[]
  date_profiles: CsvImportDateProfile[]
  suggested_mapping: CsvImportMapping
  total_rows: number
  limits: {
    max_bytes: number
    max_rows: number
    max_returned_errors: number
  }
}

export interface CsvImportNewTag {
  name: string
  icon_key: string
}

export interface CsvImportNewCard {
  name: string
}

export interface CsvImportResponse {
  status: "completed" | "partial" | "failed"
  message: string
  mode: "dry_run" | "commit"
  total_rows: number
  valid_rows: number
  imported_rows: number
  duplicate_rows: number
  invalid_rows: number
  skipped_rows: number
  skipped_blank_amount_rows: number
  errors_truncated: boolean
  max_returned_errors: number
  errors: CsvImportErrorItem[]
  new_tags: CsvImportNewTag[]
  new_cards: CsvImportNewCard[]
}

export type DataRunType = "import" | "export"
export type DataRunStatus = "started" | "completed" | "partial" | "failed"

export interface DataRunItem {
  id: string
  type: DataRunType
  status: DataRunStatus
  created_at: string
  source_filename: string | null
  date_from: string | null
  date_to: string | null
  total_rows: number | null
  valid_rows: number | null
  imported_rows: number | null
  duplicate_rows: number | null
  invalid_rows: number | null
  skipped_rows: number | null
  skipped_blank_amount_rows: number | null
  error_summary: string | null
  rollback_available: boolean
  rolled_back_at: string | null
  is_rolled_back?: boolean
  rolled_back_rows: number
  rollback_unavailable_reason: "pre_rollback_feature" | null
  lineage_repair_status?: "not_needed" | "repairable_automatically" | "source_file_required" | "ambiguous" | "repaired"
  lineage_repair_evidence?: string | null
}
