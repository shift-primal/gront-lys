# packages/db (`@gront-lys/db`)

## Overview

The Drizzle schema, SQL migrations, and the two database clients (pooled and direct) for Neon Postgres. Web and worker both import it.

## Stack

Drizzle ORM 0.45 with `drizzle-kit`, `pg` (node-postgres over TCP).

## Key files

| File | Owns |
|---|---|
| `src/client.ts` | `createPooledDb`, `createDirectPool`, `verifyConnection` (retries for scale to zero), `assertRlsBound` (boot refuses a role that can bypass RLS) |
| `src/schema/index.ts` | Schema entry, exported as `@gront-lys/db/schema` |
| `src/schema/tenant.ts` | `schoolTable`, the recipe every school owned table is declared with |
| `src/tenancy.ts` | `withSchool`, `withAccount`, `withSchoolJob`: the only code that sets the RLS context |
| `src/platform.ts` | `createPlatformDb` (the `gront_lys_platform` role) and `listSchoolIds` for cron fan out |
| `src/catalog.ts` | Catalog guard (`tablesWithoutRls`, `tablesAppMayDelete`, `catalogProblems`, plus the `case_event` grants and trigger), run against the real database by `tests/catalog.int.test.ts` |
| `src/member.ts` | `memberColumns`: a core `MemberChange` as Drizzle columns, `undefined` turned into `null`; `lockLeaderContext`: locks the school row and reads the leader context, required before any change that involves a `faglig_leder` |
| `src/schema/case.ts` | The case tables: `case_file`, `case_counter`, `case_event` (the append only timeline), `case_person`, `case_section` |
| `src/cases.ts` | Case persistence: `createCaseRecord`, `updateCase`, `redactEvent` (each runs `can` before its first write), `readCase` (the only read for server functions, through `caseView`; `withEntries` adds every readable entry and `sharedEntryIds`), `findCaseEvent` (one event of this case, for a correction or a share), `loadCase`, `findCaseByReference`, `loadAccessFacts`, `listCaseEvents`, `nextCaseNumber` (gapless per school and type) |
| `src/case-list.ts` | `listCases`: the case list as SQL under RLS (spec 0018), every filter in the query, newest first with a keyset on `number` (served by `case_file_number_unique`), plus the page's people and names in two more queries; `anyCases` (whether the member sees any case of a type, for the empty state) |
| `src/inbox.ts` | `listInboxCases`, `countInboxCases`: the inbox pick as SQL. It mirrors `picksCase` in `@gront-lys/core/inbox`, so change both together or the nav count and the list disagree |
| `src/people.ts` | Names and choices a page shows: `memberNames`, `activeMembers`, `activeTeachingMembers` (active members whose role is in core's `teachingRoles`, filtered in SQL; who a deviation may concern), `memberStatus` (status and role), `memberStatuses` (status per id, for the members "Parter" names), `licenceClasses`, `activeLeaderId` (who owns a new case by default) |
| `src/schema/deputy.ts` | `deputy_area_assignment`: who holds each deputy area, with history |
| `src/schema/auth.ts` | Better Auth's tables (`session`, `auth_credential`, `verification`, `rate_limit`) and `account_event` ([spec 0006](../../docs/specs/0006-sign-in-sessions/index.md)) |
| `src/auth.ts` | Auth persistence: the atomic throttle counts (`countThrottle`, `clearThrottle`, and `readThrottle`, which only reads), `markEmailVerified` (a completed reset proves the mailbox), `recordAccountEvents`, `deleteResetTokens`, `listAccountSessions`, `endAccountSessions`, `replacePassword`, `cleanupAuth` (also clears invite links expired over 30 days); for two factor and step up ([spec 0014](../../docs/specs/0014-two-factor-step-up-account/index.md)) `confirmSession`, `sessionConfirmedAt`, `stepUpSecrets`, `replaceBackupCodes`, `countTrustedBrowsers`, `forgetTrustedBrowsers` and `resetTwoFactor` (two factor, sessions, remembered browsers and a pending email change, on the caller's role) |
| `src/email-change.ts` | "Bytt e-post" on the app role (spec 0014, AC-10): `requestEmailChange`, `pendingEmailChange`, `cancelEmailChange`, `useEmailChangeLink` (locks the row, stores only the token hash, keeps only the opening browser's session) |
| `src/provisioning.ts` | The admin area on the platform role ([spec 0008](../../docs/specs/0008-school-provisioning/index.md)): `isSystemAdmin`, `listSchoolsForAdmin`, `readSchoolForAdmin`, `createSchool`, `recordDpa`, `inviteLeader` (reuses a withdrawn leader row for the same email), `resendLeaderInvite`, `withdrawLeaderInvite`, `renameSchool`, `setSchoolStatus`, `closeSchool`, `recordPlatformEvent` (one row per write). Reads emails, ids and school fields, never a name |
| `src/invite.ts` | The invite page on the app role: `findInviteByToken` (by token hash, through `member_invite_lookup`), `withInvite`, `readInviteView`, `acceptInvite` |
| `src/people-admin.ts` | The people page on the app role ([spec 0010](../../docs/specs/0010-teacher-office-accounts/index.md)): `listPeople` (nb-NO ICU order, 50 a page), `inviteMember`, `resendMemberInvite`, `withdrawMemberInvite`, `deactivateMember`, `reactivateMember`, `changeMemberRole`, `sendMemberReset`, and `recordMemberEvent`. Each takes the school lock, reads its target under it, and records one `member_event` in the same transaction |
| `src/invite-delivery.ts` | `InviteDelivery` and `inviteDeliveryColumns`: a link (token hash) or an email (delivery id), shared by the leader and member invites |
| `src/schema/member-event.ts` | `member_event`: the append only log of member changes (ids, kind and roles only) |
| `src/school-info.ts`, `src/schema/class-offered.ts`, `src/schema/school-event.ts` | The school page on the app role ([spec 0011](../../docs/specs/0011-school-information/index.md)): `readSchoolInfo`, the section saves (version checked, `stale` on a changed row, nothing written when nothing changed), and the class writes; `class_offered` (classes offered, removed rows kept) and the append only `school_event` log of reportable changes (kind and actor only, no values) |
| `src/teachers.ts`, `src/schema/teacher.ts` | The teacher list and card on the app role ([spec 0013](../../docs/specs/0013-teacher-list-card/index.md)): `listTeachers`, `readTeacherCard`, the section saves (version checked, `stale` on a changed row, nothing written when nothing changed) and the competence writes; leaving (`Sluttet`) deletes the health row and deactivates through `people-admin.ts`'s own withdraw and deactivate, in one savepoint. Tables `teacher_profile`, `teacher_health` (only the date) and `teacher_competence`. `listTeachers` takes the class filter (`holdsClass`, which mirrors core's `classesCell`) |
| `src/authorisations.ts`, `src/deputy-areas.ts`, `src/schema/authorisation.ts` | Class authorisations and deputy areas on the app role ([spec 0015](../../docs/specs/0015-class-authorisations-deputy-areas/index.md)): `readAuthorisations` and `readAuthorisationsOf` (many members at once), add, check, end and remove; `readDeputySection`, `assignDeputyArea` (the takeover ends the holder's row in the same savepoint), `endDeputyArea`, and `followAreas` (the member's role follows the areas held, with a `role_changed` event). Tables `class_authorisation` and the append only `class_authorisation_check` |
| `src/readiness.ts` | `readReadinessFacts`: every fact the readiness board needs in a fixed number of reads (spec 0022, AC-12), plus the labels, names and rows its fix dialogs need. Members come by family name, which the board keeps within a tone |
| `src/admin.ts` | `admin:create` on the owner connection: `findAdminAccount`, `createSystemAdmin` |
| `src/schema/invite.ts`, `src/schema/platform-event.ts` | `member_invite` (one time links, token hash only) and the append only `platform_event` log of admin actions |
| `src/jobs.ts` | `queueEmail`: the `email_delivery` row and its `send_email` job in one transaction (through `app_queue_send_email`), `sendEmailPayloadSchema` and `emailFieldSchemas` (each template's own strict fields), `deleteFailedEmailJobs` |
| `src/schema/email.ts`, `src/email-delivery.ts` | `email_delivery` (one row per email, no address or body) and its platform role writes: `readDeliveryStatus`, `markSent`, `markFailed`, `issueInviteForEmail`, `applyEvent`, `deleteOldDeliveries` ([spec 0009](../../docs/specs/0009-transactional-email/index.md)) |
| `src/invite-token.ts` | `newInviteToken`, `inviteTokenHash`, `inviteLink`: shared by web (a copied link) and the worker (an emailed one) |
| `src/setup.ts`, `src/scripts/setup.ts` | `setupDatabase` (`pnpm db:setup`): Drizzle migrations, Graphile Worker's schema, then the app and platform role passwords from their connection strings. Dev, tests, CI and every deploy run it ([spec 0012](../../docs/specs/0012-local-dev-railway-environments/index.md)) |
| `src/errors.ts` | `mapConstraintError`: unique, foreign key and check violations to a typed `ConstraintError` |
| `src/scripts/seed.ts`, `src/seed/` | The demo seed for development and staging ([spec 0017](../../docs/specs/0017-demo-seed.md)): `demo-data.ts` holds the demo as plain values (add a feature's demo rows there), `seed-demo.ts` fills in only what is missing on every run, `demo-key.ts` makes the shared two factor key from `DEMO_PASSWORD`. Refuses production and any branch holding schools it did not create; every demo account signs in with `DEMO_PASSWORD` |
| `migrations/` | Generated SQL; commit every file, never edit an applied one |
| `drizzle.config.ts` | Generate only; it needs no database |

## Commands

```bash
pnpm db:generate    # SQL migration from the schema
pnpm db:setup       # migrations, worker schema and role passwords (pnpm dev runs it; idempotent)
pnpm db:ping        # both endpoints answer
pnpm db:seed        # fill in the demo data (adds only what is missing; safe to run again)
```

## Gotchas

- Pooled client (`DATABASE_URL`, Neon PgBouncer in transaction mode): never give a query a `name` or call `.prepare('name')`. Named statements break across connections.
- Direct connection (`DATABASE_URL_UNPOOLED`) is only for Graphile Worker, the web LISTEN connection, migrations, the seed, and backups.
- The owner connection bypasses RLS, and helpers like `activeLeaderId` rely on RLS to pick the school, so the seed writes cases on the app role through `withSchool` and the case helpers, never on the owner.
- Writes others should see call `pg_notify('school_events', ...)` inside the same transaction, with ids and a kind only, never names or text.
- Tenancy is shared tables plus Postgres RLS ([spec 0002](../../docs/specs/0002-data-model-tenancy/index.md)). RLS reads `app.user_id` and `app.school_id`, set transaction locally by the `src/tenancy.ts` helpers only; never use a session `SET`.
- A closed school opens only for its active faglig leder, and `withSchool` then runs `set transaction read only`, so every write fails with `25006`. The database refuses those writes on every path too: each school table carries restrictive `_app_open_*` policies calling `app_school_is_closed()` (migration 0008, the open school rule), and the catalog guard fails CI when a school table lacks them.
- The restrictive open school UPDATE policies on `school` (`school_app_open_update`, `school_platform_open_update`) need `WITH CHECK (true)`, or Postgres checks the new row against `status <> 'closed'` and every close fails. The catalog guard checks them (`restrictivePoliciesCheckingTrue`); a hand edited branch can drift, so check `pg_policies` there first.
- Three roles: `DATABASE_URL` is `gront_lys_app` (school work, under RLS), `DATABASE_URL_PLATFORM` is `gront_lys_platform` (admin area and school lists, never names), `DATABASE_URL_UNPOOLED` is the owner. Passwords and rotation: `docs/runbooks/database-roles.md`.
- A new school owned table uses `schoolTable`, then a `drizzle-kit generate --custom` migration adds `FORCE ROW LEVEL SECURITY`, the grants and the `app_touch_row` trigger. The catalog guard fails CI when any piece is missing; a table without `school_id` that skips RLS must be listed in `tablesWithoutRls`.
- `case_event` is append only: a trigger refuses every UPDATE that is not exactly a redaction, on every role, the owner included. No school table grants DELETE to the app role unless it is listed in `tablesAppMayDelete`.
- Case visibility is in RLS (spec 0004): restrictive `_app_visible` policies call `app_case_visible()` (SECURITY DEFINER, migration 0013), and child tables follow their case. Never `RETURNING` or `ON CONFLICT DO UPDATE` on a `case_file` insert: the row is invisible until its reporter row exists. `app.actor = 'system'` (set only by `withSchoolJob`) sees every case of the school; a context with no active member sees none.
- `withSchool` commits whatever its callback returns, errors included, so the case helpers run every check before their first write. Keep that order in any new write helper.
- `updateCase`'s `act` runs after `can` and may be async: read a fact the change needs (a member's status) inside it, never before, so a refused writer learns nothing. A class code that is no class comes back as `invalid_class`, never as the `licence_class` foreign key error.
- Better Auth's tables are global with no RLS, like `user`, and Better Auth reaches them on the app role. `account_event` is append only for the app role (it reads its own rows and inserts); only the platform role clears its IP and browser columns and deletes rows. The catalog guard lists it in `appendOnlyLogTables`.
- `two_factor` and `email_change` are global like Better Auth's tables. For support's leader reset (spec 0014, AC-12) the platform role may delete their rows, end sessions and set `auth_credential.password` to null; a trigger (`auth_credential_platform_guard`, migration 0025) refuses any other password it writes.
- Only the owner writes `system_admin` (through `pnpm admin:create`); the platform role reads it. An invite stores the SHA-256 of its token, never the token itself, and the app role finds a link only through the `SECURITY DEFINER` lookup, since no school context exists yet (migration 0016).
- `email_delivery` is global, not school owned (listed in `globalTablesWithSchoolId`): the app role may only insert a row in its first state, and only the platform role reads, moves on and deletes rows. Store codes in `problem`, never a provider's diagnostic text.
- Member writes on the app role pass `member_app_guard` (migration 0018): only the school's active faglig leder inserts a member or changes its role, status, account, names or dates, except the invitee's own accept. `member_invite` is read and written by that leader only (never for a `faglig_leder` member), and read and deleted by its own invitee. `member_event` refuses UPDATE and DELETE on every role, except an owner DELETE with `app.purge` set to `on` (the closed school purge).
- School writes on the app role (migration 0020): `school_app_guard` lets only the school's active faglig leder update `school`; it is a trigger, not a policy, so `lockLeaderContext`'s `FOR NO KEY UPDATE` still passes for other members. Policies and grants let only that leader insert or update `class_offered` (only `tea_confirmed_on`, `removed_on` and `removal_reason`, only on a current row, never DELETE) and write `school_event`, which is append only like `member_event`.
- Teacher card writes on the app role (migration 0021): only the school's active faglig leder writes `teacher_profile`, `teacher_health` and `teacher_competence`, except the card's own person changing only their `mobile` while `teacher_can_edit_contact` is on (`teacher_profile_app_guard`); reads are that leader and the person themself. `teacher_record_role_check` refuses rows for an `office` member, and `changeMemberRole` refuses a change to office while a card is open (`teacher_card_open`).
- Class authorisations and deputy areas (migration 0027): `class_authorisation_check` is append only, an ended `class_authorisation` is final (`class_authorisation_ended_final`), and on the app role the confirmer of a check or of a deputy's practice must be the acting member (`app_confirmer_is_actor`). Only the active faglig leder writes deputy areas. `deactivateMember` refuses while the person holds an area (`deputy_areas_open`), and `changeMemberRole` refuses a change to office while an authorisation is open (`authorisations_open`); `deputy_lead` is never chosen by hand, it follows the areas.
- The app role queues jobs only through `SECURITY DEFINER` functions such as `app_queue_send_email` (migration 0015); it holds no rights on Graphile Worker's tables, whose rows carry other jobs' payloads.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
