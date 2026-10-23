# 0006. Sign in and sessions: Better Auth email and password, database sessions, a sign in history

**Date**: 2026-10-02
**Amended**: 2026-10-05 (in line with the build and specs 0008 and 0009); later notes from specs 0012 and 0014
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0006-sign-in-sessions).

## Summary

A faglig leder signs in with email and password, stays signed in for 7 days while they keep using the app, and can reset a forgotten password from an emailed link. The account page lists every place the account is signed in, so a stranger's session can be spotted and ended. Guessing is slowed down per email and network rather than locking anyone out, and every sign in, failure, sign out and reset is recorded in an `account_event` table. This gives `withSchool` ([spec 0002](../0002-data-model-tenancy/index.md)) its real signed in account, and brings in Graphile Worker and TanStack Form with their first use. [Spec 0008](../0008-school-provisioning/index.md) adds the admin area and invites on top, [spec 0009](../0009-transactional-email/index.md) sends the reset email through Mailjet, and [spec 0014](../0014-two-factor-step-up-account/index.md) adds two factor and step up.

## Decision

Better Auth's email and password with database sessions behind an endpoint allow list, with our own `account_event` table, email throttle and breach check beside it, and Graphile Worker running email and cleanup.

- **Better Auth** (pinned to one exact version): Drizzle adapter on the pooled app connection, `account.modelName: 'auth_credential'`. Ids from Postgres (`gen_random_uuid()`), `generateId: false` under `advanced.database`. `user.additionalFields.lastSchoolId` with `input: false`.
  - `emailAndPassword`: `disableSignUp: true`, `minPasswordLength: 12`, `maxPasswordLength: 128` set explicitly, `resetPasswordTokenExpiresIn: 3600`, `revokeSessionsOnPasswordReset: true`, `sendResetPassword` queues the email (AC-7), `onPasswordReset` writes `reset_done`.
  - `session`: `expiresIn` 7 days, `updateAge` 5 minutes, no `cookieCache`.
  - `rateLimit`: enabled in every environment (tests see it), `storage: 'database'`, `customRules` keyed by path without `/api/auth`: `/sign-in/email` 5 per 60 s, `/request-password-reset` 3 per 60 s, `/reset-password` 5 per 60 s, plus a never matching `/__email-throttle-windows` rule (1 per hour) that keeps our 15 minute and 1 hour rows alive.
  - `advanced.ipAddress.ipAddressHeaders` from `CLIENT_IP_HEADER` (default `x-real-ip`, set by Railway's edge; spec 0012 AC-25 replaced the original `x-forwarded-for` behind Traefik). `trustedOrigins: [BETTER_AUTH_URL]`.
  - Plugins: `tanstackStartCookies()` last, so cookies set while reading a session in a server function (the sliding refresh) reach the browser.
  - `verification.storeIdentifier`: plain, except the `reset-password:` prefix stores a SHA-256 of the token (`storedResetIdentifier`).
- **Tables** (one migration, all global with no `school_id`): `session` (`token` unique, `ip_address`, `user_agent`, `created_at` shown as started, `updated_at` shown as last active; spec 0014 added `confirmed_at`), `auth_credential` (Better Auth's `account`, scrypt hash in `password` via `hashPassword` from `better-auth/crypto`, unique on (`provider_id`, `account_id`)), `verification` (reset tokens), `rate_limit` (Better Auth's shape, `last_request` in epoch ms), and `account_event` (`kind` with a CHECK, `reason` set exactly when `kind = 'sign_in_failed'`, `session_id` with no FK, `ip_address`, `user_agent`, `at`; indexes on (`user_id`, `at desc`) and (`at`)). All five are on the catalog guard's global list.
- **Our `rate_limit` keys**: `signin-email-ip:<hmac>`, `signin-email:<hmac>`, `reset-email:<hmac>`, and `invite:<hmac>` (IP, 10 per 60 s, spec 0008 AC-10). For our keys `last_request` holds the window start and a later attempt never moves it.
- **Allowed endpoints**: the `/api/auth/$` route answers only `allowedAuthPaths` in `apps/web/src/features/auth/auth.ts`. This spec allowed four (`sign-in/email`, `sign-out`, `request-password-reset`, `reset-password`); spec 0014 AC-16 raised it to ten (the five `/two-factor/*` paths and `/change-password`). Adding one needs a spec.
- **Account server functions** (the account pair, AC-14): `accountLanding` (`LandingTarget`: `school`, `picker`, `no_school`, `admin`), `mySchools`, `mySessions`, `endSession` (`not_found` when not yours or gone, `is_current`), `endOtherSessions`. Ending sessions reads the ids, deletes the rows, then inserts one `session_revoked` per id with no `RETURNING`. `openSchool` is a school pair function with action `school.open` (every role, read), added to `schoolActions`.
- **Accounts come from** `pnpm db:seed` (dev and test), `pnpm admin:create`, and accepted invites (spec 0008), never from Better Auth.
- **Graphile Worker**: installed by `db:setup` (spec 0012 AC-11a) on the owner connection. The app role has no rights on its tables and queues only through `app_queue_send_email(payload json)`, a `security definer` function that adds `send_email` alone (migration 0015; spec 0009 raised attempts to 5 and gave the platform role EXECUTE). The reset job payload is `{ deliveryId, to, template: 'password_reset', fields: { link } }`, through `queueEmail` (spec 0009).
- **`auth_cleanup`** cron at `17 1 * * *` UTC: the app connection for sessions, verifications and rate limits, the platform connection for `account_event`, and the worker's own connection for failed `send_email` jobs.
- **Grants**: app role full CRUD on `session`, `auth_credential`, `verification`, `rate_limit` (no RLS, like `user`). On `account_event` the app role has SELECT `using (user_id = app_user_id())` and INSERT `with check (true)` (hooks run before any context is set). The platform role has SELECT, UPDATE (`ip_address`, `user_agent`) and DELETE through `account_event_platform_select`, `_update` and `_delete`, and nothing on the other four tables.
- **Public routes**: `/logg-inn`, `/glemt-passord`, `/tilbakestill-passord`, the allowed `/api/auth/*`, `/api/health`, `/styleguide`, `/invitasjon` (spec 0008) and `/api/email/events` (spec 0009, basic auth). Everything else needs a session; the system admin signs in the same way and lands on `/admin`.
- **Config**: `BETTER_AUTH_SECRET` (cookies, tokens, and the throttle HMAC seed), `BETTER_AUTH_URL`, `EMAIL_TRANSPORT` (`outbox`, `disabled` or `mailjet`), `OUTBOX_DIR` (default `.outbox`, git ignored), `CLIENT_IP_HEADER`, `DEMO_PASSWORD` (the seed, spec 0012).

### Throttle mechanics

- `hooks.before` on `/sign-in/email` normalises the email (`lower(trim)`), counts the email and IP key first, and counts the email key only when the first did not refuse. Each count is one atomic `insert … on conflict (key) do update` that restarts the count and window when the window is over, `returning count, last_request`.
- Over a limit (10 for email and IP, 50 for email) it refuses with `429 { code: 'EMAIL_THROTTLED', retryAfterSeconds }`; the UI builds the sentence.
- Counting happens before the password check, so parallel requests cannot slip past. A null IP uses `unknown` in the key.
- On success the hook deletes both keys (since spec 0014, in the endpoint hooks once a real session results). One `sign_in_failed`/`throttled` row is written when an existing account's count first goes one over; after a 401, `sign_in_failed`/`wrong_password` or the unknown account log line.

### Value sourcing

- `userId` for school functions: `auth.api.getSession({ headers })` → `session.userId`, wired into `configureSchoolFns({ resolveUserId })`; account functions get `userId` and `sessionId` from the same call.
- Landing target: `landingTarget` (core) over `user.last_school_id` and `readMySchools`, plus `amISystemAdmin` (`apps/web/src/features/account/system-admin.ts`). Opening a school calls `rememberLastSchool`, writing only on change.
- `retryAfterSeconds`: the refusing key's window start + 15 minutes − now; for Better Auth's IP limit, its `X-Retry-After`.
- **Throttle keys**: `HMAC-SHA256(key, lower(trim(email)))`, plus `:` and the IP for the email and IP key. The HMAC key comes from `BETTER_AUTH_SECRET` through HKDF (info `email-throttle`), so there is no new secret and no plain email is stored.
- Session list: `browserLabel(userAgent)` (core, own regexes): browser tested in the order `edge`, `opera`, `samsung`, `firefox`, `chrome`, `safari`, `other` (`CriOS` is chrome, `FxiOS` is firefox); OS one of `windows`, `macos`, `ios`, `android`, `linux`, `other`; words from Paraglide. Current means `session.id` equals the `getSession` id.
- Events: `sign_in` from the new session (session id, IP, browser); `sign_in_failed` user from `lower(email)`, none means a log line only; `reset_done` from `onPasswordReset({ user })`; other kinds take IP and browser from the request.
- Reset link: `${BETTER_AUTH_URL}/tilbakestill-passord?token=${token}`, built from the `token` argument of `sendResetPassword`, not its `url`. The email greets with no name.
- Notice after reset: only `melding=passord-endret` maps to a message; anything else shows nothing.
- Breach check: `checkBreached(password)` sends the first 5 hex characters of the SHA-1 to the Pwned Passwords range API with `Add-Padding: true` and `AbortSignal.timeout(3000)`; a timeout or error returns `unknown` (accepted, with a warning).
- Cleanup ages are measured from `now` at job start, passed in. All times show in Europe/Oslo, formatted at the edge.

### Tradeoffs

- An `account_event` write is not in Better Auth's transaction. If it fails, the sign in stands and the failure goes to Sentry: a rare gap in the record beats refusing sign ins during a database fault.
- A residual lockout path remains: one IP adds at most 10 to the email wide count, so refusing an email everywhere takes at least 6 IPs within 15 minutes. A stranger can never lock a leader out from the leader's own network, and remembered browsers (spec 0014 AC-6) skip the email wide key.
- No cookie cache means one database read per request and a small write every 5 minutes per active session; it is what makes ending a session immediate.

## Rejected options

- **Better Auth defaults only**: no per email throttle, session tokens in the browser for the session list, no sign in history until #13, the reset email sent inline.
- **Magic link sign in**: every sign in depends on email, slow on a phone, and the research (F-075) asks for a password.
- **Hard account lockout**: anyone who knows a leader's email could keep them locked out.
- **A per email only throttle**: the same lockout flaw in a milder form.
- **A 5 minute cookie cache**: "end this session" would take up to 5 minutes, exactly when it matters.
- **Mounting all of `/api/auth/*`**: the rest hands out tokens and changes passwords without events or the breach check.
- **A separate `last_seen_at` column**: Better Auth already moves `updated_at` with `updateAge`.
- **Better Auth's `haveIBeenPwned` plugin**: no timeout, and it fails closed.
- **Better Auth client `listSessions`/`revokeSession`**: puts tokens within reach of an XSS bug.
- **Counting `sign_in_failed` rows for the throttle**: would not cover emails with no account, so it would reveal which emails exist.
- **An allow list of files for account functions**: CI should enforce validation and the check, not review.
- **Failing closed on the breach check**: a third party outage would stop a leader resetting a password.
- **Greeting by name in the reset email**: puts more personal data in job payloads and the outbox.
- **Platform role delete rights on sessions**: spec 0002 keeps the platform role on as few tables as possible.

## Acceptance criteria

- **AC-1**: Sign in on `/logg-inn` creates a database session and sets the cookie (`httpOnly`, `SameSite=Lax`, `Secure` outside local dev), then goes to a safe `til` (AC-5), else to spec 0002 AC-8's landing target: one school `/s/<slug>`, two or more `/velg-skole`, none `/ingen-skole` (a system admin `/admin`, spec 0008 AC-16). Email matching ignores case.
- **AC-2**: A wrong password and an unknown email get the same message ("Feil e-post eller passord") and response. `POST /api/auth/sign-up/email` is refused.
- **AC-3**: Guessing is throttled, never locked, in fixed 15 minute windows: per IP at most 5 attempts per 60 seconds; per email and IP, after 10 attempts without success, refused without checking the password; per email from all IPs, after 50 (counting only attempts the email and IP rule let through). Emails with and without an account count the same; a refused attempt does not extend a window; the refusal says "For mange forsøk. Prøv igjen om N minutter." ("om 1 minutt" when N is 1), N rounded up; a success clears both counts.
- **AC-4**: A session lasts 7 days and slides on use, at most once per 5 minutes, re-setting the cookie lifetime. Expired is signed out. No cookie cache, so an ended session (AC-6, AC-8, AC-10) is refused on its next request.
- **AC-5**: A signed out request to `/s/*`, `/konto`, `/velg-skole` or `/ingen-skole` redirects to `/logg-inn?til=<path and query>`; `/admin` answers the plain 404 instead (spec 0008 AC-2). `safeReturnPath` accepts `til` only when it starts with `/`, has no `\`, control character, tab or newline, does not start with `//`, does not point at `/logg-inn`, and keeps the origin under `new URL(til, origin)`; only `pathname + search` is used. A signed in visit to `/logg-inn` (honouring a safe `til`) or `/` goes to the landing target.
- **AC-6**: "Logg ut" deletes the current session on the server and goes to `/logg-inn`.
- **AC-7**: `/glemt-passord` shows the same answer for any email ("Hvis e-posten finnes hos oss, har vi sendt en lenke"). For an existing account it deletes earlier reset tokens and queues the email with `<BETTER_AUTH_URL>/tilbakestill-passord?token=<token>` through `queueEmail` (spec 0009 AC-1: one `email_delivery` row and one `send_email` job). The token lasts 1 hour and works once. At most 3 reset emails per account per hour (beyond that, same answer, no email); per IP at most 3 requests per 60 seconds.
- **AC-8**: On `/tilbakestill-passord` the new password is 12 to 128 characters and not in the Have I Been Pwned list; with no answer in 3 seconds it is accepted and a Sentry warning (no password, hash or email) is sent. Success ends every session and goes to `/logg-inn?melding=passord-endret` ("Passordet er endret. Logg inn med det nye passordet."). An expired or used token shows "Lenken er utløpt eller brukt" with a link to `/glemt-passord`. The page removes the token from the address bar at once and is served with `Referrer-Policy: no-referrer`.
- **AC-9**: `pnpm auth:set-password <email>` set a password under the AC-8 rules, replaced the `credential` row, ended every session and recorded `password_set`; an unknown email changed nothing. The seed refuses production. *Note:* spec 0012 (AC-18) removed the command; `admin-create` (spec 0008 AC-1) can set the password of an account that is not yet an admin, and the demo seed takes `DEMO_PASSWORD`.
- **AC-10**: `/konto` lists the account's unexpired sessions with browser and OS, IP ("Ukjent" when none), started and last active (at most 5 minutes stale), the current one marked, newest last active first. Each other session has "Logg ut"; "Logg ut av alle andre økter", after a confirm, ends all but the current. Only the account's own sessions are listed or ended, and no session token reaches the browser.
- **AC-11**: `account_event` records `sign_in` (session id, IP, browser), `sign_in_failed` for an existing account (`wrong_password`, or `throttled` once per window when it first refuses), `sign_out`, `session_revoked` (one per ended session), `reset_requested`, `reset_done`, `password_set`, and `invite_accepted` (spec 0008). An unknown email writes one log line with no email, and no row. The app role cannot update or delete a row and reads only its own `user_id`.
- **AC-12**: The daily `auth_cleanup` deletes expired sessions, expired `verification` rows and `rate_limit` rows untouched for a day; clears `ip_address` and `user_agent` on `account_event` rows older than 90 days; deletes `account_event` rows older than one year (five until [#194](https://github.com/shift-primal/gront-lys-app/issues/194)); deletes `send_email` jobs that used up their attempts over 7 days ago. It also runs spec 0008's invite token cleanup and spec 0009's `email_delivery` cleanup, logs one line with the counts, and checks in with Sentry Crons (the record of its last success). A second run changes nothing.
- **AC-13**: School server functions take the account from the session and answer `not_found` without one. The `/s/$schoolSlug` layout opens the school through `withSchool`: `not_found` shows the not found page, `paused` the paused notice, a closed school the read only banner; opening remembers the last school, writing only on change.
- **AC-14**: Functions outside a school (landing, school list, session list, ending sessions) use `accountInput(…)` and `accountHandler(…)`: Zod validation, `unauthenticated` with no session, else the handler inside `withAccount` with `{ tx, userId, sessionId, data }`. The CI guard accepts only the school pair or the account pair.
- **AC-15**: `send_email` by environment (spec 0009 AC-5 and AC-7 own the details): `outbox` writes a `.json` and a `.html` with the same name to `OUTBOX_DIR`; production is `disabled` until the product domain exists (logs "email transport disabled" with the delivery id only, sends nothing, completes), then `mailjet`; production refuses to boot with `outbox`; the job gives up after 5 attempts (3 when built).
- **AC-16**: Every new page (`/logg-inn`, `/glemt-passord`, `/tilbakestill-passord`, `/konto`, `/velg-skole`, `/ingen-skole`) uses only `packages/ui` parts and Paraglide strings, works by keyboard with visible focus at 390px, and passes axe (listed in `e2e/routes.ts`). Fields carry `autocomplete` (`username`, `current-password`, `new-password`); password fields have a show and hide toggle; several in one form (Konto's current, new and repeat) share one toggle on the first field, which shows or hides them all (`PasswordGroup`, polish of 2026-10-23). `/velg-skole` lists each school's name and the role there, with the paused or read only marker, linking to `/s/<slug>`; with no school to pick (a system admin, or a typed address) it goes to the landing target instead (polish of 2026-10-23). `/ingen-skole` says there is no school, with "Logg ut" and a link to "Konto".
- **AC-17**: `/api/auth/*` answers only the allowed endpoints (four here; ten since spec 0014 AC-16); every other Better Auth endpoint is 404, including `list-sessions`, `get-session`, `revoke-session`, `update-user` and `sign-up/email`. The server reads sessions through `auth.api` only.

## Key invariants

- Better Auth never creates an account; sign up stays off.
- A session token never leaves the server except in the `httpOnly` cookie.
- A failed sign in answers and throttles the same for an unknown email and a wrong password.
- Throttle counts are taken atomically before the password check; a refused attempt never extends a window; only `rate_limit` rows decide a refusal.
- `account_event` is append only on the app role; only `auth_cleanup` on the platform role clears IP and browser (90 days) and deletes rows (one year).
- Every non public page resolves the session on the server before rendering; no client only guard.
- `til` never sends anyone off this site.
- A reset token appears in no log, Sentry event or referrer, and the database holds only its hash. Sentry and pino scrub the `token` query value (`packages/config/src/scrub.ts`), and Graphile Worker's logger never prints job payloads.
- Logs carry ids only, never emails, IPs or tokens. IP and browser live on the session (deleted with it) and on `account_event` (cleared after 90 days).
- `safeReturnPath`, `browserLabel` and the throttle window maths are pure functions in `packages/core/src/auth/`; time, ids and randomness come in from the edge.
- A `user` row is deleted only by #44, after anonymisation and retention, so the cascade never cuts a living account's history.

## Gotchas

- Better Auth deletes `rate_limit` rows older than its longest configured window; the dummy `/__email-throttle-windows` rule (1 per hour) is what keeps our 15 minute and 1 hour windows alive.
- Our throttle keys live in Better Auth's `rate_limit` table and our hooks depend on its endpoint paths (the reset path was `/forget-password` on older versions). An upgrade can move either; the exact pin and the throttle tests guard it.
- `tanstackStartCookies()` must be the last plugin, or the sliding refresh cookie never reaches the browser.
- `sendResetPassword`'s `url` argument points at Better Auth's own route; build the link from its `token` instead.
- `account_event.session_id` has no FK: the session row is gone long before the event.
- Graphile cron has no time zones: `17 1 * * *` UTC is about 03:17 in Oslo in summer.
- The client IP is trusted only because one edge (Railway, spec 0012 AC-25) sets `x-real-ip`; a CDN in front needs this revisited. The spoof check (`x-forwarded-for: 203.0.113.77` must never land in `session.ip_address`) lives in the bootstrap runbook.
- Since spec 0014, `sign_in` is recorded in the endpoint hooks once a real session results (password only, remembered browser, or a passed code step), not in `databaseHooks.session.create.after`.
- Test data: the seed's `ola@example.no` (two active schools, lands on `/velg-skole`), `kari@example.no` (only the closed Øst, lands on the read only banner) and `nils@example.no`. `password1234` is a known breached password; the live breach refusal was proven on production through `admin:create` with the same `checkBreached`.
- With `EMAIL_TRANSPORT=disabled` (staging and production today) a reset request still shows the AC-7 answer and sends nothing.

## Where it lives

- `apps/web/src/features/auth/` (`auth.ts` config, hooks and `allowedAuthPaths`; `throttle-keys.ts`, `breach.ts`, `set-password.ts`, `guard.ts`, `messages.ts`, the sign in, forgot and reset pages)
- `apps/web/src/routes/api/auth/$.ts`, `apps/web/src/routes/tilbakestill-passord.tsx`, `apps/web/src/routes/s/$schoolSlug/route.tsx`, `apps/web/src/routes/index.tsx`
- `apps/web/src/features/account/` (`landing.ts`, `sessions.ts`, `account-page.tsx`, `school-picker.tsx`, `no-school.tsx`, `system-admin.ts`)
- `apps/web/src/features/access/account-fn.ts`, `apps/web/src/features/school/open-school.ts`, `apps/web/tests/features/access/server-fn-guard.test.ts`
- `packages/core/src/auth/` (`return-path.ts`, `browser.ts`, `throttle.ts`, `values.ts`)
- `packages/db/src/schema/auth.ts`, `packages/db/src/auth.ts`, `packages/db/migrations/0014_auth_sessions.sql`, `packages/db/migrations/0015_queue_send_email.sql`
- `apps/worker/src/tasks/auth-cleanup.ts`, `apps/worker/src/tasks/send-email.ts`
- `packages/config/src/env.ts` (`authEnvSchema`, `emailEnvSchema`), `packages/config/src/scrub.ts`
- `apps/web/e2e/auth.spec.ts`

## Open

Open work is tracked in GitHub Issues:
- [Build the landing, privacy and terms pages](https://github.com/shift-primal/gront-lys-app/issues/128)
- [Turn on email in production](https://github.com/shift-primal/gront-lys-app/issues/126)
