# Insights

Status: Active
Last reviewed: 2026-12-13

Insights is a spending review: how much went out, whether that is normal for you, what changed, and where it went. It reads like a short notebook entry, with rows and quiet bars, not a dashboard of charts.

Everything is computed in the browser from decrypted Vault records (`encryptedInsights` in `lib/privacy/encrypted-authority/derived.ts`, on top of `insightsReview` in `lib/domain/financial/insights-review.ts`). The backend is not involved.

## What the numbers mean

- **Spending**: transactions dated on or before today that are not in the Savings category. A recurring bill counts once its due date has passed. A bill already charged as a real transaction is not counted again as a projected bill.
- **Savings**: Savings-category transactions on or before today. Shown as its own line ("You also put $400 toward savings"), never added to spending.
- **Upcoming**: anything dated after today, including bills not due yet. Not counted. The headline mentions the amount.
- **Usual** (single month only): average spending for the 3 months before, on the same days of the month. On Dec 11 that is Sep 1–11, Oct 1–11 and Nov 1–11. Day 31 is cut to the end of shorter months. A finished month compares with whole months. Months up to and including the month of your first transaction are skipped, because they are only partly used. With no month to compare, the page shows no comparison.
- **Flexible spending**: spending that is not a recurring bill.
- **Paid from a fund**: purchases a fund paid stay in spending, and in the totals by tag, context and card. Only comparisons with the budget leave out the part a fund paid: the month bars against the plan and money kept (`spendingByMonth` in `insights-history.ts`, through `budgetRecords`). See `docs/funds.md`.

Rules and thresholds live in `insights-review.ts` and are covered by `npm run test:insights`.

## Period control

Arrows step back and forward one period. The tabs set the period length: Month (the default), 3M, 6M, Year. You cannot step past the period that holds today. Switching length keeps the period ending in the same month. Going from Year back to Month lands on the current month in the current year, and on December in a past year. Helpers: `app/insights/_lib/insights-period.ts`.

The period label is the page's `h1` ("Insights, December 2026"; the word Insights is for screen readers only).

## Page order

On a phone, in this order. On desktop the first group is the left column and the rest the right.

Month:

1. **Spending summary**. The label ("Spent so far, Dec 1–11", "Spent in November"), the total, then:
   - "$X less/more than your usual by this point in the month" (or "for a month"), or "About your usual" when within 5% or $5. Bars compare this month with usual.
   - The savings line, and one muted line explaining usual and what is not counted yet.
2. **What changed**. Up to 3 tags whose spending moved by at least $10 and at least 15% of their usual, largest change first. Each row shows the transaction count against the usual count. Hidden when nothing moved that much.
3. **Where the money went**. Spending by tag, largest first; the first 6, then Show all. Each bar has a dark mark at the tag's usual amount, so a tag with nothing yet this month still appears. Spending without a tag appears as "Untagged".
4. **Last 6 months**. Needs and Wants bars for the 6 months ending with this one, and a button into the 6M view.

3M, 6M and Year:

1. **Spending summary** with "About $X a month".
2. **Spending by month**. Needs and Wants stacked per month, with a dashed mark for each month's planned Needs + Wants. The month in progress is lighter. Months that went over the plan are named.
3. **Money kept**. Finished months with a budget, newest first. Each shows income minus spending, and where it went: Savings transfers during the month, then what the closeout assigned (fund, label or type). Whatever is left reads "Not assigned", or "Month not closed yet".
4. **Where the money went**, without the usual marks.

Both, after those:

- **Habits**. Flexible spending per day over the days so far, and the share of it that fell on weekends. Hidden with no flexible spending.
- **Stood out**. The 5 largest flexible purchases; recurring bills are left out. Matching purchases (same name, amount, category, tag, card and split) are grouped into one row that opens a sheet listing them.
- **Trips and events**. Spending tagged with a context in the period: total, dates, count, and the top 3 tags. Hidden with none.
- **By card**. Spending per card with its share; untagged spending shows as "No card". Hidden unless a card was used.
- **Commitments** and **Funds** link rows.

Empty state: "No spending found for this range." with Add transaction, then the two link rows. It shows only when the period has no spending or savings and the monthly bars are empty too. A new month with no spending yet still shows $0 and the months before it.

## Tag drill-in

Tapping a row in What changed or Where the money went opens a sheet for that tag in the period:

- How it compares with usual (Month only), and one sentence on why (`tagDetail` in `insights-history.ts`):
  - **Large purchases**: a purchase is large at twice the tag's median over the 3 months before, and at least $20. This reason applies when the large purchases account for at least half of the increase: "Most of the difference is 2 purchases over $70."
  - **More often / less often**: the transaction count moved against usual.
  - **Bigger / smaller**: the average purchase moved.
- Month by month for the 6 months ending with the period, with a dashed line at the usual whole month.
- The tag's transactions in the period, newest first, marked Large or Bill.

## Commitments (`/insights/commitments`)

- **Committed every month**: this month's recurring bills (not Savings) plus subscriptions charged this month or last; a year at that rate; share of this month's income.
- **Recurring bills** with their day of the month. The count links to Recurring (`/recurring`) to manage them.
- **Looks like a subscription** (`detectSubscriptions`). The same name (ignoring case and punctuation), charged exactly once a month at the same price (within 5%, and at least 50 cents) for 3 or more months in a row, ending with the latest charge. Rules out:
  - names that are already a recurring bill
  - Savings
  - anything not charged for over 6 months
  
  Charges older than last month are listed as "Last charged N months ago" and left out of the total.
- **Set up** opens New recurring on `/recurring`, filled in (`lib/recurring-prefill.ts`): name, amount, category, tag, card, billing day. It starts next month if this month's charge already happened, so the charge is not counted twice.

## Files

- `app/insights/page.tsx`: loading, period state, layout.
- `app/insights/_components/`: the cards (`spending-headline`, `spending-sections`, `month-bars`, `history-sections`, `notable-spending`, `tag-detail-sheet`, `insights-period-picker`, `insights-states`).
- `app/insights/_lib/insights-copy.ts`: wording.
- `app/insights/commitments/page.tsx`: Commitments.
- `lib/domain/financial/insights-review.ts`, `insights-history.ts`: the rules.
- `lib/privacy/encrypted-authority/derived.ts`: `encryptedInsights`, `encryptedInsightsTag`, `encryptedCommitments` (authority methods `getInsightsMetrics`, `getInsightsTag`, `getCommitments`).

## Tests

- `npm run test:insights` covers:
  - spending rules, usual, What changed, habits, Stood out
  - monthly bars, the tag drill-in and its reasons
  - subscription detection, trips and cards
  - period stepping, wording, and the recurring prefill
- `tests/e2e/insights.spec.ts` (`test:e2e:ui`) builds history with a fixed clock, then checks:
  - the comparison and the savings line
  - stepping months
  - the 6M view with Money kept
  - the tag sheet
  - Commitments, through to the prefilled recurring form

## Mobile / iOS checks

- No horizontal overflow in Home Screen standalone mode; the last card clears the bottom nav.
- Period tabs and arrows are at least 44 px tall to tap; Next is disabled on the current period.
- Long tag names truncate; large amounts stay on one line.
- Light and dark mode: the usual mark on tag bars stays visible.
