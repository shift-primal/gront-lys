# 0008. School provisioning: an admin area on the platform role, one time invite links, and an admin account made from the terminal

**Date**: 2026-10-04
**Status**: Accepted
**Amended by**: [spec 0009](../0009-transactional-email/index.md) (invites by email, `email_verified` on an emailed accept)

## Summary

You (the system admin) get a small admin area at `/admin` where you create a school, record its data processing agreement, and invite its first faglig leder. The invite is a one time link you copy and send to the person yourself; no email is sent until #9 designs invite emails. The invited person opens the link, sets a password (or signs in, if they already have an account), and lands in their empty school. Your own admin account gets into production through a new `pnpm admin:create` command, and every admin action is written to a new append only `platform_event` table that the audit log (#13) will show later.

## Requirements

**User stories**:
- As the system admin, I want to create my own admin account in production from the terminal, so that I can sign in before any school exists.
- As the system admin, I want to create a school and record that its data processing agreement is signed, so that Grønt Lys only processes the school's data under that agreement (GDPR art. 28).
- As the system admin, I want to invite the school's first faglig leder and hand them a link even before email works, so that a real school can start now.
- As an invited faglig leder, I want to open the link, choose a password and land in my school, so that I can start without calling anyone.
- As the system admin, I want to pause, resume and close a school, and resend or withdraw a leader invite, so that I can fix mistakes and end a customer cleanly.
- As a school user, I want the admin area to show me nothing, so that the operator role stays fully apart from school roles.

**Acceptance criteria** (the contract):
- **AC-1**: `pnpm admin:create <email> [--env dev|test|prod]` runs on the owner connection of the chosen branch. It asks for the account's name (only when the account is new) and a password (without echo, with the AC-8 rules of spec 0006: 12 to 128 characters, not in the breach list, accepted with a warning when the check times out). If no account has that email, it creates one (`email_verified` false, like every account until #9). For an existing account it says "Passordet til denne kontoen blir erstattet" and asks for a typed `y` before it replaces the password. It writes the credential (the same hasher and row as `auth:set-password`), ends every session of the account, inserts the `system_admin` row, and records `account_event` `password_set` and `platform_event` `admin_created`. An account that already is a system admin exits with "already a system admin" and changes nothing. `--env prod` asks for a typed `y` first, like `auth:set-password`. *Note:* [spec 0012](../0012-local-dev-railway-environments/index.md) (AC-18) replaced how it runs: `pnpm admin:create <email>` locally, or `varlock run -- node bin/admin-create.mjs <email>` inside the Railway web container (`railway ssh`), each on the owner connection of the environment it runs in, with no `--env` flag. `auth:set-password` is removed.
- **AC-2**: Every `/admin` page and admin server function answers a plain 404 (the app's normal not found page, the same as an unknown path) to anyone who is signed out or signed in without a `system_admin` row. A signed out visit is not redirected to `/logg-inn`. The admin routes are lazy loaded, so their code reaches a browser only after the admin check passes; the 404 itself shows nothing about the area.
- **AC-3**: Admin server functions are built as `.validator(platformInput(…))` and `.handler(platformHandler('<platform action>', …))`. The handler resolves the session, checks `system_admin` on the platform connection, and runs the work in one transaction on the platform role. Invite functions are built as `.validator(inviteInput(…))` and `.handler(inviteHandler(…))`, allowed only in `apps/web/src/features/invite/`. The CI guard that checks every server function (spec 0004, spec 0006 AC-14) accepts these two new pairs beside the school and account pairs, four in all, and fails a server function that has none of them.
- **AC-4**: `/admin` lists every school, ordered by display name then id, 50 per page (a page past the end shows the last page), with: display name, slug, org number, status (Aktiv, Satt på pause, Avsluttet), the data processing agreement date or "Mangler", and the leader state. The leader state looks only at `faglig_leder` rows, in this order: an `active` one gives "Aktiv" with its email; else an `invited` one gives "Invitert" with its email and "utløper <date>", "lenken er utløpt", or, in a closed school, no expiry; else "Ingen faglig leder" (`no_login` and `deactivated` leaders do not count). Dates show as `nb-NO` in Europe/Oslo. Names of school people are never shown or read.
- **AC-5**: Creating a school takes display name (trimmed, 1 to 120 characters), slug and org number, and optionally the data processing agreement (date signed, agreement version, name of who signed for the school). The slug is suggested from the display name while you type until you edit it yourself. Errors: an org number that fails the mod 11 check gives "Ugyldig organisasjonsnummer"; a slug outside `^[a-z0-9]+(-[a-z0-9]+)*$` or 3 to 48 characters gives "Adressen kan bare ha små bokstaver, tall og bindestrek, 3 til 48 tegn"; a taken slug gives "Adressen er allerede i bruk". An org number another school already has is allowed (branches may share one), with the warning "En annen skole har samme organisasjonsnummer" shown before you confirm. On success the school is `active`, one `school_created` event is recorded (also when the agreement came with it), and you land on its admin page.
- **AC-6**: On a school's admin page you can record or correct the data processing agreement (all three fields required together, the date not after today in Europe/Oslo) and change the display name. Correcting the agreement is allowed at any time, also after a leader is active. The slug and org number are not editable here (the slug is fixed after insert; the org number moves to #15).
- **AC-7**: Inviting the first faglig leder takes given name and family name (trimmed, 1 to 120 characters each) and email (valid, at most 254 characters, stored lower cased). It is refused with "Registrer databehandleravtalen først" while the school has no agreement date, with "Skolen har allerede en faglig leder" while an `active` faglig leder exists, with "Det finnes allerede en invitasjon" while an `invited` one exists, with "Skolen er avsluttet" when the school is closed, and with "Personen er allerede med i skolen" when the email's account already has a member in this school in a status other than `no_login`. The form shows, without blocking, "Faglig leder må være godkjent av Statens vegvesen (trafikklærerforskriften § 5)".
- **AC-8**: A successful invite, in one transaction: links the account with that email (found through `platform_user`, lower cased) or creates one (name = given name plus family name, `email_verified` false); reuses the school's `no_login` `faglig_leder` member already linked to no account whose last invite was to this email, else inserts a new `member` (`faglig_leder`, `invited`, `invited_by_member_id` null); stores a new invite token (only its SHA-256 hash) that expires 7 days later; and records `platform_event` `leader_invited`. No email is queued (#9 designs invite emails). The page then shows the full link once, with a copy button and "Kopier lenken nå. Den vises bare denne ene gangen." The link is `<BETTER_AUTH_URL>/invitasjon#t=<token>`. When a reused member row's names differ from the ones typed, the form says "Navnet fra forrige invitasjon beholdes" (the platform cannot change names).
- **AC-9**: "Send ny lenke" on a waiting invite replaces its token (the old link stops working at once), resets the 7 days, shows the new link once, and records `invite_resent`. "Trekk tilbake" (after a confirm) deletes the token, then moves the member back to `no_login` with no linked account, and records `invite_withdrawn`. Both work only while the school has no `active` faglig leder and is not closed, matching spec 0002 AC-20.
- **AC-10**: The invite page reads the token from the URL fragment (never sent to the server), removes the fragment from the address bar at once, and is served with `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. Nothing is accepted on a page load; only a button press accepts. A token that is unknown, used, withdrawn or replaced shows "Lenken er ikke gyldig lenger. Be den som inviterte deg om en ny." An expired one shows "Invitasjonen er utløpt. Be den som inviterte deg om en ny lenke." Both look the same apart from that text and reveal no school or email. The invite functions share one per IP limit of 10 calls per 60 seconds; beyond that "For mange forsøk. Prøv igjen om 1 minutt."
- **AC-11**: A valid token whose account has no password shows the school's display name, the invited email (read only), and a password form with the spec 0006 AC-8 rules (the breach check runs before any write; a timeout accepts the password and sends the spec 0006 Sentry warning). Submitting it, in one transaction: inserts the credential (refused as "not valid" if one appeared since the page was read), moves the member `invited` → `active` (clearing `invited_by_member_id`), deletes the token, and records `account_event` `invite_accepted` and `password_set`. `email_verified` stays false. The person is then signed in (a normal session, `sign_in` recorded) and lands on `/s/<slug>`. If that sign in fails (for example the sign in throttle), the accept still stands and the page goes to `/logg-inn?melding=passord-satt` with the email filled in, showing "Passordet er satt. Logg inn for å fortsette."
- **AC-12**: A valid token whose account already has a password shows the school name and "Logg inn for å godta invitasjonen", linking to `/logg-inn?til=/invitasjon`. The token waits in the tab's `sessionStorage` while the person signs in, never in a URL or cookie. Signed in as that account, "Godta" does the AC-11 move without touching the password and lands on `/s/<slug>`. Signed in as a different account, the page says "Invitasjonen gjelder en annen konto. Logg ut og prøv igjen." and accepts nothing. The stored token is removed on accept and on any "not valid" or "expired" answer.
- **AC-13**: Two accepts of the same token at the same moment: exactly one succeeds; the other gets the AC-10 "not valid" answer. An accept after the school got an active leader, was closed, or the invite was withdrawn or replaced, changes nothing and shows the AC-10 "not valid" answer. An accept in a paused school succeeds and lands on the existing paused page.
- **AC-14**: "Sett på pause" and "Gjenoppta" move a school between `active` and `suspended` (members then see the existing paused page). "Avslutt skolen" asks you to type the slug, then sets `closed` and `closed_at` = now; a wrong slug does nothing. A closed school can no longer be paused, resumed, renamed or invited to (spec 0002 `school_closed_is_final` and the open school rule back this up). Pause, resume and close take no stale save check, on purpose: each is a single deliberate step.
- **AC-15**: Every admin write records exactly one `platform_event` row in the same transaction: `admin_created`, `school_created`, `school_renamed`, `dpa_recorded`, `school_paused`, `school_resumed`, `school_closed`, `leader_invited`, `invite_resent`, `invite_withdrawn`. A row holds the actor's user id, the kind, the school id and member id where there is one, and the time; no names, emails, old values or free text. A trigger refuses UPDATE and DELETE on it for every role, the owner included.
- **AC-16**: A signed in system admin whose account has no school it can open (none with full, paused or read only access) lands on `/admin` instead of `/ingen-skole`. A system admin who can open a school lands as before (spec 0002 AC-8). Every system admin sees "Administrasjon" in the account menu; nobody else does.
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
| `dpa_version` | text | yes | the agreement version, for example `2026-10` (1 to 40 characters) |
| `dpa_signed_by` | text | yes | the name of who signed for the school (1 to 120 characters) |

CHECK `school_dpa_complete`: all three null or all three set. Grants: platform role gets INSERT and UPDATE on the three; the app role gets SELECT (already table wide) and no UPDATE on them.

`member_invite` (new school table, built with `schoolTable`, so RLS, the standard columns, the touch trigger and the open school rule come with it):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `school_id` | uuid | no | FK `school(id)` |
| `member_id` | uuid | no | composite FK `(school_id, member_id) → member(school_id, id)`; unique `member_invite_one_per_member` (one live link per member) |
| `email` | text | no | the lower cased email this link was made for; lets a re invite of the same email find its old `no_login` member row (AC-8), since the platform cannot read member names and the row has no account any more |
| `token_hash` | text | yes | SHA-256 of the token, hex; null after a withdraw; unique `member_invite_token_hash_unique` `where token_hash is not null` |
| `expires_at` | timestamptz | yes | null exactly when `token_hash` is null (CHECK `member_invite_live`) |
| `created_by_user_id` | uuid | no | no FK (ids only, so deleting an account in #44 is never blocked); the system admin here, the inviting leader's account in #11 |

Withdraw keeps the row and nulls `token_hash` and `expires_at`, so the email stays for a later re invite; "delete the token" in this spec means that nulling. Accept deletes the row outright, since the member is `active` and no longer needs it.

`platform_event` (new global table, no RLS, like `account_event`):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `actor_user_id` | uuid | no | no FK |
| `kind` | text | no | CHECK in the AC-15 list, generated from one `as const` array in `packages/core/src/platform/values.ts` |
| `school_id` | uuid | yes | no FK |
| `member_id` | uuid | yes | no FK |
| `created_at` | timestamptz | no | default now() |

No foreign keys on purpose: the rows hold ids only, carry no personal data, and must outlive the purge of a closed school and #44's account deletion. Trigger `platform_event_append_only` (`BEFORE UPDATE OR DELETE`, raises `check_violation` naming it) binds every role, the owner included; #13 sets retention and, with it, the one deletion path.

`account_event.kind` CHECK gains `invite_accepted`. Other new foreign keys are `ON DELETE RESTRICT`. The purge of closed schools (Deferred) must delete `member_invite` with the other school tables, before `member`.

Relationships: `school` 1:N `member_invite`; `member` 1:0..1 `member_invite`. `platform_event` references by id only.

**Database roles, grants and policies** (in the same migration):
- Platform role on `member_invite`: SELECT, INSERT, UPDATE (`token_hash`, `expires_at`, `email`, `created_by_user_id`). No DELETE. Policies `to gront_lys_platform`: SELECT `using (true)` (the admin list needs the expiry for every school, closed ones included); INSERT and UPDATE `using` and `with check`: the row's member is a `faglig_leder` of this school in status `invited` or `no_login`, `not school_has_active_faglig_leder(school_id)`, and the school is not closed. This is the same reach as spec 0002 AC-20: the platform touches leader invites only while a school has no active leader.
- App role on `member_invite`: SELECT and DELETE through the standard school policies (`school_id = app_school_id()`); no INSERT or UPDATE until #11.
- `member_invite_lookup(token_hash text) returns table (school_id uuid, member_id uuid, user_id uuid, expires_at timestamptz)`: `STABLE SECURITY DEFINER`, owned by the owner, `set search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC`, EXECUTE to `gront_lys_app` only. It joins `member` for `user_id` and answers at most one row for an exact non null hash, so the invite page can find its school and account before any context exists, and nothing can list invites. The answer is a hint only; the accept checks everything again under the lock (below).
- Platform role on `platform_event`: SELECT and INSERT. App role: nothing.
- `member_platform_insert` and `member_platform_update` (spec 0002) gain `and exists (select 1 from school s where s.id = member.school_id and s.dpa_signed_on is not null)`, the database backstop for AC-7's agreement rule. `pnpm db:seed` and every integration test fixture that creates a school set the three agreement columns, so spec 0002's tests keep passing.
- `system_admin` keeps its grants: the platform role reads it, only the owner writes it.
- Add `member_invite` to the catalog guard's school tables and `platform_event` to its global tables.

**State transitions**:
- `school.status`: as spec 0002 (`active` ↔ `suspended`, either → `closed`, terminal). The admin area is the only place that changes it.
- `member.status` for the first leader: created as `invited` by the platform (or a reused `no_login` row moved to `invited`), `invited` → `no_login` (withdraw), `invited` → `active` (accept, on the app role). All through `memberTransition` and `lockLeaderContext` (spec 0002), so the leader rules have one home.
- `member_invite`: created with the invite; resend writes a new hash and expiry on the same row; withdraw nulls both; accept deletes the row. "Expired" is derived (`expires_at <= now`), never stored. The daily `auth_cleanup` job (spec 0006) nulls the hash and expiry of links that expired more than 30 days ago.

**Order of writes inside each transaction**:
- Invite: `lockLeaderContext` on the platform connection, `canInviteLeader`, find or insert the `user` (on the `lower(email)` unique conflict from a parallel invite, read it again once and link it), insert or reuse the `member`, upsert `member_invite`, insert `platform_event`.
- Withdraw: lock, null the token, update the member to `no_login`, insert `platform_event`. (The token goes first, while the member still matches the `member_invite` policy.)
- Accept (`inviteHandler`): look up the hash, then open `withInvite`, then `lockLeaderContext`, then `delete from member_invite where token_hash = $1 and expires_at > now returning member_id` (zero rows means "not valid" or "expired"; this is what makes AC-13 hold), then check the member is still `invited` and `memberTransition` allows `accept`, then insert the credential with `on conflict do nothing` for the new account path (zero rows means "not valid"), then update the member, then insert the `account_event` rows. Any refusal rolls back the whole transaction.

**Core additions** (`packages/core`, pure):
- `platform/values.ts`: `platformEventKinds`, `platformActions` (`school.list`, `school.create`, `school.rename`, `school.dpa`, `school.pause`, `school.resume`, `school.close`, `leader.invite`, `leader.resend`, `leader.withdraw`).
- `tenancy/slug.ts`: `suggestSlug(displayName)`: lower case, `æ` → `ae`, `ø` → `o`, `å` → `a`, other accents stripped, every run of other characters → `-`, trimmed of `-`, cut to 48 characters at a word boundary; returns `undefined` when fewer than 3 characters are left (the field stays empty).
- `tenancy/invite.ts`: `inviteExpiresAt(now)` (now plus 7 days), `inviteState(invite, now)` → `valid` | `expired`, `leaderState(leaders, invite, schoolStatus, now)` for the AC-4 column, and `canInviteLeader(school, leaderCtx, existingMember)` returning `Result<void, 'dpa_missing' | 'faglig_leder_taken' | 'faglig_leder_invite_pending' | 'school_closed' | 'already_member'>`.
- `tenancy/dpa.ts`: `dpaComplete(school)`.
- `tenancy/landing.ts`: `landingTarget` gains the input `isSystemAdmin` and the result `{ kind: 'admin' }`, returned in place of `no_school` when it is true.

**Database helpers** (`packages/db`):
- `withInvite(db, { schoolId, userId }, fn)`: like `withSchool`, but it sets `app.school_id` and `app.user_id` straight from the lookup, without `schoolAccess` (an `invited` member has no access yet). It is read write in a paused school too. Only `inviteHandler` calls it.
- `findInviteByToken`, `acceptInvite`, `upsertLeaderInvite`, `withdrawLeaderInvite`, `listSchoolsForAdmin` (`left join` to `member_invite`, so a school without a live link still shows), `recordPlatformEvent`.

**Error mapping**: `school_slug_unique` (23505) → `slug_taken`; `school_org_number_check` (23514) → `invalid_org_number`; `school_slug_check` (23514) → `invalid_slug`; `member_one_per_account` (23505) → `already_member`; `user_email_lower_unique` (23505) → read again once and link; `member_one_faglig_leder` and `member_one_faglig_leder_invite` (23505) → `faglig_leder_taken` and `faglig_leder_invite_pending`.

**API surface** (TanStack Start server functions):

| Function | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `listSchools` | GET | `page: int ≥ 1` | rows of AC-4, `pageCount` | platform pair | 404 |
| `getSchoolAdmin` | GET | `schoolId: uuid` | school fields, agreement, leader state, `version` | platform pair | 404 (also unknown id) |
| `checkOrgNumber` | GET | `orgNumber` | `sharedWith: number` | platform pair | 404 |
| `createSchool` | POST | `displayName`, `slug`, `orgNumber`, optional `dpa {signedOn, agreementVersion, signedBy}` | `schoolId` | platform pair | `invalid_org_number`, `invalid_slug`, `slug_taken` |
| `renameSchool` | POST | `schoolId`, `displayName`, `version` | ok | platform pair | `stale`, `school_closed` |
| `recordDpa` | POST | `schoolId`, `signedOn`, `agreementVersion`, `signedBy`, `version` (the row version, for stale saves) | ok | platform pair | `stale`, `school_closed`, `date_in_future` |
| `setSchoolStatus` | POST | `schoolId`, `to: 'active' \| 'suspended'` | ok | platform pair | `school_closed`, `invalid_transition` |
| `closeSchool` | POST | `schoolId`, `confirmSlug` | ok | platform pair | `confirm_mismatch`, `school_closed` |
| `inviteLeader` | POST | `schoolId`, `givenName`, `familyName`, `email` | `link` (once), `keptOldName` | platform pair | the AC-7 five |
| `resendLeaderInvite` | POST | `schoolId`, `memberId` | `link` (once) | platform pair | `not_found`, `faglig_leder_taken`, `school_closed` |
| `withdrawLeaderInvite` | POST | `schoolId`, `memberId` | ok | platform pair | `not_found`, `faglig_leder_taken`, `school_closed` |
| `readInvite` | POST | `token` (43 base64url characters) | `invalid` \| `expired` \| `{ schoolName, email, needsPassword, signedInAs: 'invitee' \| 'other' \| 'none' }` | invite pair, session optional | `throttled` |
| `acceptInviteWithPassword` | POST | `token`, `password` | `{ slug, signedIn: boolean }` plus the session cookie when signed in | invite pair | `invalid`, `expired`, `too_short`, `too_long`, `breached`, `throttled` |
| `acceptInviteSignedIn` | POST | `token` | `{ slug }` | invite pair, session required | `invalid`, `expired`, `other_account`, `throttled` |
| `isSystemAdmin` | GET | none | boolean | account pair (reads `system_admin` through the platform connection) | none |

The token lives in the URL fragment (`#t=`), which browsers never send to a server, so it never reaches access logs, proxies, Sentry or a referrer. The page moves it into `sessionStorage` (key `gl_invite`, this tab only), clears the fragment, and posts it in request bodies. After sign in (AC-12), `/invitasjon` with no fragment reads it back from `sessionStorage`. `/invitasjon` joins spec 0006's list of public pages.

`inviteHandler` applies the throttle (a `rate_limit` row keyed `invite:<keyed hash of the IP>`, the IP read the same way as spec 0006, one shared counter for all three functions, a fixed 60 second window), resolves the optional session, hashes the token, calls `member_invite_lookup`, and runs the work inside `withInvite` with the lookup's school and account.

Accept signs the person in by calling Better Auth's `auth.api.signInEmail` on the server with `returnHeaders: true` after the transaction commits, and forwards its `Set-Cookie` through the server function response. It goes through spec 0006's sign in hooks like any sign in (it counts toward the throttle and records `sign_in`). A refusal there gives `signedIn: false`, and the page follows AC-11's fallback.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| admin check | is this a system admin | `system_admin.user_id` = session user, read on the platform connection |
| `listSchools` | school fields | `school` columns |
| `listSchools` | leader state and email | `platform_member` `faglig_leder` rows (precedence of AC-4) and `platform_user.email` through `user_id` |
| `listSchools` | invite expiry and "utløpt" | `member_invite.expires_at` (left join) against `now` from the edge; shown in Europe/Oslo |
| `createSchool` | suggested slug | `suggestSlug(displayName)` in the browser; the server validates what is posted |
| `createSchool` | shared org number warning | `checkOrgNumber`: count of other schools with that `org_number` |
| `recordDpa` | "today" for the date rule | `now` from the edge, as a Europe/Oslo date |
| `inviteLeader` | account to link | `platform_user` by `lower(email)`; else a new `user` row |
| `inviteLeader` | member row to reuse | a `no_login` `faglig_leder` of this school whose `member_invite.email` equals the typed email |
| `inviteLeader` | `user.name` for a new account | `givenName + ' ' + familyName` |
| `inviteLeader` | token | 32 random bytes from `crypto.getRandomValues`, base64url (43 characters); only `sha256(token)` hex is stored |
| `inviteLeader` | `expires_at` | `inviteExpiresAt(now)`, now from the edge |
| `inviteLeader` | `created_by_user_id`, event actor | the session user |
| link | origin | `BETTER_AUTH_URL` |
| invite page | school name | `school.display_name`, read inside `withInvite` |
| invite page | email | `user.email` of the lookup's `user_id` |
| invite page | needs password | whether an `auth_credential` row with `provider_id = 'credential'` and a non null `password` exists for that account |
| invite page | signed in as | the session's user id compared with the lookup's `user_id` |
| accept | credential | `hashPassword` from `better-auth/crypto` (as `auth:set-password`), row `provider_id = 'credential'`, `account_id = user id` |
| accept | new session | `auth.api.signInEmail` with the email and the new password, after commit |
| landing | admin target | `isSystemAdmin` at the edge passed into `landingTarget` |
| close | `closed_at` | `now` from the edge |

**Key invariants**:
- The platform role still never reads a name, a case or anything school internal; the admin area shows emails, ids, statuses and school fields only.
- A school has a leader invite only if it has a recorded data processing agreement (core check plus the member policy backstop).
- At most one live invite link per member; the database holds only its hash; the raw token is never stored anywhere, never queued in a job, and never sent to the server in a URL; a link works once.
- A person becomes `active` only by proving the link (and, for an existing account, by also being signed in as it). An accept never overwrites an existing password.
- Every admin write and its `platform_event` row commit together or not at all.
- Time, ids and randomness come from the edge; slug, expiry, leader state and landing rules are pure functions in core.

**Security model**:
- The system admin is a global account marker (`system_admin`), never a school role. The admin area runs on the platform role, whose grants and policies (spec 0002, amended here) cap what even a bug in the admin code can do.
- Admin pages require a session and a `system_admin` row; both are checked on every server function call, not just on page load. A non admin gets the same 404 whether signed in or not.
- Until #12, the admin area is protected by password only. #12 must require two factor for every system admin before the first real school is invited (see Consequences).
- The invite link is the credential for a new account: 256 bits of randomness, stored hashed, valid 7 days, single use, replaced on resend, carried in the fragment, no referrer, no caching, and calls throttled per IP. `email_verified` stays false because nobody proved the mailbox (the link may have gone by any channel).
- CSRF: server functions are POST with Better Auth's origin check and `SameSite=Lax`, as in spec 0006.
- Compliance scope: GDPR. Grønt Lys is the processor; the agreement must be recorded before the first personal data (the leader's name and email) is stored for the school. The leader's name is written by the platform and never read back by it.

**Configuration required**:
- No new runtime env vars. `admin:create --env prod` reads `PROD_DATABASE_URL_UNPOOLED` (the owner connection) from Secrets Manager by key, the way `auth:set-password` reads `PROD_DATABASE_URL`. The runbook step adds that secret first if it is missing. (*Note:* [spec 0012](../0012-local-dev-railway-environments/index.md) replaced this: `admin-create` runs inside the Railway web container and reads the environment it runs in, with no `--env`.)

**Critical test scenarios**:
- Happy path: `admin:create`, sign in, create a school with an agreement, invite a leader, open the copied link in a fresh browser, set a password, land in the empty school; verifies **AC-1**, **AC-5**, **AC-8**, **AC-11**.
- Existing account: invite an email that already has a password; sign in through the link and accept; the password is unchanged; verifies **AC-12**.
- Failure: two accepts of one token in parallel; exactly one wins; verifies **AC-13**. Resend, then the old link answers "not valid"; withdraw then re invite the same email reuses the member row; verifies **AC-8**, **AC-9**, **AC-10**.
- Rules: invite without an agreement refused in core and, on a hand written insert, by the policy; invite with an active leader refused; verifies **AC-7**.
- Auth/permission: a signed out visit, a faglig leder, and a teacher each get the 404 on `/admin` and on a direct server function call; a server function without a wrapper fails the guard; verifies **AC-2**, **AC-3**.
- Audit: each admin write leaves exactly one `platform_event`; an UPDATE or DELETE on it is refused for the platform, app and owner roles; verifies **AC-15**.

## Build plan

Tracer Bullet: milestone 1 is one thin, real thread from the terminal to a leader in their school; the rest thickens it.

**Milestone 1: the thread (create, invite, accept as a new account)**
1. Core: `platformEventKinds`, `platformActions`, `suggestSlug`, `inviteExpiresAt`, `inviteState`, `leaderState`, `canInviteLeader`, `dpaComplete`, with unit tests; satisfies **AC-4**, **AC-5**, **AC-7**, **AC-8**, **AC-15**.
2. Migration `0016_school_provisioning`: the school agreement columns and CHECK, `member_invite`, `platform_event` and its trigger, `member_invite_lookup`, the grants and policies above, the amended member platform policies, `invite_accepted` in `account_event.kind`, catalog guard lists; the seed and fixtures set the agreement; integration tests for every grant and policy; satisfies **AC-7**, **AC-8**, **AC-13**, **AC-15**.
3. `pnpm admin:create` (script plus `scripts/admin-create.sh` with the `--env` handling of `auth:set-password`); satisfies **AC-1**.
4. `platformInput` and `platformHandler` in `apps/web/src/features/access/platform-fn.ts`, the 404 behaviour, lazy admin routes, and the guard extended to the platform and invite pairs; satisfies **AC-2**, **AC-3**.
5. `/admin` list, `/admin/skoler/ny`, `/admin/skoler/$schoolId` with the agreement form and the invite form, the link shown once; satisfies **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**.
6. `/invitasjon` for an account without a password: `withInvite`, `inviteInput` and `inviteHandler` with the throttle, the fragment and `sessionStorage` handling, `readInvite`, `acceptInviteWithPassword`, sign in, its fallback, and landing; satisfies **AC-10**, **AC-11**.

**Milestone 2: the rest of the invite**
7. Existing account path through sign in, other account refusal; satisfies **AC-12**.
8. Resend and withdraw, re invite reuse, and the `auth_cleanup` nulling of old links; satisfies **AC-8**, **AC-9**.
9. Concurrency and stale invite tests (parallel accept, accept after withdraw, after replace, after close, in a paused school); satisfies **AC-13**.

**Milestone 3: running schools**
10. Rename, agreement correction, pause, resume, close with typed slug; satisfies **AC-6**, **AC-14**.
11. Admin landing and the "Administrasjon" menu link; satisfies **AC-16**.
12. A `platform_event` row asserted for every write; satisfies **AC-15**.

**Milestone 4: proof**
13. Playwright plus axe over every new page at desktop and 390px, including the full happy path; satisfies **AC-17**, **AC-11**.
14. A runbook section "First admin and first school in production" (add `PROD_DATABASE_URL_UNPOOLED` if missing, `admin:create`, then the two live sign in checks owed from spec 0006's verify.md); satisfies **AC-1**.

## Consequences

**Positive**:
- A real school can be onboarded as soon as this ships, with no email provider.
- The operator stays a data processor in practice: the admin area can never show names, cases or health data, and the agreement is on record before the first personal data is stored.
- `member_invite`, `withInvite`, `inviteHandler` and the invite page are reused by #11 for teachers and office staff (only the app role insert and update grants are added there).
- `platform_event` gives #13 a ready log of every operator action.

**Negative / tradeoffs**:
- Until #12, the admin area is behind a password only. Anyone who gets your password can create schools and invite leaders (never read school data). #12 must ship before the first real school is invited; until then use a long unique password.
- Until #9, you carry the invite link to the person yourself, by a channel you trust. A link sent over an insecure channel lets whoever reads it set the password. For the same reason `email_verified` stays false.
- The link is shown once. If you lose it, you resend, which kills the old one; there is no "show again".
- Withdrawing an invite to a new email leaves an unused account (email and name, no password) and a `no_login` member row with the leader's name. Neither can be deleted by the platform role. A follow up cleans them up.
- The token waits in `sessionStorage` across sign in, so signing in from a different tab than the link loses it; the person opens the link again.
- Two more handler pairs widen what the guard must allow. The invite pair is limited to one folder to keep that small.
- Accepting signs the person in by calling Better Auth's API on the server; a Better Auth upgrade could change that call (the version is already pinned exactly), and the fallback to `/logg-inn` covers a refusal.

**Neutral**:
- `system_admin` rows are still added only by the owner (the CLI); removing an admin is SQL by hand until there is a reason for a screen.
- The org number and approval reference are edited by the school in #15, not here. The approval reference shows as not filled in until then.
- The confirmation that the faglig leder is approved by Statens vegvesen is a warning only; the duty sits with the school (trafikkopplæringsforskriften § 5-3 (1), trafikklærerforskriften § 5).
- `platform_event` records the kind of a change, not its old values; correcting an agreement leaves only the new values on the school.

## Follow-up

- [ ] #12: require two factor for every system admin on `/admin`, before the first real school is invited.
- [x] #9: design invite emails (template, subject, sender, and how the link travels without storing the raw token in the job table); set `email_verified` once delivery proves the mailbox. Designed in [spec 0009](../0009-transactional-email/index.md): the worker makes the token right before sending, and it amends AC-8 and AC-11 here (AC-12 to AC-15 there).
- [ ] #11: reuse `member_invite` and the invite page for teachers and office; give the app role INSERT and UPDATE on `member_invite` with its own policies.
- [ ] #13: show `platform_event` in the audit log viewer, and set its retention.
- [ ] The Deferred purge of closed schools must delete `member_invite` with the school tables (add it to the list in the scope).
- [ ] Clean up unused accounts and `no_login` leader rows left by withdrawn invites (owner job, after a grace period).
- [ ] GDPR art. 28 (2): check whether each school must authorise the sub processors (Neon, Hetzner, Sentry, and the email provider from #9). That belongs with the agreement text in #35.
- [ ] After the build, `/sync`: record `pnpm admin:create` in root `AGENTS.md` Commands, and the platform and invite handler pairs in `apps/web/AGENTS.md`.
