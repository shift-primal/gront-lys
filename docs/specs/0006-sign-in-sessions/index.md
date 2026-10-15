# 0006. Sign in and sessions: Better Auth email and password, database sessions, a sign in history

**Date**: 2026-10-02
**Status**: Accepted
**Updated**: 2026-10-05, brought in line with what was built and with specs 0008 and 0009 (email transport and queueing, the cleanup job, the admin landing and `/admin`, where accounts come from, the `invite_accepted` event, the public routes, and the full rate limit rules). The decision itself is unchanged.

## Summary

A faglig leder signs in with email and password, stays signed in for 7 days while they keep using the app, and can reset a forgotten password from an emailed link. The account page lists every place the account is signed in, so a stranger's session can be spotted and ended. Guessing is slowed down (throttled) per email and network rather than locking anyone out, and every sign in, failure, sign out and reset is recorded in an `account_event` table. This builds on the Better Auth setup spec 0001 chose and gives `withSchool` (spec 0002) its real signed in account; it also brings Graphile Worker (the background job runner) and TanStack Form in now, because this is their first use. Later specs build on it: spec 0008 adds the admin area and invites, and spec 0009 sends the reset email through Mailjet.

## Requirements

**User stories**:
- As a faglig leder, I want to sign in with my email and password and land straight in my school, so that I can get to work between lessons.
- As a faglig leder, I want to reset a forgotten password myself, so that I never have to call anyone to get back in.
- As a faglig leder, I want to see where my account is signed in and end any session I don't recognise, so that a lost phone or a stranger can be cut off at once.
- As the system admin, I want every sign in, failure and reset recorded, so that a break in can be traced afterwards.

**Acceptance criteria** (the contract):
- **AC-1**: Signing in on `/logg-inn` with a correct email and password creates a database session. It sets the session cookie (`httpOnly`, `SameSite=Lax`, and `Secure` outside local dev). It then goes to the `til` path when one is present and safe (AC-5), else to the landing target of spec 0002 AC-8: a school goes to `/s/<slug>`, two or more go to `/velg-skole`, and none goes to `/ingen-skole` (or to `/admin` for a system admin, spec 0008 AC-16). The email is matched without regard to case.
- **AC-2**: A wrong password and an unknown email give the same message ("Feil e-post eller passord") and the same response. There is no way to create an account from the web: `POST /api/auth/sign-up/email` is refused.
- **AC-3**: Guessing is throttled, never locked. All windows are fixed 15 minute windows unless stated:
  - Per IP: at most 5 sign in attempts per 60 seconds.
  - Per email and IP together: after 10 sign in attempts without a success, further attempts for that email from that IP are refused without checking the password.
  - Per email from all IPs: after 50 attempts without a success, further attempts for that email are refused from every IP. Only attempts the email and IP rule let through count here, so one IP adds at most 10.
  - These rules count emails with and without an account the same way.
  - A refused attempt does not extend a window.
  - The refusal says "For mange forsøk. Prøv igjen om N minutter." ("om 1 minutt" when N is 1), with N rounded up from the time left in the window that refused it.
  - A successful sign in clears both counts for that email.
- **AC-4**: A session lasts 7 days and slides: each use moves the expiry forward, at most once per 5 minutes, and re-sets the cookie's lifetime with it. An expired session is treated as signed out. There is no cookie cache, so a session that is ended (AC-6, AC-8, AC-10) is refused on its very next request.
- **AC-5**: A signed out request to any app page (`/s/*`, `/konto`, `/velg-skole`, `/ingen-skole`) redirects to `/logg-inn?til=<path and query>`. `/admin` is the exception: a signed out visit (or one without the system admin role) gets the plain 404 instead (spec 0008 AC-2). `til` is used only when `safeReturnPath` accepts it:
  - it starts with `/`;
  - it contains no `\`, no control character, no tab and no newline;
  - it does not start with `//`;
  - it does not point at `/logg-inn`;
  - parsed with `new URL(til, origin)`, it keeps the same origin.

  Only `pathname + search` is used; anything else is ignored. A signed in visit to `/logg-inn` (honouring a safe `til`) or to `/` goes to the landing target.
- **AC-6**: "Logg ut" deletes the current session on the server and goes to `/logg-inn`.
- **AC-7**: On `/glemt-passord`, submitting any email shows the same answer ("Hvis e-posten finnes hos oss, har vi sendt en lenke"). For an existing account it deletes that account's earlier reset tokens. It then queues the reset email with the link `<BETTER_AUTH_URL>/tilbakestill-passord?token=<token>`, through `queueEmail` (spec 0009 AC-1), which writes one `email_delivery` row and one `send_email` job together. The token is valid for 1 hour and works once. One account gets at most 3 reset emails per hour, counted per email from all IPs; beyond that the same answer shows and no email is sent. Per IP, at most 3 reset requests per 60 seconds.
- **AC-8**: On `/tilbakestill-passord`, the new password must be 12 to 128 characters and must not appear in the Have I Been Pwned breach list. If that check gets no answer within 3 seconds, the password is accepted and a Sentry warning (no password, no hash, no email) is sent. On success every session of the account ends and the page goes to `/logg-inn?melding=passord-endret`, which shows "Passordet er endret. Logg inn med det nye passordet." An expired or used token shows "Lenken er utløpt eller brukt" with a link back to `/glemt-passord`. The page reads the token, removes it from the address bar at once, and is served with `Referrer-Policy: no-referrer`.
- **AC-9**: `pnpm auth:set-password <email>` (run through varlock against the chosen environment) works as follows:
  - It asks for a password without echoing it and applies the AC-8 rules.
  - It creates or replaces the account's `credential` row, ends every session of the account, and records `password_set`.
  - An unknown email exits with an error and changes nothing.
  - `pnpm db:seed` gives every seeded account the dev password `passord-for-utvikling`, hashed the same way. It refuses to run against production.
  - *Note:* [spec 0012](../0012-local-dev-railway-environments/index.md) (AC-18) removed `auth:set-password`. A person who forgets a password uses the reset flow, which needs email; until email is on, `admin-create` (spec 0008, AC-1) can set the password of an account that is not yet an admin, and refuses one that already is. The demo seed now takes its password from `DEMO_PASSWORD`.
- **AC-10**: `/konto` lists the account's sessions that have not expired:
  - Each row shows browser and operating system, IP address ("Ukjent" when there is none), when it started, and when it was last active (at most 5 minutes stale).
  - The current session is marked, and the list is ordered by last active, newest first.
  - Each other session has "Logg ut" to end it; the current one ends through AC-6.
  - "Logg ut av alle andre økter", after a confirm, ends every session except the current one.
  - Only the account's own sessions are ever listed or ended, and a session token never reaches the browser.
- **AC-11**: `account_event` records these kinds:
  - `sign_in`, with session id, IP and browser.
  - `sign_in_failed`, when an account exists for the email. The reason is `wrong_password`, or `throttled`. A `throttled` row is written once per window, when that window first refuses.
  - `sign_out`.
  - `session_revoked`, one row per ended session, with its id.
  - `reset_requested`, `reset_done` and `password_set`.
  - `invite_accepted`, added by spec 0008 when an invite is accepted.

  A failed sign in for an email with no account writes one log line with no email in it, and no row. The app role can neither update nor delete an `account_event` row, and it reads only rows whose `user_id` is the signed in account.
- **AC-12**: The daily `auth_cleanup` job:
  - deletes expired sessions, expired `verification` rows, and `rate_limit` rows untouched for a day;
  - clears `ip_address` and `user_agent` on `account_event` rows older than 90 days that still hold either;
  - deletes `account_event` rows older than 5 years;
  - deletes `send_email` jobs that used up their attempts more than 7 days ago, because their payload still holds the address and a live link (on the worker's own connection, which owns Graphile Worker's tables).

  The same job also runs two cleanups that later specs own: spec 0008 clears invite tokens that expired more than 30 days ago, and spec 0009 deletes `email_delivery` rows older than 90 days. It writes one log line with the counts and checks in with Sentry Crons; that check in is the record of its last successful run. Running it twice in a row changes nothing the second time.
- **AC-13**: School server functions get their account from the session; with no session they answer `not_found`, as before. The `/s/$schoolSlug` layout opens the school through `withSchool`:
  - `not_found` shows the not found page.
  - `paused` shows the paused notice.
  - A closed school shows the read only banner.
  - Opening a school remembers it as the last school, writing only when that changes.
- **AC-14**: Server functions that run outside a school (the landing target, the school list, the session list and ending sessions) use a new pair, `accountInput(…)` and `accountHandler(…)`:
  - The pair validates input with Zod.
  - It refuses with `unauthenticated` when there is no session.
  - Otherwise it runs the handler inside `withAccount` (spec 0002), with `{ tx, userId, sessionId, data }`.

  The CI guard accepts a server function only with the school pair or the account pair.
- **AC-15**: `send_email` behaves by environment (spec 0009 AC-5 and AC-7 now own the details):
  - In dev and test (`outbox`), it writes each email to `OUTBOX_DIR`, as a `.json` and a `.html` file with the same name.
  - In production, until the product domain exists, it is `disabled`: it logs "email transport disabled" with the delivery id only, sends nothing and completes, so a reset request still shows the AC-7 answer. Once the domain exists, production switches to `mailjet`.
  - Production refuses to boot with `EMAIL_TRANSPORT=outbox`.
  - The job gives up after 5 attempts (3 when this spec was built; spec 0009 raised it).
- **AC-16**: Every new page (`/logg-inn`, `/glemt-passord`, `/tilbakestill-passord`, `/konto`, `/velg-skole`, `/ingen-skole`) meets these rules:
  - It uses only `packages/ui` parts and Paraglide strings, works by keyboard with visible focus at 390px wide, and passes the axe run (each route is added to `e2e/routes.ts`).
  - Form fields carry the right `autocomplete` (`username`, `current-password`, `new-password`), and password fields have a show and hide toggle.
  - `/velg-skole` lists each school's name and the person's role there, with the paused or read only marker, linking to `/s/<slug>`.
  - `/ingen-skole` says there is no school to open, with "Logg ut" and a link to "Konto".
- **AC-17**: `/api/auth/*` answers only `sign-in/email`, `sign-out`, `request-password-reset` and `reset-password`; every other Better Auth endpoint answers 404 (including `list-sessions`, `get-session`, `revoke-session`, `update-user`, `change-password` and `sign-up/email`). The server reads sessions through `auth.api` only.

## Decision

**Chosen option**: Option 1: Better Auth's email and password with database sessions behind an endpoint allow list. Our own `account_event` table and our own email throttle and breach check sit beside it, and Graphile Worker runs email and cleanup.

Configure self hosted Better Auth as spec 0001 set it out:
- Expose only the four endpoints the app uses, and turn off sign up.
- Record account events from Better Auth's hooks.
- Throttle per email and IP through Better Auth's `rate_limit` table under keyed hashes.
- Check breached passwords with our own timed call.
- Run email and cleanup as Graphile Worker jobs.

**Implementation skills**: `better-auth-best-practices`, `better-auth-security-best-practices`, `email-and-password-best-practices` (`better-auth/skills`, `.claude/skills/`) · `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/`) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Better Auth configuration** (pin `better-auth` to one exact version, 1.7.x at the time of writing; option paths below are checked against that version during the build):
- Drizzle adapter on the pooled app connection, with the schema keys matching the tables below. `account.modelName: 'auth_credential'`.
- Ids generated by Postgres (`gen_random_uuid()`, Drizzle `defaultRandom`), with Better Auth's `generateId` set to `false` (under `advanced.database` in current versions).
- `user.additionalFields.lastSchoolId` with `input: false`, so no client can set it.
- `emailAndPassword`:
  - `enabled: true`, `disableSignUp: true`;
  - `minPasswordLength: 12` and `maxPasswordLength: 128`, set explicitly;
  - `resetPasswordTokenExpiresIn: 3600`, `revokeSessionsOnPasswordReset: true`;
  - `sendResetPassword` (queues the job, AC-7), `onPasswordReset` (writes `reset_done`).
- `session`: `expiresIn` 7 days, `updateAge` 5 minutes, no `cookieCache`.
- `rateLimit`:
  - `enabled: true` in every environment, so tests see it, with `storage: 'database'`;
  - `customRules` keyed by path without the `/api/auth` prefix: `/sign-in/email` 5 per 60 s, the request reset path (`/request-password-reset`, or `/forget-password` on older versions) 3 per 60 s, and `/reset-password` 5 per 60 s;
  - plus a rule for `/__email-throttle-windows` (1 per hour) that never matches a request. Better Auth deletes `rate_limit` rows older than its longest window, so this rule keeps our 15 minute and 1 hour windows alive.
- `advanced.ipAddress.ipAddressHeaders: ['x-forwarded-for']`; `trustedOrigins: [BETTER_AUTH_URL]`.
- Plugins: `tanstackStartCookies()` last, so cookies set while reading a session in a server function (the sliding refresh) reach the browser.
- `verification.storeIdentifier`: plain by default, with an override for the `reset-password:` prefix that stores a SHA-256 hash of the token instead (`storedResetIdentifier`).
- No `haveIBeenPwned` plugin: it has no timeout and fails closed. Use `checkBreached` instead (below).

**Data model sketch** (one migration; `user` from spec 0002 is unchanged; every new table is global, with no `school_id`):

`session` (Better Auth core)

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK, default `gen_random_uuid()` |
| `user_id` | uuid | no | FK `user(id)` on delete cascade; index `session_user_id_idx` |
| `token` | text | no | unique; never sent to the browser except as the cookie |
| `expires_at` | timestamptz | no | |
| `ip_address` | text | yes | from `x-forwarded-for` (Traefik in Coolify is the only way in); null in local dev |
| `user_agent` | text | yes | |
| `created_at` | timestamptz | no | shown as "started" |
| `updated_at` | timestamptz | no | moved by Better Auth at most every 5 minutes (`updateAge`); shown as "last active" |

`auth_credential` (Better Auth's `account` model, renamed)

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `user_id` | uuid | no | FK `user(id)` on delete cascade |
| `account_id` | text | no | the user id, for `credential` |
| `provider_id` | text | no | always `credential` for now |
| `password` | text | yes | Better Auth's scrypt hash (`hashPassword` from `better-auth/crypto`, also used by the seed, the CLI, and spec 0008's `admin:create` and invite accept) |
| `access_token`, `refresh_token`, `id_token`, `scope` | text | yes | Better Auth core shape, unused |
| `access_token_expires_at`, `refresh_token_expires_at` | timestamptz | yes | unused |
| `created_at`, `updated_at` | timestamptz | no | |

Unique `auth_credential_provider_account_unique` on (`provider_id`, `account_id`).

`verification`: `id` uuid PK, `identifier` text not null (indexed), `value` text not null, `expires_at`, `created_at`, `updated_at` timestamptz. It holds reset tokens.

`rate_limit`: `id` uuid PK, `key` text not null unique, `count` integer not null, `last_request` bigint not null. This is Better Auth's shape, in epoch milliseconds. It holds Better Auth's IP limits and our own keys:
- `signin-email-ip:<hmac>` (email and IP);
- `signin-email:<hmac>` (email, all IPs);
- `reset-email:<hmac>` (email, all IPs);
- `invite:<hmac>` (IP, 10 per 60 s, shared by the invite functions; spec 0008 AC-10).

For our keys, `last_request` holds the window start and is never moved by a later attempt.

`account_event`

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK, default `gen_random_uuid()` |
| `user_id` | uuid | no | FK `user(id)` on delete cascade |
| `kind` | text | no | `CHECK (kind in ('sign_in','sign_in_failed','sign_out','session_revoked','reset_requested','reset_done','password_set','invite_accepted'))`; `invite_accepted` added by spec 0008 (migration 0016) |
| `reason` | text | yes | `CHECK ((kind = 'sign_in_failed') = (reason is not null))`, values `wrong_password`, `throttled` |
| `session_id` | uuid | yes | no FK, since the session row is deleted long before the event; set for `sign_in`, `sign_out`, `session_revoked` |
| `ip_address`, `user_agent` | text | yes | cleared after 90 days (AC-12) |
| `at` | timestamptz | no | default now() |

Index `account_event_user_at_idx` on (`user_id`, `at desc`); index `account_event_at_idx` on (`at`) for cleanup.

Relationships: `user` 1:N `session`, `user` 1:N `auth_credential` (one `credential` row today), `user` 1:N `account_event`. A `user` row is deleted only by #44, after anonymisation and past retention (spec 0002), so the cascade never cuts a living account's history short.

**State transitions**:
- A session is created at sign in and slides on use (AC-4).
- It ends by sign out, by being ended from `/konto`, by a password reset or set, or by expiry.
- Ended sessions are deleted at once; expired ones are deleted by `auth_cleanup`. There are no other states.
- Each throttle key has two states, counting and refusing, inside one 15 minute window, then starts over.

**Throttle mechanics** (sign in; AC-3, AC-11):
- `hooks.before` on `/sign-in/email` normalises the email (`lower(trim)`) and computes both keys. It counts the email and IP key first, and counts the email key only when the email and IP key did not refuse. For each key it runs one atomic statement: `insert … on conflict (key) do update set count = case when <window over> then 1 else rate_limit.count + 1 end, last_request = case when <window over> then <now> else rate_limit.last_request end returning count, last_request`.
- If either count is over its limit (10 for email and IP, 50 for email), it refuses with `429 { code: 'EMAIL_THROTTLED', retryAfterSeconds }`. The UI builds the sentence from that.
- Counting happens before the password check, so parallel requests cannot slip past it.
- `hooks.after` on a successful sign in deletes both keys.
- When an account exists and a count has just gone one over its limit, it writes one `sign_in_failed` with reason `throttled`.
- After a 401 it writes `sign_in_failed` with reason `wrong_password`, or the unknown account log line.
- A null IP (local dev) uses `unknown` in the key.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/auth/sign-in/email` (Better Auth) | POST | `email`, `password` | session cookie | public, throttled | 401 same body for both causes (AC-2); 429 `EMAIL_THROTTLED` or Better Auth's IP limit, with retry time (AC-3) |
| `/api/auth/sign-out` | POST | none | cookie cleared | session | none |
| `/api/auth/request-password-reset` | POST | `email` | always 200 | public, throttled | 429 (IP limit only; the per account cap answers 200 and sends nothing) |
| `/api/auth/reset-password` | POST | `token`, `newPassword` | 200 | public (token) | 400 invalid or expired token; 400 too short, too long or breached |
| any other `/api/auth/*` | any | none | 404 | none | always 404 (AC-17) |
| `accountLanding` (server fn, account pair) | GET | none | `LandingTarget` (`school` with slug, `picker`, `no_school`, and `admin` from spec 0008) | session | `unauthenticated` |
| `mySchools` (server fn, account pair) | GET | none | `{ slug, displayName, role, access }[]` from `listMySchools` | session | `unauthenticated` |
| `mySessions` (server fn, account pair) | GET | none | `{ id, current, browser, os, ipAddress, createdAt, lastActiveAt }[]` | session | `unauthenticated` |
| `endSession` (server fn, account pair) | POST | `sessionId: uuid` | `{ ok: true }` | session, own session only, not the current one | `not_found` (not yours or already gone), `is_current` |
| `endOtherSessions` (server fn, account pair) | POST | none | `{ ended: number }` | session | `unauthenticated` |
| `openSchool` (server fn, school pair, action `school.open`) | GET | `slug` | `{ displayName, role, access }`, and remembers the last school | member | `not_found`, `paused` |

`/`, `/logg-inn` and the app layouts call `accountLanding` or the session resolver in `beforeLoad` on the server, and treat `unauthenticated` as signed out. `endSession` and `endOtherSessions` work like this:
1. Read the ids to end (the account's sessions, minus the current one).
2. Delete those rows.
3. Insert one `session_revoked` per id. Inserts use no `RETURNING`.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| any school server function | `userId` for `withSchool` | `auth.api.getSession({ headers })` → `session.userId`, wired into `configureSchoolFns({ resolveUserId })` |
| account server functions | `userId`, `sessionId` | the same `getSession` call, inside `accountHandler` |
| sign in redirect | landing target | `landingTarget` (core) over `user.last_school_id` and `listMySchools` (spec 0002), plus `isSystemAdmin` from a `system_admin` row (spec 0008; `amISystemAdmin` in `apps/web/src/features/account/system-admin.ts`) |
| sign in redirect | `til` | the `til` query param, checked by `safeReturnPath(til, origin)` (core, pure; rules in AC-5) |
| `openSchool` | last school | `rememberLastSchool(db, { userId, schoolId: scope.schoolId })` (spec 0002; writes only when it differs) |
| throttle refusal | `retryAfterSeconds` | the refusing key's `last_request` (window start) + 15 minutes − now; for Better Auth's IP limit, its `X-Retry-After` |
| throttle keys | the hashes | `HMAC-SHA256(key, lower(trim(email)))`, plus `:` and the IP for the email and IP key. The HMAC key is derived from `BETTER_AUTH_SECRET` with HKDF (info `email-throttle`), so there is no new secret and no plain email is stored |
| session list | browser, OS | `browserLabel(userAgent)` (core, pure, own regexes, no library). Browser is one of `edge`, `opera`, `samsung`, `firefox`, `chrome`, `safari`, `other`, tested in that order (`CriOS` counts as chrome, `FxiOS` as firefox). OS is one of `windows`, `macos`, `ios`, `android`, `linux`, `other`. The words come from Paraglide |
| session list | IP address | `session.ip_address`; null shows "Ukjent" |
| session list | started, last active | `session.created_at`, `session.updated_at` |
| session list | current | `session.id` equals the id from `getSession` |
| `account_event` `sign_in` | session id, IP, browser | the new session row, in `databaseHooks.session.create.after` |
| `account_event` `sign_in_failed` | `user_id` | the `user` row found by `lower(email)`; none → log line only |
| `account_event` `reset_done` | `user_id` | `onPasswordReset({ user })` |
| `account_event` other kinds | IP, browser | the request's `x-forwarded-for` and `user-agent` |
| reset email | link | `${BETTER_AUTH_URL}/tilbakestill-passord?token=${token}`, built from the `token` argument of `sendResetPassword` (not its `url`) |
| reset email | greeting | none: the email greets with no name, so the job payload holds only `{ deliveryId, to, template: 'password_reset', fields: { link } }` (spec 0009) |
| reset email | subject, body, button | the `password_reset` React Email template in `packages/email`, from Paraglide strings (spec 0009) |
| notice after reset | text | `melding` query param; only the known value `passord-endret` maps to a Paraglide message, anything else shows nothing |
| breach check | breached or not | `checkBreached(password)`: SHA-1, the first 5 hex characters sent to the Pwned Passwords range API with `Add-Padding: true` and `AbortSignal.timeout(3000)`; a timeout or error returns `unknown` (accepted, warning) |
| `auth:set-password` | target database | `--env dev|test|prod` through varlock, on the app role connection |
| cleanup | "older than 90 days / 5 years" | `now` at job start, passed in |
| cleanup schedule | time | Graphile crontab `17 1 * * *` (UTC; Graphile cron has no time zones), about 03:17 in Oslo in summer |
| all times shown | time zone | Europe/Oslo, formatted at the edge (the app is Norway only) |

**Key invariants**:
- Better Auth never creates an account: its sign up stays off. Accounts come only from `pnpm db:seed` (dev and test), from `pnpm admin:create`, and from accepted invites (spec 0008), each through its own code. `pnpm auth:set-password` only sets the password of an account that already exists.
- Only the four allowed Better Auth endpoints are reachable (AC-17). A session token never leaves the server except in the `httpOnly` cookie.
- A failed sign in answers the same for an unknown email and a wrong password, and the throttle treats both the same.
- Throttle counts are taken atomically before the password is checked. A refused attempt never extends a window, and no state other than `rate_limit` rows decides a refusal.
- `account_event` rows are append only on the app role (no UPDATE, no DELETE grant). Only `auth_cleanup` on the platform role clears IP and browser after 90 days and deletes rows after 5 years.
- Every page that is not public resolves the session on the server before it renders; there is no client only guard.
- `til` never sends anyone off this site.
- A reset token appears in no log, no Sentry event and no referrer, and the database holds only its hash (`verification.storeIdentifier`, keeping the `reset-password:` prefix). Sentry and pino scrub the `token` query param, and Graphile Worker's logger never prints job payloads.
- Time, ids and randomness come in from the edge; `safeReturnPath`, `browserLabel` and the throttle window maths are pure functions in `packages/core/src/auth/`.

**Security model**:
- Public: `/logg-inn`, `/glemt-passord`, `/tilbakestill-passord`, the four allowed `/api/auth/*` endpoints, `/api/health`, `/styleguide` (the dev showcase, as today), `/invitasjon` (spec 0008, the invite token is its key), and `/api/email/events` (spec 0009, Mailjet's callback behind basic auth). Everything else requires a session.
- Account scope: `/konto`, `/velg-skole`, `/ingen-skole` and the account server functions see only the signed in account's own data. The system admin signs in the same way, and with no school to open lands on `/admin` (spec 0008 AC-16).
- School scope: unchanged from spec 0004. This feature adds `school.open` (every role, read) to `schoolActions` for the layout.
- Roles and grants (migration):
  - App role: SELECT, INSERT, UPDATE and DELETE on `session`, `auth_credential`, `verification` and `rate_limit`. Better Auth runs on the pooled app connection, with no RLS on these global tables, like `user`.
  - App role on `account_event`: SELECT and INSERT only, under RLS. SELECT `using (user_id = app_user_id())`. INSERT `with check (true)`, because hooks run before any context is set.
  - Platform role on `account_event`: SELECT, UPDATE (`ip_address`, `user_agent`) and DELETE, with policies `account_event_platform_select`, `_update` and `_delete`, each `using (true)` and limited `to gront_lys_platform`. It gets nothing on the other four tables.
  - Add all five tables to the catalog guard's list of global tables.
- Graphile Worker: `pnpm db:migrate` (*Note:* `pnpm db:setup` since [spec 0012](../0012-local-dev-railway-environments/index.md), AC-11a) installs its schema on the owner connection. The app role holds no rights on Graphile Worker's tables, since their rows carry other jobs' payloads. It queues only through `app_queue_send_email(payload json)`, a `security definer` function (it runs with its owner's rights) that calls `add_job` for `send_email` alone (migration 0015; spec 0009 raised it to 5 attempts and gave the platform role EXECUTE too). The worker's own connection runs the jobs and deletes old failed ones (AC-12).
- CSRF: Better Auth's origin check with `trustedOrigins: [BETTER_AUTH_URL]`, plus `SameSite=Lax` cookies.
- Client IP: trusted only because Traefik is the single entry point and overwrites `x-forwarded-for`. An e2e or deploy check confirms a spoofed header is replaced. Putting a CDN such as Cloudflare in front later needs this revisited. (*Note:* [spec 0012](../0012-local-dev-railway-environments/index.md) (AC-25) replaced Traefik with Railway's edge: Better Auth now reads the client IP from `x-real-ip`, which that edge sets, and the bootstrap runbook's spoof check covers it.)
- Password storage: Better Auth's default scrypt. The hash lives only in `auth_credential.password`.
- Compliance scope: GDPR.
  - IP address and browser are personal data. They live on the session (deleted with it) and on `account_event` (cleared after 90 days).
  - Logs carry ids only, never emails, IPs or tokens, through the redacting pino logger.
  - The breach check sends only the first 5 characters of the password's SHA-1 hash, padded, never the password or the account.
  - Audit logging of account events is required here, and `account_event` is that log.

**Configuration required**:
- `BETTER_AUTH_SECRET`: signs cookies and tokens, and seeds the throttle HMAC key. Spec 0001 already names it for Slice 1; add it to `.env.schema` and to Secrets Manager as `DEV_`, `TEST_` and `PROD_`.
- `BETTER_AUTH_URL`: the app's public origin, used for links and `trustedOrigins` (already named in spec 0001).
- `EMAIL_TRANSPORT`: `outbox` (dev, test), `disabled` (PR previews, and production until the product domain exists) or `mailjet` (spec 0009, with its own keys). The env schema refuses `outbox` when `NODE_ENV=production`.
- `OUTBOX_DIR`: where `outbox` writes emails. Default `.outbox` at the repo root (git ignored).
- Already present: `DATABASE_URL_UNPOOLED` (Graphile Worker), `DATABASE_URL_PLATFORM` (cleanup) and `SENTRY_DSN` (the Crons check in).

**Critical test scenarios**:
- **Happy path** (Playwright, verifies **AC-1**, **AC-6**, **AC-10**, **AC-13**): a seeded faglig leder signs in and lands on `/s/<slug>`. They open `/konto` and see one session marked current. They sign out and are back on `/logg-inn`.
- **Reset** (verifies **AC-7**, **AC-8**, **AC-15**): request a reset and read the link from the outbox. A breached password is refused; a good one is accepted. The old session is gone, the new password signs in, and the token is no longer in the address bar.
- **Throttle** (verifies **AC-2**, **AC-3**, **AC-11**):
  - 10 wrong passwords for one email from one IP; the right password from that IP is then refused with the minutes left, while another IP still signs in.
  - 50 attempts spread over many IPs refuse the email everywhere.
  - 20 parallel requests never get past the count.
  - An unknown email behaves the same.
  - One success clears the counts.
  - One `throttled` event is written per window.
- **Revocation** (two browser contexts, verifies **AC-4**, **AC-10**): end another session from `/konto`; that session's next request redirects to `/logg-inn`.
- **Endpoint allow list** (verifies **AC-17**, **AC-10**): `GET /api/auth/list-sessions`, `/get-session` and `POST /api/auth/change-password` answer 404, and no response body anywhere carries a session token.
- **Open redirect** (unit tests on `safeReturnPath` plus one e2e, verifies **AC-5**): `til=//evil.example`, `/\evil.example`, `/%09/evil.example`, a `til` with a tab, `https://evil.example` and `/logg-inn` all land on the landing target.
- **Auth and permission** (integration, verifies **AC-11**, **AC-13**, **AC-14**):
  - A signed out call to a school server function answers `not_found`; a signed out `mySessions` answers `unauthenticated`.
  - `endSession` with another account's session id answers `not_found` and ends nothing.
  - The app role cannot update or delete an `account_event` row and sees no other account's rows; the platform role can read, clear and delete them.
- **Cleanup** (integration, verifies **AC-12**): seed expired sessions, an old event with an IP, and a 6 year old event. Run `auth_cleanup` twice; the second run changes nothing.
- **Breach check down** (verifies **AC-8**): the range API times out; the reset succeeds and a warning is captured.
- **Cookie slides** (verifies **AC-4**): after a request more than 5 minutes after sign in, the `Set-Cookie` response carries a fresh expiry.

## Build plan

Tracer Bullet: the first task is one real thread from the sign in form to an opened school and back out. The others thicken it one strand at a time.

1. **Thin thread: sign in, land in the school, sign out.**
   - One migration for the whole data model: the five tables, grants, the app and platform policies on `account_event`, and the catalog guard list.
   - Better Auth in `apps/web` with the configuration above, an exact pinned version, and the `/api/auth/$` route with the AC-17 allow list.
   - `resolveUserId` wired from `getSession`, and the seed's dev passwords (hashed with `hashPassword`, refusing production).
   - `/logg-inn` with TanStack Form and Zod over `packages/ui` fields.
   - `/` redirecting to the landing target, and the `/s/$schoolSlug` layout with `openSchool` (`school.open`) and `rememberLastSchool`.
   - "Logg ut" in the shell's account menu, plus the `sign_in` and `sign_out` events.
   - The Playwright happy path.

   Satisfies **AC-1**, **AC-4**, **AC-6**, **AC-13**, **AC-16**, **AC-17**.
2. **Account scope and redirects:**
   - `accountInput` and `accountHandler` over `withAccount`, and the widened CI guard.
   - `accountLanding` and `mySchools`, with `/velg-skole` and `/ingen-skole`.
   - `safeReturnPath` in core, and the signed out redirect with `til` on every app route.

   Satisfies **AC-1**, **AC-5**, **AC-14**, **AC-16**.
3. **Throttle and failure records:**
   - Better Auth's `rateLimit` IP rules.
   - The atomic email and IP throttle and the email cap in `hooks.before` and `hooks.after`.
   - `sign_in_failed` events (one `throttled` per window), the unknown account log line, and one message for both causes.

   Satisfies **AC-2**, **AC-3**, **AC-11**.
4. **Password reset through the worker:**
   - Graphile Worker in `apps/worker`: its schema installed by `pnpm db:migrate`, the `app_queue_send_email` queue function (no grants on its tables), and a logger that never prints payloads.
   - The `send_email` task behind an `EmailTransport` port (`outbox`, `disabled`), with a maximum of 3 attempts.
   - `sendResetPassword` deleting older tokens and queueing the job, under the per account cap.
   - `/glemt-passord` and `/tilbakestill-passord`: the token is removed from the URL, `no-referrer` is set, and the token param is scrubbed in Sentry and pino.
   - `checkBreached`, called from `hooks.before` on `/reset-password` and from the CLI.
   - The `reset_requested` and `reset_done` events, and `pnpm auth:set-password` recording `password_set`.

   Satisfies **AC-7**, **AC-8**, **AC-9**, **AC-11**, **AC-15**, **AC-16**.
5. **The account page and its sessions:**
   - `/konto` with the "Aktive økter" section, and `browserLabel` in core.
   - `mySessions`, `endSession` and `endOtherSessions`, writing `session_revoked` events, with the confirm dialog.
   - The account menu link to "Konto".

   Satisfies **AC-10**, **AC-11**, **AC-16**.
6. **Cleanup:**
   - The `auth_cleanup` cron (`17 1 * * *` UTC). It uses the app connection for sessions, verifications and rate limits, and the platform connection for `account_event`.
   - The worker's own connection deletes `send_email` jobs that failed more than 7 days ago (added in the review fixes).
   - Each run writes its count log line and checks in with Sentry Crons.

   Satisfies **AC-12**.

## Consequences

**Positive**:
- `withSchool` and every school server function now run for a real signed in person, so #8 can build on it at once.
- One login page, one session model and one event table serve every role and the system admin, so #10 to #14 add rules, not plumbing.
- Graphile Worker and TanStack Form are set up once, with a real first use, so #8 and later forms copy a working pattern.

**Negative / tradeoffs**:
- In production, password reset sends nothing until the product domain exists and `EMAIL_TRANSPORT` becomes `mailjet` (spec 0009). Until then you set passwords with `pnpm auth:set-password`. (*Note:* [spec 0012](../0012-local-dev-railway-environments/index.md) removed that command; until then `admin-create` can set the password of an account that is not yet an admin, and everyone else waits for the reset flow.)
- Writing an `account_event` row is not in the same transaction as Better Auth's own write. If the event insert fails, the sign in still stands and the failure goes to Sentry. The record can have a rare gap; refusing a sign in because logging failed would be worse.
- The throttle still has a residual lockout path:
  - A stranger cannot lock a leader out from the leader's own network.
  - One IP adds at most 10 to the email wide count per window, so refusing an email everywhere takes at least 6 IPs guessing within 15 minutes, and keeps it refused for 15 minutes at a time.
  - The 12 character minimum and the breach check make the guessing itself harmless, and #12's trusted devices can remove this last path.
- No cookie cache, and a session refresh at most every 5 minutes, together mean one database read per request and a small write every 5 minutes per active session. That is cheap at this scale, and it is what makes ending a session immediate.
- Our throttle keys live in Better Auth's `rate_limit` table, and our hooks depend on its endpoint paths. A Better Auth upgrade can move either, so the version is pinned exactly and the throttle tests guard it.
- Self hosted auth means you own Better Auth upgrades and its security notices (already accepted in spec 0001).

**Neutral**:
- Spec 0001 planned Graphile Worker for #8 and TanStack Form for later; both now arrive with #7.
- Spec 0004's guard gains the account pair, and `schoolActions` gains `school.open`.
- New routes follow the bokmål URL words, and school pages live under `/s/<slug>/`.

## Follow-up

- [x] #9 built real email with Mailjet in place of SES (spec 0009). Production moves from `disabled` to `mailjet` once the product domain exists; that switch and its live checks are tracked in spec 0009, not here.
- [ ] #12 adds:
  - two factor, required for the system admin;
  - step up;
  - changing password and email on `/konto`, through new allowed endpoints with the breach check and events;
  - trusted devices that skip the email throttle.

  It reuses `account_event` and adds its own kinds.
- [ ] #13 shows `account_event` in the audit log viewer and adds "opened the school" to the school log (spec 0002).
- [ ] #35 replaces the signed out branch of `/` (today a redirect to `/logg-inn`) with the public landing page.
- [x] Spec 0001's stack table still says Graphile Worker arrives with #8 and lists TanStack Form as later; update its "When" cells next time it is touched (done in the cleanup before slice 2).
- [x] Spec 0004 and the guard wording in root `AGENTS.md` and `apps/web/AGENTS.md` describe the school pair only. After the build, they should name the account pair too. `/sync` updates the AGENTS.md files; the spec 0004 note is for `/architect`.
- [x] Once the worker runs, `apps/worker/AGENTS.md` and root `AGENTS.md` should record Graphile Worker as in use, plus the `auth:set-password` command (`/sync` after the build).
