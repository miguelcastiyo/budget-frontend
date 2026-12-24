# Onboarding

Status: Current
Last reviewed: 2026-12-23

A new account starts from an invite, then sets up its Vault at `/onboarding`: a full-screen flow with no bottom nav. It asks for one thing that takes a minute (saving the recovery kit) and one choice (how to unlock). Nobody invents a passphrase unless they choose one.

## The invite

Access is invite-only. An invite link (`/invite/<token>`) redirects to `/sign-in?invite_token=<token>`, which loads the invite (`GET /auth/invitations/preview`) and shows the welcome screen:

- The Budget icon and "Welcome, Ana" (the first word of the name on the invite; "Welcome" without one).
- A card titled "Create your account": Google's own **Sign up with Google** button, "or", then **Email** (the invited address, read-only, with a lock), **Your name** (filled from the invite) and **Create a password** with Show/Hide and the line "This is how you sign in. Your password manager can save it." **Create account** stays disabled until there's a name and a password.
- Under the card: "Your amounts, notes and tags are encrypted on your device. We can't see them."

Google's button shows only when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set, and only once there's a name (the account needs one); with the name cleared, a plain button asks for it. Google must use the invited address; the backend refuses any other.

A refused invite (expired, already accepted, the wrong Google account, invalid) shows the reason at the top of the card. An invite that can't be loaded at all shows "We couldn't load this invitation" with a link back to sign in.

Creating the account, with a password (`POST /auth/invitations/accept-password`) or with Google (`accept-google`), signs in and goes straight to `/onboarding`. Browser tests: `tests/e2e/invite.spec.ts`.

## Getting there

An account in `vault_setup_required` is sent to `/onboarding`:

- from any page that would show the lock screen (`EncryptedVaultBoundary` redirects);
- from Privacy & Vault (`/settings/vault` redirects);
- from the Settings banner, whose **Set up** links here.

`/settings` itself stays reachable. An account that already has a Vault and isn't partway through setup is sent from `/onboarding` to Overview.

## Screens

1. **Only you can see your budget** (intro). What you see next to what the server stores, then three points: the server can't see the numbers, there's no bank connection, and it's easy to open. The third names this device's Quick Unlock ("After setup, Face ID unlocks it in a glance"), or says one passphrase opens it where Quick Unlock isn't available. **Get started**.
2. **Save your recovery kit** (1 of 3). Opening this screen creates the Vault on the device with a random placeholder passphrase that nobody sees (`createVault`). Nothing is sent yet. The kit card shows the email, today's date and the recovery key in 13 groups of 4.
   - **Download kit** saves `Budget recovery kit.pdf` (`lib/privacy/recovery-kit.ts`, a one-page PDF built by hand, with no library). On a phone or tablet it opens the share sheet (`navigator.share`) so the file can go to Files, Drive and so on; elsewhere it downloads.
   - **Print** prints the kit alone on a plain page. The page is rendered at the end of `<body>` with the class `recovery-kit-print`, and a print rule in `app/globals.css` hides everything else while it's there.
   - The card, the three buttons, the saved line and the print page are shared with **Make a new kit** in Privacy & Vault (`components/privacy/recovery-kit-panel.tsx`).
   - **Copy key** copies the key.
   - Any of the three shows a "Kit saved" / "Kit sent to print" / "Key copied" line with **Save again** (which repeats that action), and **Continue** replaces the three buttons. Back returns to the intro and throws the Vault away, so the next visit shows a new key.
   - **Continue** stores the Vault (`POST /me/vault`), then opens it with the keys already in memory (`adoptCreatedVault`). The kit only works from this point.
3. **How do you want to unlock?** (2 of 3). Two cards: Quick Unlock, named for the device and marked Recommended, or **A passphrase**. There's no Back here, because the Vault already exists.
   - **Turn on Face ID** (or Touch ID and so on) enrolls Quick Unlock (`enrollQuickUnlock`) and goes on to income. A cancelled prompt says it wasn't turned on and stays here.
   - With **A passphrase** selected, **Continue** goes to the next screen.
   - Where Quick Unlock isn't available, this screen is skipped.
4. **Create a passphrase** (2 of 3). One field, shown as typed, with a Hide button and two live checks: "12 or more characters" and "Not a common word or pattern" (`newPassphraseChecks`). **Save passphrase** replaces the placeholder's wrapper with one for their passphrase (`changePassphrase`) and goes on to income. **Use Face ID instead** goes back to the choice where Quick Unlock is available.

5. **What do you take home each month?** (3 of 3). One big **Monthly take-home pay** field, and **Your starting plan**: a 50 / 30 / 20 split of it into Needs, Wants and Savings, with the amounts. The field reads what is typed like every typed amount (`docs/ui-patterns.md`, Typed Amounts): "4,200" is $4,200, while "4.5.0" or "4.500,50" is marked invalid with the hint, leaves the plan at $0 and keeps **Finish setup** off. **Paid by the hour?** opens the full income form from Settings > Budget (`IncomeBreakdownForm`: hourly pay, extra income), carrying the take-home amount over only when it reads cleanly; **Change the split** opens the split (`BudgetAllocationForm`). **Finish setup** saves the plan as this month's budget (`saveBudget`) and goes to Overview; **Skip for now** goes to Overview without one.

The progress bar counts the kit, the unlock choice and income; the intro comes before it.

## Arriving on Overview

Finishing setup (either button on the income step) sets `budget.onboarding.finished` in `sessionStorage`. Overview clears it and says "You're all set. Your budget is private." once, in the snackbar.

### Get started

Overview's **Get started** card (under the month summary) lists four first steps: **Set your monthly budget**, **Log a purchase**, **Add bills that repeat** and **Bring in past spending**, with "N of 4 done". Each is worked out on the device from the Vault's records (`lib/onboarding/get-started.ts`), since the server can't see them:

- budget: any budget plan;
- purchase: a transaction they entered (not a posted bill or an import), or a capture waiting in Review;
- bills: any recurring item;
- past spending: an import that completed (not one that was undone), or an imported transaction.

A done step stays in the list, ticked and struck through. The others open the budget editor, the transaction sheet, Recurring (`?start=1`) and Import (`?start_import=1`).

It shows only to a new account by its own records: one whose first budget starts this month or last month, or that has no budget yet. Someone who has budgeted here for a while never sees it. It's hidden once all four are done, and for good by ×, which sets `onboarding_dismissed` (`PATCH /me/onboarding-state`) and the `budget-first-month-progress-dismissed` flag on this device. That flag was set by the first-run card Overview used to show, so people who dismissed that one don't see this one.

Choosing Quick Unlock leaves the placeholder passphrase in place. On another device, or if Quick Unlock stops working, the recovery kit opens the Vault and sets a passphrase: on the lock screen, **Use Vault passphrase**, then **Forgot passphrase? Use your recovery kit**, as the kit itself says. In Privacy & Vault, Change passphrase and Make a new kit confirm with Quick Unlock, so the placeholder never has to be known.

## Leaving partway

- Before **Continue** on the kit: nothing was stored. The next visit starts at the intro with a new key.
- After it: the flow saves `{ step: "unlock" }` in `localStorage` under `budget.onboarding.v1:<account id>`, and nothing else; after the unlock choice, `{ step: "income" }`. A reload while the Vault is still open (unlock grace) comes back to that screen. Saving a passphrase replaces the grace with a new one, so a reload at the income step comes back to income on that path too. Once it's locked, `/onboarding` clears that entry and goes to Overview, where the lock screen takes over.
- A reload on the unlock choice or the passphrase screen first shows **Enter your recovery key** (`ConfirmRecoveryKeyStep`). A Vault reopened from unlock grace has no copyable key, so it can't turn on Quick Unlock or replace the passphrase, and nobody knows the placeholder passphrase. The key from the kit just saved gets that copy back (`confirmWithRecoveryKey`), once; a wrong key says so and leaves the Vault open. The flow then shows the screen it was on.

The rules are in `lib/onboarding/flow.ts` (`resolveOnboardingStep`), checked by `npm run test:onboarding-flow`. The screens are in `components/onboarding/`. Browser tests: `tests/e2e/onboarding.spec.ts`.

## Device names

`quickUnlockName` guesses from the browser's description of itself: iPhone "Face ID", iPad "Face ID or Touch ID" (iPads come with either), Mac "Touch ID", Windows "Windows Hello", Android "fingerprint or face unlock", anything else "Quick Unlock". iPadOS Safari reports itself as a Mac, so a Mac with a touch screen counts as an iPad. Face ID is wrong on an iPhone SE, which has Touch ID; there's no reliable way to tell from the browser.
