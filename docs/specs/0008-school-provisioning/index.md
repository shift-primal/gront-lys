# 0008. School provisioning: an admin area on the platform role, one time invite links, and an admin account made from the terminal

**Date**: 2026-10-04
**Status**: Proposed

## Summary

You (the system admin) get a small admin area at `/admin` where you create a school, record its data processing agreement, and invite its first faglig leder. Until email works in production (#9), the invite is a one time link you copy and send yourself; the same invite also queues an email, so nothing changes in this flow once #9 lands. The invited person opens the link, sets a password (or signs in, if they already have an account), and lands in their empty school. Your own admin account gets into production through a new `pnpm admin:create` command, and every admin action is written to a new append only `platform_event` table that the audit log (#13) will show later.

## Requirements

**User stories**:
- As the system admin, I want to create my own admin account in production from the terminal, so that I can sign in before any school exists.
- As the system admin, I want to create a school and record that its data processing agreement is signed, so that Grønt Lys only processes the school's data under that agreement (GDPR art. 28).
- As the system admin, I want to invite the school's first faglig leder and hand them a link even before email works, so that a real school can start now.
- As an invited faglig leder, I want to open the link, choose a password and land in my school, so that I can start without calling anyone.
- As the system admin, I want to pause, resume and close a school, and resend or withdraw a leader invite, so that I can fix mistakes and end a customer cleanly.
- As a school user, I want the admin area to be invisible to me, so that the operator role stays fully apart from school roles.

**Acceptance criteria** (the contract):
- **AC-1**: `pnpm admin:create <email> [--env dev|test|prod]` runs on the owner connection of the chosen branch. It asks for the account's name and a password (the password without echo, with the AC-8 rules of spec 0006: 12 to 128 characters, not in the breach list, accepted with a warning when the check times out). If no account has that email, it creates one (`email_verified` true). It writes the credential, ends every session of the account, inserts the `system_admin` row, and records `platform_event` `admin_created`. An account that already is a system admin exits with "already a system admin" and changes nothing. `--env prod` asks for a typed `y` first, like `auth:set-password`.
- **AC-2**: Every `/admin` page and admin server function answers a plain 404 (the app's normal not found page, the same as an unknown path) to anyone who is signed out or signed in without a `system_admin` row. A signed out visit is not redirected to `/logg-inn`, so the area's existence is never revealed.
- **AC-3**: Admin server functions are built as `.validator(platformInput(…))` and `.handler(platformHandler('<platform action>', …))`. The handler resolves the session, checks `system_admin` on the platform connection, and runs the work in one transaction on the platform role. The CI guard that checks every server function (spec 0004, spec 0006 AC-14) accepts this third pair and fails a server function that has none of the three.
- **AC-4**: `/admin` lists every school, ordered by display name, 50 per page, with: display name, slug, org number, status (Aktiv, Satt på pause, Avsluttet), the data processing agreement date or "Mangler", and the leader state: "Ingen faglig leder", "Invitert" with the invited email and "utløper <date>" or "utløpt", or "Aktiv" with the leader's email. Names of school people are never shown or read.
- **AC-5**: Creating a school takes display name, slug and org number, and optionally the data processing agreement (date signed, agreement version, name of who signed for the school). The slug is suggested from the display name while you type until you edit it yourself. Errors: an org number that fails the mod 11 check gives "Ugyldig organisasjonsnummer"; a slug outside `^[a-z0-9]+(-[a-z0-9]+)*$` or 3 to 48 characters gives "Adressen kan bare ha små bokstaver, tall og bindestrek, 3 til 48 tegn"; a taken slug gives "Adressen er allerede i bruk". On success the school is `active` and you land on its admin page.
- **AC-6**: On a school's admin page you can record or correct the data processing agreement (all three fields required together) and change the display name. The slug and org number are not editable here (the slug is fixed after insert; the org number moves to #15).
- **AC-7**: Inviting the first faglig leder takes given name, family name and email. It is refused with "Registrer databehandleravtalen først" while the school has no agreement date, with "Skolen har allerede en faglig leder" while an `active` faglig leder exists, with "Det finnes allerede en invitasjon" while an `invited` one exists, and with "Skolen er avsluttet" when the school is closed. The form shows, without blocking, "Faglig leder må være godkjent av Statens vegvesen (trafikklærerforskriften § 5)".
- **AC-8**: A successful invite, in one transaction: links the account with that email (found through `platform_user`, lower cased) or creates one (name = given name plus family name, `email_verified` false); inserts the `member` (`faglig_leder`, `invited`, `invited_by_member_id` null); stores a new invite token (only its SHA-256 hash) that expires 7 days later; queues one `send_email` job (template `leader_invite`, the link as its only content); and records `platform_event` `leader_invited`. The page then shows the full link once, with a copy button and "Kopier lenken nå. Den vises bare denne ene gangen." The link is `<BETTER_AUTH_URL>/invitasjon?token=<token>`.
- **AC-9**: "Send ny lenke" on a waiting invite replaces its token (the old link stops working at once), resets the 7 days, queues a new email, shows the new link once, and records `invite_resent`. "Trekk tilbake" (after a confirm) moves the member back to `no_login` with no linked account, deletes the token, and records `invite_withdrawn`. Both work only while the school has no `active` faglig leder and is not closed, matching spec 0002 AC-20.
- **AC-10**: Opening `/invitasjon?token=…` removes the token from the address bar at once and serves the page with `Referrer-Policy: no-referrer`. A token that is unknown, used, withdrawn or replaced shows "Lenken er ikke gyldig lenger. Be den som inviterte deg om en ny." An expired one shows "Invitasjonen er utløpt. Be den som inviterte deg om en ny lenke." Both look the same apart from that text and reveal no school or email. At most 10 lookups per IP per 60 seconds; beyond that "For mange forsøk. Prøv igjen om N minutter."
- **AC-11**: A valid token whose account has no password shows the school's display name, the invited email (read only), and a password form with the spec 0006 AC-8 rules. Submitting it, in one transaction: sets the credential, sets `email_verified` true, moves the member `invited` → `active` (clearing `invited_by_member_id`), deletes the token, and records `account_event` `invite_accepted`. The person is then signed in (a normal session, `sign_in` recorded) and lands on `/s/<slug>`.
- **AC-12**: A valid token whose account already has a password shows the school name and "Logg inn for å godta invitasjonen", linking to `/logg-inn?til=/invitasjon` (the token stays only in the server side session flow, never in `til`; see Feature design). Signed in as that account, "Godta" does the AC-11 move without touching the password and lands on `/s/<slug>`. Signed in as a different account, the page says "Invitasjonen gjelder en annen konto. Logg ut og prøv igjen." and accepts nothing.
- **AC-13**: Two accepts of the same token at the same moment: exactly one succeeds; the other gets the AC-10 "not valid" answer. An accept after the school got an active leader, was closed, or the invite was withdrawn, changes nothing and shows the AC-10 "not valid" answer.
- **AC-14**: "Sett på pause" and "Gjenoppta" move a school between `active` and `suspended` (members then see the existing paused page). "Avslutt skolen" asks you to type the slug, then sets `closed` and `closed_at` = now; a wrong slug does nothing. A closed school can no longer be paused, resumed, renamed or invited to (spec 0002 `school_closed_is_final` and the open school rule back this up).
- **AC-15**: Every admin write records exactly one `platform_event` row in the same transaction: `admin_created`, `school_created`, `school_renamed`, `dpa_recorded`, `school_paused`, `school_resumed`, `school_closed`, `leader_invited`, `invite_resent`, `invite_withdrawn`. A row holds the actor's user id, the kind, the school id and member id where there is one, and the time; no names, emails or free text. No role can update or delete a row.
- **AC-16**: A signed in system admin with no active school membership lands on `/admin` instead of `/ingen-skole`. A system admin who is also a member lands as before (spec 0002 AC-8). Every system admin sees "Administrasjon" in the account menu; nobody else does.
- **AC-17**: Every new page meets WCAG 2.1 AA (keyboard, visible focus, labelled controls, works at 390px), passes the axe run, and every string is a Paraglide message.

## Decision

**Chosen option**: Option 1: an admin area inside the web app on the platform database role, with our own invite token table, a manual copy link until #9, and the first admin made by a terminal command on the owner connection.

The admin area reuses the web app, the sign in and the platform role that spec 0002 already built for this job, so #10 adds rules and screens, not new infrastructure.

**Implementation skills**: `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `better-auth-best-practices`, `better-auth-security-best-practices` (`better-auth/skills`, `.claude/skills/`) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning, options compared, and every sub decision with its runner up: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one migration, `0016_school_provisioning`):

`school`, three new columns (the data processing agreement, GDPR art. 28):

| Column | Type | Null | Notes |
|---|---|---|---|
| `dpa_signed_on` | date | yes | the date the agreement was signed |
| `dpa_version` | text | yes | the agreement version, for example `2026-10` |
| `dpa_signed_by` | text | yes | the name of who signed for the school |

CHECK `school_dpa_complete`: all three null or all three set. Grants: platform role gets INSERT and UPDATE on the three; the app role gets SELECT (already table wide) and no UPDATE on them.

`member_invite` (new school table, built with `schoolTable`, so RLS, the standard columns, the touch trigger and the open school rule come with it):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `school_id` | uuid | no | FK `school(id)` |
| `member_id` | uuid | no | composite FK `(school_id, member_id) → member(school_id, id)`; unique `member_invite_one_per_member` (one live link per member) |
| `token_hash` | text | no | SHA-256 of the token, hex; unique `member_invite_token_hash_unique` |
| `expires_at` | timestamptz | no | |
| `created_by_user_id` | uuid | no | FK `user(id)`; the system admin here, the inviting leader's account in #11 |

`platform_event` (new global table, no `school_id` RLS, like `account_event`):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `actor_user_id` | uuid | no | FK `user(id)` |
| `kind` | text | no | CHECK in the AC-15 list, generated from one `as const` array in `packages/core/src/platform/values.ts` |
| `school_id` | uuid | yes | FK `school(id)` |
| `member_id` | uuid | yes | no FK (it must survive a later anonymisation; a member id carries no personal data) |
| `created_at` | timestamptz | no | default now() |

`account_event.kind` CHECK gains `invite_accepted`. All foreign keys `ON DELETE RESTRICT`. The purge of closed schools (Deferred) must delete `member_invite` with the other school tables; `platform_event` rows outlive the school (they hold ids only).

Relationships: `school` 1:N `member_invite`; `member` 1:0..1 `member_invite`; `user` 1:N `platform_event` (actor); `school` 1:N `platform_event`.

**Database roles, grants and policies** (in the same migration):
- Platform role on `member_invite`: SELECT, INSERT, UPDATE (`token_hash`, `expires_at`, `created_by_user_id`), DELETE. One policy per command `to gront_lys_platform`, `using` and `with check`: the row's member is an `invited` `faglig_leder` of this school, `not school_has_active_faglig_leder(school_id)`, and the school is not closed. So the platform can only touch first leader invites, never #11's.
- App role on `member_invite`: SELECT and DELETE through the standard school policies (`school_id = app_school_id()`); no INSERT or UPDATE until #11.
- `member_invite_lookup(token_hash text) returns table (school_id uuid, member_id uuid, expires_at timestamptz)`: `STABLE SECURITY DEFINER`, owned by the owner, `set search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC`, EXECUTE to `gront_lys_app` only. It answers at most one row for an exact hash, so the accept page can find its school before any school context exists, and nothing can list invites.
- Platform role on `platform_event`: SELECT and INSERT; nobody gets UPDATE or DELETE. App role: nothing.
- Platform role: EXECUTE on `app_queue_send_email` (migration 0015), so an admin invite can queue its email.
- `member_platform_insert` and `member_platform_update` (spec 0002) gain `and exists (select 1 from school s where s.id = member.school_id and s.dpa_signed_on is not null)`, the database backstop for AC-7's agreement rule.
- `system_admin` keeps its grants: the platform role reads it, only the owner writes it.
- Add `member_invite` to the catalog guard's school tables and `platform_event` to its global tables.

**State transitions**:
- `school.status`: as spec 0002 (`active` ↔ `suspended`, either → `closed`, terminal). The admin area is the only place that changes it.
- `member.status` for the first leader: `no_login` → `invited` (invite; the member row is created directly as `invited` by the platform), `invited` → `no_login` (withdraw), `invited` → `active` (accept, on the app role). All through `memberTransition` and `lockLeaderContext` (spec 0002), so the leader rules have one home.
- `member_invite`: created with the invite, replaced by resend (same row, new `token_hash` and `expires_at`), deleted by withdraw or accept. "Expired" is derived (`expires_at <= now`), never stored.

**Core additions** (`packages/core`, pure):
- `platform/values.ts`: `platformEventKinds`, `platformActions` (`school.list`, `school.create`, `school.rename`, `school.dpa`, `school.pause`, `school.resume`, `school.close`, `leader.invite`, `leader.resend`, `leader.withdraw`).
- `tenancy/slug.ts`: `suggestSlug(displayName)`: lower case, `æ` → `ae`, `ø` → `o`, `å` → `a`, other accents stripped, every run of other characters → `-`, trimmed of `-`, cut to 48 characters at a word boundary; returns `undefined` when fewer than 3 characters are left (the field stays empty).
- `tenancy/invite.ts`: `inviteExpiresAt(now)` (now plus 7 days), `inviteState(invite, now)` → `valid` | `expired`, `leaderState(member, invite, now)` for the AC-4 column, and `canInviteLeader(school, leaderCtx)` returning `Result<void, 'dpa_missing' | 'faglig_leder_taken' | 'faglig_leder_invite_pending' | 'school_closed'>`.
- `tenancy/dpa.ts`: `dpaComplete(school)`.

**API surface** (TanStack Start server functions; admin ones on the platform role through `platformHandler`, invite ones on the app role):

| Function | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `listSchools` | GET | `page: int ≥ 1` | rows of AC-4, `pageCount` | system admin | 404 |
| `getSchoolAdmin` | GET | `schoolId: uuid` | school fields, DPA, leader state | system admin | 404 (also unknown id) |
| `createSchool` | POST | `displayName` (1 to 120), `slug`, `orgNumber`, optional `dpa {signedOn, version, signedBy}` | `schoolId` | system admin | `invalid_org_number`, `invalid_slug`, `slug_taken` |
| `renameSchool` | POST | `schoolId`, `displayName`, `version` | ok | system admin | `stale`, `school_closed` |
| `recordDpa` | POST | `schoolId`, `signedOn` (not in the future), `agreementVersion` (1 to 40), `signedBy` (1 to 120), `version` (the row version, for stale saves) | ok | system admin | `stale`, `school_closed` |
| `setSchoolStatus` | POST | `schoolId`, `to: 'active' \| 'suspended'` | ok | system admin | `school_closed`, `invalid_transition` |
| `closeSchool` | POST | `schoolId`, `confirmSlug` | ok | system admin | `confirm_mismatch`, `school_closed` |
| `inviteLeader` | POST | `schoolId`, `givenName`, `familyName` (1 to 80 each), `email` | `link` (once) | system admin | the AC-7 four, `already_member` |
| `resendLeaderInvite` | POST | `schoolId`, `memberId` | `link` (once) | system admin | `not_found`, `faglig_leder_taken`, `school_closed` |
| `withdrawLeaderInvite` | POST | `schoolId`, `memberId` | ok | system admin | `not_found`, `faglig_leder_taken`, `school_closed` |
| `readInvite` | POST | `token` (43 base64url characters) | `invalid` \| `expired` \| `{ schoolName, email, needsPassword, signedInAs: 'invitee' \| 'other' \| 'none' }` | public, throttled | `throttled` |
| `acceptInviteWithPassword` | POST | `token`, `password` | redirect to `/s/<slug>` with session cookie | public, throttled | `invalid`, `expired`, `too_short`, `too_long`, `breached` |
| `acceptInviteSignedIn` | POST | `token` | redirect to `/s/<slug>` | signed in as the invitee | `invalid`, `expired`, `other_account` |
| `isSystemAdmin` | GET | none | boolean | signed in (account pair) | none |

The token never travels in a URL after the first load: the invite page reads it once, removes it from the address bar, keeps it in page memory, and posts it in the request body. For AC-12, a signed out invitee with a password is sent to `/logg-inn?til=/invitasjon`; the page first stores the token in a short lived `httpOnly`, `SameSite=Lax`, `Path=/invitasjon` cookie (`gl_invite`, 30 minutes) so that, after sign in, `/invitasjon` without a query reads the cookie instead. The cookie is cleared on accept and on any invalid answer.

`readInvite`, `acceptInviteWithPassword` and `acceptInviteSignedIn` are validated with Zod and run through a fourth small wrapper, `inviteHandler`, which applies the per IP throttle, resolves the token through `member_invite_lookup`, and then runs the work inside `withSchool` with `app.school_id` = the invite's school and `app.user_id` = the member's linked account. The CI guard accepts this wrapper only for functions in `apps/web/src/features/invite/`.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| admin check | is this a system admin | `system_admin.user_id` = session user, read on the platform connection |
| `listSchools` | school fields | `school` columns |
| `listSchools` | leader email | `platform_user.email` through `platform_member.user_id` (the `faglig_leder` row that is `invited` or `active`) |
| `listSchools` | invite expiry and "utløpt" | `member_invite.expires_at` against `now` from the edge |
| `createSchool` | suggested slug | `suggestSlug(displayName)` in the browser; the server validates what is posted |
| `inviteLeader` | account to link | `platform_user` by `lower(email)`; else a new `user` row |
| `inviteLeader` | `user.name` for a new account | `givenName + ' ' + familyName` |
| `inviteLeader` | token | 32 random bytes from `crypto.getRandomValues`, base64url (43 characters); only `sha256(token)` hex is stored |
| `inviteLeader` | `expires_at` | `inviteExpiresAt(now)`, now from the edge |
| `inviteLeader` | `created_by_user_id`, event actor | the session user |
| link | origin | `BETTER_AUTH_URL` (the worker checks it against `APP_URL`, spec 0006 AC-15) |
| invite email | content | template `leader_invite`, payload `to`, `template`, `link` only (spec 0006 rule) |
| invite page | school name | `school.display_name`, read inside the invite's school context |
| invite page | email | `user.email` of the member's linked account |
| invite page | needs password | whether an `auth_credential` row exists for that account |
| invite page | signed in as | the session's user id compared with `member.user_id` |
| accept | new session | Better Auth `auth.api.signInEmail` on the server with the email and the new password, so the normal `sign_in` hook and cookie apply |
| landing | admin target | `isSystemAdmin` at the edge passed into `landingTarget` as a new input |
| close | `closed_at` | `now` from the edge |

**Key invariants**:
- The platform role still never reads a name, a case or anything school internal; the admin area shows emails, ids, statuses and school fields only.
- A school has a leader invite only if it has a recorded data processing agreement (core check plus the member policy backstop).
- At most one live invite link per member; the database holds only its hash; a link works once.
- A person becomes `active` only by proving the link (and, for an existing account, by also being signed in as it).
- Every admin write and its `platform_event` row commit together or not at all.
- No `/admin` route renders anything for a non admin but the standard 404.
- Time, ids and randomness come from the edge; slug, expiry and state rules are pure functions in core.

**Security model**:
- The system admin is a global account marker (`system_admin`), never a school role. The admin area runs on the platform role, whose grants and policies (spec 0002, amended here) cap what even a bug in the admin code can do.
- Admin pages require a session and a `system_admin` row; both are checked on every server function call, not just on page load.
- Until #12, the admin area is protected by password only. #12 must require two factor for every system admin before the first real school is invited (see Consequences).
- The invite link is the credential for a new account: 256 bits of randomness, stored hashed, valid 7 days, single use, replaced on resend, scrubbed from logs and Sentry (the `token` param scrub of spec 0006 already covers it), no referrer, and lookups throttled per IP.
- CSRF: server functions are POST with Better Auth's origin check and `SameSite=Lax`, as in spec 0006.
- Compliance scope: GDPR. Grønt Lys is the processor; the agreement must be recorded before the first personal data (the leader's name and email) is stored for the school. The leader's name is written by the platform and never read back by it.

**Configuration required**:
- No new runtime env vars. `admin:create --env prod` reads `PROD_DATABASE_URL_UNPOOLED` (the owner connection) from Secrets Manager by key, the way `auth:set-password` reads `PROD_DATABASE_URL`; add that secret if it is missing.

**Critical test scenarios**:
- Happy path: `admin:create`, sign in, create a school with an agreement, invite a leader, open the copied link in a fresh browser, set a password, land in the empty school; verifies **AC-1**, **AC-5**, **AC-8**, **AC-11**.
- Existing account: invite an email that already has a password; sign in through the link and accept; verifies **AC-12**.
- Failure: two accepts of one token in parallel; exactly one wins; verifies **AC-13**. Resend, then the old link answers "not valid"; verifies **AC-9**, **AC-10**.
- Rules: invite without an agreement refused in core and, on a hand written insert, by the policy; invite with an active leader refused; verifies **AC-7**.
- Auth/permission: a signed out visit, a faglig leder, and a teacher each get the 404 on `/admin` and on a direct server function call; a server function without a wrapper fails the guard; verifies **AC-2**, **AC-3**.
- Audit: each admin write leaves exactly one `platform_event`; an UPDATE or DELETE on it is refused for both roles; verifies **AC-15**.

## Build plan

Tracer Bullet: milestone 1 is one thin, real thread from the terminal to a leader in their school; the rest thickens it.

**Milestone 1: the thread (create, invite, accept as a new account)**
1. Core: `platformEventKinds`, `platformActions`, `suggestSlug`, `inviteExpiresAt`, `inviteState`, `canInviteLeader`, `dpaComplete`, with unit tests; satisfies **AC-5**, **AC-7**, **AC-8**, **AC-15**.
2. Migration `0016_school_provisioning`: the school agreement columns and CHECK, `member_invite`, `platform_event`, `member_invite_lookup`, the grants and policies above, the amended member platform policies, `invite_accepted` in `account_event.kind`, catalog guard lists; integration tests for every grant and policy; satisfies **AC-7**, **AC-8**, **AC-13**, **AC-15**.
3. `pnpm admin:create` (script plus `scripts/admin-create.sh` with the `--env` handling of `auth:set-password`); satisfies **AC-1**.
4. `platformInput` and `platformHandler` in `apps/web/src/features/access/platform-fn.ts`, the 404 behaviour, and the guard extended to the platform and invite pairs; satisfies **AC-2**, **AC-3**.
5. `/admin` list, `/admin/skoler/ny`, `/admin/skoler/$schoolId` with the agreement form and the invite form, the link shown once; satisfies **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**.
6. `/invitasjon` for an account without a password: `inviteHandler` with the throttle, token removal, `readInvite`, `acceptInviteWithPassword`, sign in and landing; satisfies **AC-10**, **AC-11**.

**Milestone 2: the rest of the invite**
7. Existing account path, the `gl_invite` cookie through sign in, other account refusal; satisfies **AC-12**.
8. Resend and withdraw; the `leader_invite` email template in the worker (bokmål, no name, no school); satisfies **AC-9**.
9. Concurrency and stale invite tests (parallel accept, accept after withdraw, after close); satisfies **AC-13**.

**Milestone 3: running schools**
10. Rename, pause, resume, close with typed slug; satisfies **AC-6**, **AC-14**.
11. Admin landing and the "Administrasjon" menu link; satisfies **AC-16**.
12. A `platform_event` row asserted for every write; satisfies **AC-15**.

**Milestone 4: proof**
13. Playwright plus axe over every new page at desktop and 390px, including the full happy path; satisfies **AC-17**, **AC-11**.
14. A runbook section "First admin and first school in production" (admin:create, then the two live sign in checks owed from spec 0006's verify.md); satisfies **AC-1**.

## Consequences

**Positive**:
- A real school can be onboarded as soon as this ships, with no email provider, and nothing in the flow changes when #9 lands.
- The operator stays a data processor in practice: the admin area can never show names, cases or health data, and the agreement is on record before the first personal data is stored.
- `member_invite`, `inviteHandler` and the invite page are reused unchanged by #11 for teachers and office staff (only the app role insert grant is added there).
- `platform_event` gives #13 a ready log of every operator action.

**Negative / tradeoffs**:
- Until #12, the admin area is behind a password only. Anyone who gets your password can create schools and invite leaders (never read school data). #12 must ship before the first real school is invited; until then use a long unique password.
- Until #9, you carry the invite link to the person yourself, by a channel you trust. A link sent over an insecure channel lets whoever reads it set the password.
- The link is shown once. If you lose it, you resend, which kills the old one; there is no "show again".
- A fourth handler pair (`inviteHandler`) widens what the guard must allow. It is limited to one folder to keep that small.
- Accepting signs the person in by calling Better Auth's API on the server with the password just set; a Better Auth upgrade could change that call (the version is already pinned exactly).

**Neutral**:
- `system_admin` rows are still added only by the owner (the CLI); removing an admin is SQL by hand until there is a reason for a screen.
- The org number and approval reference are edited by the school in #15, not here. The approval reference shows as not filled in until then.
- The confirmation that the faglig leder is approved by Statens vegvesen is a warning only; the duty sits with the school (trafikkopplæringsforskriften § 5-3 (1), trafikklærerforskriften § 5).

## Follow-up

- [ ] #12: require two factor for every system admin on `/admin`, before the first real school is invited.
- [ ] #9: send `leader_invite` for real; the admin page keeps showing the link once as a fallback.
- [ ] #11: reuse `member_invite` and the invite page for teachers and office; give the app role INSERT and UPDATE on `member_invite` with its own policies.
- [ ] #13: show `platform_event` in the audit log viewer, and set its retention.
- [ ] The Deferred purge of closed schools must delete `member_invite` with the school tables (add it to the list in the scope).
- [ ] GDPR art. 28 (2): check whether each school must authorise the sub processors (Neon, Hetzner, Sentry, and the email provider from #9). That belongs with the agreement text in #35.
- [ ] After the build, `/sync`: record `pnpm admin:create` in root `AGENTS.md` Commands, and the platform and invite handler pairs in `apps/web/AGENTS.md`.
