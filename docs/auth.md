# Auth

Status: Current
Last reviewed: 2026-12-24

Budget signs people in with Google or with an email and password. The backend keeps the session in its own cookie; the client never sees it. Access is invite-only: creating an account from an invite is covered in `docs/onboarding.md` ("The invite"). This doc covers signing in, the session the client keeps track of, confirming a sign-in before sensitive steps, signing out, and resetting a password.

## Who sees what

`AuthGate` (`components/auth/auth-gate.tsx`) wraps every page and decides from `useAuth()`:

- **Public pages** need no account: `/sign-in`, anything under `/password-reset` and `/invite/` (`isPublicPath` in `lib/auth-routes.ts`).
- **Every other page**, signed out, sends the person to `/sign-in?returnTo=<where they were>` (`signInPathFor`). `returnTo` is left off for `/` and for public pages.
- **`/sign-in`, signed in**, moves on to `returnTo`, or to Overview.
- While the account loads, a page shows a spinner. A load that can't reach the server (no network, a server error) is not a sign-out: it shows "Can’t reach Budget right now" with **Try again** and keeps the session (`loadFailed`; see `docs/privacy.md` for what that keeps of the Vault).

`returnTo` is only followed when it is a path on this site: `safeReturnTo` turns down anything that doesn't start with `/`, and `//host` or `/\host`, which browsers read as another site.

## The sign-in page

`/sign-in` (`app/sign-in/page.tsx`) is one card: the Budget icon, Google's own **Continue with Google** button, "Or", then **Sign in with email and password**, which opens the email form (Email, Password with **Forgot password?**, **Sign In**). Under the card: "Access is invite-only."

With `?invite_token=` in the address, the page is the invite welcome screen instead (`docs/onboarding.md`).

A failed sign-in shows the backend's message under the card ("Unable to sign in" when there isn't one). Google's button shows only when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set; without it, a plain button says to set it. The button sits in a light `color-scheme` wrapper so its iframe stays transparent in dark mode.

### Google

Each Google sign-in is tied to a one-time challenge from the backend (`useGoogleSessionChallenge`, `POST /auth/sessions/google/options`): its `nonce` goes into Google's button, and its `challenge_id` goes back with Google's ID token (`POST /auth/sessions/google`). A new challenge remounts the button.

- A challenge past its `expires_at`, or a `GOOGLE_REAUTH_REQUIRED` answer, fetches a new one and says "Google confirmation expired. Select Continue with Google again."
- If the options route answers 404 (a backend that predates it), sign-in goes ahead without a challenge. Any other failure says "Couldn't prepare Google confirmation. Try again."
- Google closing without a token says "Google sign-in was canceled or failed."

### Where Google's script loads

The button comes from a Google script (`accounts.google.com/gsi/client`) that can read everything on the page. `GoogleOauthProvider` loads it, so it wraps Google buttons only, never the whole app:

- **The sign-in page.** Leaving it is always a full page load (`window.location.replace`), however the person signed in, and also when someone already signed in opens it (`AuthGate`). In-app navigation would keep the script in memory while the Vault is open.
- **"Confirm your sign-in"**, once **Use Google** is chosen, or at once when Google is the account's only way to confirm.
- **Edit profile**, once **Continue with Google** is chosen under Connect Google sign-in.

The last two can happen with the Vault open, and the script then stays in memory until the next full page load.

### After signing in

Password sign-in (`POST /auth/sessions/password`), Google and invite acceptance all end the same way (`completeAuth`):

1. The CSRF token from the answer is kept.
2. The browser loads `returnTo` (or Overview), or `/onboarding` for a new account from an invite, as a new page.
3. That page loads the account like any other. If that fails, it says Budget can't be reached and offers **Try again**; a sign-in that worked is never reported as failed.

Sign-in, Google, invite acceptance and both password-reset calls send `X-Budget-Device-ID`: a random id kept in `localStorage` (`budget.device_id`, `lib/auth/device-id.ts`) that tells the backend which browser the session belongs to.

## The session

The session cookie is the backend's and is `HttpOnly`. What the client keeps (`lib/api/core.ts`):

- **A CSRF token**, from the sign-in answer or from `GET /auth/sessions/current`. It is kept in `localStorage` (`budget.csrf_token`) and shared between tabs through the `storage` event. Every `POST`, `PUT`, `PATCH` and `DELETE` sends it as `X-CSRF-Token`.
- **One retry for a stale token.** A write refused with a 403 that mentions CSRF fetches a new token and tries once more; if that also fails, the original error stands.
- **A lost token** (cleared storage) is fetched again when the account loads.
- **Every request** goes through the Next proxy (`proxy.ts`) with `credentials: "include"`.

`tests/e2e/session-hardening.spec.ts` checks the CSRF token and the recent-sign-in proof against the real backend (skipped unless its `*_E2E` variable is set).

## Signing out, and a session that ends

**Sign out** in Settings calls `DELETE /auth/sessions/current` and goes to `/sign-in`. Any request answered with a 401 does the same on the client: `core.ts` fires `budget:global-auth-error`, and `AuthProvider` treats it as signed out. Either way the client:

- drops the account, its setup status and its sign-in methods;
- drops the CSRF token;
- deletes this device's half of unlock grace (`docs/privacy.md`), so the next sign-in starts from the lock screen;
- forgets the saved Activity views and the colour theme, so a shared device shows Sage on the sign-in page (`docs/settings.md`).

A 401 whose code is `REAUTH_VERIFICATION_FAILED` is the one exception: a wrong answer in "Confirm your sign-in" isn't a sign-out.

## Confirm your sign-in

Some steps ask for a fresh sign-in first. When the backend answers `RECENT_AUTH_REQUIRED`, the page opens `RecentAuthDialog` (`components/auth/recent-auth-dialog.tsx`), titled "Confirm your sign-in", and runs the step again once it succeeds. It is used by Privacy & Vault, Devices, Edit profile, and onboarding's recovery kit and unlock steps.

The dialog offers the account's own methods (`authMethods` from `useAuth()`):

- **Password**, when the account has one.
- **Google**, when the account has one and Google is configured: a **Use Google** button that brings up Google's own (shown at once when it is the only method), with its own challenge (`POST /auth/sessions/reauth/google/options`).
- **Passkey**, when the account has a passkey and the browser supports passkeys.

Each sends its proof to `POST /auth/sessions/reauth`. A refused proof shows the backend's message in the dialog. Pages that can also go another way pass `onFallback` ("Sign out and sign in again" by default).

## Password reset

Two public pages, both always in Sage (`.auth-light`) whatever the account's theme. They share one frame, `PasswordResetShell` in `app/password-reset/_components/password-reset-shell.tsx`: the card, **Sign in** back to `/sign-in`, an icon and heading, and the answer under the form. A success message is a `role="status"`; an error is a `role="alert"`.

**Asking for a link** (`/password-reset`, from **Forgot password?**): "Reset Password", "Enter your account email and we will send a reset link if password sign-in is enabled for it.", an Email field and **Send Reset Link** (off until there's an email). It calls `POST /auth/password-reset/request` and shows the backend's message, which reads the same whether or not the email has an account. An error shows the backend's message, or "Unable to request a password reset".

**Choosing the new password** (`/password-reset/<token>`, the link in the email): "Choose New Password", **New password** and **Confirm password**, then **Reset Password** (off until both are filled in).

- The two must match ("Passwords do not match") and be at least 8 characters ("Password must be at least 8 characters"); both fields also carry `minLength={8}`, so the browser asks first.
- It calls `POST /auth/password-reset/confirm` with the token from the address and the password, shows the backend's message, and goes to `/sign-in` after 1.2 seconds.
- An expired or used link shows the backend's message, or "Unable to reset password".

Resetting the password ends the account's sessions on the server, and with them unlock grace (`docs/privacy.md`). The Vault isn't touched: the passphrase and recovery kit stay as they were.

## Code and tests

- `app/sign-in/page.tsx`: the sign-in page and the invite welcome screen.
- `app/password-reset/`: the two reset pages and their shared shell.
- `components/auth/`: `AuthProvider` (`useAuth`), `AuthGate`, `RecentAuthDialog`, `useGoogleSessionChallenge`, `GoogleOauthProvider`.
- `lib/auth-routes.ts`: public pages, `returnTo` and `safeReturnTo`.
- `lib/api/auth.ts` (the auth calls) and `lib/api/core.ts` (CSRF, 401 handling).
- `tests/e2e/sign-in.spec.ts` (in `test:e2e:ui`): sign-in methods known after signing in, a sign-in that worked never reported as failed, and both password-reset pages. `tests/e2e/invite.spec.ts`: the invite screen. `tests/e2e/google-script.spec.ts` (in `test:e2e:vault`): where Google's script loads, and that it is gone after signing in. `npm run test:quick-unlock-recent-auth`: confirming a sign-in before Quick Unlock changes. `npm run test:api-client`: fetching a lost or stale CSRF token.
