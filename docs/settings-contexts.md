# Settings: Contexts

Status: Current  
Last reviewed: 2026-12-14

Contexts are optional transaction dimensions for grouping related spending across tags, such as trips, events, projects, or one-off purchases. Contexts are never required for transactions.

## The page

Settings → Contexts uses the shared management page described in [Tags](settings-tags.md): the list, the sheet (name, icon, usage, See in Activity, Remove and Save) and removal through one write. What differs:

- Rows say a context's total and its dates: "$2,340 · 18 transactions · Oct 3 – 17". Unused: "Not used yet".
- Order: most recently used first, unused last, then A to Z.
- Removing a context in use offers **No context** above the other contexts, since a context is optional. "Clear 18 and remove" leaves those transactions and bills without one; "Move 18 to Japan trip and remove" moves them.
- See in Activity opens `/transactions?context_id=…&when=all`.
- Icons come from the curated context set (`CONTEXT_ICON_OPTIONS`), six columns on desktop and a scrolling row on phones. Keys from the previous palette read as Auto, so an older context can always be renamed and saved.

## In transactions

Transactions expose Context as secondary enrichment. In the filter drawer, Context supports the same multi-select behavior as Tags and is serialized as `context_ids`. In Add/Edit Transaction, Context is one of the detail rows, showing the context or None. Tapping it opens a searchable picker with Recent and All contexts, and creation happens inside the picker with name and icon selection. A selected context can be reopened, or cleared with the row's ×, is selected only for the current transaction draft, and is never sticky across new transactions.

Context creation and editing reuse the Tag icon picker interaction, but expose a separate curated Context icon set for travel, events, places, and life projects. The set intentionally overlaps Tags for useful shared meanings such as travel, home, gifts, and hearts. A null icon key uses automatic context name-based fallback.
