# Funds

Status: Active  
Last reviewed: 2026-12-13

A fund holds money saved for one thing. A goal is optional: a fund with a `goal_amount` is a goal, one without is open-ended. The balance is the sum of the fund's ledger entries.

## Routes

- `/funds`: the list. `?create=1` opens the create dialog (the closeout tray links here); `?view=archived` lists archived funds.
- `/funds/[fundId]`: one fund.
- Old addresses redirect with a 307 in `next.config.mjs`: `/insights/funds` → `/funds`, `/insights/funds/:fundId` → `/funds/:fundId`, and `/funds/savings-plan` → `/funds` (the plan is a sheet now). Query strings carry over.

Funds is reached from the Funds row on Overview and the Funds link row on Insights, and belongs to the tab that opened it: that tab stays lit in the bottom nav and header, and the back link returns to it (`?from=`, see Sub-page Header in `docs/ui-patterns.md`). Opened directly, it belongs to Overview.

## Funds list

- Header: a back link to the tab Funds was opened from, the "Funds" title and **+ New** at the top right (named "New fund"). Archived funds show "‹ Funds" and "Archived funds".
- **Total in funds**: the total of active funds, then the current month's Savings budget: "$X of $Y to save", a bar, what is still to put away, and **Plan**, which opens the plan sheet. With no Savings budget for the month it says so and links to Set budget.
- **Goals**: goal funds sorted by target month (none last), then reached and spent goals. A spent goal shows "$20 left", "Paid $380 for Japan 2026" and "Spent as planned", and its bar shows how much of what was saved was spent. Each row shows balance of goal, a bar, and a status line. When this month has a plan for the fund, the bar carries a marker at where the balance would be once the plan is saved (hidden at 0% or once the goal is reached).
- **Open-ended**: funds without a goal, with their balance and this month's plan.
- **Archived · N** links to the archived view.
- Empty state: "Give your savings a job", one-tap starters (Emergency fund and others in `QUICK_START_FUNDS`) that open the create dialog with the name filled in, and New fund.

## Pace

`fundPace` in `lib/domain/financial/funds.ts` gives each goal fund a status:

- `open_ended`: no goal. `no_target`: a goal without a target month. `reached`: balance at or above the goal.
- `spent`: a goal fund that was saved to its goal and then paid for purchases (`isFundSpent`, from `fundFlows`: everything put in, a move from another fund included, and what it paid for purchases). It is never behind; see "When the trip's done".
- `on_track` or `behind`. The pace line runs from the 1st of the month of the fund's first entry to the end of the target month. It is checked at the start of the current month, so a fund is never behind in the month it starts. Behind means at least $1 short; the gap is rounded up to whole dollars.
- `neededPerMonthCents`: what is left of the goal divided by the months left, this month included, rounded up to whole dollars. `finishMonth`: when this month's plan would reach the goal if kept up.

`fund-copy.ts` turns this into the sentences on the screens, for example "At $300 a month you reach $6,000 in April 2027." or "Save $215 a month to reach $6,000 by June 2027."

## Fund page

- Header: "‹ Funds" (keeping the tab Funds was opened from), the fund's name as the title with an Archived badge when archived, and a "Fund options for <name>" menu (below).
- **Balance**: balance, "of $goal goal · N%", a bar, a status with the pace sentence, and Add money and Use money (disabled while archived).
- **This month** (active funds): "$X of $Y planned" with Change, or "$X added · nothing planned" with Plan. Both open the plan sheet. The starting balance doesn't count as added.
- Spent goal funds: a "Spent as planned" badge, "$20 left", "Saved $400 of $400 · paid $380 for Japan 2026" (the context the purchases share, else "for 3 purchases"), and no This month section. **The trip’s done** card follows (see below).
- Options menu: Edit fund, **Move money** (active funds with money in them), Archive fund or Restore fund.
- **Activity**: every entry, newest first. Entries made from a transaction show the transaction's description and "Savings transaction" or "not in the budget", with a link icon. Two or more purchases the fund paid that share a context fold into one row ("Japan 2026", "Oct 2 – Oct 9 · 18 purchases · not in the budget") placed where its newest purchase sits; it links to `/transactions?context_id=…&when=all` (`activityRows` in `fund-copy.ts`); closeout entries read "November leftover" with "from closing November"; the rest say "fund only". Manual, starting-balance and correction entries have an "Entry actions" menu (edit, delete). Moves between funds read "Moved to <fund>" or "Moved from <fund>" with "between funds", and their menu has only Delete, which deletes both sides. Entries made from a transaction or a closeout change with their source and have no menu.

## Add money and Use money

One sheet (`fund-entry-dialog.tsx`), titled with the fund and its balance.

- **Count it in <Month>’s budget** (Add) or **Log it as a purchase** (Use) is on by default.
  - Add, counted: saves a Savings transaction "<Fund> transfer" and a fund entry linked to it, in one write. The tag starts on the tag of the latest Savings transaction (`lastTagFor`); with no tags, a "Tag" field (default "Savings") creates one on save.
  - Use, logged: saves a Needs or Wants purchase (Category rail, tag rail, "What was it for?", note "Paid from <fund>") and a linked withdrawal entry, in one write (`prepareFundSpending`). The purchase shows in Activity and Insights but not in the month's budget (see Paid from a fund).
  - Off: a fund-only entry; only the fund changes.
- **Already logged it? Pick the transaction** (Add only) lists Savings transactions not yet in a fund and links the chosen one.
- The save button names the action: "Add $75", "Use $40", "Link transaction". Editing an entry uses "Save changes".

## Fund row in the transaction sheet

When the category is Savings and active funds exist, the Add and Edit transaction sheet shows a **Fund** rail ("No fund" plus each active fund), with a line such as "Adds $200 to Emergency fund ($0 → $200).".

- New transactions start on the last fund picked on this device (`localStorage` key `budget.add-sheet-fund`; only the fund's id is stored).
- Saving with a fund writes the transaction and its fund entry together (`createEncryptedTransaction` with `fund_id`). Editing can move the money to another fund or take it out (`fundLinkChange`). A "future" recurring-scope edit doesn't change funds.
- Review's Details tray has the same row for Savings captures; filing writes the transaction and the fund entry together (see `docs/review.md`).
- Spending paid from a fund keeps its fund. Its edit sheet shows "Paid from <fund>" instead of the rail, and it must stay in Needs or Wants.

## Paid from a fund

A purchase is paid from a fund when an active withdrawal (`direction: "out"`, `source_type: "transaction"`) links to it. Loading the Vault sets `fundPaidCents` and `fundPaidFundId` on the purchase (`applyFundWithdrawals` in `lib/domain/financial/fund-paid.ts`, called from `rehydrate.ts`). Savings transactions are never paid from a fund.

**The budget rule.** A purchase counts toward its month's budget only for the part no fund paid: `budgetCents = max(amount − fundPaid, 0)`. Fully paid purchases leave the budget; partly paid ones count the rest. Every budget reader follows it: Overview (`monthOverview`, through `budgetRecords`), the closeout totals (`closeoutTotalsCents`), Insights' month bars and money kept (`spendingByMonth`), and Activity's month card. Totals by tag, context and card in Insights and Activity keep the whole amount, because the money was still spent.

**Paying.** On Activity filtered to exactly one context (no other filters, no search), the summary shows "All of it counts toward your budget" with **Pay from a fund**, or, once paid, a bar split into "Paid from <fund>" and "In your budget" with "N paid from <fund> · Change". The sheet (`pay-from-fund-sheet.tsx`) has two steps:

1. Pick an active fund, and optionally type the amount from the statement. A total that can't be read, such as "380.005", shows the typed-amount hint and keeps **Pick the purchases** off.
2. Pick the context's purchases (projected and Savings ones are left out; a purchase another fund paid is shown disabled). The total shows "N of M picked" and how it compares with the statement: "Matches your statement", "$X short of your statement" or "$X over your statement. Unpick a purchase.". When the picks go over and trimming the latest-dated pick can match, that pick is paid only partly (`fitPicks`). Quick picks: All, None, All on <card>. A fund that would go below zero in the app warns but doesn't stop the payment. The button reads "Pay $X from <fund>", or "Stop paying from <fund>" after unpicking everything in Change.

Saving is one write (`setEncryptedFundPayments` in `fund-operations.ts`): new withdrawals for new picks, amounts updated on kept ones, and this fund's withdrawals voided (`void_reason: "unpicked"`) for purchases no longer picked. Change opens on the fund already paying with its purchases picked. A purchase this fund pays already keeps what it pays (`payPickCents`), so a partial payment or a payback is never reset; its row says "fund pays $80.00" when that differs from the purchase. When two or more funds paid parts of one context, the summary reads "Paid from 2 funds".

**Editing the amount.** Changing the amount of a purchase a fund paid asks where the difference went (`fund-change-question.tsx`; the update carries `fund_change`, and without it the write is refused with `FUND_CHANGE_REQUIRED`):

- Lowered: **I kept it** (the default: someone paid you back; the withdrawal stays, so the fund keeps matching the bank) or **It went back to <fund>** (the withdrawal goes down by the difference).
- Raised: **Another account** (the default: the extra counts toward the budget) or **<fund>** (the withdrawal goes up). Only the part beyond what the fund paid is asked about (`raisedExtraCents`): after a payback (the fund paid $80, the purchase is $40), raising it back up to $80 asks nothing and keeps the withdrawal, because only less came back to you.

The question is asked for every edit scope, "this and future" on a recurring purchase included.

A withdrawal lowered to nothing is voided. Other edits ask nothing; a date change moves the withdrawal's date.

**Deleting.** Deleting a purchase a fund paid asks whether the money came back: **Yes, or I logged it by mistake** voids the withdrawal (the fund gets the money back); **No, the money is gone** keeps the withdrawal as a fund-only entry named after the purchase. Select several asks the same once for every selected purchase a fund paid ("2 of these were paid from Emergency Fund ($380.00). Did that money come back?"). Rolling back a CSV import voids the fund entries linked to its transactions (`void_reason: "import_rolled_back"`), since the import never happened.

**On screen.** Activity rows carry a piggy-bank mark ("Paid from a fund") and the filter sheet's Marked group has "Paid from a fund". The plain month view shows a **Paid from funds** row ("N purchases · not in <Month>’s budget") under the month card; tapping it filters to the mark. The transaction detail shows what the fund paid, what stays in the budget, and what was paid back to you.

**Split purchases.** A fund compares what left your account, not your share: `cashCents` is what you paid for a split purchase. So turning Split on for a purchase a fund paid asks nothing (the owed half hasn't come back yet), and Pay from a fund can pay all of an owed split (`payPickCents` returns what you paid). While money is owed, the detail shows nothing as paid back to you. **Mark paid back** on a fund-paid split asks where the money went: **Back into <fund>** (the default) lowers the withdrawal by the amount, voiding it at zero (`returned_to_fund`), with the new balance shown; **I kept it** leaves the withdrawal as the bank shows. The answer is required (`FUND_CHANGE_REQUIRED` without it). Marking several paid back at once on Owed to you always sends a fund-paid one's payback back into the fund.

## When the trip's done

On an active spent fund, **The trip’s done** card says "Move the $20 left to another fund, then archive Japan vacation. It stays in your history." with **Move $20** and **Archive**, or, with nothing left, "Nothing’s left in Japan vacation…" with **Archive Japan vacation**. **Not yet** stores the fund's state (`doneKey`: what it paid and what it holds) on the fund record as `done_dismissed_key`, so the card stays hidden on every device until that changes (`showDoneCard`).

**Move money** (`move-money-sheet.tsx`, from the card or the options menu): From (the fund and its balance), Amount (starts at the whole balance; "All of it" fills it; more than the balance says "<Fund> has only $X."; an amount that can't be read, such as "2.0.0", shows the typed-amount hint from `docs/ui-patterns.md` and disables the button), To (other active funds), and both balances after the move. The button reads "Move $20 to Emergency Fund". Saving is one write (`moveEncryptedFundMoney`): an entry out of one fund and one into the other, both `source_type: "transfer"` with a shared `transfer_id` and the other fund in `transfer_fund_id`. Only the funds change: nothing reaches Activity or the budget, and a move in doesn't count as money added this month. Moves can't be edited; deleting either side deletes both (`deleteEncryptedFundEntry`).

**Archiving with money left** (the card's Archive or the menu's Archive fund) asks "Archive <fund>?": **Move it to another fund first** (the default) opens Move money and archives the fund once the move is saved; **Archive with $X in it** archives it as before, and the money leaves Total in funds until the fund is restored. A fund at $0 or less archives without asking.

## Plan sheet

`plan-sheet.tsx`, opened from the list's Plan and the fund page's Plan or Change. It plans the current month only.

- **Savings budget**: "$X of $Y assigned" with a bar and what is left. Unassigned savings stays in the budget.
- One row per active fund (earliest target month first) with its need ("Needs $215 a month for Jun 2027", "No target month", "No goal", "Goal reached", "Spent as planned", "Target month passed"), − and + buttons that step by $25, and a typed amount. A typed amount that can't be read (more than two decimals, say) is marked invalid and leaves the plan at its last good value, which the field shows again when it loses focus. A warning dot marks funds planned below their need.
- **Split it for me** (`splitSavings` in `lib/domain/financial/savings.ts`): covers each fund's need in order until the budget runs out, then spreads the remaining whole dollars evenly, extra dollars to the first funds. Spent funds get nothing.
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
- `app/funds/_components/`: `funds-list-page`, `fund-detail-page`, `move-money-sheet` (Move money and the archive question), `fund-parts` (card, section, goal bar, status), `fund-dialog` (create and edit), `fund-target-month-picker`, `fund-entry-dialog`, `plan-sheet`, `fund-shell`.
- `app/funds/_lib/fund-copy.ts`: money and month formatting, row and entry views, and the pace sentences. `fund-view.ts`: amount parsing, sorting, entry form state and payloads, `lastTagFor`. `fund-actions.ts`: archive, restore, delete entry.
- `components/budget/transaction-fund-field.tsx`: the Fund row and `useTransactionFund`. `components/budget/fund-change-question.tsx`: the amount-change question.
- `app/transactions/_components/pay-from-fund-sheet.tsx`: Pay from a fund.
- Domain and records: `lib/domain/financial/funds.ts` (`fundPace`, `fundFlows`, `isFundSpent`), `lib/domain/financial/savings.ts` (`splitSavings`), `lib/privacy/encrypted-authority/fund-operations.ts` (`prepareFundSpending`, `transactionFundLink`, `setEncryptedFundPayments`, `moveEncryptedFundMoney`, `dismissEncryptedFundDone`), `lib/domain/financial/fund-paid.ts` (the budget rule, `fitPicks`, the edit question), `transaction-operations.ts` (fund links on transactions), `savings-plan-operations.ts`.

## Tests

- `npm run test:funds` (`scripts/test-funds.cjs`): pace (spent included), the screen sentences, entry views (moves included), payloads, `lastTagFor`, `splitSavings`, the trip's-done card, Move money and archive copy.
- `npm run test:closeouts`: closing, editing (allocations and fund entries replaced, snapshot kept), changed-since-closing reasons and Keep current closeout, rollovers (validation, next month's budget, savings plan, Settings, editing, reopening, older rollovers), and conflicts when two devices close the same month or the budget changes first, against an in-memory backend that enforces revisions.
- `npm run test:fund-paid` (`scripts/test-fund-paid.cjs`): the budget rule in Overview, Insights and Activity, `applyFundWithdrawals`, `fitPicks`, the edit question and its words, and the fund page's context rows.
- `npm run test:authority-operations`: fund spending; creating, keeping, moving and removing a transaction's fund; the amount-change answers; Pay from a fund (one write, Change, refusals); both delete answers; a spent fund's fields, Not yet, and moving money (one write, refusals, deleting the pair).
- `tests/e2e/funds.spec.ts` (in `test:e2e:ui`): the redirects; the list (empty state, goals and open-ended, archive, restore, edit); the fund page (every Add and Use mode, balance and pace copy, editing and deleting entries); the Fund row in the transaction sheet; the plan sheet. `tests/e2e/fund-paid.spec.ts` (in `test:e2e:ui`): paying a context's purchases from a fund, the month total and Paid from funds row, Change, the fund page's context row, the payback question and the delete question; and a goal fund that paid for a trip reading spent, Not yet, the archive question, Move money and deleting the move. `tests/e2e/review.spec.ts` covers filing a capture into a fund; `test:pending-rollout` and `test:pending-lifecycle` cover the finalize batch.
