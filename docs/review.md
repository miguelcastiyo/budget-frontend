# Review

Status: Active  
Last reviewed: 2026-12-24

## UX Overview

Review (`/review`) is where captured expenses get filed. A capture is a pending transaction: an amount, a description, or both, saved quickly from the Add sheet's **Save to Review for later**. Review turns each one into a finalized transaction. It is designed phone-first and shows one card at a time.

From top to bottom:

1. Title. Captures are made from the shared Add sheet: with no tag picked, **Save to Review for later** saves the amount, description and date.
2. Progress ("3 of 7", filed and skipped counts) and the **Stack / List** switch.
3. Notices: recovery, Review unavailable, errors (with Sync) and confirmations.
4. The current card, the hint line and the action bar (**Skip** and **Finalize**).
5. The toast for the last filing or delete, with **Undo**.

### The card

Everything needed to file a capture is on the card's face:

- When it was captured, and a "Needs …" chip for the first missing field.
- The amount and the description, editable in place. A missing amount shows as an outlined field. The amount is read like every typed amount (`docs/ui-patterns.md`, Typed Amounts): "$1,250.5" counts and is filed as 1250.50, while "12.345" and "12,50" still count as missing.
- "Filled in from N past entries" when a suggestion filled anything.
- Category chips (Needs, Wants, Savings) and a scrollable rail of tags, recent tags first, with **New** to create one inline.
- A details row (fund, card, context, split, note) that opens the **Details** tray: for Savings, a **Fund** row (No fund plus active funds, starting on the last fund picked on this device, shared with the Add sheet); then date, card, context, the Split field (as in the Add sheet: your share and the rest; see `docs/transactions.md`), notes and **Delete capture**.

The Finalize button says what to fix first: "Add an amount", "Add a description", "Pick a category" or "Pick a tag". Tapping it then focuses that field. In a closed month it reads "Month is closed", and the card offers **Reopen month**.

### Gestures

- Swipe right finalizes. When something is missing, the card shakes back and the field is focused.
- Swipe left skips. A skipped item comes back with **Review it** (or **Review them**) at the end of the pass, or from the list.
- The first clear movement locks the axis. Vertical movement scrolls the page (`touch-action: pan-y`), and a swipe that starts within 28px of a screen edge is ignored so iOS back navigation keeps working. Swipes do not start on fields, buttons or chip rails.
- The buttons do the same thing, so the gestures are never required. With reduced motion the card moves without animation.

The thresholds are in `lib/review-swipe.ts`: 90px, mostly horizontal.

### List

The list shows every waiting and skipped capture, with what each still needs or "Ready · Category · Tag". Tapping a row opens it on the stack. Swiping a row left reveals **Delete**. **Review in order** returns to the stack.

### End of a pass

When nothing is left, "All caught up" sums up what was filed this visit by category, lists anything skipped, and offers "Back to <tab>" for the tab Review was opened from, plus Activity when that tab isn't Activity. With nothing captured at all, it reads "Nothing to review yet." and points to + and Save to Review for later.

### Ways in

- Overview's To do card: "Review N transaction(s)".
- Activity: the inbox beside the title, with a dot while captures wait ("Review N pending transactions"), or plain while capturing is on and nothing waits ("Open Review"). When old splits also wait, it opens a To do tray with Overview's Review row instead (see `docs/transactions.md`).
- The desktop nav's Review tab and its count.

Review belongs to the tab that opened it (Overview by default, Activity from Activity's inbox): that tab stays lit and the "‹" back link returns to it. See Sub-page Header in `docs/ui-patterns.md`.

## Data and rules

The page composes its sections in `app/review/page.tsx`. State lives in `app/review/_hooks/use-review-queue.ts`, the pure rules in `app/review/_lib/review-draft.ts`, and the sections in `app/review/_components/`.

- **Queue**: the authority's decrypted pending transactions, oldest capture first.
- **Drafts**: edits on a card are kept in memory per item until it is filed. They are not written back to the pending record, so they last for this visit. A skipped item keeps its edits.
- **Suggestions**: `getTransactionSuggestions(description)` runs for every item once its description is known. The best match fills only what the person has not chosen and has left empty: category, tag, card and split. A suggestion is ignored when its confidence is low, its tag is no longer active, or it is for a different category from the one already chosen. Suggestions look at the five most recent matching entries, so the count tops out at 5.
- **Finalize and Undo** go through `PendingReviewSession`. An uncertain save keeps its prepared batch and retries with the same idempotency keys. It is remembered by ID (`review-recovery.ts`) so a later visit can check it with **Check previous review**. Finalize refuses an item that changed on another device since it was shown, and refuses a closed month (`PENDING_MONTH_CLOSED`).
- **Filing into a fund**: a Savings capture with a fund is finalized in one batch with its contribution entry (id derived from the pending id, so retries match) and the unchanged fund as the compare-and-swap boundary. `preparePendingFinalization` accepts exactly that and nothing else. Undo removes the entry with the transaction.
- **Delete** tombstones the pending record (`preparePendingDiscard`). Undo recreates it under a new ID with the same capture time (`preparePendingRestore`). Both live in `lib/privacy/encrypted-authority/pending-discard.ts` and, like finalize, need the recovery switch.

## States

- **Locked**: "Unlock your Vault to view pending transactions."
- **Unavailable**: with capture and recovery off and nothing pending, the page says "Review is unavailable." If recovery is off while captures exist, they stay encrypted and readable, but nothing can be filed or deleted.
- **Recovery**: a previous finalization with an unknown outcome blocks the card until it is checked.

## Rollout controls

Quick Capture is off unless a server switch or the local development gate turns it on. The switches change what the client offers. They are not access control: the backend stores opaque records and cannot enforce these rules.

- **Production switches** (`/api/pending-capabilities`, `lib/pending-rollout-server.ts`): the route reads the signed-in account's ID from the PHP API and returns `{ capture, recovery }` with `no-store`. `BUDGET_PENDING_CAPTURE_ENABLED=1` plus the account's ID in the comma-separated `BUDGET_PENDING_ACCOUNT_IDS` turn on capture. `BUDGET_PENDING_RECOVERY_ENABLED=1` turns on recovery for every signed-in account. All are off by default. The client needs both flags to capture. Finalize, Undo, delete and restore need recovery only.
- **Turning capture off**: set `BUDGET_PENDING_CAPTURE_ENABLED=0` and keep recovery on. Existing captures stay readable and can still be filed or deleted. With recovery off they stay readable, but nothing can be written.
- **Local development gate**: `BUDGET_ENABLE_PENDING_DEV=1 npm run dev` with a loopback `BACKEND_ORIGIN` sets `NEXT_PUBLIC_PENDING_DEVELOPMENT` in `next.config.mjs`. `pendingDevelopmentEnabled()` also requires a loopback browser host. The gate turns on capture and every pending write and overrides the switches, so turn it off when testing the production switches. A production build never enables it.
- **Client version check** (`/api/client-readiness`): returns `BUDGET_MIN_CLIENT_VERSION` (default 1) with `no-store`. `components/common/client-update-notice.tsx` checks it at startup and on return to the foreground and offers a reload when the minimum is above its `CLIENT_VERSION` (currently 3: 2 added split purchases, 3 split recurring rules). It never reloads by itself. To require an update, ship a client with a higher `CLIENT_VERSION` first, then raise the minimum.
- **Older clients**: a client built before `pending_transaction_v1` support refuses to unlock when it meets a pending record (`unsupported_family`). Never roll back to such a build once pending records exist.

## Tests

- `npm run test:review-flow`: drafts, suggestions, missing fields, labels, the session summary and queue order.
- `npm run test:review-swipe`: gesture thresholds and the axis lock.
- `npm run test:pending-rollout`: the discard and restore scopes.
- `npm run test:pending-php-integration`: capture, retry after a lost batch response, stale revisions across two devices, finalize and Undo, the closeout conflict, and a check that no plaintext reaches storage, all against the real PHP API and the isolated parity database. Not in `npm test`: it refuses to run unless `PRIVACY_PARITY_TEST=1`, `DB_DSN` names `budget_privacy_parity_test` on `127.0.0.1:3307`, and `PENDING_TEST_URL=http://127.0.0.1:18137`.
- `tests/e2e/review.spec.ts` (`test:e2e:ui`): capture, suggestions, finalize by button and by swipe, Undo, missing fields, skip, Details, the summary, list delete with Undo, the Activity entry, reopening a closed month, and filing a Savings capture into a fund (with Undo).
