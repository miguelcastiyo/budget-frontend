# Settings

Status: Current
Last reviewed: 2026-12-22

`/settings` is the hub for everything that isn't a day-to-day screen. It is one column (`max-w-lg`) on every screen size. Each sub-page has its own doc: [settings-budget.md](settings-budget.md), [recurring.md](recurring.md), [settings-tags.md](settings-tags.md), [settings-contexts.md](settings-contexts.md), [settings-cards.md](settings-cards.md), [privacy.md](privacy.md), [settings-data.md](settings-data.md) and [settings-invites.md](settings-invites.md).

## Layout

- **Profile card**: avatar, name, then email. Roles show in People, not here. It opens the Edit profile tray (`components/settings/profile-edit-dialog.tsx`). A finished change there (Save changes, a verified email, a password or sign-in method added, changed or removed) closes the tray and says so in the snackbar. The line about the email coming from Google shows only on an account that signs in with Google and has no password.
- **Vault banner**: shown only when the Vault is locked or not set up (see below).
- **Planning**: Budget (`/settings/budget`), Recurring (`/recurring`).
- **Organize**: Tags, Contexts ("Trips, events, and projects"), Cards.
- **Privacy & data**: Privacy & Vault (`/settings/vault`), Import & export (`/settings/data`).
- **Account**: People (`/settings/invites`, owners only), Appearance (opens a tray, see below), Log out.
- A closing line: "Your financial data is encrypted on this device before it's saved."

Every link row uses `SettingsRow` from `app/settings/_components/settings-row.tsx`: a 52 px row (60 px with a second line) with an icon, label, optional value and a chevron. A row that opens a tray instead of a page (Appearance) takes `onClick` in place of `href` and is a button. Groups use `SettingsGroup`, which puts the group's name above a bordered card.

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

The row shows a pill from `useFinancialAuthority()`, with no second line: "Unlocked", "Locked", or "Set up" when there's no Vault yet. How the Vault unlocks is one tap away.

Nothing shows while the Vault state is loading.

## Locked Vault

`/settings` stays reachable while the Vault is locked (`EncryptedVaultBoundary` lets it through). Then:

- A banner says "Your Vault is locked · Unlock to see your numbers here". **Unlock** tries Quick Unlock when this device is enrolled; if that is cancelled, or Quick Unlock isn't enrolled, it opens the Vault tray (`VaultFlowDialog`, flow `unlock`). Other Quick Unlock errors show under the banner.
- Rows that read Vault data show a lock icon instead of a value. They still open; the sub-page shows the usual locked view.
- With no Vault yet, the banner says "Set up your Vault" and its **Set up** opens the setup flow (`/onboarding`, see [onboarding.md](onboarding.md)). `/settings/vault` sends such an account there too.

## Appearance

One row in Account, with what is on beside it ("Midnight · System"). It reads the profile, so it shows while the Vault is locked too. It opens the Appearance tray (`components/settings/appearance-dialog.tsx`, a compact `ResponsiveDialog`), which holds:

- **Light or dark**: System, Light and Dark, each with an icon (`SegmentedControl`: `aria-pressed` buttons in a group named "Light or dark"). In this tray the control's track and raised segment have their own colours: a tray is in the page colour, like the control's usual pressed segment, which would look sunken.
- **Color theme**: the four themes (below).
- **A sample bar** in the current theme's Needs, Wants and Savings colours, hidden from screen readers.

There is no Save button. A choice updates the profile right away, saves it with `PATCH /me/preferences`, and is put back with an error message if the save fails. The message shows in the tray and goes when the tray closes; if the tray was closed before the save failed, it shows at the top of Settings. `AuthProvider` applies the stored light or dark setting through `next-themes`.

### Color theme

`components/settings/accent-picker.tsx` offers the four themes as `aria-pressed` buttons in a group named "Color theme", in one row, down to phones 320px wide. Each is a circle in the theme's page colour with its primary colour in the middle, for the current light or dark mode, then the name. In code and on the profile a theme is still called an accent (`appearance.accent`).

| id | Name | Page (light / dark) | Primary | Needs | Wants | Savings |
|---|---|---|---|---|---|---|
| `sage` (default) | Sage | warm paper / charcoal | sage | mauve | amber | eucalyptus |
| `ocean` | Ocean | cool mist / deep navy | sea blue | periwinkle | apricot | sea green |
| `plum` | Plum | lilac / aubergine | plum | denim | rose | old gold |
| `ink` | Midnight | grouped grey / true black | black / white | blue | orange | green |

- **What a theme changes.** The whole palette, in light and in dark mode: the page, cards, popovers, borders, text and secondary text; the primary family (buttons, focus rings, the active tab, the Add button and the accent text tokens); and the Needs, Wants and Savings colours wherever they appear: the Insights bars, the Activity summary, budget and plan cards, category dots, chips and tints. Each theme has its own Needs and Wants colours, and Needs never looks like the theme's buttons. Success, warning and destructive never change, so no primary is red, orange or amber and no category is red. The themes live in `lib/theme/accents.ts`; their colours live in `app/globals.css` (see [ui-patterns.md](ui-patterns.md#color-themes)).
- **Retired and reused ids.** Teal was dropped: the backend still accepts `teal`, and a profile that holds it shows Sage until the person picks again; choosing Sage then saves `sage`, since the profile holds something else. Midnight reuses the id `ink` (a charcoal theme before), so a profile that chose Ink now shows Midnight.
- **Where it is saved.** It is per person: it is stored on the profile as `appearance.accent` and saved with `PATCH /me/preferences`, like the light or dark setting, and set back with an error if the save fails. A response without `accent`, or with a different value, also counts as a failed save ("Couldn't save your color theme"): that is how a backend that predates themes answers. A profile without `accent` shows Sage.
- **Applying it.** `AuthProvider` applies the profile's theme as `data-accent` on `<html>` (none for Sage) and caches it in `localStorage["budget.accent"]`. On a reload, `public/accent-boot.js`, loaded from `<head>`, applies the cached theme before first paint, so the page doesn't flash Sage. A new device shows Sage until the profile loads.
- **Browser toolbar.** The same script adds the page's only `<meta name="theme-color">` and keeps it on the page colour of the current theme in the app's light or dark mode (it watches `data-accent` and the `light`/`dark` class on `<html>`). Mobile browsers tint their toolbar and status bar with it. Before `next-themes` sets its class, it follows the device setting. `app/layout.tsx` deliberately sets no `themeColor`: React adopts a `<meta>` already in `<head>` whose content matches one it renders, so a second tag would take over the script's after a navigation.
- **Brand surfaces stay Sage.** Signing out, or a session that ends with a 401, clears the theme and its cache, so the sign-in screen on a shared device is Sage. Password reset (`.auth-light`), the app icon and the manifest are always Sage; after sign-out the toolbar colour is Sage's too.

## Tests

- `npm run test:settings-summary`: the row values.
- `tests/e2e/settings.spec.ts` (in `test:e2e:ui`): links and values when unlocked, a new card counted, the locked banner and passphrase unlock, the Appearance row's value, light or dark saving and rollback in the tray, a save that fails after the tray closed, Color theme saving (page, primary and category colours, and the tray's sample bar), restoring on reload, rollback (a failed save and a dropped key), clearing on sign-out, a retired theme showing Sage (and choosing Sage then saving it), the picker in one row on a 320px-wide phone, People for owners only.
- `npm run test:accents`: every theme sets its base surfaces, the primary family and the Needs, Wants and Savings trio in light and dark, matching the picker's swatches; text reads at 7:1, secondary text at 4.5:1 and error text at 4:1 on its page and card; accent text on the snackbar reads at 4.5:1 in both modes; the boot script's toolbar colour matches each theme's page colour in light and dark and follows changes; button text reads at 4.5:1; each category stands out from the card at 3:1; the three categories stay far apart from each other (also with deuteranopia) and from the overspent red; Savings label text reads at least as well as Sage's; Needs stays far from the primary; no two themes share a page or Wants colour; success, warning and destructive never change; aliases such as `--input` and `--ring` are declared once and no theme sets them; the boot script knows the same ids; and no hard-coded Sage text colour is left.
