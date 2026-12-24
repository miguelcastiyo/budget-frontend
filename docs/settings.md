# Settings

Status: Current
Last reviewed: 2026-12-22

`/settings` is the hub for everything that isn't a day-to-day screen. It is one column (`max-w-lg`) on every screen size. Each sub-page has its own doc: [settings-budget.md](settings-budget.md), [recurring.md](recurring.md), [settings-tags.md](settings-tags.md), [settings-contexts.md](settings-contexts.md), [settings-cards.md](settings-cards.md), [privacy.md](privacy.md), [settings-data.md](settings-data.md) and [settings-invites.md](settings-invites.md).

## Layout

- **Profile card**: avatar, name, then email and role ("Owner", "Admin" or "Member"). It opens the Edit profile tray (`components/settings/profile-edit-dialog.tsx`). A finished change there (Save changes, a verified email, a password or sign-in method added, changed or removed) closes the tray and says so in the snackbar. The line about the email coming from Google shows only on an account that signs in with Google and has no password.
- **Vault banner**: shown only when the Vault is locked or not set up (see below).
- **Planning**: Budget (`/settings/budget`), Recurring (`/recurring`).
- **Organize**: Tags, Contexts ("Trips, events, and projects"), Cards.
- **Privacy & data**: Privacy & Vault (`/settings/vault`), Import & export (`/settings/data`).
- **Account**: People (`/settings/invites`, owners only, "Invite people to use Budget"), Appearance, Color theme, Log out.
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
- With no Vault yet, the banner says "Set up your Vault" and its **Set up** opens the setup flow (`/onboarding`, see [onboarding.md](onboarding.md)). `/settings/vault` sends such an account there too.

## Appearance

A System / Light / Dark segmented control (`SegmentedControl`: `aria-pressed` buttons in a group named "Appearance"). With System selected, the row says "Matches this device (light)" or "(dark)". Choosing an option updates the profile right away, saves it with `PATCH /me/preferences`, and puts the previous choice back with an error message if the save fails. `AuthProvider` applies the stored theme through `next-themes`.

### Color theme

Under Appearance, a Color theme row (`components/settings/accent-picker.tsx`) offers five themes as `aria-pressed` buttons in a group named "Color theme". Each button shows, in the current light or dark mode, the theme's primary colour with three small Needs, Wants and Savings dots under it, then the name and a mood word. Its accessible name is "Ocean, Focused" and so on. In code and on the profile a theme is still called an accent (`appearance.accent`).

| id | Name | Mood | Primary | Needs | Wants | Savings |
|---|---|---|---|---|---|---|
| `sage` (default) | Sage | Calm | sage | olive | amber | slate |
| `ocean` | Ocean | Focused | blue | blue | apricot | forest |
| `teal` | Teal | Fresh | teal | teal | gold | indigo |
| `plum` | Plum | Cozy | plum | plum | mustard | forest |
| `ink` | Ink | Minimal | charcoal | slate | amber | blue |

- **What a theme changes.** The primary family (buttons, focus rings, the active tab, the Add button and the accent text tokens), plus the Needs, Wants and Savings colours wherever they appear: the Insights bars, the Activity summary, budget and plan cards, category dots, chips and tints. Needs follows the primary, Wants is always a warm complement and Savings a third hue. Success, warning and destructive never change, so no primary is red, orange or amber and no category is red. The themes live in `lib/theme/accents.ts`; their colours live in `app/globals.css` (see [ui-patterns.md](ui-patterns.md#color-themes)).
- **Where it is saved.** It is per person: it is stored on the profile as `appearance.accent` and saved with `PATCH /me/preferences`, like the light or dark setting, and set back with an error if the save fails. A response without `accent`, or with a different value, also counts as a failed save ("Couldn't save your color theme"): that is how a backend that predates themes answers. A profile without `accent` shows Sage.
- **Applying it.** `AuthProvider` applies the profile's theme as `data-accent` on `<html>` (none for Sage) and caches it in `localStorage["budget.accent"]`. On a reload, `public/accent-boot.js`, loaded from `<head>`, applies the cached theme before first paint, so the page doesn't flash Sage. A new device shows Sage until the profile loads.
- **Brand surfaces stay Sage.** Signing out, or a session that ends with a 401, clears the theme and its cache, so the sign-in screen on a shared device is Sage. Password reset (`.auth-light`), the app icon and the manifest are always Sage.

## Tests

- `npm run test:settings-summary`: the row values.
- `tests/e2e/settings.spec.ts` (in `test:e2e:ui`): links and values when unlocked, a new card counted, the locked banner and passphrase unlock, Appearance saving and rollback, Color theme saving (primary and category colours), restoring on reload, rollback (a failed save and a dropped key) and clearing on sign-out, People for owners only.
- `npm run test:accents`: every theme sets the primary family and the Needs, Wants and Savings trio in light and dark, matching the picker's swatches; button text reads at 4.5:1; each category stands out from the card at 3:1; the three categories stay far apart from each other (also with deuteranopia) and from the overspent red; Savings label text reads at least as well as Sage's; success, warning and destructive never change; the boot script knows the same ids; and no hard-coded Sage text colour is left.
