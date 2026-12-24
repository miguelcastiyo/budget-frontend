# Activity (transactions)

Status: Current
Last reviewed: 2026-12-24

`/transactions` (named **Activity** in the nav) lists what was spent, one month at a time, with search, one filter sheet and a detail sheet for each transaction. Adding and editing go through the shared transaction sheet (`useTransactionSheet`, see `docs/ui-patterns.md`); Activity only lists, filters and deletes. A transaction just added from the sheet is tinted in the list for a moment.

## Words

- **Month view**: the default. The viewed month, no filters, no search.
- **Coming up**: recurring bills due in the viewed month that are not logged yet ("projected" items, `is_projected`).
- **Marks**: split, owed to you, has a note, recurring, imported and paid from a fund. They show as small icons on a row and can be filtered on.
- **Split purchase**: a purchase shared with someone. Its amount is your share; what you paid is kept beside it, and the rest is either owed to you or already settled. See [Split purchases](#split-purchases).

## Opening the page

- From the nav: the nav links to `/transactions?resume=1` when this tab has a saved view (`lib/transaction-view-state.ts`, `sessionStorage`, key `budget:transactions:view:v2:<user>`), so coming back brings back the month, filters and search. Otherwise it links to `?month=<current month>`.
- Any other way in opens the **current month** with no filters. Links can name:
  - `?month=YYYY-MM`: a month up to the current one;
  - `?category=needs|wants|savings`: Overview's part rows;
  - `?tag_id=…`: Recurring's tag link and See in Activity on a tag;
  - `?context_id=…`, `?card_id=…`: See in Activity on a context or card;
  - `?when=all`: every date instead of the month (See in Activity adds it).

  A link with a category, tag, context or card ignores the saved view.
- The saved view is written on every change. It holds `month`, the filters, the search text and the search scope; a stored value of another shape is dropped.

## The page

One column on every screen size (`max-w-lg`, `lg:max-w-2xl`). The page keeps boxes to a minimum: the summary, Coming up and the list sit straight on the background, with no outlines, so the first screen reaches the transactions. From the top:

1. **Title**: the month ("December", or "December 2025" in another year; `activityTitle`), then the month arrows (their "Dec 2026" label is for screen readers only), the **inbox** and Hide amounts. Forward stops at the current month. With a When other than the month, the title is its label ("Last 30 days") and the arrows go. While searching, the title is "Search" and a **Done** button clears the search.
2. **Search**: "Search all activity", matching the description and the note. **Filters** sits inside the field, on the right, with how many are on as a badge (named "Filters, 2 on"); it opens the sheet.
3. **Search in** (only while searching the month): the month or **All time**. All time is the default, so search is the one place that crosses months. Another When keeps its own range while searching.
4. **Filter chips**, only while a filter is on: one per filter, which removes it ("Remove Dining out").
5. **Summary**, one of:
   - Month view (`MonthSummary`): the total, "spent of $4,970" (the parts' budgets added up, with any rollover, from `getMonthOverview`; just "spent" unless every part has a budget, `budgetTotal`), a thin bar split by part, and one line with Needs, Wants and Savings and what was logged in each, in whole dollars so the line fits a phone (`formatWholeDollars`). A part filters to itself ("Show Wants only"). The total and the parts are what reached the budget: each purchase less what a fund paid for it (`budget_total`, `budget_by_category`). When funds paid for any of the month's purchases, a quiet link follows ("$380.00 from funds · 2 purchases · not in December’s budget"); it filters to the "Paid from a fund" mark. Each part's own budget is on Overview, not here.
   - With a filter on: a card with the narrowest filter and the range ("Dining out in December"), the total, "6 transactions · 39% of Wants this month" (the share shows for the month, when everything that matched is in one part), **Clear**, and "How this compares in Insights". Filtered to exactly one context, with no other filter and no search, the card also shows the fund side: "All of it counts toward your budget" with **Pay from a fund**, or what a fund paid and what is in the budget with "N paid from <fund> · Change". See `docs/funds.md` (Paid from a fund).
   - While searching: none; the line above the list says it instead.
6. **Above the list**: the count ("35 transactions"; left out with a filter on, since the card says it), or while searching "23 matches · $412.60" and, across months, "since March 2025 · about $20 a month"; and **Select** (named "Select transactions"), which starts Select several.
7. **Coming up** (month view only), the list's first group: "Coming up" with the bills' total, then one row drawn as not logged yet (a dashed tile): the first bills ("Electric, Car payment, Rent and 3 more") and "6 bills not logged yet". It opens into the bills; one opens the detail, which says it posts on its due date. For a past month the group reads "Not logged in [month]".
8. **Owed to you** (month view only, when anything is owed): a row with "2 splits waiting · oldest 27 days" and the total across months, opening Owed to you.
9. **List** (`_components/activity-list.tsx`, rows from the shared `components/budget/transaction-row.tsx`): by day ("Today · Fri, Dec 11") with the day's total, or, searching all time, by month with "3 · $41.30". Rows run to the column's edges, with hairlines between rows of a group starting at the text. A row shows the tag colour and icon, the description, tag · card · context (with the date first in search), mark icons, and the amount **without a minus sign**: everything here is spending.
10. **More**: "Earlier in December · 14 more" loads the next 50.

The **inbox** (`_components/activity-inbox-button.tsx`) holds what the page no longer shows: captures waiting for Review and old splits that need a share. What it opens is decided by `activityInbox` (`_lib/activity-inbox.ts`):

| Waiting | Opens | Named |
|---|---|---|
| Captures only | Review | "Review 3 pending transactions" |
| Old splits only | Finish old splits | "12 old splits need a share" |
| Both | the **To do** tray | "To do, 2 items" |
| Nothing, capturing on | Review | "Open Review" |
| Nothing, capturing off, or the Vault locked | hidden | |

It has a dot while captures or old splits wait. Both pages open with `?from=activity`, so Activity stays lit and their back link returns here. The To do tray (`_components/activity-todo-tray.tsx`, a compact `ResponsiveDialog`) holds Overview's own To do rows for the two (`components/budget/todo-rows.tsx`). Old splits are read with `useOldSplits`, as on Overview, so dismissing them in either place hides them in both; dismissing them in the tray closes it, and the inbox opens Review again.

Empty states: "No transactions yet" with Add Transaction when nothing has been logged at all; "No matches" with **Clear filters** (clears filters and search); "Nothing logged in [month] yet".

## What is spent and what is coming up

The list and its totals leave out bills not logged yet (`projected: "exclude"`), so "Spent in December" is what was logged. Overview counts those bills as committed, so its spent figure can be higher until they post. Coming up reads them alone (`projected: "only"`).

Totals by day, month and part come from the page's summary over every match (`transactionSummary`: `by_day`, `by_month`, `by_category`, `first_date`), so a day cut by paging still shows its full total.

## Filter sheet

`_components/filter-sheet.tsx`, one sheet on every screen size (a bottom sheet on phones, a dialog on wider screens), titled "Filters":

- **When**: This month (the viewed month), Last 30 days, This year, All time, **Pick dates…** (From and To, and the order: Newest first or Oldest first). Every other range lists newest first.
- **Category**, **Tag** (most used first; six, then "All N"), **Card**, **Context**, **Marked** (Split, Owed to you, Has a note, Recurring, Imported, Paid from a fund).
- Within a group a transaction matches any choice; groups narrow together.
- Changes stay in the sheet until its button, which says what you'll get: "Show 6 · $265.30", or "No matches". **Clear all** resets the sheet.

## Detail sheet

`components/budget/transaction-detail-sheet.tsx`. Tapping a row opens it; editing is one step further.

- The tag tile, the description (the dialog's name), the amount and the full date.
- Category, Tag, Card, Context, and Split (Yes or No) for a purchase that isn't split with a share. **Tag** and **Card** filter to themselves.
- **Split** card for a split purchase: You paid, Your share, Owed to you (or Paid back, or "The rest: Settled"), "Waiting · 14 days" while money is owed, **Mark paid back** while it is, and **Change split** (opens the editor). The amount at the top is your share, with "of $912.40" under it.
- **Recurring**: "Logs on the 27th" (or "on the last day"), linking to Recurring. **Added: Imported** for an imported one.
- **Paid from a fund** card for a purchase a fund paid: what the fund paid, what stays in the budget when it paid only part, and what was paid back to you when the amount was lowered after.
- The note, then **More like this**: "Dining out · 6 this month · $265.30", filtering to the tag for the month.
- **Delete** (asks inside the sheet: "Delete this transaction?"; for a purchase a fund paid it also asks whether the money came back to the fund) and **Edit**. Editing the amount of a purchase a fund paid asks where the difference went. Projected bills have neither.

## Select several

`_components/select-several.tsx`, with the rules in `lib/domain/financial/bulk-edit.ts`. For fixing imports and mistakes in one go.

- **Select** above the list ("Select transactions") starts it. The title row becomes **Cancel**, "4 selected" and **Select all**; the nav and the Add button give way to an action bar: "4 transactions · $86.20", then **Tag**, **Category**, **Card**, **Context** and **Delete**. Rows become checkboxes; the summary, chips, the line above the list, Owed to you and Coming up are hidden.
- Search and the filters still apply, and **Select all** takes every match, not only the loaded rows: "uber", Select all, Tag fixes every ride. With everything selected it reads **Select none**.
- Each action opens a sheet: "Change tag" (or category, card, context) with one choice, then **Apply to 4**. Card and Context offer "No card" and "No context". Delete asks "Delete 4 transactions?" with **Delete 4**; when some were paid from a fund, it also asks whether that money came back (see `docs/funds.md`).
- Changes are saved one transaction at a time, newest first, with "Changing 2 of 4…". A transaction that already has what was picked is not written again. The first failure stops the run: the ones before it stay changed and the rest are untouched. The message says so ("Changed 2 of 4, then stopped: …"), and the ones not changed stay selected so the change can be retried. When all succeed, select mode ends with "Changed the tag on 4 transactions." or "Deleted 4 transactions."
- Each change is the same update the edit sheet makes for one field (`updateTransaction`, `deleteTransaction`), so a Savings transaction's fund link follows the same rules as a single edit.

## Split purchases

The model, in `lib/domain/financial/split.ts`:

- The record's amount (`amount_cents`) is **your share**, so every budget, Overview, Insights, context and tag count uses the share with no special case. What you paid is `split_total_cents`. `split_settle` is `owed` or `settled`; `split_paid_back_cents` adds up every payback and `split_paid_back_on` is the date of the last one. All of these live inside the encrypted record; the backend sees none of them.
- States (`splitState`): **none**; **legacy** (marked Split before shares: `is_split` with no total; left as it was); **owed** (something is still owed: `total − share − paid back > 0`); **settled** (nothing owed, from the start or once it all came back).
- Half gives you the odd cent (`halfShareCents`). Your share can't be more than what you paid, and what you paid can't drop below your share plus what already came back.
- An edit that doesn't send `split` keeps it. Turning Split off clears it.

**Adding one.** The Split row in the sheet's details (a switch named **Split it**; `components/budget/split-field.tsx` holds the rest) has **Your share** (Half · $456.20, or Other amount) and **The rest** (They’ll pay me back, the default, or Already settled), with a line such as "Your $456.20 share counts toward December. $456.20 is owed to you." While split, the amount field reads **Amount you paid**; the sheet sends the share as `amount` and `split: { total, settle }`. A suggestion that was split turns Split on at Half. Editing an old-style split shows the switch on with no share picked until you pick one.

**On screen.** A split row shows the share, "of $912.40" under it, and an amber **Owed $456.20** chip, or a green **Paid back Dec 9** chip once it all came back. In the month view, an **Owed to you** row above the list ("2 splits waiting · oldest 27 days", the total across months) links to the Owed to you page; Overview's To do adds "Owed to you · $X" when anything is owed.

**Mark paid back** (`components/budget/mark-paid-back-sheet.tsx`): how much (the amount owed, or part of it: the rest stays owed), when (Today, Yesterday, Pick a date), and, for a purchase a fund paid, where it went (see `docs/funds.md`). One write (`markEncryptedSplitPaidBack`).

**Owed to you** (`/transactions/owed`): a back link to the tab that opened it (Activity, or Overview from its To do card), the total, the purchases still owed (oldest first, each with **Paid back**), and what came back in the last 30 days. **Select several** marks the picked ones paid back in full today, in one write (`markEncryptedSplitsPaidBack`); a fund-paid one sends its payback back into the fund.

Older app versions: `CLIENT_VERSION` is 3 since split recurring rules (2 was split purchases). Older clients keep unknown fields when they edit a transaction or a recurring rule, but a version-1 client shows the share as a plain amount, and a version-2 client would write a month's rent without its split. To ask them to update, raise `BUDGET_MIN_CLIENT_VERSION` to 3 once this client is live.

**Rent and other repeating splits.** A recurring rule can be split (see `docs/recurring.md`): each month's charge is then written as a split, owed, or already paid back on its due date when the rule counts it as paid back each month.

**Finish old splits** (`/transactions/splits`): purchases marked Split before splits had a share (`legacy`), oldest first, each with its note. For each one:
- **Half is mine · $X owed**: the logged amount becomes what you paid, half is your share (the odd cent is yours) and the rest is owed. The note is removed by default ("Remove the note when half is owed"), since it was the reminder.
- **Already my share**: the amount stays and the purchase is marked checked (`split_legacy_checked`), so it leaves the list. It stays an old split: no total is made up.
- **Mark the N with no note as already my share** does all the ones with no note at once.

Every choice, and the bulk button, is one write (`finishEncryptedOldSplits`). A fund that paid keeps its withdrawal, because what you paid doesn't change. Overview's To do lists "12 old splits need a share" and links there; dismissing it hides it until there are more than when it was dismissed (`oldSplitsWaiting`, `components/budget/use-old-splits.ts`, key `budget.old-splits-dismissed:<user>`). Owed to you links there too.

**CSV.** Export adds `split_total`, `split_settle`, `split_paid_back` and `split_paid_back_on` after `notes` (blank when not split); `amount` stays your share, so a file re-imports as the same split. Import maps those columns by name; **What you paid** and **Paid back** also appear in Map columns. A row with what you paid is a split; `is_split=true` alone is an old split. A share above what you paid, or a payback above what's owed, is a row error.

**Review.** The Details tray has the same Split field. Filing a split capture saves your share as the amount with what you paid beside it; a share above what you paid shows "Fix your share" on the card. Captures themselves never store a split: the draft lives only for the visit.

## Code

- `app/transactions/page.tsx`: state, loading, the saved view.
- `lib/domain/financial/activity.ts`: ranges, the list's filters, chips, and every line above; `bulk-edit.ts`: Select several; `app/transactions/_lib/activity-inbox.ts`: what the inbox opens. All checked by `npm run test:activity`.
- `lib/domain/financial/transactions.ts`: `filterTransactions` (with `marks`), `transactionSummary`.
- `lib/domain/financial/view-models.ts`: `transactionsPageFromState`, with projected items included, left out or alone.
- Each page entry runs `materializeRecurring` once per month before reading, so bills due by today are written; after an add it runs again.
- `lib/domain/financial/split.ts`: split states, owed amounts, paybacks, drafts and their words (`npm run test:split`, which also covers CSV and rent). `transaction-operations.ts`: `markEncryptedSplitPaidBack`, `markEncryptedSplitsPaidBack`, `finishEncryptedOldSplits`. `view-models.ts`: `owedSplitsFromState`, `oldSplitsFromState`. `app/transactions/owed/page.tsx`: Owed to you; `app/transactions/splits/page.tsx`: Finish old splits.
- Browser tests: `tests/e2e/activity.spec.ts`, `transactions.spec.ts`, `responsive-trays.spec.ts`, `split.spec.ts`, `split-cleanup.spec.ts` (old splits, and the inbox with old splits, captures and both).
