# Recurring

Status: Current
Last reviewed: 2026-12-11

`/recurring` lists the bills and transfers that repeat every month. Each one logs itself as a transaction on its day. It is reached from Overview (the Recurring row under Funds), Settings › Planning › Recurring and Insights › Commitments. The bottom nav highlights Overview. `/settings/recurring` redirects here (307) and keeps its query string.

## Words

- **Item**: one series of recurring rules (`series_id`), shown once. Its versions are rules with consecutive start and end months; a scheduled change is a later version.
- **Every month**: the active items' amounts for the current month, split by Needs, Wants and Savings.
- **Logged**: this month's charge has been written as a transaction. The app posts due charges when Recurring or Overview loads (`materializeRecurring`).
- **Paused**: the version for this month has `is_active` off. **Ended**: the last version's end month has passed. **Starting later**: every version starts after this month.

## The list

- Header: a back link to the tab Recurring was opened from (Overview, Insights or Settings; Overview by default, see Sub-page Header in `docs/ui-patterns.md`), the "Recurring" title and **+ New** at the top right (named "New recurring").
- Hero: the monthly total, "N bills and transfers", and "· X% of your income" when the month has a budget. A Needs/Wants/Savings bar with amounts. Then "December: $650 paid · $2,446 to come" with a thin bar.
- **Coming up**: active items not logged yet, by date. Each row has a date tile, name, tag · card, and amount. Within a week, the row says "In 4 days", "Tomorrow" or "Today". A day that has passed without logging says "Due". A line in the warning colour describes what is scheduled: "Goes up to $1,800 in January", "Goes down to…", "Moves to the last day in January", "Changes in January", "Pauses in January", or "Ends after December".
- When everything has logged, a single line says so.
- **Logged this month**: one row with names ("Phone, Gym, Roth IRA and 4 more") and the total. It expands to the rows.
- **Starting later**: items whose first month is ahead. The tile shows the first charge.
- **Looks recurring**: one suggestion at a time (see below).
- "Paused · names" (or "Ended", or "Paused and ended") opens `?view=paused`, which lists paused items, then ended ones.
- There is no month picker, filter or sort: the page is about this month.
- Empty state: "Bills that repeat, in one place", New recurring, and up to three suggestions under "Found in your activity".

## Detail

Tapping a row opens a sheet with:

- The category and tag, the name, and "$1,725 every month on the 27th".
- The next charge: "Next: Sunday, in 16 days". After this month's charge logs, it is next month's. Paused and ended items say why nothing logs.
- A scheduled change, with what stays ("December stays $1,725.") and **Undo**, which cancels it.
- Category, Tag, Card and Started.
- Price history: the active versions, with versions at the same price merged into one step, and the change in percent. It is hidden while the price has never changed.
- The last three logged charges, with a link to the tag in Activity.
- Actions: Edit, Pause or Resume, and More (the Stop sheet). Ended items only have More.

## Stop

More opens "Stop Rent?" with three choices:

- **End after December**: the end month becomes this month. This month's charge still logs, then the item moves to Ended (`endRecurringExpense`).
- **Pause**: nothing logs while paused.
- **Delete**: removes every version of the item, after a confirmation. Charges already logged stay in Activity.

With a change scheduled, the three are off and the sheet offers "Undo it" first. The commands refuse in that case too (`RECURRING_SCHEDULE_MUST_BE_CANCELED`).

### Pause and resume

- **Pause** starts from the next charge that hasn't logged: this month if its charge hasn't logged, otherwise next month. In the second case the row shows "Pauses in January" until then, and Undo cancels it.
- **Resume** starts again this month while its day is still ahead, otherwise next month. Paused months stay paused in the history, so nothing is back-filled.
- Both split the version at that month, or change it in place when the version starts in that month or later.

## Edit

One Edit replaces the old "Edit current version" and "Schedule change". It has:

- The amount ("Was $1,725" once it differs; "Your share was" for a split).
- **Split it**, as in New.
- Rows for Name, Repeats (the day grid), Category, Tag and Card. Each opens below when tapped.
- **Starting**:
  - This month changes the current version (`updateRecurringExpense`). It is off once this month's charge has logged ("Already logged").
  - Next month and Later (a month picker) schedule a change (`scheduleRecurringExpenseChange`).
  - A preview shows the months before and after when the amount or day changes.
  - The button says when the change starts: "Save · from January".
- With a change already scheduled, Edit says so and asks to undo it first.
- An item not started yet is edited in place, without Starting.

## New

- Amount, Name, and a 1–31 day grid with Last day ("Every month on the 15th").
- **First charge**: this month or next. It defaults to next month when this month's day has passed, so a bill already paid isn't counted twice. While this month is chosen, a hint says how to avoid that.
- **Split it** (for rent and other shared bills): the amount becomes **Amount you pay**, Your share is Half or Other amount, and The rest is **Track it each month** (the default: each month's charge waits in Owed to you until you mark it paid back), **Count it as paid back each month** (each charge is written already paid back on its due date) or **Already settled**. The rule stores your share as its amount, with `split_total_cents`, `split_settle` and `split_paid_back_each_month` (`occurrenceSplit` in `lib/domain/financial/recurring.ts` writes each month's split). The detail says "Your share of $3,000 · the rest is owed to you each month". A change to the split from the transaction sheet's "this and future" carries to the rule.
- Category chips, then Tag (required; New tag inline) and Card rows.
- The button says what happens: "Add · $96 every month" (your share for a split).
- `?start=1` opens New. It can carry a filled-in bill: `expense`, `amount`, `category`, `tag_id`, `card_id`, `billing_day`, `starts_month` (`lib/recurring-prefill.ts`; bad values are dropped). A `starts_month` after this month picks next month. Overview's to-do and Insights › Commitments "Set up" use it.

## Looks recurring

- Suggestions come from `detectSubscriptions`, the detection Insights › Commitments uses: the same name and price once a month for at least three months in a row, charged this month or last, and not already an item. The page reads them with `getCommitments()`.
- Add opens New filled in.
- **Not recurring** hides a suggestion on this device (`lib/recurring-dismissals.ts`). The bill's name is never stored in plain text. Local storage keeps a random per-device salt and a SHA-256 of the salt and the suggestion's key, so the list can check a suggestion but can't be read back into names.

## Overview row

Under Funds: "Recurring", with "$3,096 a month · 2 coming up this week" (or "nothing due this week"; "Set up bills that repeat" with none). Overview reads the current month's recurring items after it posts the month's due charges.

## Code

- `app/recurring/page.tsx` is the route. `next.config.mjs` redirects `/settings/recurring`.
- `app/recurring/_components/`:
  - `recurring-page` (the list, the paused view, the empty state, and the sheets' state)
  - `recurring-detail-sheet`, `recurring-stop-sheet`, `recurring-edit-sheet`, `recurring-new-sheet`
  - `recurring-fields` (day grid, category chips, tag and card pickers, rows, choice cards)
  - `month-picker`
- `app/recurring/_lib/`:
  - `recurring-view.ts`: the month view, row and change lines, detail, price history, next charge, edit preview, first charge, labels, the Overview line.
  - `recurring-series.ts`: versions for a month, this month's charge status.
  - `recurring-status.ts`, `recurring-errors.ts` (command error messages), `recurring.ts` (amount formatting, month picker helpers).
- `app/recurring/_hooks/use-recurring-data.ts` posts the month's due charges, then loads items (with logged charges and the month's income), tags and cards.
- `app/_components/recurring-row.tsx`: the Overview row.
- Commands: `lib/privacy/encrypted-authority/recurring-commands.ts`:
  - create, update, schedule, cancel, end, pause, resume, delete
  - Schedule's no-op check covers the amount, the day, and the name, category, tag and card.
  - An update that splits a version keeps its end month.
  - A later version with past charges splits from this month instead of being refused.
  - Delete tombstones the whole series.
- The read: `encryptedRecurring` in `derived.ts`.

## Tests

- `npm run test:recurring`: versions and charge status; the month view (totals, coming up, due, logged, starting later, paused and ended, change lines); formatting; detail (next charge, price history, logged charges); edit and new helpers; "Not recurring" storage; error messages.
- `npm run test:recurring-commands`: the encrypted commands, including end, pause, resume, the wider no-op check, splits that keep the end month, and whole-series delete.
- `tests/e2e/recurring.spec.ts` (in `test:e2e:ui`):
  - Overview's row and the empty state.
  - New with the day grid and the first-charge default; an item logged on creation; the hero, Coming up and Logged.
  - Detail; Edit from this month.
  - Pause, the paused view, and Resume; End.
  - Edit from Later (the month picker's year arrows) and next month; the scheduled change, price history, and Stop offering Undo; Delete.
  - The row's change line and Undo.
  - The redirect and the `?start=1` prefill.
  - Suggestions, Add from one, and Not recurring kept after leaving.

## iOS Home Screen QA checklist

- Open Recurring from Overview and from Settings; check light and dark mode.
- The list scrolls to the Paused link with room above the bottom nav.
- New: the day grid fits a phone width; Amount and Name stay reachable with the keyboard open; First charge switches; a new tag is selected.
- Detail, Edit, and Stop sheets: the drag handle, close button and footer are visible; rows in Edit open and close.
- Later in Edit opens the month picker over the sheet; the year arrows work.
- Pause, Resume, End, Undo and Delete update the list without a reload.
