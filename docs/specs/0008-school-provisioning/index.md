# 0008. School provisioning: an admin area on the platform role, one time invite links, and an admin account made from the terminal

**Date**: 2026-10-04
**Status**: Done
**Amended by**: [spec 0009](../0009-transactional-email/index.md) (invites by email, `email_verified` on an emailed accept), [spec 0012](../0012-local-dev-railway-environments/index.md) (how `admin:create` runs)

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0008-school-provisioning).

## Summary

The system admin gets a small admin area at `/admin` to create a school, record its data processing agreement (GDPR art. 28), and invite its first faglig leder. The invite is a one time link (spec 0009 added sending it by email; copying the link stays as the fallback). The invited person opens the link, sets a password (or signs in, if they already have an account), and lands in their empty school. The first admin account gets into production through `pnpm admin:create`, and every admin action is written to an append only `platform_event` table that the audit log (spec 0016) reads. Everything runs on the platform database role from spec 0002, which can create schools and first leader invites but never read names or school data.

## Decision

- An admin area inside the web app on the platform role (`gront_lys_platform`), our own `member_invite` token table, and the first admin made by a terminal command on the owner connection.
- **Handler pairs**: admin server functions use `.validator(platformInput(…))` and `.handler(platformHandler('<platform action>', …))` (`apps/web/src/features/access/platform-fn.ts`); it resolves the session, checks `system_admin` on the platform connection, and runs the work in one platform role transaction. Invite functions use `.validator(inviteInput(…))` and `.handler(inviteHandler(…))`, allowed only in `apps/web/src/features/invite/`. The CI guard accepts four pairs (school, account, platform, invite). Spec 0014 later added the email link pair.
- **Migration `0016_school_provisioning`**:
  - `school` gains `dpa_signed_on` (date), `dpa_version` (text, 1 to 40), `dpa_signed_by` (text, 1 to 120), with CHECK `school_dpa_complete` (all three or none). Platform role may INSERT and UPDATE them; the app role may not UPDATE them.
  - `member_invite` (a `schoolTable`, so RLS, standard columns, touch trigger and the open school rule): `member_id` (composite FK to `member`, unique `member_invite_one_per_member`), `email` (lower cased, lets a re invite find its old `no_login` row), `token_hash` (SHA-256 hex, unique where not null), `expires_at` (null exactly when `token_hash` is null, CHECK `member_invite_live`), `created_by_user_id` (no FK). Withdraw keeps the row with a null hash and expiry ("delete the token" means that nulling); accept deletes the row.
  - `platform_event` (global, no RLS at first, like `account_event`): `actor_user_id`, `kind`, `school_id`, `member_id`, `created_at`, all ids without FKs so rows outlive a closed school's purge and account deletion. Trigger `platform_event_append_only` (`BEFORE UPDATE OR DELETE`, `check_violation`) binds every role, the owner included. Spec 0016 later added a five year `retention` delete branch and a leader read policy.
  - `account_event.kind` gains `invite_accepted`.
  - Grants: platform role on `member_invite` SELECT, INSERT, UPDATE (`token_hash`, `expires_at`, `email`, `created_by_user_id`), no DELETE; its policies: SELECT `using (true)`, INSERT and UPDATE only for a `faglig_leder` member in `invited` or `no_login`, `not school_has_active_faglig_leder(school_id)`, school not closed (spec 0002 AC-20's reach). App role: SELECT and DELETE through the standard school policies (spec 0010 later added INSERT and UPDATE). Platform role on `platform_event`: SELECT and INSERT; app role nothing.
  - `member_invite_lookup(token_hash)`: `STABLE SECURITY DEFINER`, owner owned, `search_path = public, pg_temp`, EXECUTE to `gront_lys_app` only; answers at most one row (`school_id`, `member_id`, `user_id`, `expires_at`) for an exact hash, so nothing can list invites. A hint only; the accept checks again under the lock.
  - `member_platform_insert` and `member_platform_update` (spec 0002) also require `school.dpa_signed_on is not null`: the database backstop for the agreement rule.
  - The catalog guard lists `member_invite` as a school table and `platform_event` as global.
- **Core** (`packages/core`, pure): `platform/values.ts` (`platformEventKinds`, `platformActions`: `school.list`, `school.create`, `school.rename`, `school.dpa`, `school.pause`, `school.resume`, `school.close`, `leader.invite`, `leader.resend`, `leader.withdraw`); `tenancy/slug.ts` `suggestSlug` (`æ` → `ae`, `ø` → `o`, `å` → `a`, other accents stripped, other runs → `-`, cut to 48 at a word boundary, `undefined` under 3 characters); `tenancy/invite.ts` (`inviteExpiresAt`, `inviteState`, `leaderState`, `canInviteLeader` returning `dpa_missing`, `faglig_leder_taken`, `faglig_leder_invite_pending`, `school_closed` or `already_member`); `tenancy/dpa.ts` `dpaComplete`; `tenancy/landing.ts` `landingTarget` takes `isSystemAdmin` and can answer `{ kind: 'admin' }`.
- **Db helpers**: `withInvite(db, { schoolId, userId }, fn)` sets `app.school_id` and `app.user_id` from the lookup without `schoolAccess` (an `invited` member has no access yet), read write in a paused school too, called only by `inviteHandler`. Also `findInviteByToken`, `acceptInvite`, `upsertLeaderInvite`, `withdrawLeaderInvite`, `listSchoolsForAdmin` (left join to `member_invite`), `recordPlatformEvent`.
- **Order of writes**: invite: `lockLeaderContext`, `canInviteLeader`, find or insert the `user` (on a `lower(email)` unique conflict from a parallel invite, read again once and link), insert or reuse the member, upsert `member_invite`, insert `platform_event`. Withdraw: lock, null the token first (while the member still matches the policy), member to `no_login`, event. Accept: lookup, `withInvite`, `lockLeaderContext`, `delete from member_invite where token_hash = $1 and expires_at > now returning member_id` (zero rows means not valid or expired, which is what makes AC-13 hold), check `invited` and `memberTransition` `accept`, insert the credential `on conflict do nothing` (zero rows means not valid), update the member, insert the `account_event` rows. Any refusal rolls back all of it.
- **Error mapping**: constraint names map to codes (`school_slug_unique` → `slug_taken`, `member_one_per_account` → `already_member`, `member_one_faglig_leder_invite` → `faglig_leder_invite_pending`, and so on).
- **Server functions**: `listSchools`, `getSchoolAdmin`, `checkOrgNumber`, `createSchool`, `renameSchool` and `recordDpa` (with `version` for stale saves), `setSchoolStatus`, `closeSchool`, `inviteLeader`, `resendLeaderInvite`, `withdrawLeaderInvite`; on the invite pair `readInvite`, `acceptInviteWithPassword`, `acceptInviteSignedIn`. `isSystemAdmin` is an account pair function reading `system_admin` through the platform connection.
- **The token**: 32 random bytes from `crypto.getRandomValues`, base64url (43 characters); only `sha256(token)` hex is stored. The link is `<BETTER_AUTH_URL>/invitasjon#t=<token>`. The page moves it to `sessionStorage` key `gl_invite` (this tab only), clears the fragment, and posts it in request bodies. `/invitasjon` is a public page.
- **Throttle**: `inviteHandler` keeps one `rate_limit` row keyed `invite:<keyed hash of the IP>`, shared by all three invite functions, a fixed 60 second window.
- **Sign in after accept**: `auth.api.signInEmail` with `returnHeaders: true` after the transaction commits, forwarding its `Set-Cookie`; it passes spec 0006's sign in hooks (throttle, `sign_in` event). A refusal gives `signedIn: false` and the AC-11 fallback. The credential is written with `hashPassword` from `better-auth/crypto`, `provider_id = 'credential'`, `account_id` = user id.
- **Expiry**: "expired" is derived (`expires_at <= now`), never stored. The daily `auth_cleanup` job (spec 0006) nulls the hash and expiry of links expired more than 30 days ago.
- **Milestones** (cited by `apps/web/e2e/provisioning.spec.ts`):
  1. The thread: core, the migration, `admin:create`, the platform and invite pairs, the admin pages, and accept as a new account.
  2. The rest of the invite: the existing account path, resend and withdraw (spec 0009 renamed the link button "Kopier ny lenke"), re invite reuse, old link cleanup, and the concurrency tests.
  3. Running schools: rename, agreement correction, pause, resume, close with the typed slug, the admin landing and the "Administrasjon" menu link, and a `platform_event` asserted for every write.
  4. Proof: Playwright and axe over every new page, and the [first admin runbook](../../runbooks/first-admin-and-school.md).

## Rejected options

- **Better Auth's organization, invitation and admin plugins**: spec 0002 declined them; their member model would fight the leader rules and open more endpoints than spec 0006 allows.
- **Terminal only provisioning**: every pause, resend or close would need production secrets on your machine, and #13 would have nothing to show.
- **A separate admin app**: a third image, deploy and sign in for one person's use.
- **Block #10 on two factor (#12)**: the platform role cannot read school data, so a stolen admin password does limited harm meanwhile; #12 (spec 0014) has since shipped.
- **Queue the invite email right away**: the job table would hold the raw link; spec 0009 solved it by having the worker make the token.
- **Always set a password on accept**: one login across schools means an existing account must sign in, never be overwritten by whoever holds a link.
- **A required "Statens vegvesen approval confirmed" tick**: the operator cannot check the register; the duty sits with the school.
- **Better Auth's `verification` table for invites**: invites belong to a member and school, need RLS, and must not be swept by Better Auth's cleanup.
- **Token in a query string with a path scoped cookie**: a query string reaches logs and referrers, and a `Path=/invitasjon` cookie is not sent to server function calls.
- **`ON DELETE RESTRICT` keys on `platform_event`**: would block the closed school purge and account deletion; grants alone do not stop the owner, hence the trigger.
- **Delete the invite row on withdraw**: the kept email lets a re invite reuse the member row, since the platform can neither read names nor delete members.
- **`email_verified` true on accepting a copied link**: a hand carried link proves nothing about the mailbox.

## Acceptance criteria

- **AC-1**: `pnpm admin:create <email>` runs on the owner connection, asks for a name (new account only) and a password without echo under spec 0006 AC-8 rules (12 to 128, not breached, accepted with a warning on a check timeout), creates the account if missing (`email_verified` false), asks for a typed `y` before replacing an existing account's password ("Passordet til denne kontoen blir erstattet"), writes the credential, ends every session, inserts `system_admin`, and records `account_event` `password_set` and `platform_event` `admin_created`; an existing system admin exits with "already a system admin" and changes nothing. (Spec 0012 AC-18: no `--env` flag; locally `pnpm admin:create <email>`, in the Railway web container `varlock run -- node bin/admin-create.mjs <email>`; `auth:set-password` is removed.)
- **AC-2**: every `/admin` page and admin server function answers the app's plain 404 to anyone signed out or without a `system_admin` row, with no redirect to `/logg-inn`; admin routes are lazy loaded so their code reaches a browser only after the check passes.
- **AC-3**: admin functions use the platform pair and invite functions the invite pair (only in `apps/web/src/features/invite/`); the CI guard accepts these beside the school and account pairs and fails a server function with none.
- **AC-4**: `/admin` lists every school by display name then id, 50 per page (past the end shows the last page), with name, slug, org number, status (Aktiv, Satt på pause, Avsluttet), agreement date or "Mangler", and leader state from `faglig_leder` rows only: an `active` one gives "Aktiv" and its email; else an `invited` one gives "Invitert", its email and "utløper <date>", "lenken er utløpt", or no expiry in a closed school; else "Ingen faglig leder". Dates in `nb-NO`, Europe/Oslo. Names of school people are never shown or read.
- **AC-5**: creating a school takes display name (trimmed, 1 to 120), slug and org number, optionally the agreement; the slug is suggested from the name until edited; errors "Ugyldig organisasjonsnummer" (mod 11), "Adressen kan bare ha små bokstaver, tall og bindestrek, 3 til 48 tegn", "Adressen er allerede i bruk"; a shared org number is allowed with the warning "En annen skole har samme organisasjonsnummer" before confirming; success makes the school `active`, records one `school_created`, and lands on its admin page.
- **AC-6**: the school page records or corrects the agreement (all three fields together, date not after today in Europe/Oslo, allowed at any time) and changes the display name; slug and org number are not editable here.
- **AC-7**: inviting takes given and family name (1 to 120 each) and email (valid, at most 254, lower cased); refused with "Registrer databehandleravtalen først", "Skolen har allerede en faglig leder", "Det finnes allerede en invitasjon", "Skolen er avsluttet", or "Personen er allerede med i skolen" (a member in this school in a status other than `no_login`); the form shows, without blocking, "Faglig leder må være godkjent av Statens vegvesen (trafikklærerforskriften § 5)".
- **AC-8**: a successful invite, in one transaction, links or creates the account (name = given plus family name, `email_verified` false), reuses the school's unlinked `no_login` `faglig_leder` row whose last invite was to this email or inserts a new `invited` member (`invited_by_member_id` null), stores a token hash expiring in 7 days, and records `leader_invited`. The copy link is shown once with "Kopier lenken nå. Den vises bare denne ene gangen." A reused row with other names shows "Navnet fra forrige invitasjon beholdes". (Spec 0009 AC-12 adds the email option.)
- **AC-9**: "Send ny lenke" (now "Kopier ny lenke") replaces the token, resets the 7 days, shows the new link once, and records `invite_resent`; "Trekk tilbake" (after a confirm) deletes the token, moves the member back to `no_login` with no account, and records `invite_withdrawn`; both only while the school has no active leader and is not closed (spec 0002 AC-20).
- **AC-10**: the invite page reads the token from the fragment, removes it from the address bar at once, and is served with `Referrer-Policy: no-referrer` and `Cache-Control: no-store`; only a button press accepts; unknown, used, withdrawn or replaced shows "Lenken er ikke gyldig lenger. Be den som inviterte deg om en ny.", expired shows "Invitasjonen er utløpt. Be den som inviterte deg om en ny lenke.", neither revealing school or email; the invite functions share a per IP limit of 10 calls per 60 seconds ("For mange forsøk. Prøv igjen om 1 minutt.").
- **AC-11**: a valid token for an account without a password shows the school name, the email read only, and a password form (breach check before any write); submitting inserts the credential (refused as not valid if one appeared meanwhile), moves the member `invited` → `active` (clearing `invited_by_member_id`), deletes the token, records `invite_accepted` and `password_set`, signs the person in (`sign_in`) and lands on `/s/<slug>`; if that sign in fails, the accept stands and the page goes to `/logg-inn?melding=passord-satt` with the email filled in and "Passordet er satt. Logg inn for å fortsette." (`email_verified` stays false; spec 0009 AC-15 sets it for an emailed link.)
- **AC-12**: a valid token for an account with a password shows the school name and "Logg inn for å godta invitasjonen", linking to `/logg-inn?til=/invitasjon`; the token waits in the tab's `sessionStorage`, never a URL or cookie; signed in as that account, "Godta" does the AC-11 move without touching the password; signed in as another account, "Invitasjonen gjelder en annen konto. Logg ut og prøv igjen." and nothing is accepted; the stored token is removed on accept and on any not valid or expired answer.
- **AC-13**: of two simultaneous accepts of one token exactly one succeeds, the other gets "not valid"; an accept after the school got an active leader, was closed, or the invite was withdrawn or replaced changes nothing and answers "not valid"; an accept in a paused school succeeds and lands on the paused page.
- **AC-14**: "Sett på pause" and "Gjenoppta" move a school between `active` and `suspended`; "Avslutt skolen" asks you to type the slug, then sets `closed` and `closed_at` (a wrong slug does nothing); a closed school cannot be paused, resumed, renamed or invited to; pause, resume and close take no stale save check, on purpose.
- **AC-15**: every admin write records exactly one `platform_event` in the same transaction (`admin_created`, `school_created`, `school_renamed`, `dpa_recorded`, `school_paused`, `school_resumed`, `school_closed`, `leader_invited`, `invite_resent`, `invite_withdrawn`), holding actor user id, kind, school and member ids where there are some, and the time; no names, emails, old values or free text; a trigger refuses UPDATE and DELETE for every role, the owner included.
- **AC-16**: a signed in system admin with no school it can open lands on `/admin` instead of `/ingen-skole`; one who can open a school lands as before (spec 0002 AC-8); every system admin, and nobody else, sees "Administrasjon" in the account menu.
- **AC-17**: every new page meets WCAG 2.1 AA (keyboard, visible focus, labelled controls, 390px), passes axe, and every string is a Paraglide message.

## Key invariants

- The platform role never reads a name, a case or anything school internal; the admin area shows emails, ids, statuses and school fields only. The leader's name is written by the platform and never read back.
- A school has a leader invite only if its data processing agreement is recorded (core check plus the member policy backstop).
- At most one live invite link per member; the database holds only its hash; the raw token is never stored, never queued in a job, never sent to the server in a URL; a link works once.
- A person becomes `active` only by proving the link (and, for an existing account, by being signed in as it). An accept never overwrites an existing password.
- Every admin write and its `platform_event` row commit together or not at all.
- `system_admin` is a global account marker, never a school role, written only by the owner; both session and `system_admin` are checked on every server function call, not just on page load.
- Time, ids and randomness come from the edge; slug, expiry, leader state and landing rules are pure functions in core.
- A closed school's purge must delete `member_invite` before `member`; `platform_event` rows outlive it.

## Gotchas

- The fragment never reaches the server, so the token stays out of access logs, proxies, Sentry and referrers. A second invite link opened in the same tab changes only the fragment, so the page must read it again rather than keep the first answer.
- The token waits in `sessionStorage` across sign in, so signing in from another tab loses it; the person opens the link again.
- The link is shown once. Losing it means resending, which kills the old one; there is no "show again".
- The copy link uses `BETTER_AUTH_URL`; the worker's emailed link uses `APP_URL` (spec 0009). They must be one origin.
- Accept signs in through Better Auth's server API; an upgrade could change that call (the version is pinned exactly), and the `/logg-inn` fallback covers a refusal. Its sign in counts toward the sign in throttle.
- The member platform policies now require an agreement, so `pnpm db:seed` and every integration fixture that creates a school set the three agreement columns.
- Before running e2e on a dev database, `school_app_open_update` and `school_platform_open_update` on `school` must have `WITH CHECK (true)` as migration 0008 says; without it every close fails with "Noe gikk galt".
- Withdrawing an invite to a new email leaves an unused account (email and name, no password) and a `no_login` member row with the leader's name; the platform role can delete neither.
- `platform_event` records the kind of a change, not old values; correcting an agreement leaves only the new values on the school.
- The Statens vegvesen approval is a warning only; the duty sits with the school (trafikkopplæringsforskriften § 5-3 (1), trafikklærerforskriften § 5).
- Removing a system admin is SQL by hand on the owner connection; there is no screen.

## Where it lives

- Admin area: `apps/web/src/features/admin/`, routes `apps/web/src/routes/admin/` (`route.tsx`, `index.tsx`, `skoler/ny.tsx`, `skoler/$schoolId.tsx`)
- Invite page and functions: `apps/web/src/features/invite/`, route `apps/web/src/routes/invitasjon.tsx`
- Handler pairs: `apps/web/src/features/access/platform-fn.ts`, `apps/web/src/features/access/invite-fn.ts`; guard test `apps/web/tests/features/access/server-fn-guard.test.ts`
- Landing and menu: `apps/web/src/features/account/landing.ts`, `apps/web/src/features/account/system-admin.ts`, `apps/web/src/features/shell/account-menu.tsx`
- Throttle key: `apps/web/src/features/auth/throttle-keys.ts`, `packages/core/src/auth/throttle.ts`
- Admin command: `apps/web/scripts/admin-create.ts`, `packages/db/src/admin.ts`; [runbook](../../runbooks/first-admin-and-school.md)
- Core: `packages/core/src/platform/`, `packages/core/src/tenancy/` (`slug.ts`, `invite.ts`, `dpa.ts`, `landing.ts`, `school-status.ts`)
- Db: `packages/db/src/provisioning.ts`, `invite.ts`, `invite-token.ts`, `platform.ts`, `catalog.ts`, `schema/invite.ts`, `schema/platform-event.ts`, `schema/school.ts`; migration `packages/db/migrations/0016_school_provisioning.sql`
- Tests: `packages/db/tests/provisioning.int.test.ts`, `packages/db/tests/platform.int.test.ts`, `apps/web/e2e/provisioning.spec.ts`

## Open

- [ ] Show `platform_event` in the audit log viewer and set its retention: designed in [spec 0016](../0016-audit-log/index.md), not built yet.
- [ ] Purge closed schools, deleting `member_invite` before `member` (in the scope's Deferred list).
- [ ] Clean up unused accounts and `no_login` leader rows left by withdrawn invites (in the scope's Deferred list).
- [ ] GDPR art. 28 (2): check whether each school must authorise the sub processors (Neon, Railway, Sentry, Mailjet); belongs with the agreement text in #35.
