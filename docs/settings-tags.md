# Settings: Tags

Status: Current  
Last reviewed: 2026-12-13

Settings → Tags manages the tags transactions are filed under. Every logged transaction has one. Tags, Contexts and Cards share one page, `app/settings/_components/taxonomy-page.tsx`; each route only passes its configuration (title, words, icons, how to load and save). This doc describes the shared page; [Contexts](settings-contexts.md) and [Cards](settings-cards.md) list only what differs.

## The list

- A back link (`‹ Settings`, accessible name "Back to settings"), a **New** button (accessible name "New tag"), the title and one line on what tags are for.
- One row per tag: icon, name and what the tag is used for. Tapping a row opens its sheet; rows have no edit, remove or menu buttons.
  - Used: "31 transactions · last Dec 9".
  - Only on recurring bills: "3 recurring bills".
  - Unused: "Not used yet", with the name in a quieter colour.
- Order: A to Z, case ignored. The caption under the list says how many tags there are.
- Empty: "No tags yet" and a pointer to New.

## Usage

`getTaxonomyUsage(month)` on the financial authority (`getEncryptedTaxonomyUsage` in `taxonomy-operations.ts`) counts, in one pass over the unlocked Vault (`lib/domain/financial/taxonomy-usage.ts`):

- per tag, context and card: transactions, their total, this month's count and total, the first and last date;
- recurring bills that still run (active, not ended before this month). A bill counts once however many versions it has.

Logged transactions only: bills not logged yet and captures waiting in Review are not counted.

## The sheet

One sheet for a new tag and for an existing one (`ResponsiveDialog`, compact on phones).

- **Name** with the tag's icon beside it, and the **icon** picker (`TagIconPicker`, Auto picks from the name). On a new tag the label reads "Icon · picked from the name" until one is chosen.
- For an existing tag, its usage: This month, All time, First used, Recurring bills (when any), and **See in Activity**, which opens `/transactions?tag_id=…&when=all`.
- Footer: **Remove** and **Save**. Save is enabled only when the name or icon changed. A new tag has **Add tag**. Enter saves.

## Removing

Removing always goes through `mergeTaxonomy(kind, fromId, toId)` (`mergeEncryptedTaxonomy`):

- One write (`commitSourceDiff`): every transaction, every version of every recurring bill and every capture waiting in Review that uses the tag is pointed at `toId`, and the tag is tombstoned. Either all of it lands or none of it does. The rewrite itself is pure: `rewriteReferences` in `lib/domain/financial/taxonomy-merge.ts`. It writes `tag_id` and drops the older spellings (`tagId`, `tag`).
- **Unused tag:** the sheet asks to confirm ("Nothing uses Travel.") and **Remove tag** removes it.
- **Tag in use:** every transaction needs a tag, so the person picks where they go: the other tags, most used first. The button names the move: "Move 2 to Dining out and remove". Recurring bills move too. **Cancel** goes back to the sheet.
- A tag cannot be cleared from transactions or bills (`TAG_MOVE_REQUIRED`). Captures waiting in Review may lose their tag, since a capture can be saved without one.
- Transactions left pointing at a tag removed before this change are left as they are.

## Elsewhere

Tags can also be created while adding a transaction. Transaction storage is unchanged; only the id a record points at is rewritten.

## Checks

- `npm run test:taxonomy`: usage, row lines, dates, order, the remove step's words and the rewrite.
- `tests/e2e/taxonomy.spec.ts` (`test:e2e:ui`): add, rename, change icon, See in Activity, remove unused, move a used tag and see it in Activity.
