# 0004. Permission model: case visibility in RLS, every action and read through one core check

**Date**: 2026-09-30
**Amended**: 2026-09-30 (build and review), 2026-10-04 (cleanup before slice 2)
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0004-permission-model).

## Summary

Who may see a case is decided by the database itself: one SQL function behind row level security hides every case a member has no part in, so no query, not even one a later feature forgets to filter, can reveal it. What a member may do on a case they can see, and which sections, notes, entries and people inside it they may read, is decided by one pure function in core, `can`, driven by rules each case type declares. School actions outside cases (inviting people, confirming authorisations, reports) sit in one role matrix in the same function, and every server function is built through one wrapper that runs it. This gives schools data minimisation and privacy by default (GDPR art. 5 (1) (c), art. 25 (2)), lets a deputy lead act as leader in their own classes (tof § 6-6 (5)), and lets a teacher report their deputy without the deputy seeing it.

## Decision

- **Visibility in Postgres, actions and reading in core, rules hand rolled as typed declarations in code** (changed by a release, never per school; no authorization library). Each rule lives in exactly one place: `app_case_visible` (may this member know the case exists) or `can` and `caseView` (what may they do and read).
- **`app_case_visible(p_case_id, p_owner, p_audience, p_class_code)`**: `STABLE SECURITY DEFINER`, `search_path = public, pg_temp`, EXECUTE for `gront_lys_app` only. True when `app.actor = 'system'`; else it finds the active member for `app_user_id()` in `app_school_id()` (none → false) and applies the rule of AC-3. Migration `0013_permission_model.sql`.
- **Policies**: restrictive `case_file_app_visible_select` and `_update` (`using` and `with check`). `case_event`, `case_section`, `case_person` get restrictive `_app_visible_select`, `_update`, `_delete` with an `exists` on `case_file`, so each child follows its case; `case_event` and `case_section` also get `_insert`. No INSERT visibility policy on `case_file` or `case_person`.
- **System actor**: `withSchoolJob` sets `app.actor = 'system'` (transaction local); `withSchool` and `withAccount` set it to `''`. Only `setContext` in `packages/db/src/tenancy.ts` writes it.
- **Audience** on `case_file`: `audience` (`restricted`, `standard`, `team`, `case_file_audience_valid`), added with default `standard` for backfill, then the default dropped so every create names it. App UPDATE grant gains `audience`.
- **Deputy areas**: new `deputy_area_assignment` (`area` in `mc`, `am146`, `tractor`; `member_id` with `deputy_area_member_fk`; `assigned_on`; `ended_on`, `deputy_area_dates`). `deputy_area_one_current` is a partial unique on `(school_id, area) where ended_on is null`. App grants SELECT, INSERT, UPDATE on `ended_on` only; no DELETE (history kept). A case's area is `licence_class.deputy_area` of its class; no class or a class with no area means no area. `withSchool` returns `scope.deputyAreas` (deputies only, one extra query).
- **Leader of a case** (`isCaseLeader`) as AC-6; elsewhere a deputy has teacher rights.
- **New event kinds**: `audience_changed` (`{ from, to }`), `entry_shared` and `entry_unshared` (`{ entryEventId }`); none needs a reason, none is redactable. The `created` body gains `audience` (old events without it read as `standard`).
- **Type declaration** gains `creators`, `defaultAudience`, per section `readers`, `writers` and optional `shareTo: 'affected'` (entries sections only), `notesReaders`, `peopleReaders`. 0003's `SectionWriter` became `CaseAudience = 'leader' | 'owner' | CasePersonRole | 'everyone'`. `deviation`: all four roles create, default `standard`; `description` read by leader, owner, reporter and written by owner, reporter; `facts` read and written by leader, owner, shared to `affected`; notes and people read by leader, owner.
- **Core** (`@gront-lys/core/access`): `can(actor, action)` with `{ kind: 'school' | 'create' | 'case' }` actions returning `Result<void, 'forbidden' | 'read_only'>`; `canChange(actor, target, change, toArea?)`; `caseTarget`, `isCaseLeader`, `inAudience`; `caseView` returning `CaseView = { case, area, sections, people, events, allowed }` with `ViewActor = Actor | { kind: 'masked' }`; `schoolActions`. In `@gront-lys/core/cases`: `changeAudience`, `shareEntry`, `addEntry` with `share`, `createCase` with `audience`.
- **Db helpers** take the `AccessActor` and run `can` themselves: `createCaseRecord` (after `build`, before the number), `updateCase` (declared action, then `canChange`), `redactEvent`, `readCase` (returns `CaseView` plus `nextAfterEventId`), plus `loadAccessFacts` (`shareEvents`, `everPersonIds`).
- **`updateCase` order**: replay check → `read_only` for a closed school (before any locking read) → `loadCase` with lock (hidden case is `not_found` through RLS) → `can` on the declared action → `act` (may be async, so facts like the new owner's status are read only after `can`) → the timeline actor must be the checked one (throws otherwise) → `canChange` on the change's events, with the area of the class the patch really sets → version compare (`stale` runs the current state and `eventsSince` through `caseView`) → apply.
- **Freeze exceptions**: 0003's frozen case also allows `changeAudience` and `shareEntry`, beside `reopen` and `redact`.
- **Share state** and **people history** are folded from the timeline in core, never stored (no `case_share` table).
- **Wrapper**: every school server function is a top level `createServerFn(...)` with `.validator(schoolInput(schema))` and `.handler(schoolHandler(action, handler, { target? }))` in `apps/web/src/features/access/school-fn.ts`; `runSchoolAction` is its body and `configureSchoolFns(deps)` its boot wiring (`resolveUserId` from the Better Auth session). It answers `not_found`, `paused`, `forbidden` or `read_only`. Outside a school the pair is `accountInput` and `accountHandler` (spec [0006](../0006-sign-in-sessions/index.md)); the CI guard accepts either pair.
- **Denials** log one pino `warn` `permission_denied` with `action`, `schoolId`, `memberId`, `targetId`, `answer`, nothing else.
- **Class codes**: a class code that is no class is `invalid_class` from `createCaseRecord` and `updateCase`, before `can`.
- **School actions** (`schoolActions`; a `write` key answers `read_only` in a closed school; keys are declared before their code exists):

| Key | Roles |
|---|---|
| `case.list`, `case.read`, `case.create`, `case.update` | all four (RLS and the case helpers decide the rest) |
| `report.generate` | `faglig_leder`, `deputy_lead` |
| `authorisation.confirm`, `deputyArea.assign`, `member.invite`, `member.resetAccess`, `member.changeRole`, `member.deactivate`, `member.reactivate`, `member.handover`, `member.withdrawInvite`, `school.editInfo`, `personalData.manage`, `auditLog.read`, `feedback.read` | `faglig_leder` |
| `teacher.viewCard` | `faglig_leder`; self for `teacher`, `deputy_lead` |
| `teacher.viewHealth` | `faglig_leder`; self for any role |

- **Case actions** follow AC-7 to AC-12; the system actor may do everything except `redact`, and spine fields and spine events, reasons included, are read by everyone who sees the case.
- **Denied answer**: `not_found` when the case is hidden (same as a random id), `forbidden` when visible.

## Rejected options

- **Everything in core, the database keeps only the school boundary**: the close runner up; every future list, count, search or fan out must remember the filter, and the first that forgets leaks a hidden case.
- **Everything in RLS**: section, note and people hiding becomes generated SQL per type with masking and a share fold; `with check` sees the row, not the intent, so `forbidden` versus `stale` versus `case_frozen` is lost; the UI would still need a copy for `allowed`.
- **An authorization library (CASL) or service (OpenFGA, SpiceDB, Oso)**: a rule language in front of a few dozen lines, a framework in core or another system to run, and it still cannot filter a SQL list.
- **Rules as rows per school**: nobody asked, the privacy default must hold for all, and rows cannot express "writer of this section" without becoming a language.
- **A `schoolFn({ … })` factory**: the Start compiler forbids it (see Gotchas).
- **Smaller runners up**: deputy as leader everywhere; every case visible to teachers or office; a flag instead of three audiences; only the default audience at create; one reader list per type; notes, people and actors shown to everyone on the case; per person or final shares; a `case_share` table; full rights for a non leader owner; redaction by any leader; `forbidden` always; "no member" as system.

## Acceptance criteria

- **AC-1**: `can(actor, action)` in `@gront-lys/core/access` is the only permission decision. Every school server function is a top level `createServerFn(...)` with `.validator(schoolInput(schema))` (Zod plus `slug`) and `.handler(schoolHandler(action, handler))`, which opens the school with `withSchool`, builds the `AccessActor` and runs `can` for its school action before the handler. `createCaseRecord`, `updateCase`, `redactEvent` and `readCase` take the `AccessActor` and case action and run `can` after loading the case and before their first write or returning data; `updateCase` also runs `canChange`. A Vitest guard fails CI when any `createServerFn` chain under `apps/web/src/` (routes included) lacks `schoolInput` or `schoolHandler`, other than an allow list for account and public functions.
- **AC-2**: `schoolActions` maps each school action key to its roles (the table above); `can` answers `forbidden` for every other role. `teacher.viewCard` and `teacher.viewHealth` are also allowed when the target member is the actor. A table test checks every key against every role.
- **AC-3**: On the app role a member sees a `case_file` row exactly when they are the `faglig_leder`, the owner, on the case in any role, the audience is `team` and they are `teacher` or `deputy_lead`, or the audience is `standard` or `team`, they are `deputy_lead` and hold a current assignment for the case's area. Child rows follow their case. Office sees only cases they own or are on. A member who is not `active` sees nothing.
- **AC-4**: With `app.school_id` set but neither an active member for `app.user_id` nor `app.actor = 'system'`, every case table returns zero rows. `withSchoolJob` sets `app.actor = 'system'` and sees every case of its school and none of another.
- **AC-5**: For a hidden case, `readCase`, `loadCase`, `updateCase` and `redactEvent` return `not_found`, the same as for an id that never existed; an UPDATE changes zero rows; lists, counts and `eventsSince` never include it. On a visible case a refused action returns `forbidden`. In a `read_only` school every write returns `read_only` before any write query. Each refusal logs one pino `warn` (`permission_denied`) with the action key, school id, member id, target id and answer, nothing else.
- **AC-6**: A leader of a case is the `faglig_leder`, or a `deputy_lead` holding a current assignment for the case's area on a case that is not `restricted`. A case with no class, or a class with no `deputy_area`, has no area. A deputy with no current assignment has teacher rights everywhere; an ended assignment grants nothing. `withSchool` returns `scope.deputyAreas` (empty for other roles).
- **AC-7**: On a visible case, changing the step (not cancel or reopen), title and due date, and adding and removing people, are for leaders and the owner. Cancel, reopen, severity, owner and class are for leaders only; redaction is for the `faglig_leder` only. A deputy leader may change the class only when old and new class are both in their areas, and may not clear it. `changeFields` passes only when every changed field does. The system actor may do every case action except redaction. Everyone else gets `forbidden`.
- **AC-8**: Creating a case needs the actor's role in the type's `creators`. The audience is `defaultAudience` unless the input picks one; any creator may pick `restricted` or the default, a wider one needs a leader for the chosen class. Naming an owner other than the default (the active faglig leder, else the reporter) needs the same leader. A member always creates as the reporter. The `created` body records the audience. `deviation` allows all four roles and defaults to `standard`.
- **AC-9**: `changeAudience(case, { expectedVersion, audience }, ctx)` writes `audience_changed` with `{ from, to }` and follows the version check (`stale`). The `faglig_leder` may set any audience, a deputy leader only `standard` → `team`, everyone else gets `forbidden`. It works on a closed or cancelled case. The same audience gives an empty change.
- **AC-10**: Each section declares `readers` and `writers`, drawn from `leader`, `owner`, a case person role, or `everyone`. `validateCaseType` refuses an unknown audience, a writer the readers do not cover, and `shareTo` on a `document` section. Saving a section or adding an entry needs a writer match (`forbidden`). A section the actor cannot read is left out of every view, with its `section_saved` and `entry_added` events.
- **AC-11**: Each type declares `notesReaders` (`deviation`: `leader`, `owner`). Only a notes reader may add a note (`forbidden`), and `note_added` events are left out of every other view.
- **AC-12**: On an `entries` section with `shareTo: 'affected'`, a leader may share or unshare an entry: `shareEntry` writes `entry_shared` or `entry_unshared` with `{ entryEventId }`, latest wins; a no op gives an empty change; a target that is not an unredacted `entry_added` in that section and case gives `invalid_share`. `addEntry` with `share: true` writes both events in one change. A member with role `affected` sees that section's shared entries and no other entry of it, unless they read the whole section. Share events are shown only to whole section readers. Sharing works on closed or cancelled cases.
- **AC-13**: Each type declares `peopleReaders` (`deviation`: `leader`, `owner`). Others see only their own `case_person` rows and the `person_added` and `person_removed` events about themselves. In any readable event, a member actor is masked (`{ kind: 'masked' }`, "en kollega") when the reader cannot read the people list and the actor is not the reader, not the current owner, and has been on the case (in `case_person` now or named by any `person_added` event).
- **AC-14**: `readCase` returns a `CaseView` plus `nextAfterEventId` (a page counts only readable events): the case with audience and area, readable sections, people and events with masked actors, and `allowed`. The `stale` answer of `updateCase` carries the same view of the current case and events since. No helper that server functions call returns a raw `CaseState` or raw events.
- **AC-15**: `CaseView.allowed` lists every case action key `can` allows the actor right now (no write in a `read_only` school), computed by the same function, so the UI offers exactly what would succeed.
- **AC-16**: `deputy_area_assignment` is a `schoolTable` with forced RLS, open school rules and a composite FK to `member`; a second current holder of an area fails (`deputy_area_one_current`); the app role has no DELETE. The catalog guard passes, and fails when a case table loses its `_app_visible` policies.
- **AC-17**: A test in `packages/core/tests/access/` encodes every row of the role table (`docs/domain-research/roles-and-data.md`) with fixture types (meeting, hospitering, TEA deviation, office report) and the school action keys, and each answer matches; rows the table leaves open follow this spec's defaults, each named in the test.

## Key invariants

- A case row reaches a member only when `app_case_visible` says so, and its events, sections and people only when the case is visible, for every query on the app role, including ones written later.
- Every case write and read used by server functions runs `can` or `caseView`; a rule is written once, in core or in `app_case_visible`, never both.
- A writer of a section can always read it (`validateCaseType`).
- The `faglig_leder` sees every case of the school and leads every case, including one about themselves.
- A deputy never loses sight of a case through their own action: they cannot restrict it or move its class out of their areas; the `with check` on `case_file` backs this in the database.
- Share state and people history are derived from the timeline, never stored beside it.
- With no active faglig leder nobody inside a school may run leader actions; the platform invites a new leader (spec 0002 AC-20).
- Denials carry ids only; no name, title or text is ever logged.

## Gotchas

- TanStack Start 1.171's compiler only accepts `createServerFn` assigned to a variable at module top level, so the wrapper is a validator plus a handler, not a factory, and the guard checks every chain for both. `inputValidator` is deprecated in that version; use `validator`.
- Start requires a serializable return, so section `content` (typed `Record<string, unknown>`) is mapped to a JSON value type at the edge.
- Policies that query tables with their own policies recurse; `app_case_visible` is `SECURITY DEFINER` and reads as the owner for the same reason as `app_school_is_closed` in 0002.
- No INSERT visibility policy on `case_file` and `case_person`, because a teacher's `restricted` case is invisible until its reporter row exists. So `createCaseRecord` must never use `RETURNING` or `ON CONFLICT DO UPDATE` on `case_file` (both need the SELECT policy), and `can` is the only gate on those inserts.
- Section, note and people hiding is core only; a raw query inside a visible case returns everything. Server functions must use `readCase` and `updateCase`.
- `canChange` re-checks each event of the change against its own action, so a declared action never carries more than it says: an owner may add a fact but not share it at once, and declaring `due` while changing severity is refused.
- Masking also covers people once on the case (from `person_added` events), so removing the reporter does not unmask them. The current owner is never masked.
- `loadAccessFacts` runs in `readCase` and in the `stale` answer only, not on every write.
- A member's create must name them as reporter; anything else is a caller bug and throws. `updateCase` and `redactEvent` throw when the change was built for another actor.
- `app_case_visible` runs per case row and child policies per child row through the `case_file` subquery. Fine at driving school volume; if a plan ever shows it, wrap it as `(select …)` or add a member context setting.
- Known limits, recorded not fixed: gapless references reveal that some case exists between two a member sees; the faglig leder sees cases about themselves (until the Owner role); reporter masking is a product choice an art. 15 access request may override.

## Where it lives

- Core: `packages/core/src/access/` (`actor.ts`, `can.ts`, `case.ts`, `view.ts`, `school.ts`); `packages/core/src/cases/case.ts` (`changeAudience`, `shareEntry`); tests `packages/core/tests/access/` (`can.test.ts`, `case.test.ts`, `view.test.ts`, `role-table.test.ts`).
- Db: `packages/db/migrations/0013_permission_model.sql`, `packages/db/src/schema/case.ts`, `packages/db/src/schema/deputy.ts`, `packages/db/src/tenancy.ts` (`setContext`, `deputyAreas`), `packages/db/src/cases.ts` (`readCase`, `loadAccessFacts`), `packages/db/src/catalog.ts`; tests `packages/db/tests/permissions.int.test.ts`.
- Web: `apps/web/src/features/access/school-fn.ts`; tests `apps/web/tests/features/access/school-fn.int.test.ts`, `server-fn-guard.test.ts`.

## Open

- [ ] #13 audit log: persist `permission_denied` and reads of `restricted` cases as security events (spec 0016, designed but not built, shows audience changes and shares as `case_event` rows, but records no refusals and no case reads).
- [ ] #30 and #32: fan out must check each recipient by reading the case in that recipient's own context (`withSchool` as them); never send a case notification or SSE event to a member who cannot see the case.
- [ ] #26 search: keep search inside Postgres so RLS covers it; any index outside the database would bypass visibility.
- [ ] #23 to #25 and #41: declare `creators`, `defaultAudience`, section `readers` and `writers`, `notesReaders` and `peopleReaders` per type, starting from the AC-17 fixtures; #41 decides whether a `restricted` office report may be delegated to a deputy.
- [ ] Owner role: a way to run a case about the faglig leder without the leader seeing it (in the scope's Deferred list).
- [ ] #44: how an access request handles a masked reporter.
