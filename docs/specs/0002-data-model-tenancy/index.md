# 0002. Data model and tenancy: shared tables, Postgres RLS, one login across schools

**Date**: 2026-09-25
**Amended**: 2026-09-29, from the [legal review](../../reviews/2026-09-29-feat-data-model-tenancy-faglig-leder.md) (build tasks 10 to 13, AC-15 to AC-18); 2026-09-29 again, from the PR #2 review (build tasks 14 to 17, AC-19 to AC-22, AC-10 and AC-17 widened)
**Status**: In Progress

## Summary

Every school's data lives in the same tables, marked with a `school_id`, and the database itself hides other schools' rows (row level security, RLS: Postgres filters rows by a rule per table). The app connects as a role that cannot switch that filter off, and every request runs inside a transaction that first names the current school. A person has one login, but each school keeps its own record of them (a `member` row with name, role and status), so a teacher at two schools is two independent records tied to one account. This feature builds that spine (school, member, account, roles, policies, helpers and the tests that prove no query crosses schools); teacher profile, health and class offered are designed here and migrated by #15 and #16.

The 2026-09-29 amendment closes the gaps the legal review found. The operator (the platform role) can read account emails but no names, and can only create or withdraw a first faglig leder invite, never make anyone active. A school cannot lose its last faglig leder by accident, and a successor can be invited before the handover. A person's names are kept until 31 December five years after they leave, then may be removed. A closed school stays readable, read only, for its last faglig leder, and is never purged before the same five years have passed.

The second amendment closes four leader gaps the PR #2 review found. A waiting faglig leder invite can now always be accepted or withdrawn: a handover to someone else withdraws it, the operator can withdraw it once its leader has left, and a former leader cannot be brought back while it waits. A closed school is now read only in the database itself (a rule on every school table), not only inside `withSchool`, and that rule also stops the operator inviting anyone into a closed school.

## Requirements

**User stories**:
- As a teacher who works at two driving schools, I want one login that opens either school, so that I never juggle two accounts.
- As a faglig leder, I want to be certain that no other school can see or change my school's people and cases, so that I can meet my duties as data controller under GDPR.
- As the system admin, I want to create schools and invite their first faglig leder without seeing their teachers, cases or health data, so that the product stays defensible as a data processor.
- As the builder of later slices, I want a school table recipe that brings tenancy, keys, policies and concurrency columns for free, so that cases, plans and reports fit without a breaking migration.
- As a faglig leder, I want the app to stop me from leaving the school without a faglig leder, and to let me invite my successor before I step down, so that the school always has the leader trafikkopplæringsforskriften § 5-3 (1) requires.
- As a faglig leder, I want a former teacher's name kept as long as the records they signed must be kept, so that I can show an inspector who did what.
- As the faglig leder of a school that closes, I want to read its records for five years, so that I can answer Statens vegvesen as § 5-3 (4) and § 5-11 (5) require, for the register and training cards that § 5-5 (4) and § 5-6 (4) keep for five years.
- As a faglig leder, I want a waiting successor invite never to get stuck, so that my school can always name its next leader without asking support to fix the database.

**Acceptance criteria**:
- **AC-1**: One account can hold active members in two schools with different roles (for example `teacher` in school A and `faglig_leder` in school B). Resolving each school's slug for that account returns that school's member id and role.
- **AC-2**: On the app role inside school A's context, a query on any school table with no `WHERE` clause returns only school A's rows. An `UPDATE` or `DELETE` aimed at a school B row affects zero rows, and an `INSERT` with school B's `school_id` is rejected.
- **AC-3**: On the app role with no school context set, every school table returns zero rows (fails closed). With only an account context set, the only visible rows are the account's own `member` rows and the schools where it is `active`.
- **AC-4**: A row can never reference a member of another school. The database rejects it through the composite foreign key, even when the member id is correct and known.
- **AC-5**: Resolving a school returns the same `not_found` result for: an unknown slug, a school where the account has no member, a member that is `no_login`, `invited`, `deactivated` or anonymised, and a `closed` school for everyone except its `active` `faglig_leder` (who gets read only access, AC-18). An `active` member of a `suspended` school gets `paused`.
- **AC-6**: A school has at most one member with role `faglig_leder` and status `active`, and at most one with role `faglig_leder` and status `invited` (the successor). A second of either is rejected by the database. `handover` turns the active leader into a `teacher` and the successor into the active `faglig_leder` inside one transaction. Accepting a `faglig_leder` invite while another leader is active returns `handover_required` only when that active leader made the invite (`invited_by_member_id`), and the accept then runs as that handover; any other such invite (one the platform made, or one from an earlier leader) returns `invalid_transition`. Reactivating a `faglig_leder` while another is active returns `faglig_leder_taken` (and while an invite waits, `faglig_leder_invite_pending`, AC-21).
- **AC-7**: A member can exist with no login. `user_id` is set for `invited` and `active`, empty for `no_login` and for anonymised members, and may be empty for a `deactivated` member who never had a login. `deactivated_at` is set exactly when the status is `deactivated`. One account has at most one member per school.
- **AC-8**: The landing target after sign in is: the last school used if the account is still `active` there and the school is `active`, else the only such school, else the school picker when there are two or more. With no `active` school, the same order runs over the schools the account can still open (suspended, which shows the paused notice, or closed with read only access): the last school used if it is one of them, else the only one, else the picker when there are two or more, else "no active school".
- **AC-9**: The web and the worker refuse to boot if the app or platform connection can bypass RLS or owns the tables. The platform role can reach only `school`, `member` (read through `platform_member`), `user` (read through `platform_user`), `system_admin` (read) and `licence_class` (read). It can read account emails and which school and role each account holds, but never a member's names, an account's `name` or `image`, or any other school table. It writes names only when inviting (inserts return only the id).
- **AC-10**: CI fails when any table with a `school_id` column lacks: RLS enabled and forced, a permissive policy for the app role, the three restrictive open school policies for the app role (INSERT, UPDATE, DELETE, AC-22), a unique `(school_id, id)` key, the touch trigger, or a `SELECT` grant for the app role. CI also fails when `school` lacks `school_app_open_update` or `school_platform_open_update`, and when any `SECURITY DEFINER` function in schema `public` is owned by a role with neither `rolbypassrls` nor `rolsuper` (it would see no rows through forced RLS and fail open), has no pinned `search_path`, or is executable by PUBLIC.
- **AC-11**: Every update to a school table raises `version` by one and sets `updated_at`, even when the code does not set them.
- **AC-12**: A school's slug cannot be changed by the app or platform role. Slugs and organisation numbers are validated (slug format; 9 digits with the mod 11 check digit) before they are written.
- **AC-13**: `licence_class` holds the 19 teaching units after migration: the classes of førerkortforskriften § 3-1 except B1, with AM split into AM146 and AM147, plus B with code 78 and B with code 96 (licence codes, not classes). The app and platform roles can read it but not change it.
- **AC-14**: A worker job run with a `school_id` sees only that school's rows, and a job for a closed or missing school gets `not_found` instead of running.
- **AC-15**: Deactivating the only `active` `faglig_leder` of a school is refused with `last_faglig_leder`, unless the action states that there is no successor yet (`noSuccessor: true`). A handover never trips it.
- **AC-16**: Anonymise is refused with `invalid_transition` for a member that is not `deactivated`, and with `retention_not_reached` while today's date in Europe/Oslo is on or before 31 December of the fifth year after `deactivated_at` (deactivated in 2026, kept until 31.12.2031). After that it clears the names and `user_id` and sets `anonymised_at`.
- **AC-17**: On the platform role, the database rejects: selecting `name` or `image` from `user`; any update of `user`; inserting a member that is not a `faglig_leder` in status `no_login` or `invited`, or one with `invited_by_member_id` set; inserting or updating any member of a school that has an `active` faglig leder or is `closed`; setting `invited_by_member_id` to anything but null; and moving any member to `active` or `deactivated`.
- **AC-18**: The `active` `faglig_leder` of a `closed` school opens it through `withSchool` with `scope.access = 'read_only'`, and any write inside `fn` fails in the database (read only transaction, code `25006`). `retainedUntil(closed_at)` gives the date the purge job must wait past. Changing a `closed` school's status is rejected by the database.
- **AC-19**: `handover` to an `active` `teacher` or `deputy_lead` while a `faglig_leder` invite waits also returns a change that revokes that invite (status `no_login`, `user_id` and `invited_by_member_id` cleared), written in the same transaction. Afterwards the new leader can invite their own successor. A handover to the invited successor itself revokes nothing.
- **AC-20**: In a school that has no `active` `faglig_leder` and is not `closed`, the platform role can revoke or relink any waiting `faglig_leder` invite, including one made by a leader who has since left. Until then that successor can still accept it on the app role and become the active leader.
- **AC-21**: Reactivating a `faglig_leder` while a `faglig_leder` invite waits returns `faglig_leder_invite_pending` (`faglig_leder_taken` still wins while a leader is active). The active leader may always withdraw any waiting leader invite, and with no active leader the platform may (AC-20). With AC-6 and AC-19, no transition in core leaves a waiting leader invite in an open school that can neither be accepted nor withdrawn. (An invite waiting when its school closes stays as it is; closing is final.) The error carries only the invite's id, never a name or email.
- **AC-22**: On the app role, with the context set to a `closed` school by any path (not only `withSchool`), an insert into any school table is rejected (`42501`), and an update or delete changes zero rows, the `school` row itself included. On the platform role, inserting or updating a member of a `closed` school is rejected, and an update of a `closed` `school` row changes zero rows. The owner is not bound, so the purge (its own Follow-up item names its connection) is not blocked by these rules.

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
| | `name` | text | no | the account's own name (Better Auth requires it); schools never read it for their records, and the platform role can write it but never read it |
| | `email` | text | no | stored lowercased; unique index `user_email_lower_unique` on `lower(email)`; readable by the platform role |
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

Seed: AM146, AM147, A1, A2, A, B, B78 (code 78, automatic), B96, BE, C1, C1E, C, CE, D1, D1E, D, DE, S, T. These are 19 teaching units, not 19 classes: the classes of førerkortforskriften § 3-1 (without B1), with AM split by code 146 and 147 (§ 3-16), plus B with code 96 (§ 3-5 (1) no. 4) and B limited to automatic transmission (§ 4-3 (4)) as separate units, since schools teach and offer them apart. Codes 78 and 96 are licence codes, not classes. The comment in the applied migration 0003 still says "førerkortforskriften's classes"; applied migrations are not edited, so this paragraph is the correct statement.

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
| `invited_by_member_id` | uuid | yes | the member who made the current invite; null when the platform made it or the row was never invited. Composite FK `(school_id, invited_by_member_id) → member(school_id, id)`. Set by `invite`, cleared by `accept` and `revoke`. Added by the amendment |
| `deactivated_at` | timestamptz | yes | when the person left the school; set exactly when status is `deactivated`; starts the retention clock (AC-16). Added by the amendment |
| `anonymised_at` | timestamptz | yes | |

Keys and indexes on `member`:
- `unique (school_id, id)` (the target of every reference to a member)
- `member_one_per_account`: `unique (school_id, user_id) where user_id is not null` (one member per account per school)
- `member_one_faglig_leder`: `unique (school_id) where role = 'faglig_leder' and status = 'active'` (one faglig leder). Amended: it used to count `invited` too
- `member_one_faglig_leder_invite`: `unique (school_id) where role = 'faglig_leder' and status = 'invited'` (at most one successor waiting). Added by the amendment
- `index (user_id)` (the switcher and landing lookups)
- `member_login_matches_status` (amended): `CHECK ((status in ('invited', 'active') and user_id is not null) or (status = 'no_login' and user_id is null) or (status = 'deactivated' and (anonymised_at is null or user_id is null)))`. A deactivated member without a login is allowed, so a leaver who never signed in (and the #34 import of past teachers) is `deactivated`, not `no_login`
- `member_deactivated_at_matches_status` (new): `CHECK ((status = 'deactivated') = (deactivated_at is not null))`
- `member_named_unless_anonymised`: `CHECK ((anonymised_at is null and given_name is not null and family_name is not null) or (anonymised_at is not null and given_name is null and family_name is null))`
- `member_anonymised_is_deactivated`: `CHECK (anonymised_at is null or status = 'deactivated')`

"Anonymised" in this model means pseudonymised (GDPR article 4 (5)): the names and the login link are removed, but the row, its id, role and dates stay, and the school's records still point at that id. In a small school that can still single a person out, so the row remains personal data (recital 26), and articles 15 to 17 still apply to it. The code keeps the word `anonymise`; the spec, the UI and any sales text never promise "anonymous". The UI shows "Navn fjernet", not "Slettet bruker".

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
| `gront_lys_app` | this migration, by SQL, `NOLOGIN`; the password is set by the runbook | no | web and worker, all school work (`DATABASE_URL`, pooled) | `school`: SELECT, and UPDATE only on `display_name`, `legal_name`, `org_number`, `approval_reference`, `visit_street`, `visit_postcode`, `visit_city`, `postal_street`, `postal_postcode`, `postal_city`, `contact_name`, `contact_phone`, `contact_email` (never `id`, `slug`, `status`, `closed_at`; `updated_at` and `version` are set by the trigger). `member`: SELECT, INSERT, UPDATE (no DELETE). `user`: SELECT, INSERT, UPDATE, DELETE (Better Auth). `licence_class`: SELECT. EXECUTE on `app_school_is_closed()` (second amendment). Nothing on `system_admin` |
| `gront_lys_platform` | this migration, by SQL, `NOLOGIN`; the password is set by the runbook | no | admin area, worker school lists (`DATABASE_URL_PLATFORM`, pooled) | `school`: SELECT, INSERT, UPDATE (`display_name`, `status`, `closed_at`). `member`: SELECT only on `id`, `school_id`, `user_id`, `role`, `status`, `anonymised_at`, `created_at` (what `RETURNING id` and `UPDATE ... WHERE` need); code reads through the view `platform_member` (the same columns, no names). INSERT on every column (the first faglig leder's name is written, never read back; inserts return only `id`). UPDATE (`status`, `user_id`, `invited_by_member_id`; the last only ever to null, since invite and revoke write it, added by `0007`). What it may insert or update is narrowed by the policies below. `user`: SELECT only on `id` (what `RETURNING id` needs); every other read goes through the view `platform_user`, so narrowing the view narrows access. INSERT on `name`, `email` (`id`, `email_verified`, `created_at`, `updated_at` take their database defaults); no UPDATE, no DELETE. `system_admin`, `licence_class`: SELECT. EXECUTE on `school_has_active_faglig_leder(uuid)` |

Grants are explicit in each migration (no default privileges), so a forgotten grant fails the catalog test instead of silently widening access.

**Context functions and policies** (SQL, created by the migration)

- `app_user_id()` returns `nullif(current_setting('app.user_id', true), '')::uuid`, and `app_school_id()` does the same for `app.school_id`. Both are `STABLE`. The `nullif` matters because a pooled connection that ran an earlier transaction reports `''` rather than null.
- The context is set once per transaction with `select set_config('app.user_id', $1, true), set_config('app.school_id', $2, true)`. The `true` makes it transaction local, which is required on Neon's PgBouncer in transaction mode. Never use a plain session `SET`.
- `app_touch_row()` is a `BEFORE UPDATE` trigger function: `new.updated_at = now(); new.version = old.version + 1`.
- `school_closed_is_final()` (amendment) is a `BEFORE UPDATE` trigger on `school` that raises `check_violation` (`23514`, message naming `school_closed_is_final`) when `old.status = 'closed'` and `new.status` or `new.closed_at` differ. It binds every role, the owner included; the purge deletes rather than updates.
- `is_valid_org_number(text)` is an `IMMUTABLE` SQL function (9 digits, mod 11 check digit), the database backstop for `isValidOrgNumber` in core.
- `platform_member` is a plain view over `member` without the name columns, owned by the owner, granted SELECT to `gront_lys_platform` only. It has its own Drizzle object (`pgView`), so a default `select()` on the platform side can never ask for names.
- `platform_user` (amendment) is the same kind of view over `user` with `id`, `email`, `email_verified`, `created_at` only (no `name`, `image`, `last_school_id`, `updated_at`). #10 finds an existing account by email through it. The table grants on `user` are replaced by the column grants in the table above.
- `school_has_active_faglig_leder(school_id uuid) returns boolean` (amendment) is a `STABLE SECURITY DEFINER` SQL function owned by the owner, with `set search_path = public, pg_temp` and the table written as `public.member`. The migration runs `REVOKE ALL ON FUNCTION ... FROM PUBLIC` (Postgres grants EXECUTE to everyone by default, which would let the app role probe any school id) and then grants EXECUTE to `gront_lys_platform` only. It answers one yes or no across RLS, so the platform policies below never need to read other members' rows themselves.
- `app_school_is_closed() returns boolean` (second amendment) is built the same way (`STABLE SECURITY DEFINER`, owned by the owner, `set search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC`), with EXECUTE granted to `gront_lys_app` only. Body: `select exists (select 1 from public.school where id = public.app_school_id() and status = 'closed')`. It takes no argument, so the app role can only ask about the school its own context names. It is a function, not a subquery in the policy, because a `member` policy that reads `school` would expand `school`'s own policy, which reads `member` again, and Postgres stops that with "infinite recursion detected in policy".
- Every constraint and unique index is named explicitly (for example `member_one_faglig_leder`, `member_one_per_account`, `member_school_fk`), because error mapping (below) keys on the name.
- Policies for `gront_lys_app`:
  - `school` SELECT: `id = app_school_id() or (app_school_id() is null and exists (select 1 from member m where m.school_id = school.id and m.user_id = app_user_id() and m.status = 'active'))`. UPDATE: `id = app_school_id()`.
  - `member` SELECT: `school_id = app_school_id() or (app_school_id() is null and user_id = app_user_id())`. INSERT and UPDATE: `school_id = app_school_id()` (USING and WITH CHECK).
  - The account read path applies only while no school is set, so inside school A your own member rows in school B stay hidden (AC-2).
  - Every other school table, for all commands: `school_id = app_school_id()` (USING and WITH CHECK).
  - Open school rule (second amendment), `AS RESTRICTIVE`, so it narrows every permissive policy above instead of adding to them. On every school table, three policies for `gront_lys_app`: `<table>_app_open_insert` (`with check (not app_school_is_closed())`), `<table>_app_open_update` (`using` and `with check` the same) and `<table>_app_open_delete` (`using` the same). On `school` itself, one: `school_app_open_update`, `using (status <> 'closed')`. The platform gets the same restrictive `school_platform_open_update` (`using (status <> 'closed')`), since it has UPDATE on `display_name` and `school_closed_is_final` guards only `status` and `closed_at`. `schoolTable` adds the three to every table it builds, also when `appPolicies` replaces the default, and the catalog guard checks them (AC-10). `SET TRANSACTION READ ONLY` in `withSchool` stays: it is the loud first line (`25006` on every write), and this rule is the backstop for any other path.
- Policies for `gront_lys_platform`: `school` for all commands, `using (true) with check (true)`. On `member` (amended twice; the old `member_platform_all` is dropped). Here `open` stands for `not exists (select 1 from school s where s.id = member.school_id and s.status = 'closed')`, a plain subquery, which is safe on this role because its `school` policy is `true` and reads nothing:
  - `member_platform_select`: `using (true)`.
  - `member_platform_insert`: `with check (role = 'faglig_leder' and status in ('no_login', 'invited') and invited_by_member_id is null and not school_has_active_faglig_leder(school_id) and open)`.
  - `member_platform_update`: `using (role = 'faglig_leder' and status in ('no_login', 'invited') and not school_has_active_faglig_leder(school_id) and open)`, and `with check` the same plus `invited_by_member_id is null`. So the platform can only move a faglig leder invite between `no_login` and `invited` (revoke, resend, fix the linked account), never to `active` or `deactivated`, and never in a school that has an active leader or is closed. `using` does not require `invited_by_member_id is null`, so once a leader has left, the platform can withdraw or relink the invite that leader made (AC-20); `with check` makes any row it writes a platform invite. Withdraw and relink are the same UPDATE, on `status`, `user_id` and `invited_by_member_id` (always null) only, the columns 0007 grants; a relink's `user_id` is an id found through `platform_user`. A person becomes `active` only by accepting with their own login, on the app role.
  - Grants keep it away from names and every other table; these policies keep it from making itself a member. What remains possible is the job itself: create a login and invite it as leader of an open school with no leader. #13 logs every platform write so that is visible.
- Every school table gets `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. `FORCE` changes nothing today, because the app and platform roles never own tables and the owner has `BYPASSRLS`. It is defence in depth, in case ownership or the owner's attributes ever change.
- The `school` visibility rule for accounts (only where the member is `active`) must stay in step with `schoolAccess`: every member state that hides the school row is one that resolves to `not_found` anyway. A test pins this (AC-5).

### State transitions

`member.status` (rules in `packages/core/src/tenancy/member.ts`). The signature is amended to `memberTransition(member, action, ctx)`, where `member` carries `id`, `role`, `status`, `userId`, `invitedByMemberId`, `deactivatedAt` and `anonymisedAt`, and `ctx = { now, activeFagligLeders, activeLeaderId, pendingLeaderInviteId }` (each id undefined when there is none; `pendingLeaderInviteId` is the id of the school's `invited` `faglig_leder`, added by the second amendment) is passed in from the edge. The `invite` action carries `userId` and `invitedByMemberId` (the inviting member's id from `scope.memberId`, or undefined on the platform). Errors: `invalid_transition`, `handover_required`, `faglig_leder_taken`, `faglig_leder_invite_pending`, `last_faglig_leder`, `retention_not_reached`. The edge maps `faglig_leder_taken` the same way as the unique index conflict.
- `no_login` → `invited`: an invite links an account (created if the email is new). Designed by #10 and #11.
- `invited` → `active`: the invite is accepted. For a `faglig_leder` invite while `activeFagligLeders` is 1, it returns `handover_required` when `invitedByMemberId` equals `ctx.activeLeaderId`, and the edge runs `handover` (below); any other `faglig_leder` invite in that case returns `invalid_transition` (a stale invite never displaces a leader). Accept clears `invited_by_member_id`.
- `invited` → `no_login`: the invite is revoked, the login unlinked and `invited_by_member_id` cleared. On the platform this is allowed for any `faglig_leder` invite while the school has no active leader and is open, whoever made it (AC-20).
- `active` or `no_login` → `deactivated`, setting `deactivated_at = now`: deactivate, or the teacher profile is set to `left` (same transaction). A `no_login` member keeps `user_id` null. For the school's only active `faglig_leder` (`role = 'faglig_leder'`, `status = 'active'`, `activeFagligLeders` is 1) it returns `last_faglig_leder`, unless the action is `{ kind: 'deactivate', noSuccessor: true }`: the leader is simply gone and nobody is named yet. That choice is the loud path: readiness (#18) shows "no active faglig leder" in red, and #38 starts the change notice to Statens vegvesen (§ 5-3 (6), "straks").
- `deactivated` → `active`: reactivate, clearing `deactivated_at`. It needs a linked account, and it does not undo `left`. For a `faglig_leder` while `activeFagligLeders` is 1 it returns `faglig_leder_taken` (the edge may change the role first, which is #5's call). For a `faglig_leder` while no leader is active but `pendingLeaderInviteId` is set, it returns `faglig_leder_invite_pending`: somebody chose that invitee on purpose, so the caller revokes the invite first (AC-21). The edge may run withdraw then reactivate in one transaction once the person has confirmed both. Who inside a school may do either while no leader is active is #5's call. Reactivating any other role ignores the invite. Deactivating again later sets a new `deactivated_at`, so the retention clock restarts.
- `deactivated` → `deactivated` with `anonymised_at` set, names cleared and `user_id` null: anonymise (#44). Only from `deactivated`; any other status gives `invalid_transition`. Refused with `retention_not_reached` until `isPastRetention(deactivatedAt, now)` is true. Terminal. After it, the account is deleted if it has no remaining member that is not anonymised. Until #44 builds the gated button (which shows "kept until" with the `retainedUntil` date), no UI calls this action.
- Handing over the faglig leder role: `handover(outgoing, incoming, pendingLeaderInviteId)` (pure, in `member.ts`) reads `{ id, role, status, invitedByMemberId }` of each and returns two changes, plus a third, `revoke`, when `pendingLeaderInviteId` is set and is not `incoming.id` (AC-19): `{ id: pendingLeaderInviteId, change: { status: 'no_login', userId: undefined, invitedByMemberId: undefined } }`. The leader who hands over made that invite (or, from data older than this amendment, nobody can accept it anyway), and it would block the new leader's own successor invite. An `invited` `incoming` whose id is not `pendingLeaderInviteId` gives `invalid_transition`, so the two inputs can never disagree. An `invited` incoming must have `invitedByMemberId` equal to `outgoing.id`. `outgoing` must be the `active` `faglig_leder`; it becomes role `teacher`, still `active`, so the old leader keeps access to the handover notes and can be deactivated later as an ordinary teacher. `incoming` is either the `invited` `faglig_leder` successor (becomes `active`) or an `active` `teacher` or `deputy_lead` (becomes role `faglig_leder`); an `office` member or anything else gives `invalid_transition`, since a faglig leder must be an approved teacher. The edge writes `revoke` (when present) first, then `outgoing`, then `incoming`, in one transaction; the partial unique index on the active leader rejects `incoming` before `outgoing`. The change date for the notice to Statens vegvesen (#38) is the transaction's `now`. The handover flow warns (never blocks) that the successor must be approved as faglig leder by Statens vegvesen (trafikklærerforskriften § 5); once #40 records approvals, the warning reads that record.
- Before any change that involves a `faglig_leder` (invite, accept, deactivate, reactivate, handover), the edge locks the school row (`select id from school where id = $1 for no key update`) and then reads `activeFagligLeders`, `activeLeaderId` and `pendingLeaderInviteId` in the same transaction. One helper does both, `lockLeaderContext(tx, { schoolId, now })` in `packages/db/src/member.ts` (second amendment), so no caller can forget the lock or a field. It runs inside a transaction whose context lets it see the school's members (inside `withSchool` on the app role, or on the platform connection), and returns `Result<LeaderContext, 'not_found'>`: `not_found` when the lock returns no row, which is what a closed school gives under the open school rule (`for no key update` needs the UPDATE policy), so an empty read never looks like "no leader, no invite". `now` is copied into the context. The platform takes the same lock before it invites, withdraws or relinks, so a platform invite cannot commit beside a reactivation or handover running at the same moment; if one ever does, the active leader withdraws it (AC-21). The integration tests that build leader changes by hand today switch to it. Locking the school, not the leader rows, also serialises the case where no leader exists yet. `for no key update` does not block ordinary inserts that only reference the school by foreign key.

`school.status`: `active` ↔ `suspended` (set in the admin area); `active` or `suspended` → `closed` (terminal, enforced by `school_closed_is_final`; #10's admin close sets `closed_at` from `now`; member statuses are left as they were). A closed school stays readable, read only, by the member who is its `active` `faglig_leder` (AC-18). The purge job deletes a closed school table by table, never before `isPastRetention(closed_at, now)` is true (trafikkopplæringsforskriften § 5-5 (4) and § 5-6 (4): kept five years "uavhengig av om trafikkskolen ... er avviklet"), and later still if #13 or #33 set a longer period.

Retention (new, `packages/core/src/tenancy/retention.ts`, pure):
- `retainedUntil(at: Date): string` returns the calendar date `YYYY-12-31` where `YYYY` is the Europe/Oslo year of `at` plus 5 (read with `Intl.DateTimeFormat` and `timeZone: 'Europe/Oslo'`). Deactivated or closed on 14.03.2026 gives `2031-12-31`.
- `isPastRetention(at: Date, now: Date): boolean` is true when the Europe/Oslo date of `now` is after `retainedUntil(at)`.
- One rule for both clocks. This is our choice, not a period the law sets: the teacher attests each lesson on the training cards (§ 5-6 (1)), which are kept five years (§ 5-6 (4), with no start date given), and the guidance documentation (§ 6-6 (2)) has no period at all, so it follows the same five years counted from leaving. Counting to year end keeps the rule easy to say to a faglig leder and gives one date per year for #33's clean up.

### API surface

Server side functions, not HTTP endpoints. The web routes that render the results (`/s/$schoolSlug` layout, landing redirect, not found, paused and no school pages) are built in #7 on top of these.

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `withAccount(db, { userId }, fn)` (`packages/db/src/tenancy.ts`) | transaction | `userId: uuid` (req), `fn(tx)` | `fn`'s result | signed in account | none (fails closed: sees only own members) |
| `withSchool(db, { userId, slug }, fn)` (`packages/db/src/tenancy.ts`) | transaction | `userId: uuid` (req), `slug: string` (req), `fn(tx, scope)` | `Result<T, 'not_found' \| 'paused'>`; `scope = { schoolId, memberId, role, access }`, `access` is `'full'` or `'read_only'` | active member of the school; for a closed school only its active faglig leder | `not_found` (AC-5), `paused` (suspended school) |
| `withSchoolJob(db, { schoolId }, fn)` (`packages/db/src/tenancy.ts`) | transaction | `schoolId: uuid` (req), `fn(tx)` | `Result<T, 'not_found'>` | worker only | `not_found` for a closed or missing school (AC-14) |
| `listMySchools(db, { userId })` (`packages/db/src/tenancy.ts`) | read | `userId` (req) | `{ schoolId, slug, displayName, role, schoolStatus, access }[]`, `access` is `'full'`, `'paused'` or `'read_only'`, for the schools `schoolAccess` lets the account open (a closed school only for its active faglig leder), ordered by display name | signed in account | none |
| `rememberLastSchool(db, { userId, schoolId })` (`packages/db/src/tenancy.ts`) | write | `userId`, `schoolId` (req) | void; writes only when the value differs | signed in account | none |
| `listSchoolIds(platformDb, { status })` (`packages/db/src/platform.ts`) | read | `status: 'active' \| 'suspended'` (req) | `uuid[]` | platform role | none |
| `mapConstraintError(error)` (`packages/db/src/errors.ts`) | pure mapper | an error thrown by `pg` | `{ kind: 'conflict' \| 'invalid_reference' \| 'check_failed', constraint }` for codes `23505`, `23503`, `23514`; anything else is thrown again | n/a | callers turn `constraint` into their typed error, for example `member_one_faglig_leder` → `faglig_leder_taken` |
| `assertRlsBound(pool, label)` (`packages/db/src/client.ts`) | boot check | `pg.Pool`, label | void | n/a | throws `EnvError` if `rolbypassrls`, `rolsuper`, or the role owns `school` (AC-9) |
| `schoolAccess(school, member)` (`packages/core/src/tenancy/access.ts`) | pure | school `{ status }`, member `{ role, status, anonymisedAt }` or undefined | `Result<{ access: 'full' \| 'read_only' }, 'not_found' \| 'paused'>`; a closed school gives `read_only` to an `active` `faglig_leder` and `not_found` to everyone else | n/a | n/a |
| `landingTarget({ lastSchoolId, schools })` (`packages/core/src/tenancy/landing.ts`) | pure | last school id or undefined, `listMySchools` output | `{ kind: 'school', slug } \| { kind: 'picker' } \| { kind: 'no_school' }`; see AC-8 for the fallback to a paused or read only school | n/a | n/a |
| `isValidSlug(s)`, `isValidOrgNumber(s)` (`packages/core/src/tenancy/validate.ts`) | pure | string | boolean | n/a | n/a |
| `memberTransition(member, action, ctx)` (`packages/core/src/tenancy/member.ts`) | pure | member `{ id, role, status, userId, invitedByMemberId, deactivatedAt, anonymisedAt }`, action, `ctx = { now, activeFagligLeders, activeLeaderId, pendingLeaderInviteId }` | `Result<MemberChange, 'invalid_transition' \| 'handover_required' \| 'faglig_leder_taken' \| 'faglig_leder_invite_pending' \| 'last_faglig_leder' \| 'retention_not_reached'>` | n/a | see State transitions |
| `handover(outgoing, incoming, pendingLeaderInviteId)` (`packages/core/src/tenancy/member.ts`) | pure | two members `{ id, role, status, invitedByMemberId }`, the waiting leader invite's id or undefined | `Result<{ outgoing: MemberChange, incoming: MemberChange, revoke?: { id, change: MemberChange } }, 'invalid_transition'>` | n/a | `invalid_transition` |
| `lockLeaderContext(tx, { schoolId, now })` (`packages/db/src/member.ts`) | read, inside the caller's transaction | `tx`, `schoolId: uuid` (req), `now: Date` (req) | `Result<LeaderContext, 'not_found'>` (`{ now, activeFagligLeders, activeLeaderId, pendingLeaderInviteId }`) after `for no key update` on the school row | inside `withSchool` (app role) or on the platform connection | `not_found` when the lock returns no row (missing or closed school) |
| `retainedUntil(at)`, `isPastRetention(at, now)` (`packages/core/src/tenancy/retention.ts`) | pure | instants | `YYYY-12-31` date string; boolean | n/a | n/a |

`MemberChange` gains an optional `role` (for `handover`), `deactivatedAt` (set by deactivate, cleared by reactivate) and `invitedByMemberId` (set by invite, cleared by accept and revoke).

`withSchool` runs everything inside one `db.transaction()` on one connection (required with PgBouncer in transaction mode): set `app.user_id`, look up the school by slug and the caller's member (both visible through the account policies, since no school is set yet), run `schoolAccess`, set `app.school_id`, then run `fn`. That is three round trips before `fn`. When `schoolAccess` returns `read_only`, it runs `SET TRANSACTION READ ONLY` after setting the school and before `fn`. #13 adds its "opened the school" write inside `withSchool` itself, just before that switch, so no callback is needed now. Postgres allows switching a transaction to read only after queries have run, and from then on refuses every write with `25006`, so the rule holds in the database for every table, including ones added later.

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
| `landingTarget` | candidate schools | `listMySchools`: first the rows with `access = 'full'`; when there are none, the rows with `access` `paused` or `read_only`, in the same order (last school, only one, picker) |
| `rememberLastSchool` | new `last_school_id` | `scope.schoolId` from `withSchool`, called by #7's layout after a school opens |
| `listMySchools` | slug, display name, role | `school.slug`, `school.display_name`, `member.role` |
| `listMySchools`, `withSchool` | `access` | `schoolAccess(school, member)`: `paused` from its `paused` error, `full` or `read_only` from its result |
| member display name | "Given Family", or "Navn fjernet" | `member.given_name`, `member.family_name`; a Paraglide message (`member_names_removed`) when `anonymised_at` is set |
| every update | `version`, `updated_at` | `app_touch_row()` trigger |
| member transitions | `anonymised_at`, `deactivated_at` | `now` passed in from the edge |
| member transitions | `activeFagligLeders`, `activeLeaderId` | the school's `member` rows with role `faglig_leder` and status `active` (0 or 1, by the unique index), read by `lockLeaderContext` after locking the school row in the same transaction |
| member transitions, `handover` | `pendingLeaderInviteId` | the school's `member` row with role `faglig_leder` and status `invited` (0 or 1, by `member_one_faglig_leder_invite`), read by `lockLeaderContext` in the same locked read |
| open school rule | whether the current school is closed | `app_school_is_closed()` over `school.status` for `app_school_id()` (app role); a subquery on `school.status` (platform role) |
| invite | `invitedByMemberId` | `scope.memberId` of the member making the invite; undefined on the platform role |
| admin close (#10) | `closed_at` | `now` at the edge |
| deactivate | `noSuccessor` | an explicit choice by the person deactivating (a checkbox in #16's or #5's leave flow, off by default); never inferred |
| anonymise, purge | retention end | `retainedUntil(member.deactivated_at)` for a member, `retainedUntil(school.closed_at)` for the purge; compared with `now` by `isPastRetention` |
| `handover` | the new roles | fixed by the rule: outgoing becomes `teacher`, incoming becomes `faglig_leder` (and `active` if it was `invited`) |
| migration backfill | `deactivated_at` for rows already `deactivated` | `member.updated_at` of that row (the best date the row holds), written with the `member_touch` trigger disabled so `updated_at` and `version` stay as they were |
| provisioning (#10) | slug, org number validity | `isValidSlug`, `isValidOrgNumber` in core, then the admin form input |
| boot check | bypass flags, table owner | `pg_roles.rolbypassrls`, `pg_roles.rolsuper`, `pg_tables.tableowner` for `school` |

### Key invariants

- No query on the app role returns or changes a row whose `school_id` differs from `app_school_id()`. The only exception is when no school is set: then the account's own `member` rows and the schools where it is `active` are readable, read only.
- A school owned row references members and records of its own school only (composite foreign keys).
- At most one `faglig_leder` in status `active` per school (trafikkopplæringsforskriften § 5-3 (1)), and at most one waiting as `invited`.
- A school's only active faglig leder is never deactivated unless the caller said there is no successor (core, AC-15). The database still allows zero leaders, because a new school starts with none and a leader can leave without notice; readiness (#18) makes that state loud.
- At most one member per account per school. `user_id` is set for `invited` and `active`, null for `no_login` and anonymised.
- No member is anonymised before `retainedUntil(deactivated_at)` has passed, and no closed school is purged before `retainedUntil(closed_at)` has passed.
- A closed school is only ever opened in a read only transaction, and only by its active faglig leder. Whatever path sets the context, the app role cannot write a closed school's rows (restrictive open school policies); only the owner can, for the purge.
- The platform role never makes a member `active` or `deactivated`, and never writes a member of a school that has an active faglig leder or is closed.
- A waiting faglig leder invite can always be either accepted or withdrawn: a platform invite waits only while no leader is active, and a leader's invite only while that leader is still the active one or no leader is active. Core keeps it (`handover` revokes, reactivate refuses, accept never displaces a leader); no database trigger does. #5 closes the side door of a role or status changed straight on the row.
- `slug` never changes after insert (neither app nor platform has UPDATE on it).
- `version` and `updated_at` change on every update (trigger).
- Nothing school owned is deleted by the app role. Members are never hard deleted, because the school's written documentation of guidance and control names them (trafikkopplæringsforskriften § 6-6, second paragraph; GDPR article 17(3)(b)). Only the purge job (owner) removes a closed school's rows.
- The GUCs (`app.user_id`, `app.school_id`) are only ever set transaction local, and only by the tenancy helpers.
- Personal facts about a person (names, mobile, health, authorisations) exist only per school. The account holds only login data and `last_school_id`.
- An office member never gets a `teacher_profile`, enforced in core by `canHaveTeacherProfile(role)` (#16 builds the write path).
- Setting a teacher to `left` deactivates the member in the same transaction. This is enforced by one write function in core plus its test (#16), not by a database trigger, so the coupling stays visible in code.

### Security model

- **Legal scope**: trafikkopplæringsforskriften § 5-2 (the school's approval), § 5-3 (a faglig leder per school, change notices), § 5-5 and § 5-6 (records kept five years, also after the school closes) and § 6-6 (the faglig leder's duties, written documentation of guidance and control, the faglig medansvarlig), Statens vegvesen's approvals of the school and its teachers (TEA holds the approved class offer), and GDPR as Norwegian law through personopplysningsloven § 1. The mapping from each rule to a table or constraint is in [rationale.md](rationale.md#legal-basis).
- **Compliance scope: GDPR.** Grønt Lys has two roles. For member records and everything a school stores, each school is the data controller and Grønt Lys its processor (article 28), working only on the school's instructions. For accounts and sign in security (`user`, and from #7 `session`, `account`, `verification`, `account_event`), Grønt Lys decides purpose and means, so it is the controller (article 4 (7)). That needs its own privacy notice and a lawful basis for account data, and the data processing agreement (#35) must say which data falls under which role. Per school records mean no school's facts reach another. Health certificate dates live in `teacher_health` so #5 can hide them whole (office never) and #44 knows where health data sits.
- **Closed schools**: the school stays controller of its records after closing, and Grønt Lys keeps them as its processor until the purge (article 28 (3)(g): what happens to the data when the service ends). The data processing agreement (#35) says so, names the school's last active faglig leder as the person who can open them read only, and states the five year floor. If a school closes with no active faglig leder, nobody can open it in the app, and the platform cannot invite anyone into it (AC-17, AC-22); the records stay until the purge and are reached on request through the owner connection, logged by #13.
- **Tenancy boundary** is enforced by Postgres: forced RLS on every school table, roles without `BYPASSRLS`, and composite foreign keys (foreign key checks skip RLS, so the composite key is what stops a link across schools).
- **Roles inside a school** (faglig leder, deputy lead, teacher, office), deputy areas, case visibility and sensitive items are not enforced here. The permission model (#5) builds on `scope.role` and `scope.memberId`, and may add more policies.
- **System admin**: production sees school details, member counts, roles and statuses, and account emails (so it can see which email holds which role at which school), never names, images, cases or health (platform role grants, and the `platform_member` and `platform_user` views without names). It can create, withdraw and relink a faglig leder invite while the school has no active leader and is not closed (including one a leader made before leaving), and nothing else on members (policies above). Dev reads everything only through owner connection tools; no app code path reads across schools. The `system_admin` table is written by a CLI script (#10) on the owner connection. Sales and onboarding text says exactly this: "the operator sees your school's details and the email addresses of your users, never names or anything you record".
- **Better Auth tables** (`user`, and from #7 `session`, `account`, `verification`) are account scoped and not under RLS; only Better Auth code touches them on the app role. The catalog test keeps an explicit list of tables allowed to skip RLS: `user`, `system_admin`, `licence_class`, and #7's three tables.
- **Denials never leak existence**: every failed resolution is `not_found`, the same as an unknown slug.
- **Logging**: tenancy helpers expose `schoolId` and `memberId` so the edge can add them to the pino child logger and as a Sentry tag. Ids only, never names or emails.

### Configuration required

- `DATABASE_URL` (changed): the pooled connection string now uses the `gront_lys_app` role, not the owner.
- `DATABASE_URL_PLATFORM` (new, web and worker): the pooled connection string for `gront_lys_platform`. It must differ from the other two URLs (env schema check).
- `DATABASE_URL_UNPOOLED` (unchanged): the owner, direct.
- `TEST_DATABASE_URL`, `TEST_DATABASE_URL_PLATFORM`, `TEST_DATABASE_URL_UNPOOLED` (new, locally the `TEST_` keys in Bitwarden Secrets Manager through `.env.schema` (see spec 0001), and GitHub Actions secrets): the same three roles on the Neon `test` branch. Separate names so tests can never hit the dev or production branch by accident.
- Prerequisite: role passwords are set once per Neon project with `ALTER ROLE ... LOGIN PASSWORD` (runbook `docs/runbooks/database-roles.md`). Branches inherit them. Coolify env for web and worker and the GitHub `deploy` secrets are updated at the same time.

### Critical test scenarios

- Happy path: one account is `teacher` in school A and `faglig_leder` in school B. `withSchool` for each slug returns the right member and role, and `listMySchools` lists both. Verifies **AC-1**, **AC-8**.
- Leak: inside school A, `select * from member` returns only A's rows (not even the caller's own member row in B), an update on a B id changes zero rows, and an insert with B's `school_id` throws. With no context, every table returns nothing. Verifies **AC-2**, **AC-3**.
- Cross link: inserting a row in A that references a B member id fails on the composite foreign key. Verifies **AC-4**.
- Resolution: unknown slug, no member, `no_login`, `invited`, `deactivated`, anonymised, and a `closed` school for a teacher all return `not_found`, and a suspended school returns `paused`. Verifies **AC-5**.
- Concurrency: two transactions each promote a different member to faglig leder; exactly one commits and the other hits `member_one_faglig_leder`, which `mapConstraintError` maps to `conflict` and the caller to `faglig_leder_taken`. A demote then promote handover in one transaction commits. An `invited` faglig leder beside an `active` one is accepted; a second `invited` one hits `member_one_faglig_leder_invite`. Verifies **AC-6**.
- Handover: `handover` on an active leader and an invited successor returns `teacher` for the first and `active` for the second; with an `office` member as incoming it returns `invalid_transition`. `memberTransition` accept on a `faglig_leder` invite with `activeFagligLeders = 1` returns `handover_required` when the active leader made the invite, and `invalid_transition` when the platform or an earlier leader did. Reactivating a `faglig_leder` beside an active one returns `faglig_leder_taken`. Integration: the accept runs as a handover and both rows end as expected; the app role calling `school_has_active_faglig_leder` gets permission denied. Verifies **AC-6**.
- Constraints: a `no_login` member with a `user_id`, an `active` member without one, a `deactivated` member without `deactivated_at`, a second member for the same account in one school, and an anonymised member with a name are all rejected; a `deactivated` member with no `user_id` and no `anonymised_at` is accepted. Verifies **AC-7**.
- Boot: `assertRlsBound` throws for an owner URL and passes for the app and platform URLs. On the platform role, any select on `member` fails with permission denied while `platform_member` has no name columns; an insert with names and `.returning({ id })` succeeds, as does any select on a school table other than `school` and `member`. `select name from "user"` and `select image from "user"` fail with `42501`, and `platform_user` shows `email` but no `name`. The privilege map test on `user` for the platform role pins column SELECT and column INSERT, no UPDATE. Verifies **AC-9**.
- Landing fallback: an account whose only membership is in a suspended school lands on that school (which then shows `paused`); with two such schools it gets the picker. A former faglig leder whose only school is closed lands on it read only. Verifies **AC-8**.
- Last leader: deactivating the only active faglig leder returns `last_faglig_leder`; with `noSuccessor: true` it succeeds; deactivating a teacher is unaffected. Verifies **AC-15**.
- Retention: `retainedUntil` for 2026-03-14T10:00Z is `2031-12-31`, and for 2026-12-31T23:30Z (already 2027 in Oslo) is `2032-12-31`. Anonymise on an `active` member is `invalid_transition`; on a member deactivated 2026-03-14 it is `retention_not_reached` at 2031-12-31T22:59Z (still 31 December in Oslo) and allowed at 2031-12-31T23:00Z (1 January 2032 in Oslo). A summer instant (2026-07-01T22:30Z, already 2 July in Oslo) gives `2031-12-31` and uses the Oslo date, never the runtime's zone. Verifies **AC-16**.
- Platform limits: on the platform role, inserting a `teacher`, inserting an `active` faglig leder, inserting any member of a school with an active leader, inserting a member with `invited_by_member_id` set, updating an invited leader to `active` or `deactivated`, `select email from "user"` on the base table, and `update "user" set email = ...` are all rejected; inserting an `invited` faglig leder into a school with no leader, and moving it back to `no_login`, succeed. Verifies **AC-17**.
- Stale successor: the leader invites S, then hands over to active teacher T. `handover` returns a `revoke` for S; integration: S ends `no_login` with no `user_id` or `invited_by_member_id`, T is the active leader, and T can invite a new successor without hitting `member_one_faglig_leder_invite`. A handover to S itself returns no `revoke`, and a handover to an `invited` member whose id is not `pendingLeaderInviteId` gives `invalid_transition`. Verifies **AC-19**.
- Leader left: the leader invites S, then is deactivated with `noSuccessor`. On the platform role, moving S to `no_login` (clearing `user_id` and `invited_by_member_id`) succeeds, and so does relinking it to another account as a platform invite; setting `invited_by_member_id` to any id is rejected. In a second run, S accepts on the app role instead and becomes the active leader. Verifies **AC-20**.
- Reactivate beside an invite: no active leader, a platform invite waits; reactivating a deactivated `faglig_leder` returns `faglig_leder_invite_pending`, and after revoking the invite it succeeds. Reactivating a deactivated `teacher` beside the invite succeeds. With an active leader the error is still `faglig_leder_taken`, and the active leader can withdraw a platform invite left beside them. `lockLeaderContext` on a closed school returns `not_found`. Verifies **AC-21**.
- Closed school outside the helper: on the app role, set the context by hand (`set_config` with a closed school's id, no `withSchool`, no read only switch); an insert into `member` fails with `42501`, updates of `member` and of the `school` row change zero rows, and a select returns rows. On the platform role, inserting a first leader invite into a closed school with no leader, and updating an invite there, are rejected, and renaming the closed school changes zero rows. As the owner, an update of the closed school's members still works. Verifies **AC-22**, **AC-17**.
- Closed school: close a school whose faglig leder is active; `withSchool` for the leader returns `access: 'read_only'`, a select inside `fn` returns rows, and an insert or update inside `fn` fails with `25006`; `SET TRANSACTION READ WRITE` and `set_config('transaction_read_only', 'off', true)` inside `fn` both fail; the same slug for a teacher gives `not_found`. As the platform role and as the owner, updating the closed school's `status` fails on `school_closed_is_final`. Verifies **AC-18**.
- Catalog guard: a throwaway table with `school_id` but no policy makes the guard test fail (tested against a fixture list). So does one with the app policy but without the three open school policies, and a `SECURITY DEFINER` function whose owner lacks `rolbypassrls` (fixture rows for the pure check; the integration run checks the real functions). Verifies **AC-10**.
- Trigger: an update that sets neither column still bumps `version` and `updated_at`. A separate regression test runs this as the app role on `school`, which has no UPDATE grant on those two columns (Postgres checks column grants against the `SET` list, not the trigger's changes). Verifies **AC-11**.
- Fixed slug: `update school set slug = ...` is denied on both roles, and the core validators reject a bad slug and a bad check digit. Verifies **AC-12**.
- Reference data: 19 teaching units present, and an insert into `licence_class` as the app role is denied. Verifies **AC-13**.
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

Amendment of 2026-09-29 (tasks 1 to 9 are built). Still Tracer Bullet: task 10 is the thin thread (one rule, one migration, one database test in CI), and the rest thicken it.

10. Thin thread, the platform read limit: migration `0005` (made with `drizzle-kit generate --custom` for the grants) that revokes the platform's table grants on `user`, adds column SELECT (`id`) and INSERT (`name`, `email`) grants, and creates `platform_user` with its Drizzle `pgView`. Move every platform read of `user` (today only in tests) to the view. Update `platform.int.test.ts` so it expects `42501` on `name` and `image` and pins the new privilege map. Satisfies **AC-9**.
11. Core rules in `packages/core/src/tenancy/`: `retention.ts` (`retainedUntil`, `isPastRetention`), the amended `memberTransition` (member with `id`, `role`, `invitedByMemberId` and `deactivatedAt`, `ctx = { now, activeFagligLeders, activeLeaderId }`, deactivate from `no_login`, the five errors), `handover`, `schoolAccess` with `role` and the `access` result, and the `landingTarget` fallback. Replace the "anonymises from any state" test. Unit tests for every rule. Satisfies **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-15**, **AC-16**, **AC-18**.
12. Member schema and platform write limits, in the same `0005` migration if task 10 has not shipped yet, else `0006`: `deactivated_at` (nullable, backfilled from `updated_at` for rows already `deactivated` with `member_touch` disabled for that statement, then the check), `invited_by_member_id` with its composite FK, the `school_closed_is_final` trigger, the amended `member_login_matches_status`, `member_deactivated_at_matches_status`, `member_one_faglig_leder` on `active` only plus `member_one_faglig_leder_invite`, `school_has_active_faglig_leder` (with the `PUBLIC` revoke), and the three platform member policies in place of `member_platform_all`. Update the Drizzle schema to match so `pnpm db:generate` reports no drift. Integration tests for the constraints, the invited successor, and every platform refusal and allowance. Satisfies **AC-6**, **AC-7**, **AC-17**.
13. Tenancy helpers: `withSchool` returns `access` and runs `SET TRANSACTION READ ONLY` for `read_only`; `listMySchools` returns `schoolId` and `access` and drops schools `schoolAccess` refuses; every caller of `memberTransition` (seed included) passes the new member fields and `ctx`, locking the school row first; the `withSchool` member lookup also returns `role`, which `schoolAccess` now needs. Extend the seed with a closed school whose faglig leder is active, an invited successor, and a deactivated member with `deactivated_at`. Integration tests for the closed school (read, then a write failing with `25006`), the landing fallback, and the accept that runs as a handover. Satisfies **AC-5**, **AC-6**, **AC-8**, **AC-15**, **AC-18**.

AC-13 needs no code: its wording changed, the 19 rows did not.

Second amendment of 2026-09-29, from the PR #2 review (tasks 1 to 13 are built). Still Tracer Bullet: task 14 is the thin thread (one database rule, its migration, the guard and one test in CI), and the rest thicken it.

14. Thin thread, the open school rule: migration `0008` (made with `drizzle-kit generate --custom`) that creates `app_school_is_closed()` (with the `PUBLIC` revoke and the app role EXECUTE grant) and the restrictive policies: `member_app_open_insert`, `member_app_open_update`, `member_app_open_delete` and `school_app_open_update`. Add the three to `schoolTable` (always, also when `appPolicies` replaces the default), declare them with `pgPolicy(..., { as: 'restrictive' })` on `member` and `school` so `pnpm db:generate` reports no drift. Add `school_platform_open_update` in the same migration. Extend `catalogProblems` and its query: count permissive and restrictive app policies apart (`polpermissive`), require the three restrictive ones by `polcmd` (`a`, `w`, `d`) with an expression that calls `app_school_is_closed`, check the two `school` policies by name (it has no `school_id`), and for every `SECURITY DEFINER` function in `public` check the owner's `rolbypassrls or rolsuper`, a `search_path` in `proconfig`, and no PUBLIC EXECUTE. Unit tests on fixtures for each. Integration test: the closed school written outside `withSchool` on the app role. Satisfies **AC-22**, **AC-10**.
15. Platform member policies, in `0008` if task 14 has not shipped yet, else `0009`: drop and create `member_platform_insert` and `member_platform_update` with the closed school subquery, and with `invited_by_member_id is null` only in `with check` for update. Update the Drizzle declarations to match. Integration tests: invite into a closed school refused, revoke and relink of a leader made invite after the leader left, any non null `invited_by_member_id` refused. Satisfies **AC-17**, **AC-20**, **AC-22**.
16. Core rules in `packages/core/src/tenancy/member.ts`: `pendingLeaderInviteId` on `LeaderContext`, the `faglig_leder_invite_pending` error on reactivate, and `handover`'s third argument, its check that an `invited` `incoming` is the waiting invite, and the optional `revoke` result. Unit tests for each, including a handover to the invited successor (no `revoke`) and reactivating a teacher beside an invite. Satisfies **AC-19**, **AC-21**.
17. Edge helper and the leader scenarios end to end: `lockLeaderContext` in `packages/db/src/member.ts` (returning `not_found` when the lock finds no row), exported from `@gront-lys/db`; move the hand built lock and read in `member.int.test.ts` and `platform.int.test.ts` onto it; write the `revoke` first in the handover test. Integration tests for the stale successor, the leader who left (successor accepts), and reactivate beside an invite. Satisfies **AC-19**, **AC-20**, **AC-21**.

## Migration plan

For the second amendment (`0008`, and `0009` if split): policies and one function only, no table or data change. Before migrating, look for invites the new rules would call stale: `select school_id, id from member m where role = 'faglig_leder' and status = 'invited' and exists (select 1 from member a where a.school_id = m.school_id and a.role = 'faglig_leder' and a.status = 'active' and a.id is distinct from m.invited_by_member_id)`. Production should return nothing (no members yet); in dev or test, revoke any row it finds, or re-seed. Roll forward to undo: a follow up migration can drop the restrictive policies or restore the old platform ones.

For the first amendment:

**Strategy**: one or two ordinary forward migrations. Production should hold no members yet (provisioning, #10, is not built, and the seed refuses production); confirm with `select count(*) from member` on production before migrating. Dev and test get the `deactivated_at` backfill.
**Phases**:
1. `0005`: grants and `platform_user` (task 10). Deploy. No platform code reads `user` today (only tests do), so nothing else has to move in the same deploy; any later platform read that skips the view fails with `42501` (loud, not a leak).
2. `0005` or `0006`: `deactivated_at` added nullable, backfilled, then its check; the login check swapped; the faglig leder index replaced by the two new ones (drop and create in one migration, so there is no moment with no index); the platform member policies swapped (task 12).
**Rollback**: roll forward. A follow up migration can restore the old grants or policies; nothing here deletes data.
**Risks**: a test that reads `user` as the platform role fails after phase 1 until it moves to `platform_user`. Run `pnpm db:migrate:test` before the integration tests.

## Consequences

**Positive**:
- A forgotten filter returns nothing instead of another school's data, in the web, the worker and later report code alike.
- One login across schools works without sharing any school's facts, which keeps each school a clean GDPR controller.
- Later slices get tenancy by declaring a table with `schoolTable`, and CI refuses one that skips it.
- The system admin limit is enforced by grants and policies, not by discipline: the platform cannot read names, and cannot put itself inside a school that has a leader or is closed.
- Every table gets optimistic concurrency (`version`) for #4's "someone changed this" check.
- A school cannot silently lose its faglig leder, and a leader can invite a successor before stepping down.
- A waiting leader invite never gets stuck, so no school needs support in the database to name its next leader.
- A closed school is read only in the database for every path and every future table, not only through `withSchool`.
- Names stay for as long as the records that name a teacher must be kept, then may be removed, and a closed school's records stay readable for the five years the law sets for its register and training cards. One `retainedUntil` rule serves both.

**Negative / tradeoffs**:
- Every school query runs inside a transaction with one extra `set_config` round trip, plus the slug lookup per request (a few milliseconds on Neon).
- Three database roles and three connection strings. Passwords live outside migrations, so each Neon project needs a runbook step, and a missed step stops boot (loudly, by design).
- Composite foreign keys make every reference two columns wide, and the schema is wordier.
- RLS makes "why are there no rows" harder to debug. Owner tools show everything, the app shows only the current school.
- Names are stored per school, so a person who teaches at two schools is typed twice, and a spelling fix in one school does not reach the other.
- The app role can read every account's email in `user`, because Better Auth needs it. Only Better Auth code may touch those tables.
- Drizzle policy declarations plus hand written SQL in migrations (roles, `FORCE`, grants, triggers) are a new pattern to learn and review.
- The platform role can read account emails and join them to school roles, so the operator can see that a given email is faglig leder at a given school. An email often names its owner. This was chosen so support can tell accounts apart, and the promise to schools is worded to match (see Security model).
- The platform can still create a login it controls and invite it as first leader of a school with no active leader. That is its job, so only the audit log (#13) guards it.
- Once a leader has left, the platform can also withdraw or relink the successor invite that leader made. That is the same power it has over a first leader invite, so only #13's log guards it too.
- `school_has_active_faglig_leder` and `app_school_is_closed` see rows only because their owner bypasses RLS. On a database where the owner lacks `BYPASSRLS` they would fail open; the catalog guard now fails CI when that happens, but a production role change after deploy is caught only by the next CI run on that branch.
- Outside `withSchool`, a write to a closed school fails quietly for updates and deletes (zero rows) and loudly only for inserts (`42501`). The normal path still gets `25006` from the read only switch. Each written row also costs one primary key lookup on `school`.
- A handover to someone other than the invited successor withdraws that invite without asking. The handover flow (#5, #16) must say so before the leader confirms.
- Bringing back a former faglig leder while an invite waits takes two steps (withdraw, then reactivate).
- A school can still reach zero active leaders through the explicit "no successor" choice. The database does not forbid it, because a new school starts with none; readiness (#18) is what makes it loud. The flow says what is at stake: Statens vegvesen may set a deadline to wind the school down and ban new students (tof § 5-12 (8)).
- A teacher who asks to be erased before the five years are up may be refused by the school, as controller, under GDPR article 17 (3)(b), as far as the documentation duty in § 6-6 (2) reasonably reaches. Five years is our chosen period, so the school must be able to explain it; #44 shows the "kept until" date. This does not cover the account, where Grønt Lys is controller and the login is deleted once no named member remains.
- A school that closes with no active faglig leder cannot be opened in the app by anyone. Its records are reached only through the owner connection until the purge. The owner also must answer Statens vegvesen (tof § 5-11 (5), § 5-3 (9)), so the deferred owner role matters most for closed schools.
- "Anonymised" rows are pseudonymised, so they stay personal data and stay in scope for access requests (#44).

**Neutral**:
- `packages/core` is created by this feature. It is the first home for pure business rules.
- This is the first database integration test setup (Neon `test` branch, `TEST_DATABASE_URL*`, `*.int.test.ts`).
- Better Auth (#7) must use this `user` table as is, including `last_school_id`, rather than generating its own.
- The worker reaches all schools only by listing ids on the platform role and queueing one job per school.

## Follow-up

- [ ] #7 (sign in): point Better Auth at the existing `user` table, set `advanced.database.generateId` so ids fit the `uuid` column, add `last_school_id` as an extra field, and build the `/s/$schoolSlug` layout route, landing redirect, not found, paused and no school pages on `withSchool`, `landingTarget` and `rememberLastSchool`. Add `schoolId` to the request logger and the Sentry tag there. Grant `session`, `account` and `verification` to `gront_lys_app` (SELECT, INSERT, UPDATE, DELETE, no RLS) and add them to the catalog test's list of tables allowed to skip RLS.
- [ ] #8 (core loop): grant `gront_lys_app` what Graphile Worker's `add_job` needs so jobs queue in the same transaction as the change, and run every school task through `withSchoolJob`.
- [ ] #10 (provisioning): a CLI to grant and revoke `system_admin`, school creation and the first faglig leder invite on the platform role, and the `no_login` → `invited` → `active` flow. Look accounts up by email through `platform_user`; the invite is only possible while the school has no active leader and is not closed.
- [ ] #13 (audit log): create `audit_event` (school table) and `account_event` (account scoped), plus the "opened the school" event. Log every platform write (school, member, user) with the admin's id, and write the "opened the school" event before `withSchool` switches a closed school's transaction to read only.
- [ ] #5 (permissions): decide who may deactivate, use `noSuccessor`, invite a successor and run `handover`; refuse a role or status change made straight on the `member` row by an ordinary member (the app role has UPDATE on every column today). Label roles in bokmål: "Kontor" for `office`, "Faglig medansvarlig" for `deputy_lead`, and say what each may see.
- [ ] #18 (readiness): a red item "no active faglig leder" when a school has none.
- [ ] #16 and #40: the handover flow warns that the successor must be approved as faglig leder (trafikklærerforskriften § 5); once #40 records approvals, read that record. The "no successor" flow names the risk in tof § 5-12 (8).
- [ ] #38 (change notices): start the notice to Statens vegvesen on a `handover`, on a deactivation with `noSuccessor`, and on closing the school (§ 5-3 (6): change of faglig leder and "opphør", "straks"), dated by the transaction's `now`.
- [ ] #14 (school switcher): list a closed school as "Nedlagt, kun lesing" for its faglig leder, beside the paused ones.
- [ ] #35 (privacy and terms): the privacy notice for account data (Grønt Lys as controller, with its lawful basis), and the data processing agreement covering which data is whose, what the operator sees (account emails, not names), and closed schools (read only access for the last faglig leder, five year floor, then purge).
- [ ] #34 (import): import past teachers as `deactivated` with `deactivated_at` from their end date, so the retention clock is right from day one.
- [ ] Before #16: decide whether a teacher's approvals and etterutdanning stay per school (with a warning when one account has different dates at two schools) or move to the account with consent to share (review minor point, not settled here).
- [ ] #15, #16, #17: migrate `class_offered`, `teacher_profile`, `teacher_health` and `deputy_area_assignment` exactly as designed here, using `schoolTable`.
- [ ] #44: anonymisation and "delete the login when no member that is not anonymised remains". The button appears only when `memberTransition` would allow it, and otherwise shows "Beholdes til 31.12.YYYY" from `retainedUntil`. Access requests include pseudonymised rows.
- [ ] Purge job for closed schools. Decide its connection: the owner is the only role not bound by the open school rule and the only one with DELETE, and the worker holds no owner URL today. It refuses a school until `isPastRetention(closed_at, now)` is true (the five year floor from § 5-5 (4) and § 5-6 (4)), or later if #13 or #33 set a longer period. It first sets `user.last_school_id` to null where it points at the school, then deletes the school tables in dependency order, then the school row.
- [ ] Check the label "Klasse B med kode 78 (automat)" against what Statens vegvesen shows in TSK before it reaches the UI.
- [ ] `/sync`: replace the "Tenancy enforcement is decided in spec #3" gotcha in `packages/db/AGENTS.md` with the rules here (helpers only, `schoolTable`, composite keys, never a session `SET`), and add a `packages/core` context file to root `AGENTS.md`.
- [x] Check the paragraph references in rationale.md's *Legal basis* (trafikkopplæringsforskriften § 6-6 and its parts, the faglig medansvarlig rule, førerkortforskriften's class list) against the current text on Lovdata before `/document`. Done 2026-09-29: "one faglig leder" moved to § 5-3, "keep records" to § 6-6 second paragraph, § 5-5 and § 5-6, and the class list now names the codes.
- [ ] #17: the faglig medansvarlig rule (§ 6-6 (5)) is per class and needs at least 3 years of teaching practice in that class. Decide whether `deputy_area` grouping (one deputy for A1, A2 and A) stays, allow more than one per area, drive permissions from the per class assignment rather than the school wide `deputy_lead` role, and check the 3 years when assigning.
- [ ] Deferred: an owner or daglig leder role (tof § 5-3 (9) makes the owner responsible for letting the faglig leder do the job, and § 5-11 (5) makes the owner answer Statens vegvesen too). Not needed now; revisit before the first school closes, since it is the only way in to a closed school with no leader.
- [x] With the owner role: decide whether the platform may still invite a first leader into a closed school. Settled by the second amendment: it may not (AC-17, AC-22); the owner role will be the only way in.
- [x] Hardening: check that the owner role has `rolbypassrls`. Settled by the second amendment: the catalog guard checks the owner of every `SECURITY DEFINER` function (AC-10).
- [ ] #5 and #16 (handover flow): before the leader confirms a handover to someone other than the invited successor, name the invite that will be withdrawn. Decide who inside a school may withdraw a leader invite, which the reactivate refusal (`faglig_leder_invite_pending`) sends them to do.
- [ ] #13 (audit log): log the platform's withdrawal or relinking of an invite a leader made, with the invite's former `invited_by_member_id`, and log a handover's withdrawn invite with the handover.
- [ ] #11 (email): decide whether a person whose leader invite was withdrawn (by a handover, the platform or the active leader) is told.
- [ ] #10 (provisioning): the platform takes `lockLeaderContext` on its connection before it invites, withdraws or relinks a leader invite.
- [ ] Confirm with Statens vegvesen what the system holding the approved class offer is called. Lovdata names the TSK register for approvals; "TEA" comes from the domain research.
- [ ] Verify on Neon while building task 3: an SQL created role authenticates through the pooled endpoint, and the `test` branch keeps the role passwords. If pooled auth fails, stop and come back to `/architect`. Roles created in the Neon console get `BYPASSRLS` (checked: `gront_lys_owner` has it), so they are not a drop in fallback.
