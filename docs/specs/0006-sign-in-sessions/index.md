# 0006. Sign in and sessions: Better Auth email and password, database sessions, a sign in history

**Date**: 2026-10-02
**Status**: Proposed

## Summary

A faglig leder signs in with email and password, stays signed in for 7 days while they keep using the app, and can reset a forgotten password from an emailed link. The account page lists every place the account is signed in, so a stranger's session can be spotted and ended. Guessing is slowed down (throttled) rather than locking anyone out, and every sign in, failure, sign out and reset is recorded in an `account_event` table. This builds on the Better Auth setup spec 0001 chose and gives `withSchool` (spec 0002) its real signed in account; it also brings Graphile Worker (the background job runner) and TanStack Form in now, because this is their first use.

## Requirements

**User stories**:
- As a faglig leder, I want to sign in with my email and password and land straight in my school, so that I can get to work between lessons.
- As a faglig leder, I want to reset a forgotten password myself, so that I never have to call anyone to get back in.
- As a faglig leder, I want to see where my account is signed in and end any session I don't recognise, so that a lost phone or a stranger can be cut off at once.
- As the system admin, I want every sign in, failure and reset recorded, so that a break in can be traced afterwards.

**Acceptance criteria** (the contract):
- **AC-1**: Signing in on `/logg-inn` with a correct email and password creates a database session and sets the session cookie (`httpOnly`, `SameSite=Lax`, `Secure` outside local dev). It then goes to the `til` path when one is present and safe (AC-5), else to the landing target of spec 0002 AC-8: a school → `/s/<slug>`, two or more → `/velg-skole`, none → `/ingen-skole`. The email is matched without regard to case.
- **AC-2**: A wrong password and an unknown email give the same message ("Feil e-post eller passord") and the same response. There is no way to create an account from the web: `POST /api/auth/sign-up/email` is refused.
- **AC-3**: Guessing is throttled, never locked. Per IP: at most 5 sign in attempts per 60 seconds and 3 reset requests per 60 seconds. Per email: after 10 failed sign ins within 15 minutes, further attempts for that email are refused without checking the password, from any IP, until the 15 minute window ends. This applies the same way to emails with and without an account. The refusal says "For mange forsøk. Prøv igjen om N minutter." with N rounded up from the time left. A successful sign in clears that email's count.
- **AC-4**: A session lasts 7 days and slides: each use moves the expiry forward, at most once per 24 hours. An expired session is treated as signed out. There is no cookie cache, so a session that is ended (AC-6, AC-8, AC-10) is refused on its very next request.
- **AC-5**: A signed out request to any app page (`/s/*`, `/konto`, `/velg-skole`, `/ingen-skole`) redirects to `/logg-inn?til=<path and query>`. `til` is used only when it is a path on this site: it starts with `/`, not with `//` or `/\`, and resolves to the same origin; anything else is ignored. A signed in visit to `/logg-inn` or `/` goes to the landing target.
- **AC-6**: "Logg ut" deletes the current session on the server and goes to `/logg-inn`.
- **AC-7**: On `/glemt-passord`, submitting any email shows the same answer ("Hvis e-posten finnes hos oss, har vi sendt en lenke"). For an existing account it queues one `send_email` job with a link to `/tilbakestill-passord?token=…`. The token is valid for 1 hour and works once.
- **AC-8**: On `/tilbakestill-passord`, the new password must be 12 to 128 characters and must not appear in the Have I Been Pwned breach list. If that check gets no answer within 3 seconds, the password is accepted and a Sentry warning (no password, no hash, no email) is sent. On success every session of the account ends and the page goes to `/logg-inn` with the notice "Passordet er endret. Logg inn med det nye passordet." An expired or used token shows "Lenken er utløpt eller brukt" with a link back to `/glemt-passord`.
- **AC-9**: `pnpm auth:set-password <email>` asks for a password without echoing it, applies the AC-8 rules, sets it, ends every session of that account, and records `password_set`. An unknown email exits with an error and changes nothing. `pnpm db:seed` gives every seeded account the dev password `passord-for-utvikling` (dev and test only).
- **AC-10**: `/konto` lists the account's sessions that have not expired: browser and operating system, IP address, started, last active (at most 5 minutes stale), with the current session marked. The list is ordered by last active, newest first. Each other session has "Logg ut" to end it; the current one ends through AC-6. "Logg ut av alle andre økter", after a confirm, ends every session except the current one. Only the account's own sessions are ever listed or ended, and a session token never reaches the browser.
- **AC-11**: `account_event` records `sign_in` (with session id, IP and browser), `sign_in_failed` (an account exists for the email; reason `wrong_password` or `throttled`), `sign_out`, `session_revoked` (the ended session's id), `reset_requested`, `reset_done` and `password_set`. A failed sign in for an email with no account writes one log line with no email in it and no row. The app role can neither update nor delete an `account_event` row, and it reads only rows whose `user_id` is the signed in account.
- **AC-12**: The daily `auth_cleanup` job deletes expired sessions, expired `verification` rows and `rate_limit` rows untouched for a day. It clears `ip_address` and `user_agent` on `account_event` rows older than 90 days and deletes rows older than 5 years. It records its last successful run and checks in with Sentry Crons. Running it twice in a row changes nothing the second time.
- **AC-13**: School server functions get their account from the session: with no session they answer `not_found`, as before. The `/s/$schoolSlug` layout opens the school through `withSchool`. `not_found` shows the not found page, `paused` shows the paused notice, a closed school shows the read only banner, and opening a school remembers it as the last school.
- **AC-14**: Server functions that run outside a school (the landing target, the session list and ending sessions) use a new `accountInput(…)` / `accountHandler(…)` pair, which validates input with Zod and refuses with `unauthenticated` when there is no session. The CI guard accepts a server function only with the school pair or the account pair.
- **AC-15**: In dev and test, `send_email` writes each email as one JSON file in `OUTBOX_DIR`. In production, until #9 adds SES, it logs "email transport disabled" (no address) and completes, so a reset request still shows the AC-7 answer. Production refuses to boot with `EMAIL_TRANSPORT=outbox`.
- **AC-16**: Every new page (`/logg-inn`, `/glemt-passord`, `/tilbakestill-passord`, `/konto`, `/velg-skole`, `/ingen-skole`) uses only `packages/ui` parts and Paraglide strings. It works by keyboard with visible focus at 390px wide, and passes the axe run (each route added to `e2e/routes.ts`). Form fields carry the right `autocomplete` (`username`, `current-password`, `new-password`), and password fields have a show and hide toggle.

## Decision

**Chosen option**: Option 1: Better Auth's email and password with database sessions, our own `account_event` table and email throttle, Graphile Worker for email and cleanup.

Configure self hosted Better Auth as spec 0001 set it out. Turn off sign up. Add the breach check and a `last_seen_at` session field. Record account events from Better Auth's hooks. Throttle per email through Better Auth's `rate_limit` table under a keyed hash. Run email and cleanup as Graphile Worker jobs.

**Implementation skills**: `better-auth-best-practices`, `better-auth-security-best-practices`, `email-and-password-best-practices` (`better-auth/skills`, `.claude/skills/`) · `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/`) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one migration; `user` from spec 0002 is unchanged; every new table is global, with no `school_id`):

`session` (Better Auth core, plus one extra field)

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK, generated by Postgres (`database.generateId: false`, the same as `user`) |
| `user_id` | uuid | no | FK `user(id)` on delete cascade; index `session_user_id_idx` |
| `token` | text | no | unique; never sent to the browser except as the cookie |
| `expires_at` | timestamptz | no | |
| `ip_address` | text | yes | from `x-forwarded-for` (Traefik in Coolify is the only way in); null in local dev |
| `user_agent` | text | yes | |
| `last_seen_at` | timestamptz | no | default now(); Better Auth `additionalFields`, written by AC-10's 5 minute touch |
| `created_at`, `updated_at` | timestamptz | no | managed by Better Auth |

`auth_credential` (Better Auth's `account` model, renamed with `account.modelName`)

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `user_id` | uuid | no | FK `user(id)` on delete cascade |
| `account_id` | text | no | Better Auth sets it to the user id for `credential` |
| `provider_id` | text | no | always `credential` for now |
| `password` | text | yes | Better Auth's scrypt hash |
| `access_token`, `refresh_token`, `id_token`, `scope` | text | yes | Better Auth core shape, unused |
| `access_token_expires_at`, `refresh_token_expires_at` | timestamptz | yes | unused |
| `created_at`, `updated_at` | timestamptz | no | |

Unique `auth_credential_provider_account_unique` on (`provider_id`, `account_id`).

`verification`: `id` uuid PK, `identifier` text not null (indexed), `value` text not null, `expires_at`, `created_at`, `updated_at` timestamptz. Holds reset tokens.

`rate_limit`: `id` uuid PK, `key` text not null unique, `count` integer not null, `last_request` bigint not null (Better Auth's shape, epoch milliseconds). It holds Better Auth's IP limits and our email throttle keys (`signin-email:<hmac>`).

`account_event`

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK, default `gen_random_uuid()` |
| `user_id` | uuid | no | FK `user(id)` on delete cascade (an account is only deleted after anonymisation, past retention, spec 0002) |
| `kind` | text | no | `CHECK (kind in ('sign_in','sign_in_failed','sign_out','session_revoked','reset_requested','reset_done','password_set'))` |
| `reason` | text | yes | `CHECK ((kind = 'sign_in_failed') = (reason is not null))`, values `wrong_password`, `throttled` |
| `session_id` | uuid | yes | no FK, since the session row is deleted long before the event; set for `sign_in`, `sign_out`, `session_revoked` |
| `ip_address`, `user_agent` | text | yes | cleared after 90 days (AC-12) |
| `at` | timestamptz | no | default now() |

Index `account_event_user_at_idx` on (`user_id`, `at desc`); index `account_event_at_idx` on (`at`) for cleanup.

Relationships: `user` 1:N `session`, `user` 1:N `auth_credential` (one `credential` row today), `user` 1:N `account_event`.

**State transitions**: a session is created at sign in, may be touched to extend it (AC-4, AC-10), and ends by sign out, by being ended from `/konto`, by a password reset or set, or by expiry. Ended sessions are deleted at once; expired ones by `auth_cleanup`. There are no other states.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/auth/sign-in/email` (Better Auth) | POST | `email`, `password` | session cookie | public, rate limited | 401 same body for both causes (AC-2); 429 with retry time (AC-3) |
| `/api/auth/sign-out` | POST | none | cookie cleared | session | none |
| `/api/auth/request-password-reset` | POST | `email`, `redirectTo: /tilbakestill-passord` | always 200 | public, rate limited | 429 |
| `/api/auth/reset-password` | POST | `token`, `newPassword` | 200 | public (token) | 400 invalid or expired token; 400 `PASSWORD_COMPROMISED`, too short or too long |
| `/api/auth/sign-up/email` | POST | none | refused | none | always refused (`disableSignUp`) |
| `accountLanding` (server fn, account pair) | GET | none | `LandingTarget` (`school` + slug, `picker`, `no_school`) | session | `unauthenticated` |
| `mySchools` (server fn, account pair) | GET | none | `listMySchools` rows (for `/velg-skole`) | session | `unauthenticated` |
| `mySessions` (server fn, account pair) | GET | none | `{ id, current, browser, os, ipAddress, createdAt, lastSeenAt }[]` | session | `unauthenticated` |
| `endSession` (server fn, account pair) | POST | `sessionId: uuid` | `{ ok: true }` | session, own session only, not the current one | `not_found` (not yours or already gone), `is_current` |
| `endOtherSessions` (server fn, account pair) | POST | none | `{ ended: number }` | session | `unauthenticated` |
| `openSchool` (server fn, school pair, action `school.open`) | GET | `slug` | `{ displayName, role, access }` and remembers the last school | member | `not_found`, `paused` |

Sessions are listed and ended through these server functions, not the Better Auth client's `listSessions` or `revokeSession`, so tokens stay on the server. The server functions call `auth.api.*` with the request headers.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| any school server function | `userId` for `withSchool` | `auth.api.getSession({ headers })` → `session.userId`, wired into `configureSchoolFns({ resolveUserId })` |
| sign in redirect | landing target | `landingTarget` (core) over `user.last_school_id` and `listMySchools` (spec 0002) |
| sign in redirect | `til` | the `til` query param, checked by `safeReturnPath(til, origin)` (core, pure) |
| `openSchool` | last school | `rememberLastSchool(db, { userId, schoolId: scope.schoolId })` (spec 0002) |
| throttle refusal | "N minutes" | the throttle row's window start + 15 minutes − now, rounded up; IP limit: Better Auth's `X-Retry-After` |
| email throttle | throttle key | `HMAC-SHA256(key, lower(trim(email)))`, key derived from `BETTER_AUTH_SECRET` with HKDF (info `email-throttle`), so no new secret and no plain email stored |
| session list | browser, OS | `browserLabel(userAgent)` (core, pure): returns codes such as `{ browser: 'chrome', os: 'windows' }`; the UI words come from Paraglide, unknown → "Ukjent nettleser" |
| session list | IP address | `session.ip_address` (from `x-forwarded-for` via Better Auth `advanced.ipAddress.ipAddressHeaders`) |
| session list | last active | `session.last_seen_at`, touched when it is 5 minutes or more older than `now` in the session resolver |
| session list | current | `session.id` equals the id from `getSession` |
| `account_event` row | IP, browser | the request's `x-forwarded-for` and `user-agent`; for `sign_in`, from the new session row |
| `account_event` `sign_in_failed` | `user_id` | the `user` row found by `lower(email)`; none → log line only |
| reset email | link | Better Auth's `url` in `sendResetPassword`, built from `BETTER_AUTH_URL` |
| reset email | the person's name in the greeting | not used: the email greets with no name, so the job payload holds only `to`, the template id and the link |
| cleanup | "older than 90 days / 5 years" | `now` at job start, passed in; 5 years = `at < now − interval '5 years'` |
| all times shown | time zone | Europe/Oslo, formatted at the edge (the app is Norway only) |

**Key invariants**:
- No account is created through the web. Accounts come only from `pnpm db:seed` (dev), `pnpm auth:set-password` on an account that already exists, and later #10 and #11 invites.
- A session token never leaves the server except in the `httpOnly` cookie.
- A failed sign in answers the same for an unknown email and a wrong password, and the email throttle treats both the same.
- Nobody is ever locked out for longer than the 15 minute throttle window, and no state other than `rate_limit` rows decides it.
- `account_event` rows are append only on the app role (no UPDATE, no DELETE grant). Only `auth_cleanup` on the platform role clears IP and browser after 90 days and deletes rows after 5 years.
- Every page that is not public resolves the session on the server before it renders; there is no client only guard.
- `til` never sends anyone off this site.
- Time, ids and randomness come in from the edge; `safeReturnPath`, `browserLabel` and the throttle window maths are pure functions in `packages/core/src/auth/`.

**Security model**:
- Public: `/logg-inn`, `/glemt-passord`, `/tilbakestill-passord`, `/api/auth/*`, `/api/health`, and `/styleguide` (dev showcase, as today). Everything else requires a session.
- Account scope: `/konto`, `/velg-skole`, `/ingen-skole` and the account server functions see only the signed in account's own data. The system admin signs in the same way. With no membership they land on `/ingen-skole` until #10 adds the admin area.
- School scope: unchanged from spec 0004; this feature adds `school.open` (every role, read) to `schoolActions` for the layout.
- Roles and grants (migration): the app role gets SELECT, INSERT, UPDATE and DELETE on `session`, `auth_credential`, `verification` and `rate_limit` (Better Auth runs on the pooled app connection, with no RLS on these global tables, like `user`). On `account_event` the app role gets SELECT and INSERT only, with RLS: SELECT `using (user_id = app_user_id())`, INSERT `with check (true)` (hooks run before any context is set). The platform role gets SELECT, UPDATE (`ip_address`, `user_agent`) and DELETE on `account_event`, and nothing on the other four. Add all five to the catalog guard's list of global tables.
- CSRF: Better Auth's origin check with `trustedOrigins: [BETTER_AUTH_URL]`; `SameSite=Lax` cookies.
- Password storage: Better Auth's default scrypt; the hash lives only in `auth_credential.password`.
- Compliance scope: GDPR. IP address and browser are personal data; they live on the session (deleted with it) and on `account_event` (cleared after 90 days). Logs carry ids only, never emails or IPs, through the redacting pino logger. The breach check sends only the first 5 characters of the password's SHA-1 hash to Have I Been Pwned (k-anonymity), never the password or the account. Audit logging of account events is required here, and `account_event` is that log.

**Configuration required**:
- `BETTER_AUTH_SECRET`: signs cookies and tokens, and seeds the email throttle HMAC key (already named in spec 0001 for Slice 1; add to `.env.schema` and Secrets Manager as `DEV_`, `TEST_` and `PROD_`).
- `BETTER_AUTH_URL`: the app's public origin, used for links and `trustedOrigins` (already named in spec 0001).
- `EMAIL_TRANSPORT`: `outbox` (dev, test) or `disabled` (production until #9 adds `ses`). The env schema refuses `outbox` when `NODE_ENV=production`.
- `OUTBOX_DIR`: where `outbox` writes emails, default `.outbox` at the repo root (git ignored).
- The worker already has `DATABASE_URL_UNPOOLED` for Graphile Worker, and `SENTRY_DSN` for the Crons check in.

**Critical test scenarios**:
- Happy path: a seeded faglig leder signs in, lands on `/s/<slug>`, opens `/konto`, sees one session marked current, signs out and is back on `/logg-inn` (Playwright), verifies **AC-1**, **AC-6**, **AC-10**, **AC-13**.
- Reset: request a reset, read the link from the outbox, set a breached password (refused), set a good one, the old session is gone and the new password signs in, verifies **AC-7**, **AC-8**, **AC-15**.
- Throttle: 10 wrong passwords for one email from changing IPs, then the right password is refused with the minutes left; the same for an unknown email; one success clears the count, verifies **AC-3**, **AC-2**.
- Revocation: end another session from `/konto`; that session's next request redirects to `/logg-inn` (two browser contexts), verifies **AC-4**, **AC-10**.
- Open redirect: `til=//evil.example`, `til=/\evil.example` and `til=https://evil.example` all land on the landing target (unit tests on `safeReturnPath`, plus one e2e), verifies **AC-5**.
- Auth/permission: a signed out call to a school server function answers `not_found`; a signed out `mySessions` answers `unauthenticated`; `endSession` with another account's session id answers `not_found` and ends nothing; the app role cannot update or delete an `account_event` row and sees no other account's rows (integration), verifies **AC-11**, **AC-13**, **AC-14**.
- Cleanup: seed expired sessions, an old event with an IP and a 6 year old event; run `auth_cleanup` twice; the second run changes nothing (integration), verifies **AC-12**.
- Breach check down: the HIBP call times out; the reset succeeds and a warning is captured, verifies **AC-8**.

## Build plan

Tracer Bullet: the first task is one real thread from the sign in form to an opened school and back out. The others thicken it one strand at a time.

1. **Thin thread: sign in, land in the school, sign out.** One migration for the whole data model (the five tables, grants, RLS on `account_event`, the catalog guard list). Then Better Auth in `apps/web`:
   - The `auth` instance with the Drizzle adapter, `account.modelName: 'auth_credential'`, Postgres generated uuids, `disableSignUp`, `session.expiresIn` 7 days and `updateAge` 1 day, no cookie cache, `trustedOrigins`, the `x-forwarded-for` IP header, and `last_seen_at` as an additional field.
   - The `/api/auth/$` server route, and `resolveUserId` wired from `getSession`.
   - The seed's dev passwords.
   - `/logg-inn` with TanStack Form and Zod over `packages/ui` fields.
   - `/` redirecting to the landing target, and the `/s/$schoolSlug` layout with `openSchool` (`school.open`) and `rememberLastSchool`.
   - "Logg ut" in the shell's account menu, and the `sign_in` and `sign_out` events.
   - The Playwright happy path.

   Satisfies **AC-1**, **AC-4**, **AC-6**, **AC-13**, **AC-16**.
2. **Account scope and redirects:**
   - `accountInput`/`accountHandler` and the widened CI guard.
   - `accountLanding` and `mySchools`.
   - `/velg-skole` and `/ingen-skole`.
   - `safeReturnPath` in core, and the signed out redirect with `til` on every app route.

   Satisfies **AC-1**, **AC-5**, **AC-14**, **AC-16**.
3. **Throttle and failure records:**
   - Better Auth `rateLimit` with `storage: 'database'` and the custom rules for sign in (5 per 60 s) and reset requests (3 per 60 s).
   - The email throttle in a `hooks.before` and `hooks.after` pair on sign in (count failures under the HMAC key, refuse at 10 within 15 minutes, clear on success).
   - `sign_in_failed` events, the unknown email log line, and one message for both causes.

   Satisfies **AC-2**, **AC-3**, **AC-11**.
4. **Password reset through the worker:**
   - Graphile Worker in `apps/worker`. Its schema is installed by `pnpm db:migrate` on the owner connection, and the app role gets the grants to queue jobs.
   - The `send_email` task behind an `EmailTransport` port, with `outbox` and `disabled`.
   - `sendResetPassword` queueing the job.
   - `/glemt-passord` and `/tilbakestill-passord`.
   - The breach check, with a 3 s timeout and fail open with a warning, plus `revokeSessionsOnPasswordReset` and the `reset_requested` and `reset_done` events.
   - `pnpm auth:set-password`, recording `password_set`.

   Satisfies **AC-7**, **AC-8**, **AC-9**, **AC-11**, **AC-15**, **AC-16**.
5. **The account page and its sessions:**
   - `/konto` with the "Aktive økter" section.
   - `browserLabel` in core, and the 5 minute `last_seen_at` touch in the session resolver.
   - `mySessions`, `endSession` and `endOtherSessions`, with `session_revoked` events and the confirm dialog.
   - The account menu link to "Konto".

   Satisfies **AC-10**, **AC-11**, **AC-16**.
6. **Cleanup:**
   - The `auth_cleanup` cron, daily at 03:17 Europe/Oslo. It uses the app connection for sessions, verifications and rate limits, and the platform connection for `account_event`.
   - It records its last run and checks in with Sentry Crons.

   Satisfies **AC-12**.

## Consequences

**Positive**:
- `withSchool` and every school server function now run for a real signed in person; #8 can build on it at once.
- One login page, one session model and one event table serve every role and the system admin, so #10 to #14 add rules, not plumbing.
- Graphile Worker and TanStack Form are set up once, with a real first use, so #8 and later forms copy a working pattern.

**Negative / tradeoffs**:
- In production, password reset does nothing until #9 adds SES. Until then you set passwords with `pnpm auth:set-password`.
- Writing an `account_event` row is not in the same transaction as Better Auth's own write. If the event insert fails, the sign in still stands, and the failure goes to Sentry. The record can have a rare gap; refusing a sign in because logging failed would be worse.
- Without a hard lock, a patient attacker gets 10 guesses per email per 15 minutes (about 960 a day). The 12 character minimum and the breach check make that harmless for real passwords, and #12's two factor closes it.
- No cookie cache means one database read per request to check the session. That is cheap at this scale, and it is what makes ending a session immediate.
- The email throttle uses Better Auth's `rate_limit` table for our own keys. A future Better Auth change to that table's shape would touch our code too.
- Self hosted auth means you own Better Auth upgrades and its security notices (already accepted in spec 0001).

**Neutral**:
- Spec 0001 planned Graphile Worker for #8 and TanStack Form for later; both now arrive with #7.
- Spec 0004's guard gains the account pair, and `schoolActions` gains `school.open`.
- New routes follow the bokmål URL words, and school pages live under `/s/<slug>/`.

## Follow-up

- [ ] #9 replaces `EMAIL_TRANSPORT=disabled` with `ses` in production; until then reset works only in dev and test.
- [ ] #12 adds two factor (and requires it for the system admin), step up, and changing password and email on `/konto`; it reuses `account_event` and adds its own kinds.
- [ ] #13 shows `account_event` in the audit log viewer and adds "opened the school" to the school log (spec 0002).
- [ ] #35 replaces the signed out branch of `/` (today a redirect to `/logg-inn`) with the public landing page.
- [ ] Spec 0001's stack table still says Graphile Worker arrives with #8 and lists TanStack Form as later; update its "When" cells next time it is touched.
- [ ] Once the worker runs, `apps/worker/AGENTS.md` and root `AGENTS.md` should record Graphile Worker as in use, plus the `auth:set-password` command (`/sync` does this after the build).
