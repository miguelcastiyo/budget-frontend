# Budget Frontend

Production: [https://www.miguelcastillo.info/projects/budget/](https://www.miguelcastillo.info/projects/budget/)

## Local frontend preview

Use the project-owned launcher from this directory:

```bash
scripts/dev-local.sh
```

It uses Node 22.x, binds Next.js to `127.0.0.1`, and starts the app at:

```text
http://127.0.0.1:3000
```

If port `3000` is already occupied, either open the URL if the existing process is the Budget frontend, or choose a different port:

```bash
PORT=3001 scripts/dev-local.sh
```

## Authentication during development

Use the normal sign-in UI or authentication endpoint. The resulting session
cookie authenticates web requests, and the CSRF token returned with the
session must be sent with cookie-session mutations. For supported native-client
testing, use `Authorization: Session <session_token>`.

Run diagnostics when local startup is confusing:

```bash
scripts/doctor-local.sh
```

## Backend proxy

The browser calls `/api/v1/*` on its own origin, and `proxy.ts` forwards those
requests to `BACKEND_ORIGIN`. There is deliberately no `next.config.mjs`
rewrite, so every API call goes through the proxy.

On Vercel, the proxy also tells the backend who the real client is. It sends
`X-Budget-Proxy-Secret` with the client IP and protocol taken from Vercel's
edge headers. Without this, the backend sees Vercel's shared IPs, and every
user shares one sign-in rate limit. Any `X-Budget-*` header a client sends is
removed first.

- Set `TRUSTED_PROXY_SECRET` in the Vercel project (server-only, never
  `NEXT_PUBLIC_`). Use the same value as the backend's `TRUSTED_PROXY_SECRET`,
  generated with `openssl rand -hex 32`.
- Outside Vercel (local dev, `next start`), the proxy forwards requests without
  trust headers. Clients can set the IP headers there, and the backend falls
  back to the connection address.
- If the secret doesn't match, the backend logs `proxy_secret_rejected`.
- `npm run test:backend-proxy` covers this behaviour.

## Runtime

This project is pinned to Node 22.x in `.nvmrc` and `package.json` because it is an LTS runtime and matches the installed dependency types. The local launcher intentionally prefers Homebrew `node@22` or nvm's `.nvmrc` runtime instead of whatever global `node` happens to be first on PATH.

Node 25 can be tested after the local Node 25 install is repaired, but it is not the stabilized default for this project. To intentionally test another Node binary:

```bash
BUDGET_NODE_BIN=/path/to/node BUDGET_ALLOW_NODE_MISMATCH=1 scripts/dev-local.sh
```

## Validation commands

`npm test` runs the deterministic frontend suite, including typecheck, domain, authority, encrypted-boundary, security and helper checks. The checks run in parallel. When all pass, it prints a single line; the full output of every failed check is printed at the end. Add `--verbose` (`node scripts/test-fast.cjs --verbose`) to list each passing check too. The checks load TypeScript through `scripts/ts-loader.cjs`, which caches compiled files in `node_modules/.cache/ts-checks/`.

Use the following commands for broader validation:

- `npm run lint` — ESLint checks. Any warning fails the run.
- `npm run build` — production build.
- `npm run test:browser` — Playwright browser suite using the standard configuration.
- `npm run test:vault-crypto` — focused Vault and Quick Unlock browser checks.
- `npm run test:encrypted-records` — encrypted-record browser checks.

Individual fast checks remain available as `npm run test:<name>` commands for targeted debugging.

`npm run typecheck` runs `next typegen` first, which generates `next-env.d.ts`. That file is not tracked in git.

The typecheck and lint keep caches in `node_modules/.cache/tsc/` and `node_modules/.cache/eslint/`, so repeat runs only recheck changed files. Delete those folders to force a full run.

### Browser tests

The browser suite mocks the backend and needs nothing else running. Specs that need the real PHP backend and the MySQL parity database on `:3307` are skipped unless `BUDGET_REAL_BACKEND_E2E=1` is set.

`tests/e2e/real-backend-acceptance.spec.ts` is the one browser run through the real backend and real encrypted records: budget, add, capture and Review (with Undo), edit, delete, funds, import and its undo, then a reload that reopens through unlock grace and a locked reload that needs the passphrase. It seeds its own account, so it needs a disposable database whose name ends in `_privacy_parity_test` (any MySQL works, for example one made from `../budget-backend/schema.sql` on `:3306`). Start PHP against that database with `http://127.0.0.1:3100` in `SESSION_WEB_ALLOWED_ORIGINS` and email and alerts turned off, then run with the same database variables exported:

```bash
BUDGET_REAL_BACKEND_E2E=1 PRIVACY_PARITY_TEST=1 DB_DSN='mysql:host=127.0.0.1;port=3306;dbname=<name>_privacy_parity_test' \
  DB_USER=… DB_PASS=… BACKEND_ORIGIN=http://127.0.0.1:18080 npx playwright test tests/e2e/real-backend-acceptance.spec.ts --project=chromium
```

The spec refuses to run unless the database name ends in `_privacy_parity_test`, the host is `127.0.0.1` and `BACKEND_ORIGIN` is local. To rerun it without a rebuild each time, start the server with the backend set, `BACKEND_ORIGIN=http://127.0.0.1:18080 npm run e2e:serve`, and add `PW_REUSE=1` to the run.

By default every Playwright run builds the app into `.next-playwright` and starts its own server on port 3100. To rerun specs quickly, start that server once and reuse it:

```bash
npm run e2e:serve                     # in a separate terminal
PW_REUSE=1 npx playwright test tests/e2e/transaction-sheet.spec.ts --project=chromium
```

The reused server serves the last build, so restart `npm run e2e:serve` after changing app code. Changes to test files need no restart. With `PW_REUSE=1`, Playwright refuses to run when files under `app/`, `components/`, `lib/`, `hooks/` or `public/` (or the app config) changed after `e2e:serve` started its build.

Locally Playwright uses the `dot` reporter, one character per test with failures in full; CI keeps the `list` reporter.

To run only the specs for one area, in Chromium (add `PW_REUSE=1` to reuse the server):

- `npm run test:e2e:transactions` — Add sheet, transaction drafts, Quick Add, transaction list.
- `npm run test:e2e:vault` — Vault crypto, Quick Unlock, unlock grace, devices, encrypted records.
- `npm run test:e2e:data` — CSV import, export and rollback, recovery from lost responses.
- `npm run test:e2e:ui` — layout and headings, required-update notice.
- `npm run test:e2e:quick` — every spec, Chromium only.

### CI

`.github/workflows/ci.yml` runs on every pull request and every push to `main`:

- `validate`: lint, the fast checks and the build.
- `browser (chromium)` and `browser (webkit)`: the browser suite with the mocked backend, two retries per test. Chromium runs on Linux; WebKit runs on macOS, the build closest to Safari (the Quick Unlock tests can't run in Linux WebKit). A test that passes only on a retry is listed as flaky at the end of the log and doesn't fail the run. When a job fails, its screenshots and traces are attached to the run for 7 days as `browser-failures-<browser>`; open a trace with `npx playwright show-trace trace.zip`. The repository is public, so anyone signed in to GitHub can download them: specs use made-up data only.

CI doesn't hold back the Vercel deploy. `.github/dependabot.yml` opens pull requests for security fixes only, and only while "Dependabot security updates" is on in the repository's settings; routine upgrades are done by hand.

`npm test` checks that every spec belongs to exactly one area, or is listed in `scripts/test-e2e-areas.cjs` as needing the real backend. When you add a spec, add it to one of the area scripts in `package.json`.
