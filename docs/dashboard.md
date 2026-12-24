# Overview (dashboard)

Status: Active  
Last reviewed: 2026-12-24

## UX Overview

Overview (`/`) is the monthly home screen, designed phone-first. From top to bottom:

1. Month selector
2. Month summary card
3. Get started, for a new account only (see [onboarding.md](onboarding.md#get-started))
4. Budgets: Needs, Wants and Savings as bars
5. To do, shown only when something needs the user
6. Recent transactions, the last five
7. Funds row
8. Recurring row

On `lg` and wider the page uses two columns: summary, Get started and budgets on the left; To do, Recent, Funds and Recurring on the right.

On an iPhone the month selector, the summary and all three budget rows fit on the first screen above the floating nav.

The page composes its sections in `app/page.tsx`. Loading lives in `app/_hooks/use-overview-data.ts`, the pure view models in `app/_lib/overview-view.ts`, and the sections in `app/_components/`.

## Data Sources

`useOverviewData(month)` loads these in parallel through the financial authority. Every figure is computed in the browser from decrypted records.

- `materializeRecurring(month)` then `getMonthOverview(month)`: the primary read. If it fails, the page shows an error card with Retry.
- `getMonthCloseout(month)`: drives the summary card's ended, closed and changed-since-closing states. If it fails, the summary falls back to the overview totals and offers no closeout actions.
- `getMonthCloseout(previous month)`: fetched only while the current calendar month is shown. It feeds the To do card's "Close [Month]" item.
- `getFunds({ status: "active" })`: feeds the Funds row. If it fails, the row becomes a plain link to Funds.
- `getRecurringExpenses(current month)`, after the month's due charges are posted: feeds the Recurring row. If it fails, the row becomes a plain link to Recurring.

The month overview supplies:

- `summary`: left this month, total spent, total budget
- `month_progress`:
  - `days_remaining` counts today on the current month (Dec 11 of 31 leaves 21 days).
  - `days_elapsed` also counts today.
  - `daily_available_remaining` is what is left divided by the days remaining, rounded down to the cent. It is null when nothing is left or the month is not the current one.
- `categories`: budget, spent and remaining per category
- `recent_transactions`: the five latest

## Month Summary Card

The card has no flip. Its state comes from `summaryView(overview, closeout)`:

| State | When | Shows |
|---|---|---|
| `no_budget` | no budget resolves for the month | "[Month] budget · Not set" and Set budget, which deep-links to Settings → Budget with the month |
| `future` | month not started | the month's budget and "[Month] hasn't started yet." |
| `current` | the calendar month | what is left (or how much over, in red), "N days to go", "About $X a day", a spend bar with a Today marker, and the pace line |
| `ended`, ready to close | past month, closeout `ready_to_close` | the closeout result ("Under plan", "Over plan" or "On plan"), spent of budget, and a full-width "Close [Month]" button |
| `ended`, reopened | closeout `reopened` | the same, with "[Month] was reopened for review." |
| `ended`, closed | closeout `closed` | a "✓ Closed [date]" label, the saved result, the allocations under "Where the $X went" (or "How the $X was covered"), and "View closeout" |
| `ended`, changed since closing | closed and `is_stale` (the month's totals no longer match what it closed with; see `docs/funds.md`) | an amber "Changed since closing" label and "Review closeout", which lists what changed and offers Update closeout, Reopen month and Keep current closeout |

Notes on those states:

- A closed month shows the saved result, not the current computation.
- Zero-amount allocations are hidden.
- An allocation shows its fund name, then its label, then its type label.

Every closeout action opens the existing `MonthCloseoutTray` in mode `close`, `view` or `review`. After a closeout write the page stores the returned closeout and reloads the month.

## Pace

`lib/domain/financial/pace.ts` compares what has been spent with an even spread of the budget by the end of today:

- `monthPace` returns the expected amount, the difference and a status of `on`, `over` or `under`.
- Within 2% of the budget, or $1 at the least, counts as on pace.
- There is no pace without a budget, or outside the current month.

| Where | Wording |
|---|---|
| Summary | "On pace", "$X over today's pace", "$X under today's pace", with the pace amount on the right |
| Needs and Wants rows | "On pace", "$X over pace", "$X under pace" |
| Savings row | reads the other way: "On track", "Ahead of plan", "$X behind plan" |
| Past months | "Under budget" or "Over budget"; for Savings, "Saved in full" or "Below plan" |

## Budgets

`budgetRows` builds one row per category. Each row shows:

- the figure on the right: "$X left", "$X over" in red, "$X to go" or "$X short" for Savings, "Saved", or "No budget"
- a bar in the category color, red when over, with the Today marker on the current month
- "$spent of $budget" and the pace or result note
- "Includes $X from <Month>" when an earlier closeout rolled money into the category (the budget figures already include it; see Rollover in `docs/funds.md`)

Savings is never shown as over budget. Each row is a link to Activity filtered by category and month. Edit opens Settings → Budget for the month.

## To do

`todoItems` returns up to four items, most urgent first; old splits come last, so they show only while fewer than four others do. The card is not rendered when the list is empty.

1. **Review N transactions**, when pending capture is on and items are pending. Links to `/review`.
2. **Close [previous month]**, when the previous month is `ready_to_close` or `reopened`. Switches the page to that month.
3. **Recurring items couldn't post**, when posting this month's recurring items failed. Retry reloads the month. The failure covers the whole run and does not name the item that failed.
4. **Owed to you**, when split purchases have money owed back. Links to `/transactions/owed`.
5. **N old splits need a share**, when purchases marked Split before shares still need one and the item has not been dismissed (it comes back once there are more than when it was dismissed). Links to `/transactions/splits`; its X dismisses it. Shared with Owed to you through `components/budget/use-old-splits.ts`.

The Review and old splits rows come from `components/budget/todo-rows.tsx`, which Activity's To do tray uses too, so both read the same; dismissing old splits in either place hides them in both.

First steps for a new account are on the Get started card, not here.

## Recent, Funds and Recurring

Recent uses `TransactionList`, built from the same `TransactionRow` as Activity: the five latest transactions grouped by day (no day totals, since five rows may cover only part of a day), amounts without a minus sign, and See All leading to Activity for the month. Tapping a row opens the same detail tray as Activity (`_components/overview-transaction-tray.tsx`): Edit goes on to the shared editor, Delete confirms in the tray, Mark paid back works on splits, and Tag, Card and More like this open Activity filtered to that tag or card for the month Overview shows. With no transactions it shows the empty state with Add Transaction. That empty state reads "No finalized transactions this month" when only pending items exist.

The Funds row shows the total balance of active funds and how many there are, and links to `/funds`.

The Recurring row shows "$3,096 a month · 2 coming up this week" (items due in the next seven days), or "Set up bills that repeat" with none, and links to `/recurring`. See [recurring.md](recurring.md).

Tags are not on Overview; the tag breakdown lives on Insights.

## Loading

The first load shows `OverviewSkeleton`. That is the summary and budget layout with category names in place and pulsing placeholders where amounts go. Switching months keeps the current content and shows "Loading [Month]..." under the month selector.

## Tests

- `npm run test:overview`: pace, daily amount, and every view model state.
- `npm run test:closeouts`: closeout writes, edits and conflicts (see `docs/funds.md`).
- `npm run test:pending-financial`: `days_remaining` and `daily_available_remaining` from the encrypted overview.
- `tests/e2e/overview.spec.ts` (`test:e2e:ui`) runs with a fixed clock and covers:
  - the current month's figures and pace notes
  - the Review item in To do
  - category drill-down
  - closing a finished month from the To do card with Add to savings into a fund, and the closed state with View closeout
  - rolling $300 of December into January's Wants: January's row and Settings → Budget show it, and reopening December takes it back out
  - a December charge logged after closing: "Changed since closing", Review closeout listing the change, and Keep current closeout clearing it

## QA Checklist

- On an iPhone, check that the summary and all three budget rows fit above the nav.
- Check every summary state: no budget, future, current, over budget, ready to close, reopened, closed, and changed since closing.
- Close a month with and without allocations, then View closeout and reopen it.
- Add to savings with no funds, one fund, and several (it should start on the last fund used).
- After closing, add a transaction dated in that month or change its budget: the card should say "Changed since closing"; Keep current closeout should clear it, and another change should bring it back.
- Edit a closed month's allocations and check the fund's balance changes once and the closed date stays.
- Close the same month on two devices without syncing in between: the second shows the changed-on-another-device message and the first device's closeout.
- Confirm a closeout read failure still shows the month without closeout actions.
- Confirm a funds read failure leaves a plain Funds link.
