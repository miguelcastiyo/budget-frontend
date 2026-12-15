# Settings

Status: Current
Last reviewed: 2026-12-12

`/settings` is the hub for everything that isn't a day-to-day screen. It is one column (`max-w-lg`) on every screen size. Each sub-page has its own doc: [settings-budget.md](settings-budget.md), [recurring.md](recurring.md), [settings-tags.md](settings-tags.md), [settings-contexts.md](settings-contexts.md), [settings-cards.md](settings-cards.md), [privacy.md](privacy.md), [settings-data.md](settings-data.md) and [settings-invites.md](settings-invites.md).

## Layout

- **Profile card**: avatar, name, then email and role ("Owner", "Admin" or "Member"). It opens the Edit profile tray (`components/settings/profile-edit-dialog.tsx`). A finished change there (Save changes, a verified email, a password or sign-in method added, changed or removed) closes the tray and says so in the snackbar. The line about the email coming from Google shows only on an account that signs in with Google and has no password.
- **Vault banner**: shown only when the Vault is locked or not set up (see below).
- **Planning**: Budget (`/settings/budget`), Recurring (`/recurring`).
- **Organize**: Tags, Contexts ("Trips, events, and projects"), Cards.
- **Privacy & data**: Privacy & Vault (`/settings/vault`), Import & export (`/settings/data`).
- **Account**: People (`/settings/invites`, owners only, "Invite people to use Budget"), Appearance, Log out.
- A closing line: "Your financial data is encrypted on this device before it's saved."

Every link row uses `SettingsRow` from `app/settings/_components/settings-row.tsx`: a 52 px row (60 px with a second line) with an icon, label, optional value and a chevron. Groups use `SettingsGroup`, which puts the group's name above a bordered card.

## Values beside the rows

While the Vault is unlocked, rows show a short value from `useSettingsSummary` (`app/settings/_hooks/use-settings-summary.ts`). The strings come from the pure helpers in `lib/domain/financial/settings-summary.ts`:

| Row | Value | Source |
| --- | --- | --- |
| Budget | "$9,100 · 50/30/20" in percent mode, "$9,100" in amount mode, "Not set" with no budget | `getBudgetResolution(current month)` |
| Recurring | "13 · $3,096/mo", or "None" | `getRecurringExpenses(current month)` |
| Tags, Contexts, Cards | the count, or "None" | `getTags`, `getContexts`, `getCards` |
| Import & export | "Last import Dec 3" (with the year when it isn't this year); blank with no imports | `getDataRuns(20)`, newest import that didn't fail |

All reads go to the unlocked Vault in the browser; the hub makes no backend calls for them. Each read is separate, so one that fails leaves only its own row blank. Device and invite counts are deliberately not shown: they would need backend calls on every visit.

## Privacy & Vault row

The row shows a pill and a second line from `useFinancialAuthority()`:

- Unlocked: "Unlocked" pill; "Quick Unlock on", "Quick Unlock off", or "Passphrase on this device" when the device can't use Quick Unlock.
- Locked: "Locked" pill, same second line.
- Not set up: "Set up" pill; "Not set up yet".

Nothing shows while the Vault state is loading.

## Locked Vault

`/settings` stays reachable while the Vault is locked (`EncryptedVaultBoundary` lets it through). Then:

- A banner says "Your Vault is locked · Unlock to see your numbers here". **Unlock** tries Quick Unlock when this device is enrolled; if that is cancelled, or Quick Unlock isn't enrolled, it opens the Vault tray (`VaultFlowDialog`, flow `unlock`). Other Quick Unlock errors show under the banner.
- Rows that read Vault data show a lock icon instead of a value. They still open; the sub-page shows the usual locked view.
- With no Vault yet, the banner says "Set up your Vault" and links to `/settings/vault`.

## Appearance

A System / Light / Dark segmented control (`SegmentedControl`: `aria-pressed` buttons in a group named "Appearance"). With System selected, the row says "Matches this device (light)" or "(dark)". Choosing an option updates the profile right away, saves it with `PATCH /me/preferences`, and puts the previous choice back with an error message if the save fails. `AuthProvider` applies the stored theme through `next-themes`.

## Tests

- `npm run test:settings-summary`: the row values.
- `tests/e2e/settings.spec.ts` (in `test:e2e:ui`): links and values when unlocked, a new card counted, the locked banner and passphrase unlock, Appearance saving and rollback, People for owners only.
