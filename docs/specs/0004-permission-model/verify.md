# Verify: Permission model · spec 0004 · updated 2026-09-30
_Steps derived from spec 0004 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones. There is no UI yet (#8 builds the first screen), so every step is a command, a query as the app role, or a helper call. This run used a local Postgres 18.6 migrated like the Neon `test` branch (the cloud session cannot reach Neon); rerun the database steps after `pnpm db:migrate:test`._

## Commands
- [x] `pnpm lint` → clean → all
- [x] `pnpm typecheck` → clean for config, core, db, worker and web's own files; web's two Paraglide errors (`m` not exported, in untouched routes) come from the cloud session's blocked `cdn.jsdelivr.net`, not from this change → all
- [x] `pnpm test` → 36 files, 609 tests pass, integration included, none skipped → all
- [x] `pnpm db:migrate:test` → 0013 applies on a migrated database and on an empty one → AC-16

## Database (owner connection)
- [x] `case_file` has `case_file_app_visible_select` and `_update`; `case_event` and `case_section` have `_select`, `_insert`, `_update`, `_delete`; `case_person` has `_select`, `_update`, `_delete` (no insert), all restrictive → AC-3, AC-16
- [x] `app_case_visible(uuid, uuid, text, text)` is `SECURITY DEFINER` with `search_path=public, pg_temp`, executable by `gront_lys_app` and its owner only → AC-3
- [x] `case_file.audience` is `NOT NULL` with no default and `case_file_audience_valid`; the app role has `UPDATE (audience)` → AC-8, AC-9
- [x] `case_event_kind_valid` lists `audience_changed`, `entry_shared`, `entry_unshared` → AC-9, AC-12
- [x] `deputy_area_assignment` has forced RLS, the touch trigger, `deputy_area_one_current` (partial unique on `ended_on is null`) and the current member index; the app role has SELECT, INSERT and `UPDATE (ended_on)`, no DELETE; the platform role has nothing → AC-16
- [x] The catalog guard is clean; dropping `case_person_app_visible_select` makes it report `no restrictive policy case_person_app_visible_select`, and granting the function to PUBLIC makes the definer rule report it (inside a rolled back transaction) → AC-16

## Visibility (queries as `gront_lys_app` with the context set by hand; locked in by `shows each role exactly the cases the audience table gives it`)
Five cases in one school: `restricted` class A, `standard` class A, `team` class B, `standard` class B owned by a teacher, `standard` with no class and a teacher on it as `affected`; an MC deputy with a current assignment.
- [x] Faglig leder sees all five → AC-3
- [x] MC deputy sees `standard` A and `team` B; not `restricted` A, not `standard` B, not the case with no class → AC-3, AC-6
- [x] Teacher sees the `team` case and the case they are on, nothing else → AC-3
- [x] Office sees none of the five, `team` included → AC-3
- [x] The owning teacher sees their own case and the `team` case → AC-3
- [x] A deactivated faglig leder sees nothing; a context with only `app.school_id` sees nothing; `app.actor = 'system'` sees all five → AC-3, AC-4
- [x] As the deputy, a raw `update case_file set class_code = 'A1'` works; `class_code = 'B'` and `audience = 'restricted'` fail with `case_file_app_visible_update` (the database backstop for a deputy hiding a case from themselves) → AC-7, AC-9

## Behaviour (through `withSchool` and the `@gront-lys/db` helpers; `packages/db/tests/permissions.int.test.ts` unless named)
- [x] A hidden case and a random uuid both give `not_found` from `readCase`, `updateCase` and `redactEvent`; raw select, count, list and update on the app role see and change zero rows; the owner still sees the title unchanged → AC-5
- [x] A school job sees a `restricted` case of its school and not another school's → AC-4
- [x] The affected teacher reads the spine, the shared fact and themselves, with the reporter masked; the reporter reads the description, no facts or notes; the MC deputy gets `not_found` on class B → AC-10, AC-12, AC-13
- [x] A reporter removed from the case, or anyone once added, stays in `everPersonIds` and stays masked → AC-13
- [x] MC deputy: cancels a `standard` class A case, moves A → A1, gets `forbidden` for A → B; on a `restricted` case only once on it, and then `forbidden` on cancel; after `ended_on` is set, `scope.deputyAreas` is `[]` and the case is `not_found` → AC-6, AC-7
- [x] A teacher who owns a case moves the step and the due date, gets `forbidden` on severity and cancel; declaring `due` while changing severity gives `forbidden` (`canChange`); adding a fact with `share: true` gives `forbidden` → AC-7, AC-12
- [x] Office creates a deviation; a teacher creates `restricted`, gets `forbidden` for `team`, and that refusal takes no number; the faglig leder's `team` create records `audience: 'team'` on the `created` event → AC-8
- [x] Deputy widens `standard` → `team`, gets `forbidden` back; the faglig leder restricts a closed case; a second change on the same version gives `stale`; the deputy then loses sight of the case → AC-9
- [x] The affected teacher saving `description` and the reporter adding a note get `forbidden` → AC-10, AC-11
- [x] Share, unshare, share leaves the entry visible to the affected teacher; sharing the `description` event gives `invalid_share`; the affected teacher never sees `entry_shared` → AC-12
- [x] A stale save by the reporter answers with a view holding only the `section_saved` event and only their own place on the case, not the note or the fact added since → AC-14
- [x] In a closed school the faglig leder's `readCase` works and `allowed` holds no write; a create answers `read_only` before any write query (`cases.int.test.ts`) → AC-5, AC-15
- [x] A second current `mc` holder fails with `23505`; the app role's DELETE fails with `42501` → AC-16
- [x] `runSchoolAction`: the faglig leder runs `member.invite`; a teacher gets `forbidden`, the handler never runs, and one log line holds exactly `event`, `action`, `schoolId`, `memberId`, `targetId`, `answer`; a teacher views their own card; no user or a stranger gets `not_found`; a refusal the handler returns is logged (`apps/web/tests/features/access/school-fn.int.test.ts`) → AC-1, AC-2, AC-5
- [x] The guard finds no unwrapped `createServerFn` in `apps/web/src/`, and flags one in a route (`server-fn-guard.test.ts`); a probe `createServerFn(...).validator(schoolInput(…)).handler(schoolHandler('case.read', …))` typechecks against Start 1.168 and passes the guard → AC-1

## Value sourcing (one step per row)
- [x] `userId`: `runSchoolAction` takes it from the injected `resolveUserId`; none gives `not_found` → schoolHandler userId
- [x] `slug`: `schoolInput` adds `slug` (checked by `slugSchema`) to the function's schema → schoolHandler slug
- [x] action key: declared in the `schoolHandler` call and logged as `action` → schoolHandler action key
- [x] `memberId`, `role`, `access`: `accessActor(scope)` copies them from `withSchool` → every check
- [x] `deputyAreas`: current `deputy_area_assignment` rows of a `deputy_lead`, `[]` once ended and for other roles → every check
- [x] case area: `loadCase` returns `area: 'mc'` for class A, none for B → case checks
- [x] create area: read from the new case's `classCode` before `can` (a deputy's `team` create needs it) → create check
- [x] `toArea`: `updateCase` reads the area of `toClassCode` (A1 passes, B refused) → class change check
- [x] audience at create: input, else `defaultAudience` (`standard` for a deviation) → create
- [x] audience `from`: the locked row's audience (`{ from: 'standard', to: 'team' }`) → audience change
- [x] owner and people: from `case_file.owner_member_id` and `case_person` in `loadCase` → case checks
- [x] rights per part: from the type's `readers`, `writers`, `notesReaders`, `peopleReaders`, `shareTo` (role table fixtures) → section, note and people rights
- [x] shared entries: `loadAccessFacts().shareEvents` in timeline order, latest wins → caseView shared ids
- [x] actors to mask: `case_person` plus every `person_added` body → caseView masking
- [x] current owner never masked (the owner's `person_added` actor shows) → caseView owner
- [x] `allowed`: `can` over every key; empty in a closed school → caseView allowed
- [x] who asks, in SQL: `app_user_id()`, `app_school_id()`, `app.actor` and the active `member` row → app_case_visible
- [x] case facts, in SQL: the row's own columns, `case_person`, `deputy_area_assignment`, `licence_class` → app_case_visible
- [x] `permission_denied` fields: ids and the answer only → log
- [x] share target: the edge reads the event by id inside the case; another kind gives `invalid_share` → shareEntry

## Acceptance-criteria coverage
- AC-1: runSchoolAction step, guard step
- AC-2: runSchoolAction step, `packages/core/tests/access/can.test.ts` (every key × every role)
- AC-3: Database policies and function steps, every Visibility step
- AC-4: Visibility no member and system step, school job step
- AC-5: hidden case step, closed school step, runSchoolAction step
- AC-6: Visibility deputy step, deputy behaviour step
- AC-7: deputy backstop step, deputy and owner behaviour steps
- AC-8: audience column step, create step
- AC-9: audience column and kinds steps, audience step, deputy backstop step
- AC-10: sections and notes step, affected teacher step, `registry.test.ts` refusals
- AC-11: sections and notes step
- AC-12: sharing step, owner share step, affected teacher step
- AC-13: affected teacher step, removed reporter step
- AC-14: stale step
- AC-15: closed school step
- AC-16: deputy table and catalog guard steps, area table step
- AC-17: `packages/core/tests/access/role-table.test.ts` (every row of the role table)

## Found while verifying
- Masking of someone removed from the case was only checked by hand; `/test` locked it in (`keeps someone removed from the case masked`).
- The case with no class correctly has no area; the deputy sees it only as owner or person.
