# Settings: People

`/settings/invites` (titled **People**) is where the owner invites people to use Budget and manages who has access. Only owners see the People row in Settings. If someone who isn't the owner reaches the page, they see "Only the owner can invite people" and nothing else.

Budgets are separate. Each person you invite gets their own account and their own encrypted Vault. The page says so at the top, and nothing on it shows anyone's financial data. Everything on this page is backend account data from `/auth/invitations`. None of it lives in the Vault, but the page sits behind the Vault gate like every other page except the Settings hub and Privacy & Vault.

## The page

- **+ Invite** at the top right (named "Invite someone"). It opens the invite sheet.
- **Have access**:
  - The first row is "{your name} (you) · Owner", taken from the profile.
  - Below it is one row for each accepted invite whose account is still on: name, then role and "joined Oct 2". Rows are oldest first, and there is one row per account even if it was invited twice.
  - Tapping a row opens the person sheet.
- **Invited**:
  - First, pending invites, soonest to expire first. Each shows "Expires in 5 days · email" and a Waiting chip, and tapping it opens the invite's sheet.
  - Then invites that expired in the last 30 days, newest first. Each shows "Expired Nov 30 · email" and an **Invite again** button.
  - An expired invite drops off the list once a newer invite to the same email (ignoring case) is waiting or has been accepted.
  - A pending invite whose date has passed counts as expired, whatever status the server last saved.
- **Hidden:** cancelled invites and people whose access was removed. The footer line says so.
- **Confirmations:** each action closes its sheet and says what happened in the shared snackbar: "Invite sent to …", "Cancelled the invite for …", "Removed …'s access". Errors stay in the sheet.

## Invite sheet

The sheet has these fields:

- **Name** (at most 120 characters).
- **Email.**
- **Role**, as two radios:
  - Member: "Uses Budget with their own private budget." This is the default.
  - Admin: "The same, and can also see the account activity log." Admin's only extra is reading `GET /me/audit-logs`, and no screen shows that log yet.
- **Link works for:** 1 day, 7 days or 30 days (a segmented control), with 7 days picked by default. The server accepts at most 30 days from its own clock, so the 30-day choice sends 30 days minus ten minutes.
- **Email message:** a folded row showing the subject. It opens to Subject and Message, both pre-filled, because the server requires both.

**Send invite** stays disabled until the sheet has a name, a valid-looking email, a subject and a message. **Invite again** opens the same sheet with the expired invite's name, email and role filled in.

## Person sheet

- **Someone with access:**
  - Their initials, name and email; then Role, Joined, and "Invited by: You" (only the owner can invite).
  - A shield note: their budget is encrypted on their own devices.
  - **Remove access** asks to confirm first: "Signs {name} out on every device and turns off the account. Their encrypted records are kept. You can't turn the account back on from here." It calls `DELETE /auth/invitations/{id}/account`.
- **A waiting invite:**
  - The same layout, with Invited, Link ("Expires in N days") and Invited by.
  - **Cancel invite** calls `DELETE /auth/invitations/{id}`. It has no confirm, because you can always invite them again.

## Errors

The words come from `peopleErrorMessage`:

- **Rate limited (429):** "Too many invites in a short time. Try again in 10 minutes." The wait comes from the server's message. These show in the sheet, not in the global error dialog, because that dialog is only for 5xx errors.
- **Validation errors (422):** one plain sentence for each field.
- **Not found (404):** "That invite or account is gone already." The list is then loaded again.
- **Forbidden (403):** "Only the owner can do that."
- If the list can't load, the page shows the error and a Try again button. The words come from `peopleLoadErrorMessage`: the same as above, except that a 404 says "We couldn't load the people you invited.", because there it means the list is missing, not that one invite is gone.

## Code

- `app/settings/invites/page.tsx`: loading, the actions, and the sheets' state.
- `app/settings/invites/_components/people-parts.tsx`: the rows, the invite sheet and the person sheet.
- `app/settings/invites/_lib/people.ts`: the pure rules (grouping, expiry words, the request, error words).

## Tests

- `scripts/test-people.cjs` (`npm run test:people`, part of `npm test`) covers:
  - grouping: hidden invites, order, re-sent invites, one row per account;
  - expiry and joined words;
  - the 30-day limit, the draft checks, and the request;
  - Invite again;
  - error words.
- `tests/e2e/people.spec.ts` (in `test:e2e:ui`) mocks `/auth/invitations` on top of the Vault fixture and covers:
  - the two groups and the hidden invites;
  - sending an Admin invite with a 30-day link and a custom subject;
  - Invite again;
  - the rate-limit message;
  - Cancel invite;
  - Remove access with its confirm;
  - the People row hidden from non-owners.
