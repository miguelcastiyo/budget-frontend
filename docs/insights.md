# Insights

Status: Active
Last reviewed: 2026-12-11

Insights is a spending review: how much went out, whether that is normal for you, what changed, and where it went. It reads like a short notebook entry, with rows and quiet bars, not a dashboard of charts.

Everything is computed in the browser from decrypted Vault records (`encryptedInsights` in `lib/privacy/encrypted-authority/derived.ts`, on top of `insightsReview` in `lib/domain/financial/insights-review.ts`). The backend is not involved.

## What the numbers mean

- **Spending**: transactions dated on or before today that are not in the Savings category. A recurring bill counts once its due date has passed. A bill already charged as a real transaction is not counted again as a projected bill.
- **Savings**: Savings-category transactions on or before today. Shown as its own line ("You also put $400 toward savings"), never added to spending.
- **Upcoming**: anything dated after today, including bills not due yet. Not counted. The headline mentions the amount.
- **Usual** (single month only): average spending for the 3 months before, on the same days of the month. On Dec 11 that is Sep 1–11, Oct 1–11 and Nov 1–11. Day 31 is cut to the end of shorter months. A finished month compares with whole months. Months up to and including the month of your first transaction are skipped, because they are only partly used. With no month to compare, the page shows no comparison.
- **Flexible spending**: spending that is not a recurring bill.

Rules and thresholds live in `insights-review.ts` and are covered by `npm run test:insights`.

## Period control

Arrows step back and forward one period. The tabs set the period length: Month (the default), 3M, 6M, Year. You cannot step past the period that holds today. Switching length keeps the period ending in the same month. Going from Year back to Month lands on the current month in the current year, and on December in a past year. Helpers: `app/insights/_lib/insights-period.ts`.

The period label is the page's `h1` ("Insights, December 2026"; the word Insights is for screen readers only).

## Page order

On a phone, in this order; on desktop, the first three cards on the left, the rest on the right.

1. **Spending summary**. The label ("Spent so far, Dec 1–11", "Spent in November", "Spent, Jun 1 – Nov 30"), the total, then:
   - Single month with a usual: "$X less/more than your usual by this point in the month" (or "for a month"), or "About your usual" when within 5% or $5. Bars compare this month with usual.
   - Longer periods: "About $X a month".
   - The savings line, and one muted line explaining usual and what is not counted yet.
2. **What changed** (single month with a usual). Up to 3 tags whose spending moved by at least $10 and at least 15% of their usual, largest change first. Each row shows the transaction count against the usual count. Hidden when nothing moved that much.
3. **Where the money went**. Spending by tag, largest first; the first 6, then Show all. In a single month each bar has a dark mark at the tag's usual amount, so a tag with nothing yet this month still appears with its usual. Spending without a tag appears as "Untagged".
4. **Spending by month** (periods longer than a month).
5. **Habits**. Flexible spending per day over the days so far, and the share of it that fell on weekends. Hidden with no flexible spending.
6. **Stood out**. The 5 largest flexible purchases; recurring bills are left out. Matching purchases (same name, amount, category, tag, card and split) are grouped into one row that opens a sheet listing them.
7. **Fixed vs flexible**. Recurring bills against everything else.
8. **Funds** link row.

Empty state (no spending and no savings in the period): "No spending found for this range." with Add transaction, then the Funds row.

## Files

- `app/insights/page.tsx`: loading, period state, layout.
- `app/insights/_components/`: one file per card (`spending-headline`, `spending-sections`, `notable-spending`, `range-sections`, `insights-period-picker`, `insights-states`).
- `app/insights/_lib/insights-copy.ts`: headline and row wording.

## Tests

- `npm run test:insights`: spending rules, usual, What changed, habits, Stood out, period stepping, copy.
- `tests/e2e/insights.spec.ts` (`test:e2e:ui`): builds Sep–Dec history with a fixed clock, then checks the comparison, the savings line, stepping to November and the 6M view.

## Mobile / iOS checks

- No horizontal overflow in Home Screen standalone mode; the last card clears the bottom nav.
- Period tabs and arrows are at least 44 px tall to tap; Next is disabled on the current period.
- Long tag names truncate; large amounts stay on one line.
- Light and dark mode: the usual mark on tag bars stays visible.

## Not yet built

The redesign plan (`../docs-internal/product/insights-redesign-plan.md`) lists later phases: trend and money kept, a tag drill-in sheet, commitments and subscriptions, trips and cards.
