# Funds

Status: Active  
Last reviewed: 2026-12-11

A fund holds money saved for one thing. A goal is optional: a fund with a `goal_amount` is a goal, one without is open-ended. The balance is the sum of the fund's ledger entries.

## Routes

- `/funds`: the list. `?create=1` opens the create dialog (the closeout tray links here); `?view=archived` lists archived funds.
- `/funds/[fundId]`: one fund.
- Old addresses redirect with a 307 in `next.config.mjs`: `/insights/funds` → `/funds`, `/insights/funds/:fundId` → `/funds/:fundId`, and `/funds/savings-plan` → `/funds` (the plan is a sheet now). Query strings carry over.

Funds is reached from the Funds row on Overview and the Funds link row on Insights. Overview stays the active tab in the bottom nav and header on `/funds` pages.

## Funds list

- Header: "Funds" and a New fund button.
- **Total in funds**: the total of active funds, then the current month's Savings budget: "$X of $Y to save", a bar, what is still to put away, and **Plan**, which opens the plan sheet. With no Savings budget for the month it says so and links to Set budget.
- **Goals**: goal funds sorted by target month (none last). Each row shows balance of goal, a bar, and a status line. When this month has a plan for the fund, the bar carries a marker at where the balance would be once the plan is saved (hidden at 0% or once the goal is reached).
- **Open-ended**: funds without a goal, with their balance and this month's plan.
- **Archived · N** links to the archived view.
- Empty state: "Give your savings a job", one-tap starters (Emergency fund and others in `QUICK_START_FUNDS`) that open the create dialog with the name filled in, and New fund.

## Pace

`fundPace` in `lib/domain/financial/funds.ts` gives each goal fund a status:

- `open_ended`: no goal. `no_target`: a goal without a target month. `reached`: balance at or above the goal.
- `on_track` or `behind`. The pace line runs from the 1st of the month of the fund's first entry to the end of the target month. It is checked at the start of the current month, so a fund is never behind in the month it starts. Behind means at least $1 short; the gap is rounded up to whole dollars.
- `neededPerMonthCents`: what is left of the goal divided by the months left, this month included, rounded up to whole dollars. `finishMonth`: when this month's plan would reach the goal if kept up.

`fund-copy.ts` turns this into the sentences on the screens, for example "At $300 a month you reach $6,000 in April 2027." or "Save $215 a month to reach $6,000 by June 2027."

## Fund page

- Back link to Funds, and a "Fund options for <name>" menu: Edit fund, Archive fund or Restore fund.
- **Balance**: name (Archived badge when archived), balance, "of $goal goal · N%", a bar, a status with the pace sentence, and Add money and Use money (disabled while archived).
- **This month** (active funds): "$X of $Y planned" with Change, or "$X added · nothing planned" with Plan. Both open the plan sheet. The starting balance doesn't count as added.
- **Activity**: every entry, newest first. Entries made from a transaction show the transaction's description and "Savings transaction" or "counted as spending", with a link icon; closeout entries read "November leftover" with "from closing November"; the rest say "fund only". Manual, starting-balance and correction entries have an "Entry actions" menu (edit, delete). Entries made from a transaction or a closeout change with their source and have no menu.

## Add money and Use money

One sheet (`fund-entry-dialog.tsx`), titled with the fund and its balance.

- **Count it in <Month>’s budget** (Add) or **Count it as spending** (Use) is on by default.
  - Add, counted: saves a Savings transaction "<Fund> transfer" and a fund entry linked to it, in one write. The tag starts on the tag of the latest Savings transaction (`lastTagFor`); with no tags, a "Tag" field (default "Savings") creates one on save.
  - Use, counted: saves a Needs or Wants transaction (Category rail, tag rail, "What was it for?", note "Paid from <fund>") and a linked withdrawal entry, in one write (`prepareFundSpending`).
  - Off: a fund-only entry; only the fund changes.
- **Already logged it? Pick the transaction** (Add only) lists Savings transactions not yet in a fund and links the chosen one.
- The save button names the action: "Add $75", "Use $40", "Link transaction". Editing an entry uses "Save changes".

## Fund row in the transaction sheet

When the category is Savings and active funds exist, the Add and Edit transaction sheet shows a **Fund** rail ("No fund" plus each active fund), with a line such as "Adds $200 to Emergency fund ($0 → $200).".

- New transactions start on the last fund picked on this device (`localStorage` key `budget.add-sheet-fund`; only the fund's id is stored).
- Saving with a fund writes the transaction and its fund entry together (`createEncryptedTransaction` with `fund_id`). Editing can move the money to another fund or take it out (`fundLinkChange`). A "future" recurring-scope edit doesn't change funds.
- Review's Details tray has the same row for Savings captures; filing writes the transaction and the fund entry together (see `docs/review.md`).
- Spending paid from a fund keeps its fund. Its edit sheet shows "Paid from <fund>" instead of the rail, and it must stay in Needs or Wants.

## Plan sheet

`plan-sheet.tsx`, opened from the list's Plan and the fund page's Plan or Change. It plans the current month only.

- **Savings budget**: "$X of $Y assigned" with a bar and what is left. Unassigned savings stays in the budget.
- One row per active fund (earliest target month first) with its need ("Needs $215 a month for Jun 2027", "No target month", "No goal", "Goal reached", "Target month passed"), − and + buttons that step by $25, and a typed amount. A warning dot marks funds planned below their need.
- **Split it for me** (`splitSavings` in `lib/domain/financial/savings.ts`): covers each fund's need in order until the budget runs out, then spreads the remaining whole dollars evenly, extra dollars to the first funds.
- Over the budget, the sheet shows "$N over your <Month> Savings budget" and Save plan is disabled. Without a Savings budget it links to Set budget; a closed month is read-only.
- A plan is a target. It never moves money.

## Closeout

The month closeout tray can assign leftover money to an active fund (`allocation_type: "fund"` with `fund_id`) and links "Create new fund" to `/funds?create=1`. Those entries appear in Activity as "<Month> leftover".

**Add to savings** is one fund allocation for the whole amount. The fund starts on the last fund used on this device (`budget.add-sheet-fund`, shared with the transaction sheet; `defaultCloseoutFundId` in `lib/month-closeout.ts`), else the first active fund; the tray remembers the fund picked when the closeout saves. With no active fund the picker says "No active funds yet" and the save asks for a fund. **Split it up** rows also start on that fund.

Only fund allocations move money between funds, and only rollovers change a budget. Debt, Investment and Other are labels kept on the closeout, and each row says so under "Send to" (`getAllocationTypeEffect`). Closeouts saved before this change may have a fundless "Savings" allocation: it still shows, can still be kept when editing, and is no longer offered for new rows.

Reopening a month marks the closeout reopened and voids its fund entries, which stay in the history. Closing a month again replaces the earlier closeout: its record, allocations and linked fund entries are deleted in the same batch that writes the new ones (`commitEncryptedCloseout` in `lib/privacy/encrypted-authority/closeout-mutation.ts`), so only the latest closeout's entries remain.

**Edit closeout** (from View closeout) goes through the same replace, but keeps the closed snapshot: the result, the surplus or deficit amount and the closed date are copied from the current closeout, and only the allocations, their fund entries and the note change. Only a closed month can be edited.

**Rollover** adds the amount to one category of the next month's budget. The row has an "Add to <Month>'s budget" picker (Needs, Wants or Savings, starting on Wants); the target is always the month after the one being closed, and the write is refused otherwise or without a category. The allocation record stores `target_month` and `category`.

The budget record is not changed. `monthBudgetCents(state, month)` in `derived.ts` returns the budget in effect plus `rolloverInCents(state, month)`: the rollover allocations of closed closeouts that target the month. Every reader of a month's targets goes through it: Overview (category rows, the total and what is left), the closeout totals, the savings plan and Insights' monthly budget line. Because it is worked out each time, reopening the source month, closing it again or editing its allocations updates the next month at once, and a closed next month then reads "Changed since closing". Income figures (money kept, commitments) don't include rollovers, so the same money isn't counted as kept twice. Rollovers saved before they named a category stay notes and change nothing.

The next month shows it as "Includes $X from <Month>" on its Overview budget row and as a "Rolled over from <Month>" card in Settings → Budget. The closed summary reads "$X rolled into <Month>'s <Category>", and the Overview allocation list shows "<Month> <Category>".

**Changed since closing.** Closing stores the month's planned and spent totals by category (`snapshot_totals_cents` on the closeout record, from `closeoutTotalsCents` in `derived.ts`). When the live totals differ, because of a late or edited transaction or a budget change, the closeout reads `is_stale` with `stale_reasons` such as "Wants spending: was $1,000.00, now $1,100.00". Closeouts saved before totals were stored compare their saved result instead ("Result: $X under plan when closed, $Y under plan now"). Review closeout offers:

- **Update closeout**: closes the month again from the live totals (a new snapshot).
- **Reopen month**.
- **Keep current closeout** (`keepEncryptedCloseout`): stores the live totals as `reviewed_totals_cents`, which clears the warning until the month changes again. The result, allocations and fund entries stay as they are.

Editing allocations keeps both the snapshot and the reviewed totals, so an edit alone doesn't clear the warning.

Every closeout write carries the month's budget record, unchanged, as a compare-and-swap boundary. If another device closed, edited or reopened the month, or changed its budget, after this device last synced, the batch fails with a conflict instead of writing a second closeout. The tray then syncs, shows the month as it now is (switching to the closed view if it was closed elsewhere) and says it changed on another device.

## Code

- Routes: `app/funds/page.tsx`, `app/funds/[fundId]/page.tsx`.
- `app/funds/_components/`: `funds-list-page`, `fund-detail-page`, `fund-parts` (card, section, goal bar, status), `fund-dialog` (create and edit), `fund-target-month-picker`, `fund-entry-dialog`, `plan-sheet`, `fund-shell`.
- `app/funds/_lib/fund-copy.ts`: money and month formatting, row and entry views, and the pace sentences. `fund-view.ts`: amount parsing, sorting, entry form state and payloads, `lastTagFor`. `fund-actions.ts`: archive, restore, delete entry.
- `components/budget/transaction-fund-field.tsx`: the Fund row and `useTransactionFund`.
- Domain and records: `lib/domain/financial/funds.ts` (`fundPace`), `lib/domain/financial/savings.ts` (`splitSavings`), `lib/privacy/encrypted-authority/fund-operations.ts` (`prepareFundSpending`, `transactionFundLink`), `transaction-operations.ts` (fund links on transactions), `savings-plan-operations.ts`.

## Tests

- `npm run test:funds` (`scripts/test-funds.cjs`): pace, the screen sentences, entry views, payloads, `lastTagFor`, `splitSavings`.
- `npm run test:closeouts`: closing, editing (allocations and fund entries replaced, snapshot kept), changed-since-closing reasons and Keep current closeout, rollovers (validation, next month's budget, savings plan, Settings, editing, reopening, older rollovers), and conflicts when two devices close the same month or the budget changes first, against an in-memory backend that enforces revisions.
- `npm run test:authority-operations`: fund spending, and creating, keeping, moving and removing a transaction's fund.
- `tests/e2e/funds.spec.ts` (in `test:e2e:ui`): the redirects; the list (empty state, goals and open-ended, archive, restore, edit); the fund page (every Add and Use mode, balance and pace copy, editing and deleting entries); the Fund row in the transaction sheet; the plan sheet. `tests/e2e/review.spec.ts` covers filing a capture into a fund; `test:pending-rollout` and `test:pending-lifecycle` cover the finalize batch.
