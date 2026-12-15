# Settings: Budget

Status: Current
Last reviewed: 2026-12-12

`/settings/budget` shows the plan for one month (monthly income and how it splits into Needs, Wants and Savings), lists every change to it, and edits it. Overview and Insights measure spending against these amounts. It is reached from Settings › Planning › Budget, Overview's Set budget and Edit links (`?month=…&edit=1`) and the Funds pages.

## Words

- **Plan**: one budget version. It applies from its start month until the next plan starts (`applies_from_month`, `applies_until_month`).
- **Changes**: the list of plans. A plan that starts after the current month is **scheduled**.

## The page

One column on every screen size (`max-w-lg`):

- A "‹ Settings" back link (named "Back to Settings"), **Edit** at the top right once the month has a plan, the "Budget" title, and the month arrows beside the title (`MonthSelector` with `maxMonth`, `size="inline"`: "Dec 2026"). The page reaches **one month past the current month**, so a scheduled change can be opened. A `?month=` further ahead, or not a month, falls back to the current month.
- **Plan card** (`_components/plan-card.tsx`):
  - "Monthly income", the plan's start ("Since October 2026"), and the income;
  - where it comes from: "Take-home $8,400 · Freelance $700", or "$42/hr × 40 hrs a week";
  - a split bar, then Needs, Wants and Savings with percent and amount;
  - under each part, what recurring items take from it this month ("$2,721 of it is recurring bills"; "transfers" for Savings), from `getRecurringExpenses(month)` and `recurringMonthView(...).byCategory`. If that read fails, the lines are left out;
  - in the warning colour, the next change after the month shown: "Goes up to $9,400 in January 2027", "Goes down to…", "Split changes in…", or "Changes in…";
  - one **Edit** button.
- **Rolled over** card when the previous month's closeout rolled money in: "Rolled over from [month]", the total, the split, and that reopening that month takes it back out (`rollover_in`; the plan itself is unchanged).
- **No plan yet**: "No plan for [month] yet", a 50/30/20 hint and **Set up your plan**, which opens the sheet with 50/30/20 filled in. Nothing is saved until Save.
- **Changes** (`_components/budget-cards.tsx`): every plan, newest first. Each row is a date range ("October – December 2026", "Since October 2026", "From January 2027") and the plan ("$9,100 · 50/30/20", or "$9,100 · $4,550 / $2,730 / $1,820" when split by amount). Pills: **This month**, **Showing** (the plan of a past month being viewed) or **Scheduled**. A row opens its start month.
- A closing line: "Overview and Insights measure your spending against these amounts."

The month's plan, the plan list and the recurring read load independently: a failed plan list leaves the plan card usable and shows a short message.

## Edit sheet

`_components/edit-sheet.tsx`, a `ResponsiveDialog` named **Edit budget** (a tray on phones, a centred dialog on desktop). Opening it resets the fields to the saved plan.

- **Income**: `IncomeBreakdownForm` (monthly or hourly main pay, optional extra income).
- **Split**: `BudgetAllocationForm` (By percentage or By amount, with its own total line). Percent must add up to 100%; amounts must add up to income.
- **Starts**: radio choices for the month shown and the month after it, never more than one month past the current month. Each says what happens to the plans around it, for example "Replaces your October plan from December. Your January 2027 change still happens.", "Replaces the change you scheduled for January. December 2026 keeps its current plan.", "Updates the plan that starts in October." or "Your first plan."
- Footer: **Save · starts [month]**, the full-width button every Settings tray ends with; the × closes without saving. When Save is disabled, a line above it says why: "Enter your income to save", "The split must add up to 100% to save", "The split must add up to your income to save" or "No changes to save". Saving the same plan is allowed when it starts a new plan (a month that inherits one, or the next month).

Saving sends `effective_month` = the chosen start month; a plan that already starts that month is updated, otherwise a new one is created. The page then reloads the month and the Changes list, and the snackbar says "Budget saved" (or "Budget saved · starts January 2027").

## Helpers and tests

- `lib/domain/financial/budget-plan.ts`: Changes rows, date ranges, the next-change line, Starts choices and their sentences, the Save label, the income-sources and recurring lines. Calculation rules stay in `lib/income-breakdown.ts` (a month is 52 ÷ 12 weeks) and `lib/budget-allocation.ts`.
- `npm run test:budget-plan` checks those helpers.
- `tests/e2e/budget.spec.ts` (in `test:e2e:ui`): first plan from the empty state, scheduling next month and opening it, a dollar split that doesn't add up, and the recurring line.
