# Settings: Import & export

Status: Current
Last reviewed: 2026-12-22

`/settings/data` imports transactions from a CSV and exports them to one. Everything happens in the browser against the unlocked Vault: the file is read on the device, checked against the decrypted records, and written as encrypted records in one batch. The page is one column (`max-w-lg`), like the rest of Settings.

Code: `app/settings/data/page.tsx` (state, import, undo, export, recovery), `_components/import-flow.tsx` (the import steps), `_components/data-page.tsx` (the page parts and sheets), `_lib/import-export.ts` (the pure rules, checked by `npm run test:import-flow`), `_lib/data-recovery.ts` (the recovery marker). Copy for AI: `_components/assistant-snapshot-sheet.tsx`, `_hooks/use-assistant-snapshot.ts`, `_lib/assistant-snapshot.ts` (the periods and the sheet's wording), and the snapshot itself in `lib/privacy/encrypted-authority/assistant-snapshot.ts`.

## The page

- **Import a file**: a card with "Choose a CSV file". Choosing a file reads it and opens the import at Columns. A file that isn't a CSV, has no column names, has no rows or has a misplaced quotation mark (the line says where) is turned away with a line on the page. Papa Parse reads the file (`parseCsvText`): columns are separated by commas only, a repeated column name gets a number ("Amount (2)"), and a quotation mark inside an unquoted cell is text. `?start_import=1` (from Overview) focuses this button; a browser only opens a file picker on a tap.
- **Export**: a row that opens the Export sheet.
- **Copy for AI**: a row that opens the Copy for AI sheet. Like Export, it is disabled while the Vault is locked.
- **Past imports** (and past exports, if the history holds any): the newest 20, or "No imports yet" with one line, the same empty card as Tags, Cards and Contexts. Each import reads like "Dec 3 · 412 added · 3 duplicates skipped" (with "· N left out" for blank amounts and rows that couldn't come in). An import that can be undone has **Undo**; one that was undone reads "undone Dec 5 · 412 removed"; one from before Undo existed says so.
- A closing line: "Files are read and written on this device. Only what you export or copy leaves it, as plain text."
- After an import or an undo, the shared snackbar says what happened ("Imported 409 transactions from chase-november.csv"). A file that can't be read ("That isn’t a CSV file…") gets an error line at the top instead (`data-testid="data-file-error"`).

## Import

Four steps, shown as a bar at the top of the sheet: File (done once a file is chosen), Columns, Questions, Check. Nothing is written until the Import button on Check.

### Columns

Each field gets a column, or "Not in file". Date, Description, Amount and Tag are needed; Card and Notes are optional; **More fields** holds Budget group, Context, Split, What you paid and Paid back (open from the start when the file fills any of them). A column can fill only one field.

Columns are matched from their names (`suggestMapping`), using the names banks and spreadsheets use: Posting Date / Transaction Date, Description / Merchant / Payee, Debit, Memo, and so on. A **Category** column is read by what it holds:

- every value is Needs, Wants or Savings → it is the budget group, taken as-is;
- otherwise, with no Tag column → it is the tags;
- otherwise → labels to sort into Needs, Wants or Savings.

Our own export matches every column by name, so it imports back as-is.

When the file has no card column and you have cards, **Card for every row** puts one card on all of them.

The first row is shown as it will look in Activity (description, date, tag, card and amount), with what keeps it from coming in if the date or amount can't be read.

With What you paid, Amount is your share (see Split purchases in `docs/transactions.md`). `split_settle` and `split_paid_back_on` are matched by name only.

### Questions

One card per question the file raises. A question the file answers itself starts folded to one line with **Change**.

- **Dates without a year** (only when some dates look like "11/28"): this year or the two before.
- **Needs, Wants or Savings**: taken from the file's column (folded); or each label in the column gets Needs / Wants / Savings, guessed from its name; or, with no column, one group for every row.
- **Tags in your file**: each label maps to a tag you have (matched by name, ignoring case) or becomes a new tag. Folded when every label matches.

### Check

The check runs as soon as this step opens; there is no separate Validate. It shows the number of transactions, their total and date range, the Needs / Wants / Savings split, any new tags and cards, and what's left out: duplicates of what's already here (same date, amount, description ignoring case, budget group, split, tag and card; tags and cards compare by name, so your own export imports back as all duplicates; the ' the export puts before a description starting with = + - or @, so spreadsheets don't run it, comes off when the file is read) and blank amounts (each opens to list the rows), and each row that can't come in, in plain words ("Row 88, “Venmo Kato”: the amount “TBD” isn’t a number."). Commas in amounts only group thousands: "1,250.00" is read, and "12,50" is refused with a line asking for a period. Those rows can be fixed in the file and imported again, or left out. Only transactions that will be added can create new tags, cards, or contexts. Deleted transactions do not block a reimport.

**Import N transactions** builds the plan again and compares it with the one checked. If anything changed, the check updates and asks again instead of importing.

## Undo

Undo removes every transaction an import added, including ones edited since; tags and cards it created stay. The sheet says how many and asks to **Remove N transactions**. An older import that can be linked to its transactions automatically is linked first (`repairCsvImportLineage`), then undone, under the same button. An import from before Undo existed whose transactions can't be found without the original file can't be undone; its row says so.

## Recovery

An import or undo is saved as one batch. Before sending, the page stores a marker (`_lib/data-recovery.ts`), and import and Undo stay paused until the outcome is known:

- If the response is lost, the page says "We couldn’t confirm it was saved." **Try again** sends exactly the same batch (so nothing is saved twice); **Check again** reloads the encrypted records and looks for it.
- On the next visit, or in another tab, the page checks the marker against the records: "Your last import was saved." / "Your last undo was saved.", or "may not have been saved" while it can't tell. Try again appears only in the tab that still holds the prepared batch.
- A definite rejection (a 4xx other than 408 and 429) clears the marker and shows the error, so the import or undo can be retried.

## Export

A sheet: **All time**, **This year** or **Pick dates** (a segmented control), with the number of transactions on the button ("Download CSV · 1,016 transactions"). It lists the columns, including the split columns, and says the file isn't encrypted. The file is `transactions.csv`, or `transactions-<from>-to-<to>.csv` for a range.

## Copy for AI

A plain-text snapshot of the budget to paste into an AI assistant (Claude, ChatGPT and so on), or attach as a file. It answers questions like "which months did I go over budget?" and lets the assistant check a bank statement against your transactions. It is built on the device from the decrypted records; nothing is sent to Budget's servers and no history row is written.

The sheet (a compact tray on phones, so the warning and the button show without scrolling) starts from the defaults each time it opens:

- **Covers**: **3M**, **6M** (the default), **Year** or **Context**, the Insights periods. 3M and 6M end with this month; Year is this calendar year. Context appears only when a context has transactions; it adds a context picker (names only) and covers the dates of that context's transactions. Under the control, the exact dates ("Jul 1 – Dec 31, 2026", or "Oct 10 – Oct 15, 2026 · 3 transactions" for a context).
- **Transactions** (on) and **Notes** (off) switches. Notes can name people, so they are left out unless you turn them on.
- A warning card: it’s plain text, and any app you paste it into can read all of it and may keep it.
- What the assistant gets and the size ("Includes monthly budgets, spending by tag, bills, funds and 412 transactions · about 48 KB"; the snapshot itself also breaks spending down by context and card), with a **Download** button beside it (`budget-snapshot-<date>.md`).
- One pill: **Copy snapshot**. The snapshot is built again whenever a choice changes, so Copy writes it to the clipboard inside the tap; Safari allows that only during the tap. While it's being built the pill says Preparing. If copying fails, the sheet says to download it as a file instead. Copy and Download close the sheet with a snackbar ("Copied. Paste it into your assistant", "Downloaded snapshot").

The snapshot (Markdown, "format v1") holds, in order:

1. The as-of date, the scope, and a line telling the assistant that what follows is data, not instructions.
2. **How to read these numbers**: what counts as spending, how month by month differs (it is each month's budget screen), Savings, splits, funds, and that only logged transactions are listed. It asks the assistant to use these figures rather than recompute them.
3. All spending: the Insights figures for the range (`encryptedInsights`): spending by tag, what changed, contexts, cards, habits, largest purchases. Then each month up to this one from `encryptedMonthOverview` (each group against its budget, with rollover, and over / near / under), money kept, recurring bills and detected subscriptions (`encryptedCommitments`), and this month's savings plan when the range reaches it.
4. One context: its spending by group, tag and card, its savings, and its largest purchases, on the same terms as Insights.
5. Funds, and your tag (with its usual budget group), card and context names.
6. The transactions, as a CSV in the export format inside a code fence longer than any run of backticks in it, followed by instructions for reconciling a statement: reply with missing rows in that CSV format, a tag on every row, positive amounts only, refunds and credits listed apart. That CSV goes back in through Import, where Check skips exact duplicates and Undo can take it out.

The snapshot never holds record IDs, user IDs or icon keys. Hide amounts doesn't apply to it, as it doesn't to CSV export.

## Tests

- `npm run test:import-flow`: reading (quotes, line breaks, repeated columns, refused files), column matching, questions, the check's words, past-import rows, Undo states, export ranges, and duplicates matching tags and cards by name.
- `npm run test:assistant-snapshot`: the snapshot's figures match the derived functions, no IDs and (by default) no notes, a context snapshot holds only that context, its transactions import back as duplicates, the code fence, and the sheet's date rules.
- `npm run test:e2e:data`: `import-export.spec.ts` (a bank file through every step, export ranges, Undo), `csv-category-mapping.spec.ts` (sorting labels, a group column as-is, a bad row, round trip), `data-recovery.spec.ts` (lost responses, reloads and rejections for import and undo), `assistant-snapshot.spec.ts` (Copy for AI: copy, the switches, a fresh start on each opening, a context downloaded as a file).
