# UI Patterns

Status: Current  
Last reviewed: 2026-12-27

This document tracks shared frontend patterns that should be reused before adding page-specific UI plumbing.

## Tray Frame

Every tray in the app (a bottom tray on mobile, a centered modal on desktop) is built on `ResponsiveDialogFrame` from `components/ui/responsive-dialog.tsx`. The frame owns:

- the mobile tray position, slide animation and rounded top, from `lib/mobile-drawer.ts`
- swipe-to-dismiss through `useSwipeDismiss`, with the drag transform merged into any `style` the tray passes
- `dismissDisabled`, which blocks swipe and handle-tap dismissal while an action is pending
- `scrollRef`: swiping down only dismisses while that element is scrolled to the top
- focus after closing, through `useReturnFocus` (`hooks/use-return-focus.ts`): however the tray closes, focus goes back to the button that opened it. If that button was in a tray that has closed too (Edit in the transaction detail), it goes to the button that opened that tray. A text field never gets focus back, so the phone keyboard stays down, and nothing happens when the button is gone or something else already has focus

Put a `ResponsiveDialogHandle` at the top of the tray so it can be dragged; tapping the handle also dismisses. Size trays with `dvh`, never `vh`, so they fit the visible viewport in iOS Home Screen mode.

Prefer `ResponsiveDialog` or `ResponsiveConfirmDialog`, which are built on the frame. Use the frame directly only when the header/body/footer layout does not fit:

- the New/Edit Transaction editor, which follows the iOS keyboard with its own height and offset
- the transaction context picker, which has a back button (`TrayHeader`'s `leading`) in place of a close button
- the Activity transaction detail tray, which has a custom header

Screens never render `DialogContent`, `SheetContent` or `AlertDialogContent` themselves; the global error dialog is the only exception. `npm run test:responsive-trays` enforces this, along with the shared swipe, handle and focus wiring and `dvh` sizing. `tests/e2e/responsive-trays.spec.ts` checks where focus lands.

## Tray Header

Every tray has the same header, `TrayHeader` in `components/ui/responsive-dialog.tsx`: the drag handle, then the title on the left with an optional description under it, and × (`TrayCloseButton`, a 44px target) on the right, in line with the title. `ResponsiveDialog`, `ResponsiveConfirmDialog`, the transaction editor and the context picker all render it. A tray opened from another tray puts a back button before the title (`leading`) instead of ×. The transaction detail tray keeps its centred icon, name and amount, with the same × at the top right.

Tray titles are in sentence case ("New transaction", "Edit budget", "Create fund"). Names keep their capitals: Vault, Quick Unlock, and the categories Needs, Wants and Savings. `npm run test:responsive-trays` checks that × only comes from `TrayCloseButton`, that these trays use `TrayHeader`, and the title casing.

## Month Stepper

Every screen that steps through months uses `PeriodStepper` (`components/budget/month-selector.tsx`), usually through `MonthSelector`: ‹ label › with bare 44px arrows, the label in a fixed width so the arrows never move, and the forward arrow off past the last month.

- `size="page"` (Overview, Insights): centred at the top of the screen, the full label ("December 2026"), as the page's heading, with the hide-amounts eye on the right.
- `size="inline"` (Activity, Settings -> Budget): beside the page title, the short label ("Dec 2026").

Insights passes its own label and unit for 3M, 6M and Year ("Previous period", "Next year"). The month pickers inside forms (a fund's target month, a recurring end month) are pop-up month grids, not steppers. `npm run test:month-stepper` checks that each of the four screens uses the shared stepper.

## Responsive Dialog / Tray

Use `components/ui/responsive-dialog.tsx` for modal flows that should behave as:

- a bottom tray on mobile and iOS Home Screen web app mode
- a centered modal on desktop
- a scrollable body with fixed header and optional fixed footer
- swipe-dismiss on mobile, from the shared tray frame (blocked while `closeDisabled` is set)
- safe-area-aware footer spacing for iOS
- the standard drag handle and close button

Mobile size modes:

- `mobileSize="full"` for longer forms and multi-step flows that should claim a full working surface on mobile.
- `mobileSize="compact"` for short forms and lightweight detail trays that should hug content and only grow taller when needed.

Current users:

- Settings -> Budget edit flow
- Settings -> Data Import CSV flow
- Settings -> Recurring create/edit flows
- Settings -> Recurring detail flow
- Settings profile edit flow
- Settings -> Tags create/edit flows
- Settings -> People: the invite sheet and the person sheet
- Activity -> Filters (mobile)

## Transaction Rows and the Detail Tray

A transaction looks and behaves the same wherever it is listed. Every list builds its rows from `TransactionRow` (`components/budget/transaction-row.tsx`): Activity, its Coming up row and Overview's Recent. A row shows the tag icon in its category colour, the description, "Tag · Card · Context" with mark icons, and the amount without a minus sign, since everything listed is spending. Insights' Stood out rows use the same sign convention. Signed amounts stay where money moves both ways, such as a fund's activity.

Tapping a row opens `TransactionDetailSheet`, never the editor directly; Edit in the tray goes on to the shared editor. Overview wires the tray in `app/_components/overview-transaction-tray.tsx`, where Tag, Card and More like this go to Activity filtered for the month. `npm run test:shared-transaction-sheet` checks that lists use the shared row, that Overview opens the tray, and that list rows carry no minus sign.

## Mobile Bottom Navigation

`components/layout/bottom-nav.tsx` owns the five-position mobile navigation: Overview, Activity, Add, Insights and Settings. Destination items are links with `aria-current` on the lit tab; Add is an action button that opens the transaction tray and never changes the route. The desktop `Header` lights its items the same way.

Which tab is lit comes from `activeNavTab(pathname, activeTab)`: a page that belongs to one tab by its path (`/`, `/transactions`, `/insights/*`, `/settings/*`) lights it, and a page that can be opened from several tabs passes `activeTab`.

## Sub-page Header and Origin Tab

Every page below a tab starts with `SubpageHeader` (`components/layout/subpage-header.tsx`): a "‹ Parent" link (accessible name "Back to <Parent>"), an optional action at the right of that row (`HeaderAction` such as "+ New", or ⋯), a 28px title with an optional `titleAside` (the Archived badge, the Budget month arrows) and an optional one-line description. The page content starts on the same left edge as the title.

Funds, Recurring, Review, Owed to you and Finish old splits can be opened from more than one tab, so they belong to the tab that opened them. The link that opens one adds `?from=<tab>` (`withFrom` in `lib/navigation/origin.ts`); the page reads it with `useNavOrigin(fallback)`, lights that tab, and its back link returns there (`tabBack`: "Overview", "Activity", "Insights" or "Settings"). Without `from`, Funds, Recurring and Review fall back to Overview, and Owed to you and Finish old splits to Activity. Links inside the area (a fund, archived funds, paused recurring bills, Owed to you → Finish old splits) carry `from` on, and a nested page's back link goes to its parent page ("‹ Funds", "‹ Recurring", "‹ Privacy & Vault"). Review's done screen offers "Back to <tab>". `/settings/recurring` redirects to `/recurring?from=settings`.

Settings sub-pages and Insights → Commitments use the same header with a fixed parent.

Checks: `npm run test:navigation` (the origin helpers, and that these pages use `SubpageHeader` and their entry links `withFrom`) and `tests/e2e/navigation.spec.ts` in `test:e2e:ui` (the lit tab and back link per origin, and that the headers share the title size and left edge at phone width).

## Snackbar

`components/common/snackbar.tsx` owns the app's one snackbar: a dark bar above the bottom nav (`data-testid="snackbar"`, a `role="status"` region, so screen readers read it without moving focus). `SnackbarProvider` is mounted once in `app/layout.tsx`, around the shared transaction sheet; `useSnackbar().show({ text, icon?, action? })` shows a message for six seconds, and a new message replaces the last. Amounts in the text go through `Amount`, so Hide amounts hides them. An `action` (such as Undo) keeps the bar up while it runs, and may show the next message itself.

A change made in a tray closes the tray, then says so here: "Added Blue Bottle · $12.50" with Undo, "Budget saved", "Invite sent to …", "Removed Old iPhone", "Imported 12 transactions from bank.csv", "Passphrase changed", "Profile updated". Errors are not snackbars: they stay where the fix is, in the tray or at the top of the page.

## Crash Screens

When something throws while rendering, `CrashScreen` (`components/common/crash-screen.tsx`) takes its place:

- **A page** (`app/error.tsx`): "This page stopped working", with **Reload** and a link to Overview, or to Settings when Overview is what crashed. The layout is still running, so the link keeps the Vault open. The signed-out pages (sign-in, invite, password reset) show only Reload.
- **The whole app** (`app/global-error.tsx`): "Budget stopped working", with **Reload**. This is for the layout's providers and the shared transaction sheet they hold. It replaces `<html>`, so it puts back the dark class and the accent this device remembers.

Reload is a full page load, not Next's `retry`, which would render again from the same memory. The Vault then reopens from unlock grace if the server still honours it; otherwise the lock screen shows. The screens never show the error's text, which can hold amounts or names; the browser console has it. Nothing is sent anywhere.

They catch only rendering errors. A failed request still goes to the global error dialog or the message beside the action. `tests/e2e/crash-screen.spec.ts` covers both.

## Settings Pages

The pages under Settings (and Funds and Recurring, which Settings also opens) share these parts, so they read as one product:

- **Main action at the top right.** `HeaderAction` (`components/layout/subpage-header.tsx`), passed as `SubpageHeader`'s `action`: a small pill with an icon and a word: "+ New" (Tags, Cards, Contexts, Funds, Recurring), "+ Invite" (People), "Edit" (Budget). Its accessible name can say more ("New tag", "Invite someone"). Empty states may still carry their own big button.
- **Trays end with one full-width pill** pinned at the bottom (`h-12 w-full rounded-full`, in `ResponsiveDialog`'s `footer`). There is no Cancel beside it: the × and a swipe close the tray. A tray that edits something already there may pair a Remove with Save; the Import wizard pairs Back with the next step.
- **The Vault tray** (`VaultFlowDialog` in `components/privacy/vault-recovery-panel.tsx`) handles unlock, recovery, change passphrase and make a new recovery kit with the same pinned button (the form's submit sits in the footer through `form=`). When a step swaps a plain button for the form's submit button in the same spot (Continue, then Restore Vault), give each its own `key`: otherwise the click that swaps them also submits the form.
- **Confirm the Vault key** (`ConfirmVaultKeyDialog` in `components/privacy/confirm-vault-key-dialog.tsx`) asks for the Vault passphrase, or the recovery key through "Use your recovery kit instead", when the Vault is open but a change needs the copyable Vault key it doesn't hold. Privacy & Vault uses it to turn Quick Unlock on. It has the same pinned button ("Continue"), and a wrong entry shows an error without locking the Vault.
- **Pick-one choices** use `SegmentedControl` (`components/ui/segmented-control.tsx`): light or dark in the Appearance tray, an export's range, how long an invite link works, and the Import questions. Pressed buttons in a named group; the one that's on is the raised white segment.
- **Empty lists** use `EmptyCard` (`app/settings/_components/settings-row.tsx`): "No tags yet" and one line on how to add one.
- **Footnotes** under a page are left-aligned, small and muted.
- **Second lines** under a row title earn their place: a status or an explanation the label can't give ("Trips, events, and projects" under Contexts, "Not available on this device" on a disabled switch). A line that repeats the label, a pill or the page behind the row is left out, and so is one that only describes what the page does. Things people typed may cut off with "…"; app copy should fit without it.
- **Words** are in sentence case ("Save changes", "Display name", "recovery kit"), and waiting labels end in a real ellipsis ("Saving…").

`npm run test:settings-consistency` checks all of this, including a sentence-case scan of the Settings and privacy screens with an allowlist of names.

## Page Grids

A page grid that turns into columns at a breakpoint (`lg:grid-cols-2`) also needs `grid-cols-1` below it. Without a column definition, a grid's single mobile column grows to fit its widest child's minimum width, and truncated text still counts at full length there: one long transaction description in Recent widened every card on Overview past the right edge of a phone. `grid-cols-1` fixes the column to the screen width, so truncation works. Overview and Insights follow this; `tests/e2e/overview.spec.ts` checks it at 402px.

## Shared Transaction Sheet

`components/budget/transaction-sheet-provider.tsx` owns the app's only New Transaction sheet and only Edit Transaction sheet. It is mounted once in `app/layout.tsx`, inside `EncryptedVaultBoundary`, so every screen shares them:

- `useTransactionSheet().openCreate()` opens New Transaction over the current screen. The bottom-nav Log button, the desktop `FloatingAddButton` and empty states all use it; none of them navigate.
- New Transaction is one form. With capturing on, a new transaction with no tag picked yet and something typed also offers **Save to Review for later**, which saves the amount, description and date as a capture (the former Quick Add). Each open starts without the last visit's messages, unless a capture save is still uncertain and must be retried or synced first.
- After a save the sheet closes and a bar above the nav says what happened: "Added Blue Bottle · $12.50" with **Undo** for six seconds, or "Saved to Review", in the shared snackbar (see Snackbar below). Undo deletes the purchase (a fund that paid gets its money back) and the screens refresh. A save that also started a recurring rule has no Undo. On Activity and in Overview's Recent the new row is tinted for a moment (`useRecentlyAddedTransactionId`, in the shared `TransactionRow`).
- `useTransactionSheet().openEdit(transaction, onUpdated)` opens the editor for an existing transaction and calls `onUpdated` after a successful save.
- `useTransactionCreated(callback)` lets a screen refresh after a transaction is created from anywhere. Overview, Activity and Insights use it.
- Because the create sheet stays mounted, a typed draft survives dismissing the sheet and moving between screens. It clears after saving, and when the Vault locks.
- With a locked Vault, `openCreate()` goes to `/transactions?add=1`, which shows the unlock screen. `?add=1` on any screen opens the sheet once the Vault is unlocked, then the parameter is removed from the URL.

### The form

From the top, the way a Letterboxd log reads: what it cost, what it was, how you file it, then a short list of facts you tap to change.

1. **Amount**, large, with focus when the sheet opens, on phones too.
2. **Description** ("What was it?"). Typing two letters shows up to three matches from before, floating over the form so nothing moves, each with what it fills in and how often you used it ("Rides · Wants · Amex Gold · 23 times"). The first one's rest shows as grey text in the field, only while Description has focus, so after moving on the field shows exactly what will be saved.
3. **Log again** (new transactions): what you log most often in the last 60 days, as chips on one row that scrolls sideways and fades at the right edge (it never wraps, and never widens the sheet). One tap fills the description, tag, category, card and split, and moves to Amount if it is empty. Bills a recurring rule logs are left out. It goes at the first letter typed in Description, never on a tap elsewhere, so nothing moves under a tap.
4. **Tag**: the five tags you use most, on one row that scrolls sideways like Log again, with **More** pinned at the right end. A tag picked outside those five goes first in the row, and the picked chip scrolls into view (for example after Log again or More). **More** opens **Choose tag**: every tag, most used first, with search, each tag's usual category, and New tag. **New tag** on the Tag row creates one in place. `tests/e2e/transaction-sheet.spec.ts` checks both rows on a 320px phone.
5. **Counts as Wants · Change** (once a tag is picked, and when editing). Picking a tag sets its usual category: the most common one among its last ten uses (`tagCategoriesFromState`). **Change** picks one by hand, and a category picked by hand stays when the tag changes. A tag never used keeps the category as it is. Savings adds the Fund row.
6. **Details**, rows that show their value and open in place: **Date** (Today, Yesterday, or Pick a date, the phone's own date picker), **Card** (the cards, favourite starred, No card, New card), **Split** (a switch; on, it shows Your share and The rest), **Repeat monthly** (a switch, with the schedule), **Context** (opens the context picker; × removes it) and **Note**.

Moving through it:

- The iOS number pad has no Return key, so moving on from Amount is a tap on Description (or on a Log again chip).
- On Description, the keyboard key says **Next** until amount, description and tag are filled in, then **Done**.
  - Next takes the first match (the grey completion) with its setup.
  - It then closes the keyboard and scrolls the Tag row into view with a short highlight. If Amount is still empty, applying a setup focuses Amount instead.
  - Done saves, under the same rule as the save button: not while a save is running, while tags load, with an invalid repeat schedule, or (editing) with nothing changed. Every way of saving goes through one guard, so pressing Enter twice saves once.
- While the phone keyboard is up and another field has focus, the amount shrinks to one line (`AmountInput` `compact`) to leave room for Description and its matches. The keyboard counts as up when the visual viewport is more than 120px shorter than the window.
- **Split** turns the amount into **Amount you paid** and adds Your share and The rest; the save button stays off while Other amount is more than what you paid. See `docs/transactions.md`.
- The save button names the first empty required field ("Enter amount", "Add description", "Choose tag", from `missingField` in `transaction-editor-types.ts`); tapping it takes the person there. Once everything is in, it says what will be added: "Add · $12.50", or "Add · $6.25 your share" for a split. Editing says "Save Changes".
- Log again, the tag order and each tag's usual category come with the sheet's references (`getTransactionReferences`: `recentSetups`, `tagsByUse`, `tagCategories`), worked out from your own records in the browser. `npm run test:log-sheet` checks them, the button's words and the Date row's words.

Pages must not render `TransactionEditorForm` themselves; `npm run test:shared-transaction-sheet` enforces this.

On phones the nav (`components/layout/bottom-nav.tsx`, hidden from `lg` up) is a docked tab bar: edge to edge at the bottom, in the page colour (`--background`), with a hairline on top (`--mobile-nav-hairline`). It has no blur, shadow, rounding or chip behind the active tab. The active tab is shown by a darker colour and a heavier icon and label, plus `aria-current="page"`. Hovering a tab darkens it only under `@media (hover: hover)`: iOS keeps `:hover` on the last tab tapped, which would otherwise look active next to the real one. Five slots: Overview, Activity, Add, Insights, Settings. Add (named "Log transaction") stays in the middle as the one filled item, a small rounded square in the primary colour with an "Add" label. The bar's height is `--mobile-nav-height` (the row) plus the home-indicator area (`env(safe-area-inset-bottom)`), so the row sits above the indicator. Pages clear it with the shared `pb-mobile-nav` utility instead of reserving their own footer height. Trays and modals stay above it. `npm run test:mobile-nav` keeps the bar docked and free of glass, and `tests/e2e/mobile-nav.spec.ts` checks it sits flush at phone size without covering content.

## Responsive Confirmation Dialog / Tray

Use `components/ui/responsive-confirm-dialog.tsx` for destructive or confirm/cancel flows that should behave as:

- a bottom tray on mobile and iOS Home Screen web app mode
- a centered modal on desktop
- a fixed header and safe-area-aware footer
- a drag handle with swipe-to-dismiss on mobile
- guarded dismissal (close button, Cancel and swipe) while a destructive action is pending

Current users:

- Settings -> Cards remove confirmation
- Settings -> Tags remove confirmation
- Settings -> Recurring delete confirmation
- Settings -> Data import rollback confirmation

Never use native `window.confirm()` or `window.alert()`; they look out of place and cannot be styled. When the confirmation belongs to a dialog that is already open, confirm inside that dialog instead of stacking a second one:

- Edit Profile: Remove on a sign-in method turns that row into an inline confirm ("Cancel" / "Remove").
- Activity transaction detail: Delete turns the action row into an inline confirm ("Cancel" / "Delete transaction").

Use page-specific `DialogContent` or `SheetContent` directly only when the layout does not fit the header/body/footer model or when a component already has a specialized interaction contract.

## Notes

- Keep business logic in the page or feature component; `ResponsiveDialog` should only own layout, scroll, close, and mobile tray behavior.
- Keep destructive mutation logic in the page or feature component; `ResponsiveConfirmDialog` should only own presentation and dismissal behavior.
- Prefer passing existing footer actions into the shell instead of duplicating sticky footer classes.
- Prefer `mobileSize="compact"` for short create/edit/detail flows where the content would otherwise leave large empty vertical space.
- If a future iOS tray issue appears, fix it in `ResponsiveDialogFrame`; every tray picks it up.
- A tray form starts clean each time it opens. Reset it with `useResetOnOpen(open, subject, reset)` from `hooks/use-reset-on-open.ts`, not with an effect: it resets during render, so the first frame already shows the fresh form, and closing leaves the content in place while the tray slides away. `subject` (the fund, rule or purchase shown) resets it again if it changes while open.
- A value only the browser has (`navigator`, `localStorage`, `sessionStorage`) is read with `useClientValue(read, serverValue)` from `hooks/use-client-value.ts`: the server render and hydration get `serverValue`, later renders read the browser. It doesn't re-render when the value changes.

## Typed Amounts

Free-text money fields (Move money, the plan sheet's per-fund amount, Pay from a fund's statement total, the Review card's amount, onboarding's take-home pay) read what is typed with `parseTypedMoneyCents` (`lib/domain/financial/money.ts`). It accepts `$`, spaces, commas that group thousands (`1,250`, but not `12,50`, which would otherwise become 1250), a leading or trailing point (`.5`, `12.`) and at most two decimals, and nothing negative. Anything else is not read as a number: the field gets `aria-invalid` and shows `TYPED_MONEY_HINT` ("Enter an amount like 25 or 25.50."), and the action it feeds stays off, instead of quietly using a different amount. An amount in a raw record goes through `storedMoneyCents`, given both fields: records hold whole cents (`amount_cents`), or dollars as text (`amount: "12.50"`) when they were copied from the old server and not edited since. Never read `amount_cents ?? 0` directly: that makes an old record $0. Amounts already in the app's own form go through the strict `parseMoneyCents`, or `centsOrZero` where a missing or unreadable one counts as $0 in a total. The Add sheet's `AmountInput` takes digits only and needs neither.

## Color Themes

The primary colour and the Needs, Wants and Savings colours follow the person's color theme ([settings.md](settings.md#color-theme)). The surfaces follow it too: page, cards, popovers, borders and text. In `app/globals.css`, Sage is the plain `:root` and `.dark` values. Each other theme is a `:root[data-accent="…"]` block and a `:root.dark[data-accent="…"]` block; the extra `.dark` makes sure light values never win in dark mode. A theme sets only base colours: the surfaces (`--background`, `--foreground`, `--card`, `--popover`, `--muted`, `--muted-foreground`, `--accent`, `--border`), `--primary`, `--primary-foreground`, two accent text tokens and `--needs`, `--wants` and `--savings`.

Tokens that always equal another are declared once, in `:root, .auth-light`: `--card-foreground`, `--popover-foreground`, `--secondary-foreground` and `--accent-foreground` are `var(--foreground)`, `--secondary` is `var(--muted)`, `--input` is `var(--border)` and `--ring` is `var(--primary)`. A custom property resolves `var()` on the element that declares it, so on `<html>` they follow the active theme and mode, and inside `.auth-light` its own values. Don't set an alias in a theme or mode block (`npm run test:accents` fails); if a theme ever needs a different value, drop the token from the aliases first. There are no `--sidebar-*` or `--chart-*` tokens: nothing used them.

- `text-primary-strong`: accent text on a pale accent tint (`bg-primary/10`, `bg-primary/15`). In dark mode it equals `--primary`.
- `text-primary-on-inverse`: accent text on the snackbar (`bg-foreground`: dark in light mode, light in dark mode), such as Review's Undo and its check circle (`bg-primary-on-inverse text-foreground`). It reads at 4.5:1 on the snackbar in both modes.
- `bg-needs`, `bg-wants`, `bg-savings` and their tints: always through these tokens, never a hex value, so bars, dots and chips match the theme.

Use these tokens, never a hex value, for anything that should follow the theme (`bg-background`, `bg-card`, `border-border`, not `bg-white` or a Sage hex); `npm run test:accents` fails on the old Sage hex values. Success, warning and destructive stay fixed under every theme, and so do the sign-in and password reset screens (`.auth-light`), the app icon and the manifest. The browser `theme-color` follows the theme: `public/accent-boot.js` keeps it on the page colour, so a new theme also needs its light and dark page colours in that script's `PAGE` table. A new theme needs an id in `lib/theme/accents.ts` (with its light and dark swatches) and in `public/accent-boot.js` (with its page colours), both CSS blocks, and the same id accepted by the backend. `npm run test:accents` then checks its text and accent contrast on its own page and card, and that its categories are far enough apart, including with deuteranopia. With deuteranopia, red and green collapse, so a trio needs one blue-ish, one warm (yellow, orange or rose) and a third set apart by lightness.

## Date Helpers

Use shared helpers from `lib/date-filters.ts` for UI-facing date parsing and display instead of page-local `new Date(...)` formatting.

- Use `parseIsoDate` for strict `YYYY-MM-DD` values.
- Use `parseDateValue` when the backend can return either date-only or timestamp values.
- Use `parseMonthKey` and `formatMonthValue` for `YYYY-MM` month keys.
- Use `formatDateValue` and `formatDateTimeValue` for display strings so date-only values stay local-calendar-safe.
- Use `lib/month-labels.ts` for short words from month keys and date strings: `monthName` ("December"), `monthAbbr` ("Dec"), `monthAndYear` ("December 2026"), `dayShort` ("Dec 3"), plus `addMonths` and `ordinal`. Feature modules re-export these under their own names; don't add another month-name array.

This keeps month keys, transaction dates, import/export timestamps, and settings screens on one parsing path and avoids timezone drift from ad hoc browser parsing.

## Feature Structure

When a route grows beyond simple page orchestration, extract feature-local modules next to the route instead of keeping domain helpers and presentational sections inside `page.tsx`.

- Put shared presentational pieces in `_components/`.
- Put route-specific state loaders or async orchestration helpers in `_hooks/`.
- Put feature constants, pure helpers, and flow utilities in `_lib/`.

The route file should stay focused on composing state, handlers, and top-level layout.

## API Modules

Keep frontend API code split by domain under `lib/api/` instead of adding every endpoint to one file.

- Keep request, CSRF, blob/form-data, and error handling in a shared core module.
- Add domain modules such as `auth`, `profile`, `transactions`, `recurring`, or `import-export` for endpoint groups.
- Keep `lib/api/client.ts` as the stable composition layer that assembles the exported `apiClient`.

This keeps endpoint ownership clear and reduces churn when one feature area changes.

## Data Ownership and Mutation Refresh

- Backend-derived financial values are authoritative. Frontend code may format values and calculate temporary draft feedback, but should not recreate accounting, budget, Fund, Savings Plan, or closeout rules.
- Each feature should have an identifiable canonical read path. Keep endpoint ownership in `lib/api/` and keep page/feature loaders responsible for composing the data they present.
- A mutation should explicitly refresh the surfaces whose server state changed. Do not blanket-reload the application or introduce a global event bus for local changes.
- Transactions mutations preserve the current collection context: filters, search, sort, loaded page depth, and selected month/date state should survive edits and deletes where the current UX supports it.
- Mobile and desktop controls may render differently, but they must share state and semantics. URL parameters currently seed/deep-link selected transaction filters; the page-local filter model remains the active source of truth after initialization.
- Optional enrichment/reference data must not block the core action when the core response is available.
- Do not add shared server-state caching until repeated reads and affected-surface invalidation rules are demonstrated and documented.

## Privacy-Sensitive Frontend Behavior

- Render every amount the user sees through `<Amount>` (or `<AmountText>` for a text-or-element prop), and pass any `aria-label` or `title` that holds an amount through `label()` from `useHideAmounts()`, so Hide amounts covers it. Fields and CSV export stay unmasked. See [privacy.md, Hide amounts](privacy.md#hide-amounts).

- Do not add financial or user data to persistent browser storage without an explicit privacy/security design.
- Do not log authentication material, complete API payloads, transaction descriptions/notes, income, Fund names/balances, or Savings Plan data.
- Google's sign-in script is the only third-party script. It loads only where a Google button shows ([auth.md](auth.md#where-googles-script-loads)); never add one to the layout.
- Third-party telemetry on authenticated routes must be understood and intentionally approved before it is treated as privacy-safe.
