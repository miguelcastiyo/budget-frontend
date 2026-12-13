# Settings: Cards

Status: Current  
Last reviewed: 2026-12-13

Settings → Cards manages the cards transactions are assigned to (credit, debit or account), including one optional default card.

## The page

Cards use the shared management page described in [Tags](settings-tags.md): the list, the sheet and removal through one write. What differs:

- Cards have no icon; every row shows a card.
- Rows say this month's spend: "$310.90 this month", or "Not used this month · last Oct 2", or "Not used yet". The default card's row starts with "Default · ".
- Order: the default card first, then A to Z (`sortCards` in `lib/cards.ts`).
- The sheet has the name (placeholder "Card name (e.g., Chase Sapphire)", Enter saves), usage, and the default: **Use as default** or **Stop using as default**. One card at a time is the default; choosing one clears the previous in the same write (`updateEncryptedCard`). Cards copied from the old server store the default as `1` or `"1"`; those read as default and are cleared too.
- Removing a card in use offers **No card** above the other cards.
- See in Activity opens `/transactions?card_id=…&when=all`.

## The default card

The default (stored as `is_favorite`) comes first anywhere cards are picked. Pickers do not select it for the person, and transaction suggestions stay history-based. Removing the default card leaves no default.

Cards can also be created while adding a transaction.
