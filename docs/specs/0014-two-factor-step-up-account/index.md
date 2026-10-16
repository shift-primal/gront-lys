# 0014. Two factor, step up, and account settings: Better Auth's two factor plugin with recovery codes, a ten minute confirmation before sensitive actions, and password and email changes on /konto

**Date**: 2026-10-15
**Status**: In Progress

## Summary

Every account can turn on two factor sign in (a six digit code from an authenticator app on top of the password), with ten recovery codes for a lost phone. It is required for the faglig leder and the system admin, and offered to everyone else. Before a sensitive action (changing a role, deactivating someone, sending a reset, resetting someone's two factor, changing your own email, pausing or closing a school) the app asks you to confirm it is you, with your password or your code, and then trusts that session for ten minutes. On `/konto` you can change your password and your email (the old address approves, the new one confirms), and a browser you mark as remembered skips the code, and the sign in throttle, for 30 days. It is all built on the Better Auth plugin the stack already runs, so the codes, encryption and lockout are not our own crypto.

## Requirements

**User stories**:
- As a faglig leder, I want my login to need something besides my password, so that a leaked password alone does not open the school's health and case data.
- As a system admin, I want two factor required on my account, so that a stolen password cannot create schools or invite leaders (spec 0008).
- As a teacher, I want to turn on two factor if I want it, and skip it if I have no phone for it.
- As anyone with two factor, I want recovery codes and a "remember this browser" box, so that a lost phone or a daily sign in is not a lockout or a chore.
- As a faglig leder, I want the app to ask for my password again before I change someone's access, so that a colleague at my unlocked PC cannot do it.
- As a faglig leder, I want to reset a teacher's two factor when they lose their phone, and as a faglig leder who lost mine, I want Grønt Lys support to do it for me after checking who I am.
- As anyone, I want to change my own password and email without asking anyone, and my old address to approve an email change, so that nobody can quietly move my login.

**Acceptance criteria** (the contract):
- **AC-1** (set up): `/konto/to-trinn` lets a signed in account turn on two factor: it asks for the password, then shows a QR code (drawn from the `otpauth://` link, issuer "Grønt Lys", label the account email) and the same secret as text in groups of four for typing by hand, then asks for a six digit code from the app. Only a correct code turns it on (`user.two_factor_enabled` true, `two_factor.verified` true). A wrong password answers "Feil passord"; a wrong code "Koden stemmer ikke. Sjekk at klokken på telefonen er riktig." and keeps the same secret, so the person can try again. Leaving before the code is entered leaves two factor off. Turning it on ends every other session of the account and keeps the one that set it up; the page says "To-trinns innlogging er på. Du er logget ut på andre enheter." (from the review, 2026-10-16).
- **AC-2** (recovery codes): turning it on shows ten recovery codes once, with "Kopier" and "Last ned" (a `gront-lys-gjenopprettingskoder.txt` with the codes and the date), and the page does not move on until "Jeg har lagret kodene" is ticked. Each code works once. "Lag nye koder" (password) replaces all ten and shows them once the same way. The page shows how many unused codes are left, never the codes.
- **AC-3** (sign in with a code): for an account with two factor on, a correct password on `/logg-inn` creates no session; the page moves to a code step ("Skriv inn koden fra appen") with "Husk denne nettleseren i 30 dager" (unticked by default) and "Bruk en gjenopprettingskode i stedet". A correct code (or an unused recovery code) creates the session and lands as spec 0006 does. The code step expires after 10 minutes ("Innloggingen tok for lang tid. Start på nytt."). Five wrong codes in one code step end it ("For mange feil koder. Logg inn på nytt."), and the person starts again from the password. Across code steps, wrong codes are counted twice, so someone who only has the password cannot lock the owner out from their own IP (from the review, 2026-10-16): ten in 15 minutes from one IP lock the code step for that account from that IP, and twenty in an hour from all IPs lock it for that account everywhere, counting only codes the IP lock did not already refuse. Either lock answers "For mange feil koder. Prøv igjen om {minutes} minutter." until its window ends. A correct code clears both counts, and a password change or reset clears the account count. The first refusal in each window emails the account `code_step_locked` (AC-15), so the owner learns their password is known. Better Auth's own `accountLockout` is off. A remembered browser never reaches the code step, so it is never locked. Each Better Auth error code the step can answer (`INVALID_CODE`, `INVALID_BACKUP_CODE`, `INVALID_TWO_FACTOR_COOKIE`, `TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE`, `ACCOUNT_TEMPORARILY_LOCKED`, a 429 from the rate limit) maps to one of these messages in `apps/web/src/features/auth/messages.ts`.
- **AC-4** (required roles): two factor is required for an account that is a system admin or the active faglig leder of any school (`member.role = 'faglig_leder'`, `status = 'active'`). Such an account without two factor, once signed in, lands on `/konto/to-trinn` with "Rollen din krever to-trinns innlogging. Sett det opp før du fortsetter." A leader of a paused or closed school still counts; a deactivated leader does not. Until it is on, every school and platform server function answers `two_factor_setup_required`, and so does every account function that declares `requiresTwoFactor: true` (every one except `/konto`'s, the setup's, `accountLanding` and sign out), and every page under `/s/` and `/admin` sends the browser to `/konto/to-trinn`; `/konto`, sign out and the setup itself still work. The rule is read on every request, so becoming a leader later (handover, #51) asks for it at the next page.
- **AC-5** (offered to the rest): every other account sees a "To-trinns innlogging" section on `/konto` with its state ("Av" or "På") and "Slå på", and can turn it off again ("Slå av", after a confirm). A required account sees "Sett opp på nytt" instead of "Slå av": it turns two factor off and goes straight to the setup, and AC-4 holds it there until it is on again. "Slå av", "Sett opp på nytt" and "Lag nye koder" need both the password (Better Auth checks it) and a code step up (AC-7) on the same session, so a stolen session plus a leaked password cannot swap in someone else's app.
- **AC-6** (remembered browsers): ticking "Husk denne nettleseren" stores a signed cookie and a server record for 30 days, refreshed at each sign in. A remembered browser skips the code step, and its sign in attempts skip the email wide throttle key of spec 0006 (AC-3 there), so nobody can lock that person out of their own remembered browser by guessing from elsewhere. The per email and IP key and Better Auth's IP limits still apply. A browser counts as remembered only when its signed `trust_device` cookie (value `<hmac>!<identifier>`, HMAC SHA-256 over `<user id>!<identifier>` with the Better Auth secret, as the plugin makes it) matches the account the email belongs to and a live `verification` row with that identifier and that user id exists; the lookup runs on every attempt, known email or not, so the answer time does not reveal an account. `/konto/to-trinn` shows how many remembered browsers the account has and "Glem alle nettlesere", which ends every remembered browser at once. Turning two factor off, a reset (AC-11, AC-12), a password change and a password reset also forget them all.
- **AC-7** (step up): a sensitive action run on a session not confirmed in the last 10 minutes answers `step_up_required`. The browser then shows "Bekreft at det er deg" with the password field, or the six digit code field when the account has two factor on; a correct answer marks the session confirmed (`session.confirmed_at` = now) and runs the action once more, unchanged. An unused recovery code is accepted in place of the six digit code (and is used up). A wrong answer says "Feil passord" or "Koden stemmer ikke"; five wrong answers on one session in 15 minutes answer "For mange forsøk. Prøv igjen om litt." These failures count only toward this per session limit, never toward the sign in lockout of AC-3, so a stolen session cannot lock the owner out. Completing a sign in counts as a confirmation. A session Better Auth mints in place of an existing one (turning two factor on, changing the password) keeps the old session's `confirmed_at`, so these never confirm a session by themselves.
- **AC-8** (which actions step up): role change, deactivate, reactivate, the reset email and the two factor reset on `/s/<slug>/personer`; changing your own email; and pause, resume, close and the leader's two factor reset in `/admin`. Changing your own password, turning two factor off, "Sett opp på nytt" and making new recovery codes ask for the password through Better Auth, and on an account with two factor on they also need a code step up (AC-5). Nothing else steps up.
- **AC-9** (change password): `/konto` "Bytt passord" takes the current password, a new one and the new one again. The new one follows spec 0006 (12 to 128 characters, the breach check, "Passordet er funnet i et kjent datalekk. Velg et annet."). On an account with two factor on it also needs a code step up (AC-8). The server forces `revokeOtherSessions` to true whatever the browser sends, and runs the breach check only for a signed in request. On success every other session ends, remembered browsers are forgotten (AC-6), and the page says "Passordet er byttet. Du er logget ut på andre enheter." A wrong current password answers "Feil passord".
- **AC-10** (change email): `/konto` "Bytt e-post" (step up) takes the new address (valid, at most 254 characters, stored lower cased). A taken address answers the same as a free one, so the form never reveals who has an account. If the current address is verified, an email goes to it first ("Godkjenn bytte av e-post"); its link leads to `/bekreft-epost`, which then sends a confirm email to the new address; that link changes the login email and marks it verified. If the current address was never verified, the confirm email goes straight to the new address. Links last one hour and work once; a new request replaces the earlier one, so only the newest links work. Until the last link is used, the old email still signs in and `/konto` shows "Venter på bekreftelse fra <ny adresse>" and "Avbryt". Opening a link never signs anyone in: the last link changes the email of the account it was made for, and the person keeps whatever sessions they had. A new address already in use when the last link is opened answers "Adressen er allerede i bruk" and changes nothing. When the change lands, the account's reset tokens are deleted, its other sessions end, its remembered browsers are forgotten, and `email_verified` is true. `member_invite.email` is left alone (it records where an invite went). With `EMAIL_TRANSPORT=disabled` the button is disabled with "E-post er ikke slått på ennå".
- **AC-11** (a leader resets a member's two factor): on `/s/<slug>/personer`, an `active` member with a linked account that has two factor on gets "Tilbakestill to-trinns" (after a confirm, behind step up). It turns the person's two factor off, deletes their secret and recovery codes, forgets their remembered browsers and ends all their sessions, queues the `two_factor_reset` email to the person's own address (unless email is disabled), and the leader sees "To-trinns er tilbakestilt. Personen må logge inn på nytt." It is refused with `account_protected` ("Kontakt Grønt Lys for å tilbakestille to-trinns for denne personen.") when the account is a system admin or the active faglig leder of any school, and with `not_allowed` on the leader's own row and every `faglig_leder` row (spec 0010 AC-13).
- **AC-12** (support resets a leader's two factor): on `/admin/skoler/<id>`, the school's active faglig leder row gets "Tilbakestill to-trinns" (behind step up) with the note "Bekreft hvem personen er på telefon før du gjør dette." It does the same as AC-11 for that account, and also removes the leader's password and queues the normal reset email to the leader's own address, so someone who talked support into the reset still needs the leader's mailbox to get in. It is refused with `is_admin` when the account is a system admin; a system admin who lost both phone and codes is restored by the runbook (Follow-up).
- **AC-13** (records): every change records an `account_event` on the account it concerns, with IP and browser where a request carries them: `two_factor_enabled`, `two_factor_disabled`, `two_factor_reset`, `backup_codes_generated`, `backup_code_used`, `step_up_confirmed`, `step_up_failed`, `password_changed`, `email_change_requested`, `email_changed`, `trusted_browsers_forgotten`. A wrong code at sign in records `sign_in_failed` with reason `wrong_code` on the account named by the code step's `2fa-` verification row, and hitting the AC-3 lock records reason `code_locked`. Exactly one `sign_in` row is recorded per session that reaches the browser; a password step that leads to a code step records nothing until the code passes. AC-11 also records `member_event` `two_factor_reset` (actor the leader, member the person); AC-12 records `platform_event` `two_factor_reset` with the school and member. No row holds a code, a secret, an email or a token.
- **AC-14** (secrets at rest): the TOTP secret and the recovery codes are stored encrypted with the Better Auth secret, never in plain text, never in a log, Sentry or an event. The secret leaves the server only in the AC-1 setup answer; the codes only in the AC-2 answers.
- **AC-15** (emails): four new templates in `packages/email`, built like `password_reset` (button, footer, colours, plain text part, no names): `email_change_approve` (to the old address, "Godkjenn bytte av e-post", naming no new address), `email_change_confirm` (to the new address, "Bekreft ny e-post"), and `two_factor_reset` ("To-trinns innlogging er slått av for kontoen din. Var det ikke deg, kontakt faglig leder."), and `code_step_locked` ("Noen skrev riktig passord til kontoen din, men feil kode mange ganger. Var det ikke deg, bytt passordet ditt nå.", with a "Bytt passord" button to `/glemt-passord`). Each goes through the worker queue and `email_delivery` (spec 0009).
- **AC-16** (exposed endpoints): `/api/auth/*` lets through exactly these ten paths and 404s the rest: the four of spec 0006 plus `/two-factor/enable`, `/two-factor/disable`, `/two-factor/generate-backup-codes`, `/two-factor/verify-totp`, `/two-factor/verify-backup-code` and `/change-password`. Email change and its links run through our own server functions (`requestEmailChange`, `cancelEmailChange`, `confirmEmailLink`); Better Auth's `/change-email` and `/verify-email` stay closed.
- **AC-17** (quality): every new page, step and dialog meets WCAG 2.1 AA (keyboard, visible focus, labelled controls, works at 390px; the code field is `inputmode="numeric"` with `autocomplete="one-time-code"`; the QR code has the text secret beside it as its alternative), passes the axe run, every string is a Paraglide message, and `pnpm lint` passes.

## Decision

**Chosen option**: Option 1: Better Auth's `twoFactor` plugin (TOTP plus recovery codes and trusted browsers), our own step up on the session row checked by the server function wrappers, Better Auth's change password, and our own small email change flow.

The plugin already runs in our pinned Better Auth version, stores secrets encrypted, locks out guessing and handles the second sign in step; we add the rules only we know (who must use it, which actions step up, who may reset it) at the edges that already check permissions.

**Implementation skills**: `two-factor-authentication-best-practices`, `better-auth-best-practices`, `better-auth-security-best-practices`, `email-and-password-best-practices` (`better-auth/skills`, `.claude/skills/`) · `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `react-email` (`resend/react-email`, `.claude/skills/`) · `shadcn` (user level) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning, options compared, what the law says, and every sub decision with its runner up: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one migration, `0022_two_factor`):

`two_factor` (new global auth table, like `session`: no `school_id`, the app role reaches it without RLS; Better Auth's `twoFactor` model, named with `twoFactorTable`):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK, `gen_random_uuid()` (Better Auth runs with `generateId: false`) |
| `user_id` | uuid | no | FK `user(id)` on delete cascade, UNIQUE (one per account) |
| `secret` | text | no | encrypted by Better Auth with `BETTER_AUTH_SECRET` |
| `backup_codes` | text | no | the ten codes, encrypted the same way (`storeBackupCodes: 'encrypted'`, the default) |
| `verified` | boolean | no | default false; true once the first code passed (AC-1) |
| `failed_verification_count` | integer | no | default 0; Better Auth's lockout count (AC-3) |
| `locked_until` | timestamptz | yes | set by Better Auth after the tenth wrong code |
| `created_at`, `updated_at` | timestamptz | no | default now |

`user` gains `two_factor_enabled boolean not null default false` (Better Auth's field).

`session` gains `confirmed_at timestamptz` (nullable, no default): the last step up or completed sign in on this session (AC-7). Existing sessions start null, so the first sensitive action after the deploy asks once. The late hook (below) sets it when a sign in completes, and copies the old value when Better Auth replaces a session.

`email_change` (new global auth table, app role without RLS, one live row per account):

| Column | Type | Null | Notes |
|---|---|---|---|
| `user_id` | uuid | no | PK, FK `user(id)` on delete cascade |
| `new_email` | text | no | lower cased, at most 254 |
| `step` | text | no | CHECK in `approve_old`, `confirm_new` |
| `token_hash` | text | no | SHA-256 of the current link's token; the token itself is never stored |
| `expires_at` | timestamptz | no | one hour after the email was queued |
| `created_at` | timestamptz | no | default now |

A new request replaces the row; using a link moves it to `confirm_new` with a new token, or deletes it when the email changes. `auth_cleanup` deletes expired rows. We use our own table and tokens, not Better Auth's change email flow, because its tokens are signed JWTs that work for the whole hour, cannot be revoked, carry both addresses in the URL, and its last step creates a session for whoever opens the link.

Remembered browsers need no table: Better Auth keeps each one as a `verification` row with identifier `trust-device-<random>` and value the user id, expiring after 30 days. "Glem alle" deletes the account's `trust-device-%` rows. The sign in code step uses `2fa-…` verification rows, also Better Auth's own. `auth_cleanup` already deletes expired verification rows.

Event kinds, each one `as const` array in core that also generates its CHECK:
- `accountEventKinds` (`packages/core/src/auth/values.ts`) gains the eleven kinds of AC-13; `signInFailedReasons` gains `wrong_code`.
- `memberEventKinds` gains `two_factor_reset`.
- `platformEventKinds` gains `two_factor_reset`.
- `email_delivery.template` CHECK gains `email_change_approve`, `email_change_confirm`, `two_factor_reset`.

Grants (same migration):
- App role: SELECT, INSERT, UPDATE, DELETE on `two_factor` and `email_change` (Better Auth runs on the app connection, as for `session`); UPDATE on `session(confirmed_at)`; the existing user and verification grants cover the rest.
- Platform role (AC-12 only): SELECT on `two_factor(user_id)`, DELETE on `two_factor`, UPDATE on `user(two_factor_enabled)`, DELETE on `session` and on `verification` rows (all three account tables, never school data). Its RLS policies, where a table has them, allow these for `true`, like `platform_event`.
- `app_account_is_protected(target uuid) returns boolean`: `STABLE SECURITY DEFINER`, owned by the owner, `set search_path = public, pg_temp`, EXECUTE to `gront_lys_app` only. True when `target` is in `system_admin` or has an active `faglig_leder` member in any school. A function, because RLS hides other schools from a leader (AC-11).

**State transitions** (two factor per account):
- off → pending: `/two-factor/enable` with the password writes a `two_factor` row with `verified` false (replacing an earlier pending one).
- pending → on: a correct code through `/two-factor/verify-totp` sets `verified` and `user.two_factor_enabled`.
- on → off: `/two-factor/disable` with the password, or a reset (AC-11, AC-12), deletes the row and clears the flag.
- on → on: new recovery codes replace the old ones.

Step up per session: `confirmed_at` older than 10 minutes (or null) → refused; correct answer → `confirmed_at` = now.

**Core additions** (`packages/core`, pure, `now` passed in):
- `auth/values.ts`: `stepUpWindowMs = 10 * 60 * 1000`, `trustedBrowserDays = 30`, `codeStepSeconds = 600`, the new event kinds and reason.
- `auth/two-factor.ts`: `twoFactorRequired({ isSystemAdmin, leaderSchoolCount })` → boolean (AC-4); `stepUpFresh(confirmedAt, now)` → boolean (AC-7); `canResetTwoFactor({ actorMemberId, target, targetProtected })` → `Result<void, 'not_allowed' | 'account_protected' | 'not_enabled'>` (AC-11).
- `access/school.ts`: no new key; the reset runs under `member.resetAccess` (spec 0004 already names "reset passwords and two factor"). `access/platform`: a new action `leader.resetTwoFactor`.

**Database helpers** (`packages/db`):
- `auth.ts`: `confirmSession(db, sessionId, now)`, `sessionConfirmedAt(db, sessionId)`, `countTrustedBrowsers(db, userId)`, `forgetTrustedBrowsers(db, userId)`, `resetTwoFactor(tx, userId)` (deletes the row, clears the flag, forgets browsers, ends sessions; returns whether two factor was on), `accountSecurityFacts(tx, userId)` → `{ isSystemAdmin, leaderSchoolCount, twoFactorEnabled }` for AC-4.
- `people-admin.ts`: `resetMemberTwoFactor(tx, …)`: school lock, target row, `app_account_is_protected`, `canResetTwoFactor`, `resetTwoFactor`, `recordMemberEvent`, `account_event`, and `queueEmail` in the same transaction.
- `admin.ts`: `resetLeaderTwoFactor(tx, …)` on the platform role, recording `platform_event` and `account_event`.

**Better Auth config** (`apps/web/src/features/auth/auth.ts`):
- `twoFactor({ issuer: 'Grønt Lys', twoFactorTable: 'two_factor' model mapped in the Drizzle adapter, totpOptions: { digits: 6, period: 30 }, backupCodeOptions: { amount: 10 }, trustDeviceMaxAge: 30 days, twoFactorCookieMaxAge: 600, accountLockout: { enabled: false } })`, placed before `tanstackStartCookies()` in `plugins`.
- `user.changeEmail` stays off. Email change is our own (`email_change` above): `requestEmailChange` makes a token with `randomBytes(32)`, stores its hash, and queues the email; `confirmEmailLink` checks the hash, the expiry and the step, then either queues the confirm email to the new address or, in one transaction, checks the address is still free (mapping `user_email_lower_unique` to `email_taken` for a race), updates `user.email` and `email_verified`, and does the AC-10 cleanup. Link target `/bekreft-epost?token=…`; the token is scrubbed from logs and Sentry like the reset token.
- `rateLimit.customRules`: `/two-factor/verify-totp` and `/two-factor/verify-backup-code` 5 per minute, `/change-password` 5 per minute, `/two-factor/enable` 5 per minute. The plugin's own limit (3 per 10 seconds on every `/two-factor/*` path) stays; both apply.
- `hooks.before` (runs before every plugin hook):
  - `/sign-in/email`: a remembered browser (AC-6) skips only the email wide key in `countSignIn`.
  - `/change-password`: refuse without a session; force `revokeOtherSessions: true`; the AC-9 step up when two factor is on; then the breach check as on `/reset-password`.
  - `/two-factor/disable`, `/two-factor/generate-backup-codes`, and `/two-factor/enable` when two factor is on: the code step up (AC-5).
  - `/two-factor/enable`, `/two-factor/disable`, `/two-factor/generate-backup-codes`, `/change-password`: a per session count of password tries (5 per 15 minutes, a `rate_limit` key `pwcheck:<session id hash>`), so a stolen session cannot guess the password, and cannot use up the owner's own tries on their session (from the review, 2026-10-16; it was per account).
  - `/two-factor/verify-totp` and `/two-factor/verify-backup-code` without a session (the code step, AC-3): the two code counts, keys `code-ip:<hash of user id and IP>` (10 per 15 minutes) and `code:<hash of user id>` (20 per hour), read from the `2fa-` verification row's user id; refused before the plugin runs.
  - `/two-factor/verify-totp` and `/two-factor/verify-backup-code` with a session: refused when two factor is already on (with a session these paths serve only the pending setup, and the plugin does not lock them out).
- Our sign in after logic moves into a small plugin, `gl-after`, listed after `twoFactor()` and before `tanstackStartCookies()`, because Better Auth runs `hooks.after` before plugin hooks and the plugin rewrites the sign in answer. It sees the final `newSession`:
  - when a real session results (password only, remembered browser, or a passed code step), it records `sign_in`, sets `confirmed_at`, clears the throttle keys and strips the token from the body;
  - when the plugin answered with the code step (`twoFactorRedirect`), it leaves that answer for the browser and records nothing;
  - on a failed code it records `sign_in_failed` `wrong_code` or `code_locked`; on a used recovery code `backup_code_used`;
  - when Better Auth replaced an existing session (setup verify, change password), it copies the old `confirmed_at` and records the AC-13 kind, not `sign_in`.
- `sign_in` moves out of the `session.create` database hook, which also fires for the session the plugin throws away (AC-13). `password_changed`, every reset and every email change also call `forgetTrustedBrowsers`.

**Step up in the wrappers** (`apps/web/src/features/access/`):
- `schoolHandler(key, fn, { stepUp: true })` and `platformHandler(key, fn, { stepUp: true })`, and `accountHandler(fn, { stepUp: true })`, check `stepUpFresh(sessionConfirmedAt, now)` after the permission check and before `fn`, answering `{ ok: false, error: 'step_up_required' }`.
- All three wrappers also answer `two_factor_setup_required` (AC-4) when `twoFactorRequired` holds and two factor is off; the account wrapper only for functions marked `requiresTwoFactor` (none of `/konto`'s).
- The guard test (`server-fn-guard.test.ts`) gains a list of the AC-8 functions and fails when one lacks `stepUp: true`.
- Browser side: `withStepUp(call)` in `apps/web/src/features/account/step-up.tsx` runs a call, and on `step_up_required` opens the dialog, sends `confirmStepUp`, then runs the same call once more.

**API surface** (server functions; Better Auth endpoints marked BA):

| Function | Method | Key inputs | Key outputs | Pair, key | Key errors |
|---|---|---|---|---|---|
| BA `/two-factor/enable` | POST | `password` | `totpURI`, `backupCodes` | session | `INVALID_PASSWORD`, `TOTP_ALREADY_ENABLED` |
| BA `/two-factor/verify-totp` | POST | `code`, `trustDevice?` | session cookie (sign in) or enabled (setup) | two factor cookie or session | `INVALID_CODE`, 429 locked |
| BA `/two-factor/verify-backup-code` | POST | `code`, `trustDevice?` | session cookie | two factor cookie | `INVALID_BACKUP_CODE`, 429 locked |
| BA `/two-factor/disable` | POST | `password` | ok | session | `INVALID_PASSWORD` |
| BA `/two-factor/generate-backup-codes` | POST | `password` | `backupCodes` | session | `INVALID_PASSWORD` |
| BA `/change-password` | POST | `currentPassword`, `newPassword`, `revokeOtherSessions: true` | ok | session | `INVALID_PASSWORD`, `PASSWORD_BREACHED` |
| `myTwoFactor` | GET | none | `enabled`, `required`, `unusedCodes`, `trustedBrowsers` | account | |
| `forgetBrowsers` | POST | none | `forgotten` count | account | |
| `confirmStepUp` | POST | `password?` or `code?` (exactly one, the one the account needs) | ok | account | `wrong_password`, `wrong_code`, `throttled`, `locked` |
| `requestEmailChange` | POST | `newEmail` | `{ sentTo: 'current' \| 'new' }` | account, `stepUp` | `email_disabled`, `same_email` |
| `cancelEmailChange` | POST | none | ok | account | |
| `confirmEmailLink` | POST | `token` | `{ next: 'check_new' \| 'changed' }` | none (the token is the proof, no session made), IP throttle shared with the invite page | `invalid_link`, `email_taken` |
| `resetMemberTwoFactor` | POST | `memberId` | ok | school, `member.resetAccess`, `stepUp` | `not_allowed`, `account_protected`, `not_enabled` |
| `resetLeaderTwoFactor` | POST | `schoolId` | ok | platform, `leader.resetTwoFactor`, `stepUp` | `is_admin`, `not_enabled`, `no_leader` |

The existing `changeMemberRole`, `deactivateMember`, `reactivateMember`, `sendMemberReset`, `pauseSchool`, `resumeSchool` and `closeSchool` gain `stepUp: true` (AC-8). `confirmEmailLink` is a fifth narrow pair beside the invite pair: it runs before any session exists, so it gets its own `emailLinkInput` and `emailLinkHandler` (IP throttle, no session), allowed only in `src/features/account/email-link.ts`, and the guard test learns it.

**Pages**:
- `/logg-inn`: the code step after the password (AC-3), same page, focus moved to the code field.
- `/konto`: new sections "Passord" (AC-9), "E-post" (AC-10) and "To-trinns innlogging" (state plus a link), above "Aktive økter".
- `/konto/to-trinn`: setup, recovery codes, remembered browsers, turn off or set up again (AC-1, AC-2, AC-5, AC-6).
- `/bekreft-epost`: reads the token from the query, moves it out of the address bar, calls `confirmEmailLink`, says "Sjekk innboksen til den nye adressen" or "E-postadressen er byttet. Logg inn med den nye adressen." (sessions stay).
- `/s/<slug>/personer`: "Tilbakestill to-trinns" in the person menu (AC-11); the list gains "To-trinns på" as a quiet tag for people who have it on (from `user.two_factor_enabled`).
- `/admin/skoler/<id>`: the leader row's button (AC-12) and whether the leader has two factor on.
- New routes join `e2e/routes.ts`.

**QR code**: drawn in the browser with `uqr` (a small, dependency free QR encoder that returns a grid), rendered as SVG `rect`s with `fill-current` so the design lint and both themes work; the text secret sits beside it.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| AC-1 setup | QR and text secret | `totpURI` from `/two-factor/enable`; the text is the `secret` query param of that URI |
| AC-1 setup | issuer and label | config `issuer: 'Grønt Lys'`; label = `user.email` (Better Auth) |
| AC-2 | unused code count | `myTwoFactor` calls Better Auth's server only `auth.api.viewBackupCodes` and counts them; never decrypted by hand |
| AC-2 download | the date in the file | the browser's own date at download (a note for the person, not a record) |
| AC-3 | lockout state and minutes left | the `code-ip:` and `code:` `rate_limit` rows, through `throttleVerdict` (the plugin's `two_factor.locked_until` is unused) |
| AC-4 | required or not | `twoFactorRequired` over `system_admin` and the account's own `member` rows (role, status) in every school, read by `accountSecurityFacts` inside `withAccount`, as `accountLanding` already reads them |
| AC-6 | remembered browser count | count of live `verification` rows `trust-device-%` with value = user id |
| AC-7 | fresh or not | `session.confirmed_at`, `stepUpWindowMs`, `now` from the server clock at the edge |
| AC-7 | password or code field | `user.two_factor_enabled`, returned with `step_up_required` |
| AC-7 | five tries per 15 minutes | a `rate_limit` row keyed `stepup:<session id hash>`, counted like the spec 0006 throttle |
| AC-7 | code check | `auth.api.verifyTOTP` / `verifyBackupCode` are not used (they rotate sessions); the server decrypts the secret with Better Auth's `symmetricDecrypt` and checks it with `createOTP(...).verify`, and a recovery code through Better Auth's backup code helpers |
| AC-10 | where the first email went | `user.email_verified`: true → current address, false → new address |
| AC-10 | pending address on `/konto` | the live `email_change` row for the account |
| AC-10 | `next` after a link | `email_change.step` of the row the token hash matched |
| AC-11 | protected or not | `app_account_is_protected(target user id)` |
| AC-11, AC-12 | "To-trinns på" tag | `user.two_factor_enabled` joined in `listPeople` and the admin school read |
| AC-13 | IP and browser | `requestFacts` (spec 0006) |

**Key invariants**:
- An account required by AC-4 never reaches school or platform data without two factor on.
- A session is either fully signed in or does not exist; a password alone never creates a session for an account with two factor on.
- No leader can turn off the second factor of an account that is a system admin or any school's active faglig leder.
- A secret or recovery code is never stored, logged or sent in plain text, except the one time setup answers.
- Every step up protected function refuses before it writes.

**Security model**:
- Each account manages only its own two factor, password and email; `/konto` functions take no user id.
- The leader reset runs under `member.resetAccess` (active faglig leder only, spec 0004), inside the school, on members of that school, never on protected accounts. The admin reset runs on the platform role, which gains rights on account tables only, never school data.
- Personal data in scope: the email and the security events. GDPR art. 32 is the basis for the measures; the choice of who must use two factor is recorded in rationale.md, so the school can point to it in its own risk assessment (art. 24).
- Audit: every change is an event (AC-13); the events follow spec 0006's retention (IP and browser cleared after 90 days, rows deleted after 5 years); #13 shows them.

**Configuration required**: none new. Two factor encryption uses `BETTER_AUTH_SECRET`; rotating that secret now also makes every secret and recovery code unreadable (see Consequences).

**Critical test scenarios**:
- Happy path: turn on two factor with a real TOTP from the stored secret, sign out, sign in with password then code, land on Innboks with one `sign_in` row, verifies **AC-1**, **AC-3**, **AC-13**.
- Required: a faglig leder without two factor signs in and every school function answers `two_factor_setup_required` until setup ends, verifies **AC-4**.
- Remembered browser: a remembered browser signs in with no code while the per email throttle for that email is full from another IP, verifies **AC-6**.
- Step up: `changeMemberRole` on a session confirmed 11 minutes ago answers `step_up_required` and writes nothing; after `confirmStepUp` the same call succeeds, verifies **AC-7**, **AC-8**.
- Failure case: ten wrong codes from one IP lock the code step for that IP while the owner's IP still signs in; twenty across IPs lock it everywhere and email `code_step_locked` once; a recovery code used once fails the second time, verifies **AC-2**, **AC-3**.
- Auth/permission: a leader resetting the two factor of a teacher who leads another school gets `account_protected`; a teacher calling `resetMemberTwoFactor` gets not found; the platform role still cannot read `member`, verifies **AC-11**, **AC-12**.
- Email change: a verified account's change sends to the old address first, the new address is in use only after its own link, opening either link sets no cookie, and an older link stops working after a new request, verifies **AC-10**.
- Step up bypass: on a two factor account, a session with the password but no code cannot turn two factor off, and `verify-totp` with that session is refused, verifies **AC-5**, **AC-7**.
- Secrets: a database read of `two_factor` shows no plain secret or code, and a captured log line from setup holds neither, verifies **AC-14**.

## Build plan

Tracer Bullet: the thin thread is "a faglig leder must set up two factor and then signs in with a code", through every layer; then step up; then the account settings; then the proof.

1. **Thin thread: two factor end to end.**
   - Migration `0022_two_factor`: `two_factor`, `email_change`, `user.two_factor_enabled`, `session.confirmed_at`, every new event kind and template in its CHECK, the grants and `app_account_is_protected`.
   - Core `two-factor.ts` and the new values; the plugin config; the `gl-after` plugin and `sign_in` moved out of the database hook; the before hooks on the verify and password paths; the six new allowed paths.
   - `/konto/to-trinn` setup and recovery codes with `uqr`; the `/logg-inn` code step with recovery code.
   - `twoFactorRequired` in the three wrappers and the `/s/` and `/admin` redirect.
   - Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-13** (the two factor kinds), **AC-14**, **AC-16**.
2. **Step up and the resets.**
   - `confirmedAt` helpers, `confirmStepUp` with its throttle, `stepUp` in the wrappers and the guard test list, `withStepUp` and the dialog.
   - `stepUp: true` on the AC-8 functions; `resetMemberTwoFactor` on `/personer`; `resetLeaderTwoFactor` in `/admin`; the `two_factor_reset` template.
   - Satisfies **AC-7**, **AC-8**, **AC-11**, **AC-12**, **AC-13**, **AC-15** (`two_factor_reset`).
3. **Account settings and remembered browsers.**
   - "Bytt passord" with the breach hook; "Bytt e-post" with `requestEmailChange`, `cancelEmailChange`, the `email_change` table's writes, the two templates, `/bekreft-epost` and the email link pair.
   - "Husk denne nettleseren", the throttle skip, "Glem alle nettlesere", "Slå av" and "Sett opp på nytt".
   - Satisfies **AC-5**, **AC-6**, **AC-9**, **AC-10**, **AC-13**, **AC-15**.
4. **Prove it.** Playwright and axe over the code step, `/konto`, `/konto/to-trinn`, `/bekreft-epost` and the step up dialog (TOTP computed in the test from the setup secret), plus the runbook step for a system admin who lost both phone and codes, satisfies **AC-17** and **AC-12**.
5. **Review follow ups** (from [the review](../../reviews/2026-10-16-feat-two-factor-step-up-account.md)): the two code counts and `code_step_locked` (migration for the template CHECK), the per session password count, ending other sessions when two factor turns on, and tests that run the recovery code at step up, the same email link and two changes to one address at once, plus the plugin's `disableSession` flag on the code paths. Satisfies **AC-1**, **AC-3**, **AC-5**, **AC-9**, **AC-15**.

## Consequences

**Positive**:
- The open items of specs 0006, 0008 and 0010 close: two factor for the system admin before the first real school, step up, password and email changes, the last lockout path of the throttle, and the two factor reset from the people page.
- The step up flag in the wrappers is one line per function, so later features (#17's deputy areas, #44's deletion) step up the same way.
- No new service, no SMS cost, and nothing to run besides what is already deployed.

**Negative / tradeoffs**:
- Rotating `BETTER_AUTH_SECRET` now also breaks every stored two factor secret and recovery code, so every account with two factor would need a reset. Treat that secret as never rotated except after a leak, and then reset everyone on purpose.
- The plugin's tables, cookie names and paths are Better Auth's. Our hooks depend on its endpoint paths and its `trust-device-` and `2fa-` identifiers, so an upgrade can move them; the version stays pinned and the tests guard them.
- Teachers without a phone stay on password only; their accounts are as safe as their password, which spec 0006's 12 characters and breach check cover.
- A leader who lost both phone and recovery codes waits for Grønt Lys support; there is no self service path, by design.
- The email change approval goes to the old address, so someone who lost access to their old mailbox cannot change their email themselves; until support tooling exists (scope backlog), that needs the runbook.
- Every step up action and every sign in with two factor costs one extra small write to `session`.
- Email change is our own small flow (one table, two links) instead of Better Auth's, because Better Auth's signs in whoever opens the last link and its tokens cannot be revoked; we own that code and its tests.
- The code step's account wide count (20 an hour) still lets someone with the password and several IPs lock the owner out of a browser that is not remembered, and allows about 480 code guesses a day; each lock emails the owner, who should then change the password, which ends it.
- Our sign in after logic lives in a tiny plugin of our own, placed after `twoFactor()`, because Better Auth runs `hooks.after` before plugin hooks. Reordering plugins can break it; a test pins the order.

**Neutral**:
- `sign_in` moves from a database hook to the endpoint hooks; the count per sign in stays exactly one.
- Production sends no email until the product domain exists (spec 0009), so email change stays disabled there and resets send no notice until then; resets still work.
- Better Auth's own session freshness (`freshAge`) stays unused; our `confirmed_at` is the one step up clock.

## Follow-up

- [ ] Runbook (`docs/runbooks/`): restore a system admin who lost both phone and recovery codes (delete their `two_factor` row and clear the flag as the owner role, record why), and how to check a leader's identity by phone before AC-12.
- [ ] #13 shows the new `account_event`, `member_event` and `platform_event` kinds.
- [ ] Scope backlog: passkeys as a second factor later, once the stack is settled; a support path for a changed email when the old mailbox is gone.
- [ ] Spec 0006: note that `sign_in` is now recorded in the endpoint hooks, `confirmed_at` was added to `session`, and the allowed path list is ten (for `/architect` next time it is touched). `/sync` updates `apps/web/AGENTS.md` (the step up option, the email link pair, the new pages).
- [ ] Datatilsynet's pages on stronger authentication were not read (the faglig-leder agent could not fetch them); someone should read them before this spec is cited to a school as following Datatilsynet's advice.
