# Frontend privacy architecture

The frontend supports Vault setup and encrypted client-owned financial
authority. The mode is
selected from the backend privacy status and is applied consistently through
`FinancialAuthorityProvider`.

## FinancialAuthorityProvider

`components/privacy/financial-authority-provider.tsx` is mounted inside the
authenticated app shell. It reads `GET /me/privacy` and maps the backend state
to these client modes:

| Client mode | Backend state | Behavior |
| --- | --- | --- |
| `setup` | `vault_setup_required` | Financial features remain blocked until Vault setup completes. |
| `encrypted` | `encrypted` | The browser-owned encrypted authority handles financial reads and writes. |

When the mode is not `encrypted`, the provider clears the encrypted authority
and locks the Vault. It also installs the mode in the shared routing guard so
legacy financial mutations cannot bypass the privacy boundary.

## Vault lifecycle

`VaultManager` owns the in-memory `CryptoKey` and has `locked`, `unlocking`,
`unlocked`, and `error` states.

1. Setup (`/onboarding`, see [onboarding.md](onboarding.md)) generates the
   Vault key, passphrase wrapper, and recovery wrapper in the browser. The
   passphrase wrapper starts with a random placeholder passphrase that nobody
   sees.
2. The recovery kit screen shows the recovery key as a kit to download (a PDF
   built on the device), print or copy. Saving it one of those ways unlocks
   Continue. Afterwards the person turns on Quick Unlock, keeping the
   placeholder, or sets their own passphrase, replacing its wrapper.
3. The backend receives wrapped-key material and safe profile metadata, never
   the raw Vault key, passphrase, or recovery key. Once the backend accepts
   the Vault, the browser opens it with the keys it just made
   (`adoptCreatedVault` in the authority provider): the user isn't asked for
   the passphrase they just chose, and unlock grace starts as after any unlock.
4. An encrypted account unlocks with the passphrase or recovery key. Recovery
   unlock requires a new passphrase, replacing the passphrase wrapper around
   the same Vault key.
5. Changing the passphrase or making a new recovery kit replaces only that
   wrapper. A wrapper change needs an extractable copy of the Vault key
   (`wrappingKeyForChange` in the authority provider). A passphrase or recovery
   unlock keeps one in `VaultManager`. After a Quick Unlock or an unlock grace
   reopen there is none, so the change asks for Quick Unlock again and uses the
   one-time copy it unwraps; without Quick Unlock it asks for the passphrase.
   With the Vault open, that passphrase only gets the copy back
   (`confirmWithPassphrase`), so a wrong one leaves the Vault open; a locked
   Vault is unlocked with it. Setup, where nobody knows the placeholder
   passphrase, asks for the recovery key instead (`confirmWithRecoveryKey`, see [onboarding.md](onboarding.md)).
   Nothing keeps an extractable copy after a Quick Unlock, with one exception:
   turning Quick Unlock off (below).
6. Turning Quick Unlock on wraps the Vault key for the new credential, so it
   needs the copy too. Turning Quick Unlock off revokes the only credential
   that could give it back, so when there is no copy, turning off asks Quick
   Unlock one last time and keeps the copy in `VaultManager` until the Vault
   locks, as a passphrase unlock does (`turnOffQuickUnlock` in
   `lib/privacy/quick-unlock-turn-off.ts`, `VaultManager.keepWrapKey`). A
   cancelled or failed prompt still turns Quick Unlock off. Turning it on again
   with no copy (after a reload, or when that prompt was cancelled) asks for the
   passphrase or recovery key in place (`ConfirmVaultKeyDialog`,
   `confirmWithPassphrase` or `confirmWithRecoveryKey`). A wrong entry leaves
   the open Vault as it was, unlike `unlock`, which locks it.
7. Locking clears the runtime key and removes the active encrypted authority.
   Privacy & Vault settings has **Lock now**, which also ends unlock grace on
   the device and the server.

The provider locks during unauthenticated state, provider unmount, failed
unlock/bootstrap, and explicit sign-out/lock flows. Raw secrets are cleared
from the relevant form state after successful operations. The encrypted
record store is an in-memory `Map`; it is not persisted to localStorage,
sessionStorage, IndexedDB, Cache Storage, or a service-worker cache. The only
Vault material written to the device is the unlock-grace wrapped key described
below.

## Client financial authority

After unlock, `EncryptedFinancialAuthority` bootstraps encrypted records and
rehydrates them into the transport-independent financial domain state. The
provider routes encrypted reads and mutations for:

- Transactions and transaction-linked Fund ledger entries;
- Funds and Fund details;
- Budget settings;
- Tags, Contexts, and Cards;
- Recurring expenses;
- Savings Plans;
- Month Closeouts;
- Overview and Insights derived values; and
- encrypted data screens.

These operations use pure client financial-domain functions over decrypted
runtime state. The server does not calculate or search the financial meaning
of encrypted records. While the Vault is locked, encrypted financial UI is
blocked rather than falling back to legacy routes.

The shapes these reads return and the commands accept (transactions, funds,
budgets, closeouts, insights, CSV import and so on) are typed in
`lib/domain/financial/app-types.ts`. They exist only in the browser.
`lib/api/types.ts` holds only what crosses the wire unencrypted: auth,
profile, preferences, setup status, Vault metadata, invites and errors.

## Plain text you choose to take out

Two things on Settings > Import & export turn decrypted data into plain text, only when you ask, on this device:

- **Export** downloads transactions as a CSV.
- **Copy for AI** copies, or downloads as Markdown, a snapshot of your budget to paste into an AI assistant (see `docs/settings-data.md`, "Copy for AI").

Neither sends anything to Budget's servers, and both say plainly that the result isn't encrypted. What you then paste or upload goes to that service under its own terms, so the snapshot keeps what it shares small: no record or account IDs, notes off by default, and a scope you choose (3 months to this calendar year, or one context).

## Encrypted sync

On bootstrap, the authority requests `/me/encrypted-records/sync` in cursor
order, decrypts each envelope with the runtime key, removes tombstones, and
rehydrates the complete client state. The local store tracks the sync cursor
and decrypted records only in memory.

Mutations encrypt a source record with its family, schema version, source ID,
and data, then send opaque envelopes to the backend. Updates and tombstones
use the current record revision as the optimistic-concurrency expectation.
Cross-domain commands use the batch endpoint so related creates, updates, and
tombstones commit together. The local store is updated only after the server
accepts the mutation.

## Record compatibility

The reader accepts spellings written by earlier clients: family aliases (for example `budget_settings` for `budget_version`) and camelCase field names in `lib/privacy/encrypted-records/adapters.ts`, and older amount, date and budget field names in `lib/privacy/encrypted-authority/rehydrate.ts`. Writers always use the canonical family, snake_case fields and a `*_v1` schema version. Unknown families and other schema versions are rejected, so an older client stops at unlock rather than misreading new records.

Records are never rewritten to the canonical form. Removing an alias means a Vault still holding records in that spelling stops unlocking, so keep an alias unless you know no Vault has such records.

## Runtime memory boundary

While unlocked, decrypted financial data necessarily exists in JavaScript
memory and the rendered DOM. This is runtime exposure, not durable storage.
The browser also holds the usable Vault key in memory. A browser extension,
compromised device, or malicious future JavaScript deployment could capture
secrets or plaintext while the account is unlocked.

## Quick Unlock

Quick Unlock is an optional convenience method for the existing Vault. When
enabled, the current authenticated device can explicitly request device
verification to recover the existing Vault key locally. It does not create an
account session, replace the Vault passphrase or recovery key, change the
financial encryption format, or persist the decrypted Vault key.

Runtime destruction or refresh leaves the Vault locked unless unlock grace
reopens it (below). Otherwise an approved unlock method is required: Quick
Unlock when enrolled and available, the Vault passphrase, or the existing
recovery flow. Quick Unlock status is scoped
to the current Budget device authorization and can be revoked from Privacy &
Vault settings.

Its passkey lives in the device's built-in authenticator (Touch ID, Face ID,
Windows Hello). `lib/privacy/quick-unlock.ts` sends the WebAuthn hint
`client-device` when creating and using it, and limits unlock to the
`internal` transport, so browsers go straight to the fingerprint or face prompt
and never offer a phone QR code, which could not hold this device's passkey.
Browsers report "no passkey for this site on this device" the same way as a
cancel, so after a cancelled Quick Unlock the lock screen suggests turning
it on again for this device. The lock screen's button and that hint use the
device's name for it ("Unlock with Face ID", "No Face ID prompt?"), or plain
"Quick Unlock" where the name isn't known (`lib/privacy/quick-unlock-ui.ts`). In Chrome on a Mac the passkey may be
stored in the Chrome profile, Google Password Manager, or iCloud Keychain; if
Chrome later cannot reach it, re-enabling Quick Unlock creates a new one.

Quick Unlock needs the passkey's PRF output. If it is missing when turning
Quick Unlock on (`QUICK_UNLOCK_PRF_UNAVAILABLE`), the browser likely lacks PRF
support, and the message suggests Safari or the installed app. If it is missing
at unlock (`QUICK_UNLOCK_PRF_MISSING`), this browser already returned one at
setup, so the cause is elsewhere, usually server PRF inputs that don't match
the passkey. The message then says Quick Unlock confirmed it's you but couldn't
open the Vault, and points to the passphrase, not to another browser.
`scripts/test-quick-unlock-errors.cjs` (`npm run test:quick-unlock-errors`, part
of `npm test`) covers both paths.

The frontend must not log authentication material, complete API payloads,
transaction descriptions or notes, income, Fund names or balances, Savings
Plan data, session identifiers, Vault keys, recovery keys, or decrypted
financial records.

## Unlock grace

iOS often discards a backgrounded home-screen web app, so returning after a few
seconds reloads the page and loses the in-memory Vault key. Unlock grace lets a
reloaded page reopen the Vault without unlocking again, if the user was away
for less than the server's idle timeout (default 10 minutes) and the last real
unlock was less than its maximum age ago (default 12 hours).

It is a split key (`lib/privacy/unlock-grace.ts`):

- After a successful passphrase, recovery key, or Quick Unlock unlock, and
  after a new passphrase is saved (setup or Change passphrase), the client
  asks the server for a per-session `grace_key`, wraps the Vault key with
  it (AES-KW), stores `{account_id, vault_id, grace_id, wrapped_vault_key}` in
  IndexedDB (`budget-vault` / `unlock-grace`), and discards `grace_key`.
  Wrapping needs an extractable copy of the Vault key for that one call: the
  passphrase and recovery paths already hold one in `VaultManager`; Quick Unlock
  unwraps a one-time extractable copy that is dropped after wrapping.
- On page load, before the lock screen, the provider redeems the stored grace.
  The server returns `grace_key` only for the same live session within the idle
  timeout and maximum age, judged by its own clock. The client unwraps a
  non-extractable runtime key and bootstraps as usual. A refusal, a mismatched
  account or Vault, an unwrap failure, or any other error removes the stored
  grace and shows the normal lock screen.
- While the page is visible, the client reports activity every 60 seconds and
  when the page becomes visible. It sends nothing while hidden, so the idle
  timeout measures time away. A refused activity removes the stored grace; the
  Vault stays unlocked in memory until the page goes away.

The device never stores `grace_key` and the server never receives the wrapped
Vault key, so neither half alone recovers the Vault key. The device half is
removed on Lock now, sign-out, session loss (401), account switch, and Vault
passphrase change or a new recovery kit; Lock now also ends the server grace.
A passphrase change then starts a new grace on the device that made it, since
saving the passphrase counts as an unlock; a new recovery kit does not.
A page load that cannot reach the server (no network, a server error) is not a
sign-out: the app shows "Can’t reach Budget right now" with **Try again**, keeps
the session and the device half, and reopens the Vault from grace once the retry
loads the account (`AuthProvider` `loadFailed`, `AuthGate`).

Signing in then loads the rest of the account (profile, setup status and
sign-in methods) through `refreshProfile`, so "Confirm your sign-in", asked
before some Vault steps, offers the account's methods without a reload. If that
follow-up fails, the sign-in still counts: the page never says "Unable to sign
in" for an account that is signed in.
Sign-out, device removal, password reset, account deletion, and session expiry
end it on the server.

The provider exposes `unlockGraceMinutes`: while grace is on, the server's idle
timeout from the grace grant, in minutes; otherwise null. Privacy & Vault uses it
for "Stays unlocked if you're back within 10 minutes".

Trade-off: within the window, someone holding the unlocked, signed-in device can
reopen the Vault without Quick Unlock. That is the same exposure as the page
still being in memory. If the server has the feature disabled, creation fails
silently and reloads use the normal lock screen. Grace calls never raise the
global error dialog.

## Recovery key format

The recovery secret is 32 random bytes. The user sees it as 52 Crockford
base32 characters (`0-9` and `A-Z` without `I`, `L`, `O` and `U`) in 13 groups
of 4, for example `7K2M-QX9P-…`; `lib/privacy/recovery-key.ts` converts both
ways. Copy copies that same text.

Reading it back forgives what people do when they type it: any case, spaces or
dashes in any place, `O` for `0`, and `I` or `L` for `1`. The raw base64url
secret (43 characters) is also accepted.

Codes saved before this format were the base64url secret with its own `-`
characters removed and display dashes added, so a hand-copied one lost real
characters. For those, unlock tries the reading with up to 3 `-` put back
(`LEGACY_MAX_MISSING_DASHES`, about 99.6% of old codes) and lets the AES-KW
integrity check pick the right one. The worst case is about 12,000 tries,
under half a second. A pasted old code still works directly.

## Recovery and cross-device behavior

The recovery key is a separate browser-generated unlock path, not an account
sign-in credential. If both the Vault passphrase and recovery kit are lost,
the service and operator cannot recover encrypted financial data.

A new device starts without the runtime key and must authenticate, retrieve
Vault metadata, and unlock locally with the passphrase or recovery key. After
unlock, it downloads encrypted changes, decrypts them in memory, and rebuilds
the same client financial state. Mutations from one device become available to
another through the encrypted sync cursor and change log.

Signing in or resetting the normal account credential does not unlock the
Vault. Authentication recovery and Vault recovery are separate; Vault recovery
uses the user's recovery key and requires a new passphrase. A passphrase
wrapper uses PBKDF2-HMAC-SHA-256. New wrappers use 600,000 iterations; unlock
uses the count stored with the wrapper and refuses one outside 600,000 to
5,000,000, the range the backend accepts. A database copy can still be used
for offline guesses. New passphrases reject obvious common words and repeated
patterns, while protection still depends partly on passphrase entropy.

Passphrase and recovery key rotation replaces only the selected wrapper around
the same Vault key. The old credential stops working against the live account,
but historical snapshots may retain old wrapper material until the verified
seven-snapshot retention boundary expires. Rotation is not historical-copy
erasure.

Locking or revoking a device prevents future authenticated sync. It does not
claim to erase plaintext or secrets that the device already learned.

Signing out ends the current session but does not remove the Budget device or
disable Quick Unlock. Removing a device is stronger: it revokes all sessions
and Quick Unlock authorization associated with that device. Budget cannot erase
a Vault key already resident in an offline browser or delete a platform
credential from Apple, iCloud Keychain, or another credential manager.

## Settings pages

### Privacy & Vault (`/settings/vault`)

- **Status card** (`data-testid="vault-status"`, a visually hidden "Vault status" heading):
  - **Unlocked:** "Unlocked on this device", with a **Lock now** button. The line under it reads "Stays unlocked if you're back within N minutes" while unlock grace is on, or "Locks when you close or reload this page" when it isn't.
  - **Locked:** "Locked", with an **Unlock** button. It opens the unlock tray, which keeps the "Forgot passphrase? Use your recovery kit" link.
- **How you unlock:**
  - **Quick Unlock** is a switch labelled with what the device calls it (`useQuickUnlockName`: "Face ID" on an iPhone, "Touch ID" on a Mac and so on; see [onboarding.md](onboarding.md)). Turning it on starts setup straight away, and turning it off asks first ("Turn off Face ID?"). When the Vault holds no copyable key (opened with Face ID, or reopened from unlock grace), that confirmation says "You'll confirm with Face ID one last time, so you can turn it back on without your passphrase", and Turn off then asks for Face ID before turning it off. Turning it on with no copyable key opens **Turn on Face ID**: "Enter your Vault passphrase to turn on Face ID on this device", with "Use your recovery kit instead"; setup then starts by itself. Either direction can also ask you to confirm your sign-in, and the change then runs again once. The row has a second line only when the switch can't be used ("Not available on this device", or "Unlock your Vault to change this" while the Vault is locked) or while it's busy.
  - **Passphrase** ("Change") opens the change-passphrase sheet. When Quick Unlock is on, it confirms with Quick Unlock (named for the device, such as "Face ID") instead of the current passphrase, with "Use your current passphrase instead" to switch. That lets someone who chose Quick Unlock during setup, and never saw the placeholder passphrase, set one. A wrong current passphrase says "That passphrase didn't match. Check it and try again." and the Vault stays unlocked.
  - **Recovery kit** ("Make a new kit") opens the same kit as setup (`components/privacy/recovery-kit-panel.tsx`): a new key made on the device, with Download kit, Print and Copy key. **Use this kit** appears once the kit is saved one of those ways, and only then is the new recovery wrapper sent (`PUT /me/vault/recovery`); closing the tray first leaves the current kit working. If the change needs the passphrase (see step 5 above), the tray asks for it; a wrong one gets the same "didn't match" message and leaves the Vault unlocked.
  - All of these are one tray, `VaultFlowDialog` (`components/privacy/vault-recovery-panel.tsx`), with its button pinned at the bottom. A finished change closes it and the snackbar says "Passphrase changed", "New recovery kit saved" or "Vault restored. Your new passphrase is ready."
- **Devices** shows the number of devices signed in now, from `GET /me/devices`. It is the page's only backend call.
- **On this device:** three switches for [Hide amounts](#hide-amounts): Hide amounts, Start with amounts hidden, and Hide when you leave Budget. A line under them says that hiding amounts changes only the screen on this device, and that Lock now is what protects your data.
- **How your privacy works:** three points on the page (Encrypted here; Only you hold the keys; Lose both, lose the data).
- **No Vault yet:** the page shows the setup flow under the same header.

### Devices (`/settings/vault/devices`)

- **This device:**
  - The device you're using, with a "This one" pill and "Active now · Quick Unlock on" or "passphrase only".
  - Its button reads **Sign out** (named "Sign out of this device"), and its sheet is "Sign out of this device?".
- **Other devices:**
  - Every other device that can still unlock the Vault, newest first: signed in now, or signed out with Quick Unlock still on (removing it turns that off).
  - Each shows "Last used Dec 12" or "Session expired", then the Quick Unlock part.
  - With none, the group says "You're not signed in anywhere else."
- **Signed-out sessions:**
  - All other sessions sit behind "Show N signed-out sessions".
  - They're read-only, showing "Signed out Dec 1" or "Expired Nov 3".
- **Remove sheet:**
  - The device name and when it was last used, then three lines: whether it's signed out and its Vault locks, whether Quick Unlock on it stops working (or that it will need the passphrase), and that your Vault, passphrase and recovery kit don't change.
  - The button reads "Remove {name}", or "Sign out of this device" for this one.
  - The server may ask you to confirm your sign-in first. The removal then runs again once.
  - Removing another device says "Removed {name}" in the snackbar. Signing out this one locks the Vault and signs out.
- **Device names** come from the server (`label`). It knows only "Safari on iPhone", "Safari", "Chrome on desktop", "Native app" and "Web browser".

The pure rules (status line, device groups and every line of text) are in `app/settings/vault/_lib/vault-view.ts`.

### Tests

- `scripts/test-vault-view.cjs` (`npm run test:vault-view`, part of `npm test`).
- `tests/e2e/privacy-vault.spec.ts` (in `test:e2e:vault`) covers:
  - the status card and the grace minutes;
  - the rows;
  - the device count;
  - the privacy points;
  - Lock now, then Unlock.
- `tests/e2e/devices.spec.ts` covers:
  - removing a device, including the sign-in confirm;
  - expired devices that still have Quick Unlock;
  - the groups and signed-out sessions;
  - the remove sheet for this device.
- `scripts/test-vault-key-confirm.cjs` (`npm run test:vault-key-confirm`, part of `npm test`) covers keeping the copy when turning Quick Unlock off (including a cancelled prompt and a refused turn-off) and getting it back with the passphrase without locking the Vault.
- `tests/e2e/privacy-vault.spec.ts` fakes a platform authenticator whose prompts are cancelled. It covers: turning off asks Quick Unlock once and still turns off; turning on with no copyable key asks for the passphrase or recovery key in place, rejects a wrong one with the Vault still open, then starts setup. It also covers a wrong current passphrase in Change passphrase and in the new-kit passphrase step: the message shows, the Vault stays unlocked, and a new kit and a passphrase change then go through.
- A real Face ID, Touch ID or Windows Hello prompt can't run in headless browsers, so turning Quick Unlock off and on again end to end is checked by hand.

## Hide amounts

Hide amounts swaps every amount on screen for "••••", for when someone can see your screen (public transport, sharing a screen). It changes only what the screen shows, on this device. It is not protection: the data stays unlocked in memory. Lock now is what protects your data.

- **Turning it on:** the eye button on Overview and Insights (right of the month) and on Activity (right of the month arrows), or the **Hide amounts** switch in Privacy & Vault. All three are the same setting.
- **Saved per device**, in `localStorage` under `budget.hide-amounts` as `{ hide, startHidden, hideOnLeave }`, all off by default. It holds no financial data. Tabs on the same device follow each other through the `storage` event.
- **Start with amounts hidden:** each time Budget opens (a full page load), amounts start hidden.
- **Hide when you leave Budget:** when the page goes to the background (`visibilitychange` to hidden, or `pagehide`), amounts are hidden again.
- **Peek:** press and hold a hidden amount (350 ms) to see it; let go and it hides again. A peek doesn't count as a tap, so the row around it doesn't open. A quick tap still opens it.

What stays visible:

- signs ("-", "+") in front of an amount, so you can still see which way it moved;
- percentages, counts, names and dates;
- bar lengths in charts;
- the numbers in fields while you edit (the amount field of a transaction shows the real number);
- CSV export and Copy for AI, which are unchanged.

### How it works

- `lib/privacy/hide-amounts.ts` holds the pure rules. Every amount Budget shows starts with `$` and a digit (`$1,234.56`, `$45`, `$1.2k`), and `AMOUNT_PATTERN` matches exactly that. A comma is part of the amount only with three digits after it, and a period only with a digit after it, so sentence punctuation stays outside.
- `components/privacy/hide-amounts-provider.tsx` (`HideAmountsProvider` in `app/layout.tsx`) reads the setting on mount, before the Vault unlocks, and gives `useHideAmounts()`: `{ hidden, settings, setHidden, updateSettings, label }`.
- Masking happens where text is rendered, never in the formatters, because CSV export and fields use them too:
  - `<Amount>{text}</Amount>` (`components/privacy/amount.tsx`) renders text that holds amounts: a single amount or a whole sentence. While hidden, each amount becomes "••••" with "amount hidden" for screen readers (`data-hidden-amount` on the wrapper).
  - `<AmountText>` does the same for a prop that may be text or an element. The responsive dialog and confirm dialog use it for their title and description.
  - `label(text)` masks amounts in an `aria-label` or `title` ("Funds, amount hidden across 1 active").
- New screens that show an amount must render it through one of these. `tests/e2e/hide-amounts.spec.ts` walks every screen with amounts hidden and fails on any `$` and digit in text, `aria-label`, `title`, `aria-valuetext` or `aria-description`, outside fields.

### Tests

- `scripts/test-hide-amounts.cjs` (`npm run test:hide-amounts`, part of `npm test`): the pattern, splitting, label masking, reading saved settings, and opening hidden.
- `tests/e2e/hide-amounts.spec.ts` (in `test:e2e:ui`):
  - the sweep of every screen;
  - the eye, and the setting lasting after a reload;
  - press and hold;
  - fields and CSV export keeping real numbers;
  - the Settings switches, start hidden and hide on leave.
