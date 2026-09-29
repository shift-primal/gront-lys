# 0002. Data model and tenancy: shared tables, Postgres RLS, one login across schools

**Date**: 2026-09-25
**Status**: In Progress

## Summary

Every school's data lives in the same tables, marked with a `school_id`, and the database itself hides other schools' rows (row level security, RLS: Postgres filters rows by a rule per table). The app connects as a role that cannot switch that filter off, and every request runs inside a transaction that first names the current school. A person has one login, but each school keeps its own record of them (a `member` row with name, role and status), so a teacher at two schools is two independent records tied to one account. This feature builds that spine (school, member, account, roles, policies, helpers and the tests that prove no query crosses schools); teacher profile, health and class offered are designed here and migrated by #15 and #16.

## Requirements

**User stories**:
- As a teacher who works at two driving schools, I want one login that opens either school, so that I never juggle two accounts.
- As a faglig leder, I want to be certain that no other school can see or change my school's people and cases, so that I can meet my duties as data controller under GDPR.
- As the system admin, I want to create schools and invite their first faglig leder without seeing their teachers, cases or health data, so that the product stays defensible as a data processor.
- As the builder of later slices, I want a school table recipe that brings tenancy, keys, policies and concurrency columns for free, so that cases, plans and reports fit without a breaking migration.

**Acceptance criteria**:
- **AC-1**: One account can hold active members in two schools with different roles (for example `teacher` in school A and `faglig_leder` in school B). Resolving each school's slug for that account returns that school's member id and role.
- **AC-2**: On the app role inside school A's context, a query on any school table with no `WHERE` clause returns only school A's rows. An `UPDATE` or `DELETE` aimed at a school B row affects zero rows, and an `INSERT` with school B's `school_id` is rejected.
- **AC-3**: On the app role with no school context set, every school table returns zero rows (fails closed). With only an account context set, the only visible rows are the account's own `member` rows and the schools where it is `active`.
- **AC-4**: A row can never reference a member of another school. The database rejects it through the composite foreign key, even when the member id is correct and known.
- **AC-5**: Resolving a school returns the same `not_found` result for: an unknown slug, a school where the account has no member, a member that is `no_login`, `invited`, `deactivated` or anonymised, and a `closed` school. An `active` member of a `suspended` school gets `paused`.
- **AC-6**: A school has at most one member with role `faglig_leder` and status `invited` or `active`. A second is rejected by the database. A handover (demote the old, then promote the new) succeeds inside one transaction.
- **AC-7**: A member can exist with no login. `user_id` is empty exactly when the status is `no_login` or the member is anonymised. One account has at most one member per school.
- **AC-8**: The landing target after sign in is: the last school used if the account is still `active` there and the school is `active`, else the only such school, else the school picker when there are two or more, else "no active school".
- **AC-9**: The web and the worker refuse to boot if the app or platform connection can bypass RLS or owns the tables. The platform role can reach only `school`, `member`, `user`, `system_admin` (read) and `licence_class` (read), and it can never read member names (it may write them when inviting a first faglig leder).
- **AC-10**: CI fails when any table with a `school_id` column lacks: RLS enabled and forced, a policy for the app role, a unique `(school_id, id)` key, the touch trigger, or a `SELECT` grant for the app role.
- **AC-11**: Every update to a school table raises `version` by one and sets `updated_at`, even when the code does not set them.
- **AC-12**: A school's slug cannot be changed by the app or platform role. Slugs and organisation numbers are validated (slug format; 9 digits with the mod 11 check digit) before they are written.
- **AC-13**: `licence_class` holds the 19 official classes after migration, and the app and platform roles can read it but not change it.
- **AC-14**: A worker job run with a `school_id` sees only that school's rows, and a job for a closed or missing school gets `not_found` instead of running.

## Decision

**Chosen option**: Option 2: Shared tables with `school_id`, enforced by Postgres RLS on a role that cannot bypass it, reached through scoped helpers, with composite foreign keys and your own `school` and `member` tables beside Better Auth.

One schema holds every school. Each school table carries `school_id`, forced RLS, a `(school_id, id)` key that other tables reference, and the standard columns. The app works as `gront_lys_app`, admin and fan out work as `gront_lys_platform`, and only migrations, Graphile Worker and the purge job use the owner.

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `neon-postgres-branches` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres-branches/`) · `better-auth-best-practices` (`better-auth/skills`, `.claude/skills/better-auth-best-practices/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

The `organization-best-practices` skill does not apply: this spec declines Better Auth's organization plugin.

## Rationale

Reasoning, options compared, and every sub decision with its runner up: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

Conventions for every table below: ids are `uuid` with default `uuidv7()` (built into Postgres 18; the database runs 18.6). Instants are `timestamptz`, and calendar dates (certificate valid until, employed from) are `date`, read in Europe/Oslo at the edge. Fixed value sets are `text` with a `CHECK (col IN (...))`, generated from one `as const` array in `packages/core` that also feeds Zod. Every foreign key is `ON DELETE RESTRICT`.

**Global tables** (no `school_id`, no RLS)

| Table | Column | Type | Null | Notes |
|---|---|---|---|---|
| `user` | `id` | uuid | no | PK. Better Auth core shape, created by this migration so members can link to it |
| | `name` | text | no | the account's own name (Better Auth requires it); schools never read it for their records |
| | `email` | text | no | stored lowercased; unique index `user_email_lower_unique` on `lower(email)` |
| | `email_verified` | boolean | no | default false |
| | `image` | text | yes | |
| | `last_school_id` | uuid | yes | FK `school(id)`; Better Auth extra field; see AC-8 |
| | `created_at`, `updated_at` | timestamptz | no | managed by Better Auth |
| `system_admin` | `user_id` | uuid | no | PK, FK `user(id)` |
| | `note` | text | yes | |
| | `created_at` | timestamptz | no | default now() |
| `licence_class` | `code` | text | no | PK, for example `B`, `AM146`, `B78` |
| | `label` | text | no | bokmål label, for example "Klasse B" |
| | `sort_order` | integer | no | unique |
| | `deputy_area` | text | yes | `mc` (A1, A2, A), `am146` (AM146), `tractor` (T), otherwise null |

Seed: AM146, AM147, A1, A2, A, B, B78 (code 78, automatic), B96, BE, C1, C1E, C, CE, D1, D1E, D, DE, S, T. These are the classes of førerkortforskriften § 3-1, with AM split by code 146 and 147 (§ 3-16) and B with code 96 (§ 3-5) or limited to automatic (§ 4-3) as separate units, since schools teach and offer them apart.

**School tables** (RLS, standard columns `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`, `version integer not null default 1`, and the touch trigger)

`school` (migrated now; it is the tenant itself, so its key is `id`, not `school_id`)

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `slug` | text | no | unique; `CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 48)`; fixed after insert (column grants) |
| `display_name` | text | no | |
| `org_number` | char(9) | no | `CHECK (is_valid_org_number(org_number))`: 9 digits, mod 11 check digit (weights 3, 2, 7, 6, 5, 4, 3, 2); not unique (branches may share) |
| `legal_name` | text | yes | filled in #15 |
| `approval_reference` | text | yes | the school's approval from Statens vegvesen; filled in #15 |
| `visit_street`, `visit_postcode`, `visit_city` | text | yes | postcode `^\d{4}$` |
| `postal_street`, `postal_postcode`, `postal_city` | text | yes | postcode `^\d{4}$` |
| `contact_name`, `contact_phone`, `contact_email` | text | yes | |
| `status` | text | no | `active`, `suspended`, `closed`; default `active` |
| `closed_at` | timestamptz | yes | set exactly when status is `closed` (CHECK) |

`member` (migrated now; one row per person per school, owned by the school)

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK |
| `school_id` | uuid | no | FK `school(id)` |
| `user_id` | uuid | yes | FK `user(id)`; the linked login |
| `given_name`, `family_name` | text | yes | null only when anonymised (CHECK) |
| `role` | text | no | `faglig_leder`, `deputy_lead`, `teacher`, `office` |
| `status` | text | no | `no_login`, `invited`, `active`, `deactivated` |
| `anonymised_at` | timestamptz | yes | |

Keys and indexes on `member`:
- `unique (school_id, id)` (the target of every reference to a member)
- `unique (school_id, user_id) where user_id is not null` (one member per account per school)
- `unique (school_id) where role = 'faglig_leder' and status in ('invited', 'active')` (one faglig leder)
- `index (user_id)` (the switcher and landing lookups)
- `CHECK ((user_id is null) = (status = 'no_login' or anonymised_at is not null))`
- `CHECK (anonymised_at is not null or (given_name is not null and family_name is not null))`
- `CHECK (anonymised_at is null or status = 'deactivated')`

Designed here, migrated later with the same recipe (`schoolTable` helper, build task 3):

| Table | Migrated by | Columns (beyond `id`, `school_id`, standard columns) | Keys and rules |
|---|---|---|---|
| `teacher_profile` | #16 | `member_id uuid not null`, `mobile text null`, `employment_status text not null default 'active'` (`active`, `substitute`, `sick_leave`, `left`), `employed_from date null`, `employed_to date null`, `teacher_can_edit_contact boolean not null default false` | FK `(school_id, member_id) → member(school_id, id)`; `unique (school_id, member_id)`; `CHECK (employed_to is null or employed_from is null or employed_to >= employed_from)` |
| `teacher_health` | #16 | `member_id uuid not null`, `certificate_valid_until date not null` | FK `(school_id, member_id) → member(school_id, id)`; `unique (school_id, member_id)`; kept apart so #5 can grant or hide it whole |
| `class_offered` | #15 | `class_code text not null`, `offered_from date not null`, `tea_confirmed_on date null`, `removed_on date null`, `removal_reason text null` | FK `class_code → licence_class(code)`; `unique (school_id, class_code) where removed_on is null`; `CHECK ((removed_on is null) = (removal_reason is null))`; `CHECK (removed_on is null or removed_on >= offered_from)`. `tea_confirmed_on` is the date the faglig leder saw the class on the school's approved offer in Statens vegvesen's TEA (TEA is the truth, the school's tick is a claim). The ready or missing state is never stored; #18 derives it. One row per period gives #38 the history for the change notice to Statens vegvesen |

How later slices fit:
- Every new school table is declared with `schoolTable(name, columns, extras)`, which adds `id`, `school_id`, the standard columns, `unique (school_id, id)`, the app role policy, forced RLS and the touch trigger. The catalog test (AC-10) fails CI when a table skips it.
- References to anything school owned are composite: `(school_id, x_id) → x(school_id, id)`.
- Deputy areas (#17): `deputy_area_assignment` with `area` from `licence_class.deputy_area` values, `unique (school_id, area)`, FK to member.
- Audit trail (#13): `audit_event` is a school table (RLS, `school_id` required). Account events (sign in, failed sign in, password or two factor change) go to `account_event` keyed by `user_id`, readable by its owner and the platform role only. Opening a school writes an "opened the school" event into that school's log.
- Cases (#4) carry `school_id` plus composite FKs to members. Per school reference counters live on a school table, never a global sequence.

**Relationships**

| From | To | Cardinality | Key |
|---|---|---|---|
| `user` | `member` | 1:N (at most one per school) | `member.user_id` |
| `school` | `member` | 1:N | `member.school_id` |
| `member` | `teacher_profile` | 1:0..1 | `(school_id, member_id)` |
| `member` | `teacher_health` | 1:0..1 | `(school_id, member_id)` |
| `school` | `class_offered` | 1:N | `school_id` |
| `licence_class` | `class_offered` | 1:N | `class_code` |
| `user` | `system_admin` | 1:0..1 | `system_admin.user_id` |
| `school` | `user.last_school_id` | 1:N | nullable pointer |

**Database roles and grants**

| Role | How created | Can bypass RLS | Used by | Grants |
|---|---|---|---|---|
| `gront_lys_owner` | Neon console (exists) | yes | migrations, Graphile Worker, purge job, dev tools (Drizzle Studio, Neon SQL editor) | owns every table |
| `gront_lys_app` | this migration, by SQL, `NOLOGIN`; the password is set by the runbook | no | web and worker, all school work (`DATABASE_URL`, pooled) | `school`: SELECT, and UPDATE only on `display_name`, `legal_name`, `org_number`, `approval_reference`, `visit_street`, `visit_postcode`, `visit_city`, `postal_street`, `postal_postcode`, `postal_city`, `contact_name`, `contact_phone`, `contact_email` (never `id`, `slug`, `status`, `closed_at`; `updated_at` and `version` are set by the trigger). `member`: SELECT, INSERT, UPDATE (no DELETE). `user`: SELECT, INSERT, UPDATE, DELETE (Better Auth). `licence_class`: SELECT. Nothing on `system_admin` |
| `gront_lys_platform` | this migration, by SQL, `NOLOGIN`; the password is set by the runbook | no | admin area, worker school lists (`DATABASE_URL_PLATFORM`, pooled) | `school`: SELECT, INSERT, UPDATE (`display_name`, `status`, `closed_at`). `member`: no SELECT on the table; reads go through the view `platform_member` (`id`, `school_id`, `user_id`, `role`, `status`, `anonymised_at`, `created_at`, no names). INSERT on every column (the first faglig leder's name is written, never read back; inserts return only `id`). UPDATE (`status`, `user_id`). `user`: SELECT, INSERT, UPDATE. `system_admin`, `licence_class`: SELECT |

Grants are explicit in each migration (no default privileges), so a forgotten grant fails the catalog test instead of silently widening access.

**Context functions and policies** (SQL, created by the migration)

- `app_user_id()` returns `nullif(current_setting('app.user_id', true), '')::uuid`, and `app_school_id()` does the same for `app.school_id`. Both are `STABLE`. The `nullif` matters because a pooled connection that ran an earlier transaction reports `''` rather than null.
- The context is set once per transaction with `select set_config('app.user_id', $1, true), set_config('app.school_id', $2, true)`. The `true` makes it transaction local, which is required on Neon's PgBouncer in transaction mode. Never use a plain session `SET`.
- `app_touch_row()` is a `BEFORE UPDATE` trigger function: `new.updated_at = now(); new.version = old.version + 1`.
- `is_valid_org_number(text)` is an `IMMUTABLE` SQL function (9 digits, mod 11 check digit), the database backstop for `isValidOrgNumber` in core.
- `platform_member` is a plain view over `member` without the name columns, owned by the owner, granted SELECT to `gront_lys_platform` only. It has its own Drizzle object (`pgView`), so a default `select()` on the platform side can never ask for names.
- Every constraint and unique index is named explicitly (for example `member_one_faglig_leder`, `member_one_per_account`, `member_school_fk`), because error mapping (below) keys on the name.
- Policies for `gront_lys_app`:
  - `school` SELECT: `id = app_school_id() or (app_school_id() is null and exists (select 1 from member m where m.school_id = school.id and m.user_id = app_user_id() and m.status = 'active'))`. UPDATE: `id = app_school_id()`.
  - `member` SELECT: `school_id = app_school_id() or (app_school_id() is null and user_id = app_user_id())`. INSERT and UPDATE: `school_id = app_school_id()` (USING and WITH CHECK).
  - The account read path applies only while no school is set, so inside school A your own member rows in school B stay hidden (AC-2).
  - Every other school table, for all commands: `school_id = app_school_id()` (USING and WITH CHECK).
- Policies for `gront_lys_platform`: `school` and `member` for all commands, `using (true) with check (true)`. Grants, not policies, keep it away from names and every other table.
- Every school table gets `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. `FORCE` changes nothing today, because the app and platform roles never own tables and the owner has `BYPASSRLS`. It is defence in depth, in case ownership or the owner's attributes ever change.
- The `school` visibility rule for accounts (only where the member is `active`) must stay in step with `schoolAccess`: every member state that hides the school row is one that resolves to `not_found` anyway. A test pins this (AC-5).

### State transitions

`member.status` (rules in `packages/core/src/tenancy/member.ts`; `now` is passed in):
- `no_login` → `invited`: an invite links an account (created if the email is new). Designed by #10 and #11.
- `invited` → `active`: the invite is accepted.
- `invited` → `no_login`: the invite is revoked and the login unlinked.
- `active` → `deactivated`: deactivate, or the teacher profile is set to `left` (same transaction).
- `deactivated` → `active`: reactivate. It needs a linked account, and it does not undo `left`.
- any → `deactivated` with `anonymised_at` set, names cleared and `user_id` null: anonymise (#44). Terminal. After it, the account is deleted if it has no remaining member that is not anonymised.
- Handing over the faglig leder role: in one transaction, demote the current one (role change or deactivation) first, then promote the new one. The partial unique index rejects any other order.

`school.status`: `active` ↔ `suspended` (set in the admin area); `active` or `suspended` → `closed` (terminal; sets `closed_at`). A purge job deletes a closed school table by table once the retention from #13 and #33 allows.

### API surface

Server side functions, not HTTP endpoints. The web routes that render the results (`/s/$schoolSlug` layout, landing redirect, not found, paused and no school pages) are built in #7 on top of these.

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `withAccount(db, { userId }, fn)` (`packages/db/src/tenancy.ts`) | transaction | `userId: uuid` (req), `fn(tx)` | `fn`'s result | signed in account | none (fails closed: sees only own members) |
| `withSchool(db, { userId, slug }, fn)` (`packages/db/src/tenancy.ts`) | transaction | `userId: uuid` (req), `slug: string` (req), `fn(tx, scope)` | `Result<T, 'not_found' \| 'paused'>`; `scope = { schoolId, memberId, role }` | active member of the school | `not_found` (AC-5), `paused` (suspended school) |
| `withSchoolJob(db, { schoolId }, fn)` (`packages/db/src/tenancy.ts`) | transaction | `schoolId: uuid` (req), `fn(tx)` | `Result<T, 'not_found'>` | worker only | `not_found` for a closed or missing school (AC-14) |
| `listMySchools(db, { userId })` (`packages/db/src/tenancy.ts`) | read | `userId` (req) | `{ slug, displayName, role, schoolStatus }[]` for members with status `active`, ordered by display name | signed in account | none |
| `rememberLastSchool(db, { userId, schoolId })` (`packages/db/src/tenancy.ts`) | write | `userId`, `schoolId` (req) | void; writes only when the value differs | signed in account | none |
| `listSchoolIds(platformDb, { status })` (`packages/db/src/platform.ts`) | read | `status: 'active' \| 'suspended'` (req) | `uuid[]` | platform role | none |
| `mapConstraintError(error)` (`packages/db/src/errors.ts`) | pure mapper | an error thrown by `pg` | `{ kind: 'conflict' \| 'invalid_reference' \| 'check_failed', constraint }` for codes `23505`, `23503`, `23514`; anything else is thrown again | n/a | callers turn `constraint` into their typed error, for example `member_one_faglig_leder` → `faglig_leder_taken` |
| `assertRlsBound(pool, label)` (`packages/db/src/client.ts`) | boot check | `pg.Pool`, label | void | n/a | throws `EnvError` if `rolbypassrls`, `rolsuper`, or the role owns `school` (AC-9) |
| `schoolAccess(school, member)` (`packages/core/src/tenancy/access.ts`) | pure | school `{ status }`, member `{ status, anonymisedAt }` or undefined | `Result<void, 'not_found' \| 'paused'>` | n/a | n/a |
| `landingTarget({ lastSchoolId, schools })` (`packages/core/src/tenancy/landing.ts`) | pure | last school id or undefined, `listMySchools` output | `{ kind: 'school', slug } \| { kind: 'picker' } \| { kind: 'no_school' }` | n/a | n/a |
| `isValidSlug(s)`, `isValidOrgNumber(s)` (`packages/core/src/tenancy/validate.ts`) | pure | string | boolean | n/a | n/a |
| `memberTransition(member, action, now)` (`packages/core/src/tenancy/member.ts`) | pure | member, action | `Result<MemberChange, 'invalid_transition'>` | n/a | `invalid_transition` |

`withSchool` runs everything inside one `db.transaction()` on one connection (required with PgBouncer in transaction mode): set `app.user_id`, look up the school by slug and the caller's member (both visible through the account policies, since no school is set yet), run `schoolAccess`, set `app.school_id`, then run `fn`. That is three round trips before `fn`.

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| `withSchool` | `userId` | Better Auth session, wired by #7. Until then, integration tests and the seed pass it |
| `withSchool` | `slug` | URL path param `$schoolSlug` (#7 route) |
| `withSchool` | `schoolId`, school status | `school.id`, `school.status`, looked up by `slug` |
| `withSchool` | `memberId`, `role`, member status | `member` row where `user_id = userId` in that school |
| `withSchool` | `not_found` or `paused` | derived by `schoolAccess` from school and member status |
| `withSchoolJob` | `schoolId` | job payload (every school job carries it) |
| `listSchoolIds` | school ids for cron fan out | `school` on the platform role, filtered by status |
| `landingTarget` | last school | `user.last_school_id` |
| `landingTarget` | candidate schools | `listMySchools`, keeping only schools with status `active` |
| `rememberLastSchool` | new `last_school_id` | `scope.schoolId` from `withSchool`, called by #7's layout after a school opens |
| `listMySchools` | slug, display name, role | `school.slug`, `school.display_name`, `member.role` |
| member display name | "Given Family", or "Slettet bruker" | `member.given_name`, `member.family_name`; a Paraglide message when `anonymised_at` is set |
| every update | `version`, `updated_at` | `app_touch_row()` trigger |
| member transitions | `anonymised_at` | `now` passed in from the edge |
| provisioning (#10) | slug, org number validity | `isValidSlug`, `isValidOrgNumber` in core, then the admin form input |
| boot check | bypass flags, table owner | `pg_roles.rolbypassrls`, `pg_roles.rolsuper`, `pg_tables.tableowner` for `school` |

### Key invariants

- No query on the app role returns or changes a row whose `school_id` differs from `app_school_id()`. The only exception is when no school is set: then the account's own `member` rows and the schools where it is `active` are readable, read only.
- A school owned row references members and records of its own school only (composite foreign keys).
- At most one `faglig_leder` in status `invited` or `active` per school (trafikkopplæringsforskriften § 5-3, first paragraph).
- At most one member per account per school. `user_id` is null exactly when `no_login` or anonymised.
- `slug` never changes after insert (neither app nor platform has UPDATE on it).
- `version` and `updated_at` change on every update (trigger).
- Nothing school owned is deleted by the app role. Members are never hard deleted, because the school's written documentation of guidance and control names them (trafikkopplæringsforskriften § 6-6, second paragraph; GDPR article 17(3)(b)). Only the purge job (owner) removes a closed school's rows.
- The GUCs (`app.user_id`, `app.school_id`) are only ever set transaction local, and only by the tenancy helpers.
- Personal facts about a person (names, mobile, health, authorisations) exist only per school. The account holds only login data and `last_school_id`.
- An office member never gets a `teacher_profile`, enforced in core by `canHaveTeacherProfile(role)` (#16 builds the write path).
- Setting a teacher to `left` deactivates the member in the same transaction. This is enforced by one write function in core plus its test (#16), not by a database trigger, so the coupling stays visible in code.

### Security model

- **Legal scope**: trafikkopplæringsforskriften § 5-2 (the school's approval), § 5-3 (a faglig leder per school, change notices), § 5-5 and § 5-6 (records kept five years) and § 6-6 (the faglig leder's duties, written documentation of guidance and control, the faglig medansvarlig), Statens vegvesen's approvals of the school and its teachers (TEA holds the approved class offer), and GDPR as Norwegian law through personopplysningsloven § 1. The mapping from each rule to a table or constraint is in [rationale.md](rationale.md#legal-basis).
- **Compliance scope: GDPR.** Each school is the data controller for its members; Grønt Lys is the processor. Per school records mean no school's facts reach another. Health certificate dates live in `teacher_health` so #5 can hide them whole (office never) and #44 knows where health data sits.
- **Tenancy boundary** is enforced by Postgres: forced RLS on every school table, roles without `BYPASSRLS`, and composite foreign keys (foreign key checks skip RLS, so the composite key is what stops a link across schools).
- **Roles inside a school** (faglig leder, deputy lead, teacher, office), deputy areas, case visibility and sensitive items are not enforced here. The permission model (#5) builds on `scope.role` and `scope.memberId`, and may add more policies.
- **System admin**: production sees only school details, member counts and statuses, never names, cases or health (platform role grants, and the `platform_member` view without names). Dev reads everything only through owner connection tools; no app code path reads across schools. The `system_admin` table is written by a CLI script (#10) on the owner connection.
- **Better Auth tables** (`user`, and from #7 `session`, `account`, `verification`) are account scoped and not under RLS; only Better Auth code touches them on the app role. The catalog test keeps an explicit list of tables allowed to skip RLS: `user`, `system_admin`, `licence_class`, and #7's three tables.
- **Denials never leak existence**: every failed resolution is `not_found`, the same as an unknown slug.
- **Logging**: tenancy helpers expose `schoolId` and `memberId` so the edge can add them to the pino child logger and as a Sentry tag. Ids only, never names or emails.

### Configuration required

- `DATABASE_URL` (changed): the pooled connection string now uses the `gront_lys_app` role, not the owner.
- `DATABASE_URL_PLATFORM` (new, web and worker): the pooled connection string for `gront_lys_platform`. It must differ from the other two URLs (env schema check).
- `DATABASE_URL_UNPOOLED` (unchanged): the owner, direct.
- `TEST_DATABASE_URL`, `TEST_DATABASE_URL_PLATFORM`, `TEST_DATABASE_URL_UNPOOLED` (new, locally the Bitwarden item `gront-lys.neon.test` through `.env.schema` (see spec 0001), and GitHub Actions secrets): the same three roles on the Neon `test` branch. Separate names so tests can never hit the dev or production branch by accident.
- Prerequisite: role passwords are set once per Neon project with `ALTER ROLE ... LOGIN PASSWORD` (runbook `docs/runbooks/database-roles.md`). Branches inherit them. Coolify env for web and worker and the GitHub `deploy` secrets are updated at the same time.

### Critical test scenarios

- Happy path: one account is `teacher` in school A and `faglig_leder` in school B. `withSchool` for each slug returns the right member and role, and `listMySchools` lists both. Verifies **AC-1**, **AC-8**.
- Leak: inside school A, `select * from member` returns only A's rows (not even the caller's own member row in B), an update on a B id changes zero rows, and an insert with B's `school_id` throws. With no context, every table returns nothing. Verifies **AC-2**, **AC-3**.
- Cross link: inserting a row in A that references a B member id fails on the composite foreign key. Verifies **AC-4**.
- Resolution: unknown slug, no member, `no_login`, `invited`, `deactivated`, anonymised and `closed` all return `not_found`, and a suspended school returns `paused`. Verifies **AC-5**.
- Concurrency: two transactions each promote a different member to faglig leder; exactly one commits and the other hits `member_one_faglig_leder`, which `mapConstraintError` maps to `conflict` and the caller to `faglig_leder_taken`. A demote then promote handover in one transaction commits. Verifies **AC-6**.
- Constraints: a `no_login` member with a `user_id`, a second member for the same account in one school, and an anonymised member with a name are all rejected. Verifies **AC-7**.
- Boot: `assertRlsBound` throws for an owner URL and passes for the app and platform URLs. On the platform role, any select on `member` fails with permission denied while `platform_member` has no name columns; an insert with names and `.returning({ id })` succeeds, as does any select on a school table other than `school` and `member`. Verifies **AC-9**.
- Catalog guard: a throwaway table with `school_id` but no policy makes the guard test fail (tested against a fixture list). Verifies **AC-10**.
- Trigger: an update that sets neither column still bumps `version` and `updated_at`. A separate regression test runs this as the app role on `school`, which has no UPDATE grant on those two columns (Postgres checks column grants against the `SET` list, not the trigger's changes). Verifies **AC-11**.
- Fixed slug: `update school set slug = ...` is denied on both roles, and the core validators reject a bad slug and a bad check digit. Verifies **AC-12**.
- Reference data: 19 classes present, and an insert into `licence_class` as the app role is denied. Verifies **AC-13**.
- Worker: `withSchoolJob` for A sees only A, and for a closed school returns `not_found`. Verifies **AC-14**.

## Build plan

Tracer Bullet: the first three tasks are the thin thread (one school table, real roles, one real leak test on a Neon branch, in CI). The rest thicken it.

1. Create the `packages/core` workspace (`@gront-lys/core`, pure TS, no I/O) with `src/tenancy/`: the role, member status and school status `as const` arrays plus Zod schemas, `schoolAccess`, `landingTarget`, `memberTransition`, `canHaveTeacherProfile`, `isValidSlug`, `isValidOrgNumber`, and a shared `Result` type. Unit tests in `packages/core/tests/tenancy/`. Satisfies **AC-5**, **AC-7**, **AC-8**, **AC-12**.
2. Thin thread schema and migration: the context functions, `app_touch_row()`, `is_valid_org_number()`, the `user`, `school` and `member` tables with their named checks and indexes (including `lower(email)`), `gront_lys_app` created idempotently (`NOLOGIN`), explicit grants including column grants, forced RLS and the app policies. Generate the tables with `pnpm db:generate`, then put role creation, `FORCE`, grants and trigger attachment in a second migration made with `drizzle-kit generate --custom`. Satisfies **AC-2**, **AC-3**, **AC-4**, **AC-6**, **AC-7**, **AC-11**, **AC-12**.
3. Test branch and first leak test: create the Neon `test` branch as schema only, write `docs/runbooks/database-roles.md` (set passwords on production and `test`, update Coolify and GitHub secrets), add `TEST_DATABASE_URL*`, a Vitest `integration` project (`*.int.test.ts`; skipped with a visible warning locally when env is absent, failing when `CI` is set), and a `check.yml` step that migrates the test branch before `pnpm test`. First test: two schools, app role, the AC-2 leak scenario. Confirm the SQL created role connects through Neon's pooled endpoint. Satisfies **AC-2**, **AC-9**.
4. Extract the `schoolTable()` helper in `packages/db/src/schema/tenant.ts` (id, `school_id`, standard columns, `(school_id, id)` key, app policy) and refactor `member` onto it. Satisfies **AC-10**, **AC-11**.
5. `mapConstraintError` in `packages/db/src/errors.ts` with unit tests, then the tenancy helpers in `packages/db/src/tenancy.ts`: `withAccount`, `withSchool`, `withSchoolJob`, `listMySchools`, `rememberLastSchool`, all using one `set_config` statement. Integration tests for AC-1, AC-3, AC-5, AC-14. Satisfies **AC-1**, **AC-3**, **AC-5**, **AC-6**, **AC-8**, **AC-14**.
6. Platform role and global tables: `gront_lys_platform` with its grants and policies, the `platform_member` view and its Drizzle `pgView`, `system_admin`, `licence_class` with the 19 row seed. `createPlatformDb` and `listSchoolIds` in `packages/db/src/platform.ts`. `DATABASE_URL_PLATFORM` in the env schema, the web boot plugin and the worker. Satisfies **AC-9**, **AC-13**.
7. Boot guard: `assertRlsBound` in `packages/db/src/client.ts`, called for the app and platform pools in `apps/web/src/nitro/startup.ts` and `apps/worker/src/index.ts`. Unit test with a fake pool plus an integration test with the owner URL. Satisfies **AC-9**.
8. Catalog guard and remaining integration tests: the `pg_catalog` test (RLS enabled and forced, app policy, `(school_id, id)` key, touch trigger, app SELECT grant on every table with `school_id`), the faglig leder concurrency and handover test, member constraints, the fixed slug, grants on the platform and app roles, and reference data. Satisfies **AC-4**, **AC-6**, **AC-7**, **AC-9**, **AC-10**, **AC-12**, **AC-13**.
9. Seed script `pnpm db:seed` (owner connection, refuses `APP_ENV=production`): two active schools and one suspended, one account `teacher` in A and `faglig_leder` in B, a `no_login` member, and a deactivated member. Satisfies **AC-1**, **AC-5**, **AC-7**.

## Consequences

**Positive**:
- A forgotten filter returns nothing instead of another school's data, in the web, the worker and later report code alike.
- One login across schools works without sharing any school's facts, which keeps each school a clean GDPR controller.
- Later slices get tenancy by declaring a table with `schoolTable`, and CI refuses one that skips it.
- The system admin limit is enforced by grants, not by discipline.
- Every table gets optimistic concurrency (`version`) for #4's "someone changed this" check.

**Negative / tradeoffs**:
- Every school query runs inside a transaction with one extra `set_config` round trip, plus the slug lookup per request (a few milliseconds on Neon).
- Three database roles and three connection strings. Passwords live outside migrations, so each Neon project needs a runbook step, and a missed step stops boot (loudly, by design).
- Composite foreign keys make every reference two columns wide, and the schema is wordier.
- RLS makes "why are there no rows" harder to debug. Owner tools show everything, the app shows only the current school.
- Names are stored per school, so a person who teaches at two schools is typed twice, and a spelling fix in one school does not reach the other.
- The app role can read every account's email in `user`, because Better Auth needs it. Only Better Auth code may touch those tables.
- Drizzle policy declarations plus hand written SQL in migrations (roles, `FORCE`, grants, triggers) are a new pattern to learn and review.

**Neutral**:
- `packages/core` is created by this feature. It is the first home for pure business rules.
- This is the first database integration test setup (Neon `test` branch, `TEST_DATABASE_URL*`, `*.int.test.ts`).
- Better Auth (#7) must use this `user` table as is, including `last_school_id`, rather than generating its own.
- The worker reaches all schools only by listing ids on the platform role and queueing one job per school.

## Follow-up

- [ ] #7 (sign in): point Better Auth at the existing `user` table, set `advanced.database.generateId` so ids fit the `uuid` column, add `last_school_id` as an extra field, and build the `/s/$schoolSlug` layout route, landing redirect, not found, paused and no school pages on `withSchool`, `landingTarget` and `rememberLastSchool`. Add `schoolId` to the request logger and the Sentry tag there. Grant `session`, `account` and `verification` to `gront_lys_app` (SELECT, INSERT, UPDATE, DELETE, no RLS) and add them to the catalog test's list of tables allowed to skip RLS.
- [ ] #8 (core loop): grant `gront_lys_app` what Graphile Worker's `add_job` needs so jobs queue in the same transaction as the change, and run every school task through `withSchoolJob`.
- [ ] #10 (provisioning): a CLI to grant and revoke `system_admin`, school creation and the first faglig leder invite on the platform role, and the `no_login` → `invited` → `active` flow.
- [ ] #13 (audit log): create `audit_event` (school table) and `account_event` (account scoped), plus the "opened the school" event.
- [ ] #15, #16, #17: migrate `class_offered`, `teacher_profile`, `teacher_health` and `deputy_area_assignment` exactly as designed here, using `schoolTable`.
- [ ] #44: anonymisation and "delete the login when no member that is not anonymised remains".
- [ ] Purge job for closed schools once #13 and #33 set retention periods. It first sets `user.last_school_id` to null where it points at the school, then deletes the school tables in dependency order, then the school row.
- [ ] `/sync`: replace the "Tenancy enforcement is decided in spec #3" gotcha in `packages/db/AGENTS.md` with the rules here (helpers only, `schoolTable`, composite keys, never a session `SET`), and add a `packages/core` context file to root `AGENTS.md`.
- [x] Check the paragraph references in rationale.md's *Legal basis* (trafikkopplæringsforskriften § 6-6 and its parts, the faglig medansvarlig rule, førerkortforskriften's class list) against the current text on Lovdata before `/document`. Done 2026-09-29: "one faglig leder" moved to § 5-3, "keep records" to § 6-6 second paragraph, § 5-5 and § 5-6, and the class list now names the codes.
- [ ] #17: the faglig medansvarlig rule (§ 6-6, fifth paragraph) is per class and needs at least 3 years of teaching practice in that class. Decide whether `deputy_area` grouping (one deputy for A1, A2 and A) stays, and check the 3 years when assigning.
- [ ] Confirm with Statens vegvesen what the system holding the approved class offer is called. Lovdata names the TSK register for approvals; "TEA" comes from the domain research.
- [ ] Verify on Neon while building task 3: an SQL created role authenticates through the pooled endpoint, and the `test` branch keeps the role passwords. If pooled auth fails, stop and come back to `/architect`. Roles created in the Neon console get `BYPASSRLS` (checked: `gront_lys_owner` has it), so they are not a drop in fallback.
