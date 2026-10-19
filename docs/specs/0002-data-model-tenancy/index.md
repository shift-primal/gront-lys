# 0002. Data model and tenancy: shared tables, Postgres RLS, one login across schools

**Date**: 2026-09-25
**Amended**: 2026-09-29, from the legal review (AC-15 to AC-18); 2026-09-29 again, from the PR #2 review (AC-19 to AC-22, AC-10 and AC-17 widened)
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0002-data-model-tenancy).

## Summary

Every school's data lives in the same tables, marked with a `school_id`, and the database itself hides other schools' rows (row level security, RLS). The app connects as a role that cannot switch that filter off, and every request runs in a transaction that first names the current school. A person has one login, but each school keeps its own `member` record (name, role, status), so a teacher at two schools is two independent records tied to one account. The operator sees school details and account emails, never names, and can only create or withdraw a first faglig leder invite. A school cannot lose its last faglig leder by accident, a successor can be invited before the handover, and a waiting leader invite never gets stuck. Names are kept until 31 December five years after a person leaves; a closed school stays readable, read only, for its last faglig leder for the same five years.

## Decision

- **Shared tables plus forced RLS** on roles without `BYPASSRLS`, through scoped helpers, with composite foreign keys and our own `school` and `member` tables beside Better Auth's `user`.
- **Three roles**: `gront_lys_owner` (migrations, Graphile Worker, purge, dev tools; `BYPASSRLS`; `DATABASE_URL_UNPOOLED`), `gront_lys_app` (school work in web and worker, `DATABASE_URL`, pooled), `gront_lys_platform` (admin area, worker fan out, `DATABASE_URL_PLATFORM`, pooled); `TEST_DATABASE_URL*` name the same three on the test database. App and platform are SQL created `NOLOGIN`, passwords per the [database roles runbook](../../runbooks/database-roles.md). Grants are explicit per migration, never default privileges.
- **Conventions**: `uuid` ids with default `uuidv7()` (Postgres 18); `timestamptz` instants, `date` for calendar dates read in Europe/Oslo; value sets as `text` plus `CHECK` from one `as const` array in core (also feeding Zod); every FK `ON DELETE RESTRICT`; every constraint and index named, since error mapping keys on the name.
- **Global tables** (no RLS): `user` (Better Auth shape, unique `lower(email)`, plus `last_school_id`), `system_admin` (written by a CLI on the owner), `licence_class` (with `deputy_area` `mc`/`am146`/`tractor`), seeded with 19 teaching units: the classes of førerkortforskriften § 3-1 without B1, AM split into AM146 and AM147, plus B78 and B96 (licence codes, not classes).
- **`school`** (the tenant, key `id`): `slug` (format check, 3 to 48 chars, fixed by column grants), `display_name`, `org_number` (9 digits, mod 11; not unique, branches share), legal, approval, address and contact columns, `status` `active`/`suspended`/`closed`, `closed_at` set exactly when closed.
- **`member`** (one per person per school): `user_id`, `given_name`, `family_name`, `role` (`faglig_leder`, `deputy_lead`, `teacher`, `office`), `status` (`no_login`, `invited`, `active`, `deactivated`), `invited_by_member_id` (set by invite, cleared by accept and revoke), `deactivated_at` (starts the retention clock), `anonymised_at`. Named constraints: `member_one_per_account`, `member_one_faglig_leder`, `member_one_faglig_leder_invite`, `member_login_matches_status`, `member_deactivated_at_matches_status`, `member_named_unless_anonymised`, `member_anonymised_is_deactivated`.
- **"Anonymised" means pseudonymised** (GDPR art. 4 (5)): names and login go, the row stays and is still personal data. Code says `anonymise`; the UI says "Navn fjernet", never "Slettet bruker" or "anonymous".
- **`schoolTable(name, columns, extras)`** adds `id`, `school_id`, `created_at`, `updated_at`, `version`, `unique (school_id, id)`, the app policy, the three open school policies (also when `appPolicies` replaces the default), forced RLS and the touch trigger. References are composite: `(school_id, x_id) → x(school_id, id)`. Designed here, migrated later with it: `teacher_profile`, `teacher_health` (apart, so health hides whole), `class_offered` (one row per period; state derived), `deputy_area_assignment`.
- **Context**: `app_user_id()` and `app_school_id()` read `nullif(current_setting('app.x', true), '')::uuid`, set by the helpers with `set_config(..., true)`.
- **App policies**: `school` SELECT where `id = app_school_id()`, or with no school set where the account has an `active` member; `member` SELECT where `school_id = app_school_id()`, or with no school set its own rows; every other table `school_id = app_school_id()`. The open school rule (`AS RESTRICTIVE`): `<table>_app_open_insert`, `_app_open_update`, `_app_open_delete` calling `not app_school_is_closed()`, plus `school_app_open_update` and `school_platform_open_update` (`status <> 'closed'`).
- **App grants**: `school` SELECT plus UPDATE on info columns only; `member` SELECT, INSERT, UPDATE, no DELETE; `user` full (Better Auth); `licence_class` SELECT.
- **Platform**: `school` SELECT, INSERT, UPDATE (`display_name`, `status`, `closed_at`). `member` read through the view `platform_member` (no names), INSERT on every column (returning only `id`), UPDATE on `status`, `user_id`, `invited_by_member_id` (0007). `user`: SELECT `id`, INSERT `name`, `email`, reads through `platform_user` (`id`, `email`, `email_verified`, `created_at`). `member_platform_insert` allows only a `faglig_leder` in `no_login`/`invited` with no inviter, in an open school with `not school_has_active_faglig_leder(school_id)`; `member_platform_update` checks the same in `using` without the inviter, and `with check` adds `invited_by_member_id is null` (so it can withdraw or relink a departed leader's invite, AC-20).
- **Definer functions**: `school_has_active_faglig_leder(uuid)` (platform only) and `app_school_is_closed()` (app only, no argument), both `STABLE SECURITY DEFINER`, owner owned, `set search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC`.
- **Triggers**: `app_touch_row()`; `school_closed_is_final()` refuses changing a closed school's `status` or `closed_at` (`23514`) for every role, the owner too. `is_valid_org_number(text)` backs `isValidOrgNumber`.
- **Member rules** (core): `memberTransition(member, action, ctx)` with `ctx = { now, activeFagligLeders, activeLeaderId, pendingLeaderInviteId }` (invite, accept, revoke, deactivate also when a teacher is set to `left`, reactivate needing a login, terminal anonymise). `handover(outgoing, incoming, pendingLeaderInviteId)` makes the outgoing leader an active `teacher` and the incoming (invited successor, or active `teacher`/`deputy_lead`, never `office`) the active leader, plus a `revoke` of any other waiting invite; the edge writes `revoke`, `outgoing`, `incoming` in that order. Every leader change, the platform's included, first calls `lockLeaderContext(tx, { schoolId, now })` (`for no key update` on the school row).
- **Retention**: `retainedUntil(at)` is `YYYY-12-31` of the Oslo year of `at` plus 5, `isPastRetention(at, now)` compares Oslo dates; one rule for anonymising (`deactivated_at`) and purging (`closed_at`): a product choice by analogy with tof § 5-5 (4) and § 5-6 (4), since no rule sets a period for these records (§ 6-6 (2) names none). The nightly `retention` job runs both ([spec 0024](../0024-redaction-retention/index.md)).
- **Closed schools**: `withSchool` opens one read only (`SET TRANSACTION READ ONLY`, loud `25006`) for its active leader; the restrictive policies back it on every other path.
- **Helpers**: `withAccount`, `withSchool` (`scope = { schoolId, memberId, role, access }`), `withSchoolJob`, `listMySchools`, `rememberLastSchool`, `listSchoolIds` (platform), `mapConstraintError` (`23505`/`23503`/`23514` to `conflict`/`invalid_reference`/`check_failed` plus the constraint name), `assertRlsBound`. The worker reaches all schools by listing ids on the platform role and queueing one job per school.
- **GDPR**: each school controls its records, Grønt Lys is processor (art. 28), also after closing until the purge; for accounts Grønt Lys is controller. One faglig leder per school is our reading of tof § 5-3 (1) with § 6-6; cite Lovdata, not the domain research. Promise to schools: "the operator sees your school's details and the email addresses of your users, never names or anything you record". Keeping `email` readable to the platform was the owner's conscious choice over an email-to-id function.

## Rejected options

- **Application filter only**: one missed `WHERE` leaks another school, and a FK can still cross schools.
- **Schema per school**: migrations per school, drift, `search_path` on pooled connections, dynamic SQL for cross school lists.
- **Better Auth organization plugin**: every member must be a user, active org on the session breaks two tabs, roles would sit beside #5's.
- **Column SELECT grants on `member` for the platform**: Drizzle's default `select()` asks for every column; a view removes them.
- **A trigger per table for the closed school rule**: would also bind the owner and block the purge.
- **A subquery on `school` in the `member` app policy**: Postgres refuses it as infinite policy recursion; hence `app_school_is_closed()`.
- **Refusing a handover while the leader's own invite waits**: the leader just chose someone else, so `handover` withdraws it.
- **Reactivate withdrawing a waiting invite itself**: somebody chose that invitee on purpose; cancelling is its own step.
- **Deactivating the old leader in a handover**: they keep the handover notes and can leave later as a teacher.
- **School context on the session**: unsafe with two tabs; the URL `/s/<slug>` carries it.

## Acceptance criteria

- **AC-1**: One account can hold active members in two schools with different roles; resolving each slug returns that school's member id and role.
- **AC-2**: On the app role inside school A, a school table query with no `WHERE` returns only A's rows; an `UPDATE` or `DELETE` on a B row affects zero rows, and an `INSERT` with B's `school_id` is rejected.
- **AC-3**: With no school context every school table returns zero rows; with only an account context, only the account's own `member` rows and the schools where it is `active` are visible.
- **AC-4**: A row can never reference a member of another school; the composite FK rejects it even with a correct id.
- **AC-5**: Resolving a school returns the same `not_found` for an unknown slug, no member, a `no_login`, `invited`, `deactivated` or anonymised member, and a `closed` school for everyone but its `active` `faglig_leder` (read only, AC-18); an `active` member of a `suspended` school gets `paused`.
- **AC-6**: At most one `active` and one `invited` `faglig_leder` per school (database); `handover` swaps them in one transaction; accepting a leader invite beside an active leader is `handover_required` only if that leader made it, else `invalid_transition`; reactivating beside one is `faglig_leder_taken`.
- **AC-7**: A member can exist with no login; `user_id` is set for `invited` and `active`, empty for `no_login` and anonymised, and may be empty for a `deactivated` member who never had one; `deactivated_at` is set exactly when `deactivated`; one member per account per school.
- **AC-8**: Landing: the last school if still fully open, else the only one, else the picker; with none, the same order over schools it can still open (suspended, closed read only), else "no active school".
- **AC-9**: Web and worker refuse to boot if the app or platform connection can bypass RLS or owns the tables. The platform reaches only `school`, `member` (via `platform_member`), `user` (via `platform_user`), `system_admin` and `licence_class`; it reads emails and roles, never names, `image` or other school tables, and writes names only when inviting.
- **AC-10** (widened): CI fails when a table with `school_id` lacks forced RLS, a permissive app policy, the three restrictive open school policies, `unique (school_id, id)`, the touch trigger, or app SELECT; when `school` lacks `school_app_open_update` or `school_platform_open_update`; and when a `public` `SECURITY DEFINER` function's owner has neither `rolbypassrls` nor `rolsuper`, has no pinned `search_path`, or is executable by PUBLIC.
- **AC-11**: Every update to a school table raises `version` by one and sets `updated_at`, even when the code sets neither.
- **AC-12**: The app and platform roles cannot change a slug; slugs and org numbers (9 digits, mod 11) are validated before writing.
- **AC-13**: `licence_class` holds the 19 teaching units; app and platform can read but not change it.
- **AC-14**: A worker job with a `school_id` sees only that school; a job for a closed or missing school gets `not_found`.
- **AC-15**: Deactivating the only `active` `faglig_leder` is refused with `last_faglig_leder` unless `noSuccessor: true`; a handover never trips it.
- **AC-16**: Anonymise is `invalid_transition` unless `deactivated`, and `retention_not_reached` while the Oslo date is on or before 31 December of the fifth year after `deactivated_at`; after that it clears names and `user_id` and sets `anonymised_at`.
- **AC-17** (widened): On the platform role the database rejects selecting `name` or `image` from `user`; any `user` update; inserting a member that is not a `faglig_leder` in `no_login` or `invited`, or with `invited_by_member_id` set; inserting or updating any member of a school with an active leader or that is `closed`; a non null `invited_by_member_id`; and moving a member to `active` or `deactivated`.
- **AC-18**: The active leader of a `closed` school opens it through `withSchool` with `access = 'read_only'`, and any write inside fails with `25006`; `retainedUntil(closed_at)` dates the purge; changing a closed school's status is rejected.
- **AC-19**: `handover` to an active `teacher` or `deputy_lead` while a leader invite waits also revokes that invite (`no_login`, `user_id` and `invited_by_member_id` cleared) in the same transaction; the new leader can then invite their own successor. A handover to the invited successor revokes nothing.
- **AC-20**: In an open school with no active leader, the platform can revoke or relink any waiting leader invite, including one from a leader who has left; until then the successor can still accept on the app role.
- **AC-21**: Reactivating a leader while a leader invite waits returns `faglig_leder_invite_pending` (`faglig_leder_taken` wins while one is active), carrying only the invite's id; the active leader (or, with none, the platform) can always withdraw it, so no waiting invite in an open school gets stuck.
- **AC-22**: With the context on a `closed` school by any path, app role inserts fail (`42501`) and updates and deletes change zero rows, `school` included; the platform cannot write its members or update its row; the owner is not bound, so the purge works.

## Key invariants

- The account read path applies only while no school is set, so inside A your own member in B stays hidden.
- Zero active leaders is allowed (a new school starts with none); readiness makes it loud.
- "A waiting leader invite is always live" is kept in core (`handover` revokes, reactivate refuses, accept never displaces a leader), not a trigger.
- A person becomes `active` only by accepting with their own login.
- Members are never hard deleted (tof § 6-6 (2); GDPR art. 17 (3)(b)); the app role deletes nothing school owned. Only the owner purge removes a closed school, never before `retainedUntil(closed_at)`.
- The GUCs are set transaction local, only by the tenancy helpers.
- Personal facts exist only per school; the account holds only login data and `last_school_id`.
- An office member never gets a teacher profile (`canHaveTeacherProfile`); setting a teacher to `left` deactivates the member in the same transaction, in one core write function, not a trigger.
- The `school` visibility rule for accounts stays in step with `schoolAccess` (every state that hides the row resolves `not_found` anyway).
- Logs and Sentry get `schoolId` and `memberId` only.

## Gotchas

- Neon console roles get `BYPASSRLS` (`gront_lys_owner` has it), so the app and platform roles must be SQL created; they are not a drop in fallback.
- `nullif(..., '')` in the context functions matters: a pooled connection that ran an earlier transaction reports `''`, and the uuid cast would throw.
- `set_config(..., true)` is required on PgBouncer in transaction mode; a session `SET` leaks across pooled transactions.
- `withSchool` runs one `db.transaction()` on one connection: set `app.user_id`, look up school and member (visible through the account policies since no school is set yet), run `schoolAccess`, set `app.school_id`, switch to read only if needed, then `fn`. Postgres allows `SET TRANSACTION READ ONLY` after queries have run; `SET TRANSACTION READ WRITE` and `set_config('transaction_read_only', 'off', true)` inside `fn` both fail. #13's "opened the school" write must go before that switch.
- Postgres checks column grants against the `SET` list, not the trigger's changes, so the touch trigger works for the app role on `school` (a regression test pins it).
- Postgres grants EXECUTE to PUBLIC by default; every definer function needs `REVOKE ALL ... FROM PUBLIC`, or the app role could probe any school id.
- The definer functions see rows only because their owner bypasses RLS; on an owner without it they fail open. The catalog guard catches it in CI, but a production role change after deploy only on the next CI run.
- The catalog guard checks the open school policies are present (by `NOT app_school_is_closed()` text and the `school` policy names), not that they are correct (in the scope's Known limits). It checks policy kind, command and expression, since a restrictive `using (true)` would otherwise pass. `app_school_is_closed()` runs once per row; wrap it as `(select app_school_is_closed())` if a bulk update ever shows it in a plan.
- Outside `withSchool`, a write to a closed school fails quietly for updates and deletes (zero rows) and loudly only for inserts (`42501`).
- `lockLeaderContext` needs the UPDATE policy for `for no key update`, so a closed school locks zero rows; it returns `not_found` so an empty read never looks like "no leader, no invite". Locking the school row, not leader rows, also serialises the case with no leader; it does not block ordinary FK inserts.
- The active leader index rejects `incoming` before `outgoing`, hence the handover write order.
- `retainedUntil` reads the Oslo calendar via `Intl.DateTimeFormat`, never the runtime zone: 2026-12-31T23:30Z gives `2032-12-31`; a member deactivated 2026-03-14 is refused at 2031-12-31T22:59Z and allowed at 23:00Z.
- `set local role` does not work for manual probes: `gront_lys_owner` is not a member of the other roles; connect with each role's URL.
- The `deactivated_at` backfill (0006) used `updated_at` with `member_touch` disabled, so `version` stayed unchanged.
- Migration 0003's comment still says "førerkortforskriften's classes"; applied migrations are not edited, so this spec is the correct statement (19 teaching units).
- The regulation has stale cross references: § 6-6 j says "etter fjerde ledd" (now the fifth), and § 5-3 points to the repealed § 6-14.
- The app role can read every account's email in `user`, because Better Auth needs it; only Better Auth code may touch it. The catalog test's list of tables allowed to skip RLS is `user`, `system_admin`, `licence_class` and Better Auth's `session`, `account`, `verification`.
- A school that closes with no active leader cannot be opened in the app by anyone; only the owner connection reaches it until the purge.

## Where it lives

- Core rules: `packages/core/src/tenancy/` (`member.ts`, `access.ts`, `landing.ts`, `validate.ts`, `retention.ts`, `values.ts`), the `Result` type in `packages/core/src/result.ts`.
- Schema: `packages/db/src/schema/tenant.ts` (`schoolTable`), `school.ts`, `member.ts`, `auth.ts`, `reference.ts`, `roles.ts`.
- Migrations: `packages/db/migrations/0001` to `0008` (`platform_user` in 0005, leader rules in 0006, open school rule in 0008).
- Helpers: `packages/db/src/tenancy.ts`, `packages/db/src/member.ts` (`lockLeaderContext`), `packages/db/src/platform.ts`, `packages/db/src/errors.ts`, `packages/db/src/client.ts` (`assertRlsBound`), `packages/db/src/catalog.ts` (`catalogProblems`).
- Boot checks: `apps/web/src/nitro/startup.ts`, `apps/worker/src/index.ts`.
- Seed: `pnpm db:seed` (`packages/db/src/scripts/seed.ts`, refuses `APP_ENV=production` and a database holding schools it did not create).
- Tests: `packages/core/tests/tenancy/`, `packages/db/tests/` (`tenancy.int.test.ts`, `schema/member.int.test.ts`, `schema/school.int.test.ts`, `platform.int.test.ts`, `catalog.test.ts`, `catalog.int.test.ts`).
- Runbook: [database roles](../../runbooks/database-roles.md).

## Open

- [ ] #13 (audit log): `audit_event` and the "opened the school" event (before `withSchool`'s read only switch); record a platform withdrawal or relink of a leader made invite with its former `invited_by_member_id` (`platform_event`, spec 0008, logs the write but not the inviter), and a handover's withdrawn invite.
- [ ] #51 (handover and leaving flow): name the invite a handover will withdraw before the leader confirms; decide who inside a school may withdraw a leader invite; warn that the successor must be approved (trafikklærerforskriften § 5, read #40's record once it exists); the "no successor" flow names the risk in tof § 5-12 (8).
- [ ] #38 (change notices): start the notice on a `handover`, a deactivation with `noSuccessor`, and closing the school (§ 5-3 (6), "straks"), dated by the transaction's `now`.
- [ ] #35 (privacy and terms): privacy notice for account data (Grønt Lys as controller) and the data processing agreement (whose data is whose, the operator sees emails not names, closed schools read only for the last leader, five year floor, then purge).
- [ ] #34 (import): import past teachers as `deactivated` with `deactivated_at` from their end date.
- [ ] #44: anonymisation and deleting the login when no named member remains; the button shows "Beholdes til 31.12.YYYY" from `retainedUntil` until allowed; access requests include pseudonymised rows.
- [ ] Decide whether a person whose leader invite was withdrawn (by a handover, the platform or the active leader) is told by email.
- [ ] Check the label "Klasse B med kode 78 (automat)" against what Statens vegvesen shows in TSK, and confirm the name of the system holding the approved class offer ("TEA"; Lovdata names the TSK register), before user facing text depends on them.
- [x] Purge job for closed schools ([spec 0024](../0024-redaction-retention/index.md)).
- [ ] Owner or daglig leder role, the only way in to a closed school with no leader (in the scope's Deferred list).
