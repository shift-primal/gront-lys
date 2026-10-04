# 0004. Permission model: case visibility in RLS, every action and read through one core check

**Date**: 2026-09-30
**Status**: Accepted (amended in the build, see [Build amendments](#build-amendments))

## Summary

Who may see a case is decided by the database itself: one SQL function behind row level security (RLS, Postgres filtering rows by a rule) hides every case a member has no part in, so no query, not even a forgotten one, can reveal it. What a member may do on a case they can see, and which sections, notes, entries and people inside it they may read, is decided by one pure function in core, `can`, driven by rules each case type declares. School actions outside cases (inviting people, confirming authorisations, reports) sit in one role matrix in the same function, and every server function is built through one wrapper that runs it. This feature builds that model with no UI, migrates the deputy area table it needs, and proves the domain research's role table can be expressed.

## Requirements

**User stories**:
- As a faglig leder, I want every person in my school to see only the cases they have a part in, so that the school meets data minimisation (GDPR art. 5 (1) (c)) and privacy by default (art. 25 (2)).
- As a faglig medansvarlig (deputy lead), I want the leader's case rights in my own classes (MC, AM146, Traktor) and a teacher's elsewhere, so that I can share the guidance and control tof § 6-6 (5) gives me, while the faglig leder keeps the main responsibility.
- As a teacher who is the affected person on a deviation, I want to see the facts the leader chose to share with me, and not who reported me, so that I can respond without the report turning into a conflict with a colleague.
- As a teacher reporting something about my deputy lead, I want to mark my report restricted when I create it, so that only the faglig leder reads it.
- As an office worker, I want to see the cases I reported or take part in, and nothing pedagogical about teachers, so that I never hold personal data my job does not need.
- As the builder of later slices, I want to declare who creates, reads and writes each part of a new case type, so that #19 to #25 and #41 never write permission code.
- As the builder of every server function, I want one wrapper that validates, opens the school and checks the action, so that forgetting the check is a CI failure, not a data leak.

**Acceptance criteria**:
- **AC-1**: `can(actor, action)` in `@gront-lys/core/access` is the only permission decision. Every school server function is a top level `createServerFn(...)` built with `.validator(schoolInput(schema))` and `.handler(schoolHandler(action, handler))`: the input is validated with Zod (plus `slug`), and the handler opens the school with `withSchool`, builds the `AccessActor`, and runs `can` for its declared school action before the handler. The case helpers in `@gront-lys/db` (`createCaseRecord`, `updateCase`, `redactEvent`, `readCase`) take the `AccessActor` and the case action and run `can` themselves, after loading the case and before their first write or before returning data; `updateCase` also runs `canChange` on what the change really does. A Vitest guard fails CI when any `createServerFn` chain under `apps/web/src/` (routes included) lacks `schoolInput` or `schoolHandler`, other than an allow list for account and public functions (empty today).
- **AC-2**: `schoolActions` in core maps each school action key to the roles allowed (the table under Security model). `can` answers `forbidden` for every other role. `teacher.viewCard` and `teacher.viewHealth` are also allowed when the target member is the actor. A table test checks every key against every role.
- **AC-3**: On the app role inside a school, a member sees a `case_file` row exactly when one of these holds: they are the `faglig_leder`; they are the case's owner; they are on the case in any role (`case_person`); the audience is `team` and their role is `teacher` or `deputy_lead`; or the audience is `standard` or `team`, their role is `deputy_lead`, and they hold a current `deputy_area_assignment` for the area of the case's class. `case_event`, `case_section` and `case_person` rows follow their case. An office member sees only cases they own or are on, whatever the audience. A member who is not `active` sees nothing.
- **AC-4**: With `app.school_id` set but neither an active member for `app.user_id` nor `app.actor = 'system'`, every case table returns zero rows. `withSchoolJob` sets `app.actor = 'system'` and sees every case of its school, and no case of another school.
- **AC-5**: For a case the member cannot see, `readCase`, `loadCase`, `updateCase` and `redactEvent` return `not_found`, the same answer as for an id that never existed; an UPDATE aimed at it changes zero rows; lists, counts and `eventsSince` never include it or its events. On a case the member can see, a refused action returns `forbidden`. In a `read_only` school, every write returns `read_only` before any write query runs. Each refusal logs one pino `warn` (`permission_denied`) with the action key, school id, member id, target id and answer, and nothing else.
- **AC-6**: A member is a leader of a case when they are the `faglig_leder`, or a `deputy_lead` holding a current assignment for the case's area on a case whose audience is not `restricted`. A case with no class, or with a class that has no `deputy_area`, has no area. A `deputy_lead` with no current assignment has teacher rights everywhere, and an ended assignment (`ended_on` set) grants nothing. `withSchool` returns `scope.deputyAreas`, the areas the member currently holds (always empty for other roles).
- **AC-7**: On a visible case, `can` allows changing the step (not cancel or reopen), the title and the due date, and adding and removing people, to leaders and the owner. Cancel, reopen, severity, owner and class are for leaders only, and redaction is for the `faglig_leder` only. A deputy leader may change the class only when both the old and the new class are in their own areas; clearing the class is refused for them. `changeFields` is allowed only when every changed field is. The system actor (a worker job) is allowed every case action except redaction (0003 already requires a member there). Everyone else gets `forbidden`.
- **AC-8**: Creating a case needs the actor's role in the type's `creators` (`forbidden` otherwise). The audience is the type's `defaultAudience` unless the input picks one. Any creator may pick `restricted` or the default; a wider audience needs a leader for the chosen class (the faglig leder, or a deputy holding that class's area). Naming an owner other than the default (the active faglig leder, else the reporter) needs the same leader, since only leaders change the owner. A member always creates as the case's reporter. The `created` event body records the audience. `deviation` allows all four roles and defaults to `standard`.
- **AC-9**: `changeAudience(case, { expectedVersion, audience }, ctx)` writes `audience_changed` with `{ from, to }` and follows the version check (`stale`). The `faglig_leder` may set any audience; a deputy leader may only go from `standard` to `team`; everyone else gets `forbidden`. It also works on a closed or cancelled case. The same audience gives an empty change (no write, no event, no notify).
- **AC-10**: Each section declares `readers` and `writers`, each a list drawn from `leader`, `owner`, a case person role, or `everyone` (anyone who sees the case). `validateCaseType` refuses an unknown audience, a writer the readers do not cover, and `shareTo` on a `document` section. Saving a section or adding an entry needs the actor to match a writer (`forbidden`). A section the actor cannot read is left out of every view, and so are its `section_saved` and `entry_added` events.
- **AC-11**: Each type declares `notesReaders` (`deviation`: `leader`, `owner`). Only a notes reader may add a note (`forbidden`), and `note_added` events are left out of every other view.
- **AC-12**: On an `entries` section declared with `shareTo: 'affected'`, a leader of the case may share or unshare an entry: `shareEntry` writes `entry_shared` or `entry_unshared` with `{ entryEventId }`, and the latest one wins. Sharing what is shared, or unsharing what is not, gives an empty change. A target that is not an unredacted `entry_added` in that section of that case returns `invalid_share`. `addEntry` with `share: true` writes both events in one change. A member on the case with role `affected` sees the shared entries of that section and no other entry of it, unless they read the whole section anyway. Share events are shown only to those who read the whole section. Sharing also works on a closed or cancelled case.
- **AC-13**: Each type declares `peopleReaders` (`deviation`: `leader`, `owner`). Anyone else sees only their own `case_person` rows, and only the `person_added` and `person_removed` events about themselves. In any event they may read, a member actor is masked (`{ kind: 'masked' }`, shown as "en kollega" by #8) when the reader cannot read the people list, and the actor is not the reader, is not the current owner, and has been on the case as a person (in `case_person` now, or named by any `person_added` event of the case).
- **AC-14**: `readCase` returns a `CaseView` (plus `nextAfterEventId`; a page counts only events the actor may read): the case row with its audience and area, the readable sections, the readable people, the readable events with masked actors, and `allowed`. The `stale` answer of `updateCase` carries the same view of the current case and of the events since, never raw rows. No helper that server functions call returns a raw `CaseState` or raw events.
- **AC-15**: `CaseView.allowed` lists every case action key that `can` allows the actor right now (no write in a `read_only` school), computed by the same function, so the UI offers exactly the actions that would succeed.
- **AC-16**: `deputy_area_assignment` exists as designed: a `schoolTable` with forced RLS, the open school rules, and a composite FK to `member`. A second current holder of the same area in a school is rejected (`deputy_area_one_current`). The app role has no DELETE on it. The catalog guard passes, and it fails when a case table loses its `_app_visible` policies.
- **AC-17**: A test in `packages/core/tests/access/` encodes every row of the role table (`docs/domain-research/roles-and-data.md`) with fixture case types (meeting, hospitering, TEA deviation, office report) and the school action keys, and each answer matches the table. Rows the table leaves open follow this spec's defaults, and the test names each one.

## Decision

**Chosen option**: Option 1: case visibility in Postgres RLS through one SECURITY DEFINER function, and every action and every read inside a visible case through one pure `can` in core, driven by typed declarations (a school role matrix plus rules on each case type).

Rules live in code, hand rolled, with no authorization library. The database answers "may this member know this case exists"; core answers "what may they do with it and which parts may they read". Each rule lives in exactly one place.

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`, describes the old Vinxi setup, checked in the build: see Build amendments) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

The options, every sub decision with its runner up, and the reasoning: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

Conventions from 0002 hold: `uuidv7()` ids, `date` for calendar dates, value sets as `text` with a CHECK generated from a core array, composite school keys, every FK `ON DELETE RESTRICT`.

**New table `deputy_area_assignment`** (built with `schoolTable`, so it gets `id`, `school_id`, the standard columns, `unique (school_id, id)`, forced RLS, the app policy, the three open school policies and the touch trigger)

| Column | Type | Null | Notes |
|---|---|---|---|
| `area` | text | no | CHECK from `deputyAreas` (`mc`, `am146`, `tractor`) |
| `member_id` | uuid | no | `deputy_area_member_fk`: `(school_id, member_id) → member(school_id, id)` |
| `assigned_on` | date | no | |
| `ended_on` | date | yes | null while current; `deputy_area_dates` CHECK `ended_on is null or ended_on >= assigned_on` |

Keys: `deputy_area_one_current`: `unique (school_id, area) where ended_on is null`; index `(school_id, member_id) where ended_on is null` for the visibility lookup. Grants for `gront_lys_app`: SELECT, INSERT, UPDATE on `ended_on` only; no DELETE (history is kept, #38 reads it). No platform grant. The table holds no names; #17 builds the dialog that writes it and checks the holder is an active `deputy_lead`.

**Changed `case_file`**

| Column | Type | Null | Notes |
|---|---|---|---|
| `audience` | text | no | `case_file_audience_valid` CHECK from `caseAudiences` (`restricted`, `standard`, `team`). The migration adds it with default `standard` to backfill existing rows, then drops the default, so every create names it |

The app role's UPDATE column grant on `case_file` gains `audience`.

**New event kinds** (added to `caseEventKinds`, the generated CHECK changes; no new table)

| Kind | Body | Reason | Redactable |
|---|---|---|---|
| `audience_changed` | `{ from, to }` (audiences) | none | no |
| `entry_shared` | `{ entryEventId }` | none | no |
| `entry_unshared` | `{ entryEventId }` | none | no |

The `created` body gains `audience` (additive; old events without it read as `standard`).

**Type declaration** (`defineCaseType`, core only; no schema). `SectionWriter` becomes `CaseAudience = 'leader' | 'owner' | CasePersonRole | 'everyone'`.

| Field | Type | `deviation` |
|---|---|---|
| `creators` | `readonly MemberRole[]` | all four roles |
| `defaultAudience` | `'restricted' \| 'standard' \| 'team'` | `standard` |
| `sections[k].readers` | `readonly CaseAudience[]` | `description`: `leader`, `owner`, `reporter`; `facts`: `leader`, `owner` |
| `sections[k].writers` | `readonly CaseAudience[]`, covered by `readers` | `description`: `owner`, `reporter` (unchanged); `facts`: `leader`, `owner` |
| `sections[k].shareTo` | `'affected'`, entries sections only, optional | `facts`: `affected` |
| `notesReaders` | `readonly CaseAudience[]` | `leader`, `owner` |
| `peopleReaders` | `readonly CaseAudience[]` | `leader`, `owner` |

So on a deviation the affected teacher sees the spine (title, step, severity, due date, owner), the shared facts, their own place on the case, and spine events with the reporter masked. They do not see the description, the notes, the other people, or unshared facts.

**Relationships**

| From | To | Cardinality | Key |
|---|---|---|---|
| `member` | `deputy_area_assignment` | 1:N (history rows) | `(school_id, member_id)` |
| `licence_class` | `deputy_area_assignment` | by value: `licence_class.deputy_area = deputy_area_assignment.area` | none (same value list) |
| `case_file` | its area | N:1 through `class_code → licence_class.deputy_area` | existing FK on `class_code` |

**Database functions and policies** (one migration, owned by the owner, the 0002 recipe)

- `app_case_visible(p_case_id uuid, p_owner uuid, p_audience text, p_class_code text) returns boolean`, `STABLE SECURITY DEFINER`, `set search_path = public, pg_temp`, tables written as `public.x`, `REVOKE ALL ... FROM PUBLIC`, EXECUTE granted to `gront_lys_app` only. Body, in order:
  1. `current_setting('app.actor', true) = 'system'` → true.
  2. Find the member `m` in `public.member` with `school_id = app_school_id()`, `user_id = app_user_id()` and `status = 'active'`; none → false.
  3. True when `m.role = 'faglig_leder'`, or `m.id = p_owner`, or a `case_person` row exists for `(m.school_id, p_case_id, m.id)`, or `p_audience = 'team'` and `m.role in ('teacher', 'deputy_lead')`, or `p_audience in ('standard', 'team')` and `m.role = 'deputy_lead'` and a `deputy_area_assignment` of `m` with `ended_on is null` has the `area` of `licence_class` `p_class_code`. Otherwise false.
  It reads the tables past RLS as the owner, which is why the policies below never recurse (the 0002 lesson from `app_school_is_closed`).
- `case_file`: restrictive `case_file_app_visible_select` (`using (app_case_visible(id, owner_member_id, audience, class_code))`) and `case_file_app_visible_update` (`using` and `with check` the same). No INSERT visibility policy: a teacher's restricted case is not visible until its reporter row exists, and `can` already approved the create. `createCaseRecord` therefore never uses `RETURNING` or `ON CONFLICT DO UPDATE` on `case_file` (both need the SELECT policy), which holds today.
- `case_event`, `case_section`, `case_person`: restrictive `<table>_app_visible_select`, `_update` and `_delete` with `using (exists (select 1 from case_file c where c.school_id = <table>.school_id and c.id = <table>.case_id))`. The subquery runs under `case_file`'s policies, so each child row is exactly as visible as its case. `case_event` and `case_section` also get `<table>_app_visible_insert` with the same `with check`. `case_person` has no INSERT visibility policy, for the same reason as `case_file`.
- `withSchoolJob` sets `app.actor = 'system'` (transaction local) together with `app.school_id`. `withSchool` and `withAccount` set it to `''`. Only `setContext` in `packages/db/src/tenancy.ts` sets it.
- The platform role keeps no grant on any case table; nothing here changes that.

### State transitions

`case_file.audience`: any value to any value by `changeAudience`, subject to AC-9 (`faglig_leder` any move; deputy leader only `standard` → `team`). Each move writes `audience_changed`. Allowed in every stage, including closed and cancelled, because it changes who reads the record, not what it says. The 0003 freeze rule gains two exceptions beside `reopen` and `redact`: `changeAudience` and `shareEntry`.

Entry share state (per entry, derived, never stored): not shared → shared (`entry_shared`) → not shared (`entry_unshared`), repeatable. Core folds the share events in timeline order.

`deputy_area_assignment`: current (`ended_on` null) → ended (`ended_on` set). Ended rows are final history; a new holder is a new row. #17 builds the transitions; this spec only reads them.

### API surface

Pure functions and db helpers, plus one web wrapper. No HTTP endpoints.

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `can(actor, action)` (`packages/core/src/access/can.ts`) | pure | `actor: AccessActor`; `action`: `{ kind: 'school', key, targetMemberId? }`, `{ kind: 'create', type, audience, area, ownerIsDefault }`, or `{ kind: 'case', key, target: CaseTarget, section?, toArea?, toAudience?, fields? }` | `Result<void, 'forbidden' \| 'read_only'>` | n/a | `forbidden`, `read_only` |
| `isCaseLeader(actor, target)`, `inAudience(actor, target, audiences)` (`packages/core/src/access/case.ts`) | pure | actor, `CaseTarget = { type, ownerMemberId, audience, area, people }` (`caseTarget(state)` builds it) | boolean | n/a | n/a |
| `caseView(actor, input)` (`packages/core/src/access/view.ts`) | pure | actor, `{ state: CaseState, area, events: CaseEvent[], shareEvents, everPersonIds }`, the type from the registry | `CaseView = { case, area, sections, people, events, allowed }`; events carry `ViewActor = Actor \| { kind: 'masked' }` | n/a | n/a |
| `changeAudience(case, { expectedVersion, audience }, ctx)` (`packages/core/src/cases/case.ts`) | pure | case state, version the form loaded, new audience | `CaseChange` with the patch and `audience_changed` | n/a (`can` first) | `stale` via `updateCase` |
| `shareEntry(case, { key, entry, shared }, ctx)` (`packages/core/src/cases/case.ts`) | pure | case state, section key, the target entry event (read by the edge), `shared: boolean`, the current share state | `CaseChange` with `entry_shared` or `entry_unshared`, or empty | n/a (`can` first) | `unknown_section`, `not_shareable` (section has no `shareTo`), `invalid_share` |
| `addEntry(case, { ..., share? }, ctx)` (existing, extended) | pure | as 0003 plus `share?: boolean` | `entry_added`, plus `entry_shared` when `share` | n/a | as 0003, plus `not_shareable` |
| `createCase(input, ctx)` (existing, extended) | pure | as 0003 plus `audience?` | new row with `audience`, `created` body with `audience` | n/a | as 0003 |
| `schoolActions` (`packages/core/src/access/school.ts`) | data | none | `{ [key]: { roles: readonly MemberRole[], self?: readonly MemberRole[], write?: true } }` (a `write` key answers `read_only` in a closed school) | n/a | n/a |
| `withSchool(db, { userId, slug }, fn)` (existing, extended) | transaction | as 0002 | `scope` gains `deputyAreas: readonly DeputyArea[]` | as 0002 | as 0002 |
| `withSchoolJob(db, { schoolId }, fn)` (existing, extended) | transaction | as 0002 | sets `app.actor = 'system'` | worker | as 0002 |
| `loadCase(tx, { caseId, lock? })` (existing, extended) | read | as 0003 | `CaseState` gains `area` (joined from `licence_class`) and the row gains `audience` | RLS | `not_found` |
| `loadAccessFacts(tx, { caseId })` (`packages/db/src/cases.ts`) | read | case id | `{ shareEvents: { kind, entryEventId }[] in timeline order, everPersonIds: string[] }` | RLS | none |
| `readCase(tx, { caseId, actor, afterEventId?, limit? })` (`packages/db/src/cases.ts`) | read | case id, actor, optional event page (the limit counts readable events) | `Result<CaseView & { nextAfterEventId }, 'not_found'>` | RLS, then `caseView` | `not_found` |
| `createCaseRecord(tx, { id, type, actor, build })` (existing, extended) | write | as 0003 plus `actor`; `build` runs `createCase` with `audience?`, and a member must be its reporter (throws otherwise) | as 0003 | `can({ kind: 'create' })` after `build`, before the number | as 0003, plus `forbidden`, `read_only` |
| `updateCase(tx, { caseId, seenEventId, replay?, actor, action, act })` (existing, extended) | write | as 0003 plus `actor` and the case `action` (`CaseActionInput`: a class move names `toClassCode`, whose area `updateCase` reads) | as 0003; `stale` carries `{ current: CaseView, events: CaseView['events'] }` | `can` on the locked state before `act` | as 0003, plus `forbidden`, `read_only` |
| `redactEvent(tx, { caseId, eventId, actor, act })` (existing, extended) | write | as 0003 plus `caseId` and `actor` | as 0003 | `can({ key: 'redact' })` | as 0003, plus `forbidden`, `read_only` |
| `schoolInput(schema)`, `schoolHandler(action, handler, { target? })` (`apps/web/src/features/access/school-fn.ts`) | server function validator and handler | `action: SchoolActionKey`, a Zod object schema (the wrapper adds `slug`), `handler({ tx, actor, scope, data })` | the handler's result, or `{ ok: false, error: 'not_found' \| 'paused' \| 'forbidden' \| 'read_only' }` | signed in account, then `withSchool`, then `can` | `not_found`, `paused`, `forbidden`, `read_only` |
| `runSchoolAction(deps, { action, data, targetId?, handler })`, `configureSchoolFns(deps)` (same file) | the wrapper's body, and its boot wiring | `deps = { db, resolveUserId, logger }` | as above | as above | as above |
| `canChange(actor, target, change, toArea?)` (`packages/core/src/access/can.ts`) | pure | a `CaseChange` | `Result<void, 'forbidden' \| 'read_only'>`, `can` run for the action behind each event | n/a | `forbidden`, `read_only` |

Order inside `updateCase` (extends 0003's): replay check, `read_only` for a closed school (before any locking read), `loadCase` with lock (a hidden case is `not_found` here, through RLS), `can` on the declared action (a refusal returns before `act`), `act`, the timeline actor must be the checked one, `canChange` on the change's events (with the area of the class the patch really sets), version compare (a `stale` answer runs the current state and `eventsSince` through `caseView`), apply. `createCaseRecord` runs `can` before taking a number, so a refused create takes no number.

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| `schoolHandler` | `userId` | the Better Auth session, wired by #7 through `configureSchoolFns`; until then `resolveUserId` is injected, and tests pass it |
| `schoolHandler` | `slug` | the input field `slug`, which `schoolInput` adds to every school function's schema (the `$schoolSlug` route param from #7) |
| `schoolHandler` | action key | declared once per server function in its `schoolHandler` call |
| every check | `actor.memberId`, `actor.role`, `actor.access` | `withSchool` scope (0002) |
| every check | `actor.deputyAreas` | `withSchool`: `deputy_area_assignment.area` where `member_id = scope.memberId` and `ended_on is null`, read after the school context is set, only when the role is `deputy_lead` |
| case checks | case area | `licence_class.deputy_area` of `case_file.class_code`, joined by `loadCase` |
| create check | area of the new case | `licence_class.deputy_area` of the new case's `classCode`, read by `createCaseRecord` before `can` |
| create check | `ownerIsDefault` | the new case's owner equals the school's active faglig leder, else the creating member (0003's default) |
| class change check | `toArea` | `licence_class.deputy_area` of the new `classCode`, read by the edge before `updateCase` |
| create | audience | the input `audience` when given, else the type's `defaultAudience` |
| audience change | `from` | `case_file.audience` of the locked row |
| case checks | owner, people | `case_file.owner_member_id`, `case_person` rows from `loadCase` |
| section, note and people rights | who reads and writes | the type's declaration (`readers`, `writers`, `notesReaders`, `peopleReaders`, `shareTo`) |
| `caseView` | shared entry ids | fold of `loadAccessFacts().shareEvents` in timeline order, latest wins |
| `caseView` | actors to mask | `loadAccessFacts().everPersonIds`: `case_person.member_id` of the case plus `body.memberId` of every `person_added` event of the case |
| `caseView` | current owner (never masked) | `case_file.owner_member_id` |
| `caseView` | `allowed` | `can` run over every case action key for this actor and case |
| `app_case_visible` | who is asking | `app_user_id()`, `app_school_id()`, `current_setting('app.actor', true)`, and the `member` row they point at |
| `app_case_visible` | case facts | the row's own `id`, `owner_member_id`, `audience`, `class_code`; `case_person`; `deputy_area_assignment`; `licence_class` |
| `permission_denied` log | fields | action key (declared), `scope.schoolId`, `scope.memberId`, the target id from the input, the answer |
| `shareEntry` | the target entry | the edge reads the event by `entryEventId` inside the same case, like 0003's corrected event |

### Key invariants

- A case row is returned to a member only when `app_case_visible` says so; its events, sections and people only when the case is visible. This holds for every query on the app role, including ones written later.
- Every case write and every case read that server functions use runs `can` or `caseView` from core; the rules are written once, in core (actions and reading) or in `app_case_visible` (visibility), never both.
- A writer of a section can always read it (`validateCaseType`), so nobody writes what they cannot see.
- The `faglig_leder` sees every case of the school and is a leader of every case.
- A deputy never loses sight of a case through their own action: they cannot restrict it and cannot move its class out of their areas. The `with check` on `case_file` backs this in the database.
- The share state and the people history are derived from the timeline, never stored beside it (0003: the timeline is the only history).
- Denials carry ids only; no name, title or text is ever logged.

### Security model

**School actions** (`schoolActions`, AC-2). Keys whose code does not exist yet are declared now and called by the feature that builds them.

| Key | Roles | Source |
|---|---|---|
| `case.list`, `case.read`, `case.create`, `case.update` | all four (RLS filters the rows; `can` in the case helpers decides the rest) | domain research: dashboard; the case server functions need a school key too |
| `report.generate` | `faglig_leder`, `deputy_lead` | domain research: generate reports |
| `authorisation.confirm` | `faglig_leder` | domain research: confirm class authorisations |
| `deputyArea.assign` | `faglig_leder` | domain research: set deputy leads |
| `member.invite` | `faglig_leder` | domain research: add teachers and office staff |
| `member.resetAccess` | `faglig_leder` | domain research: reset passwords and two factor |
| `member.changeRole`, `member.deactivate`, `member.reactivate`, `member.handover`, `member.withdrawInvite` | `faglig_leder` | 0002 left these to #5 |
| `teacher.viewCard` | `faglig_leder`; self for `teacher`, `deputy_lead` | domain research: full access, own card only |
| `teacher.viewHealth` | `faglig_leder`; self for any role | 0002: `teacher_health` kept apart to be granted or hidden whole |
| `school.editInfo` | `faglig_leder` | tof § 6-6 (1) h, the contact towards Statens vegvesen |
| `personalData.manage` | `faglig_leder` | domain research: personal data access and deletion |
| `auditLog.read` | `faglig_leder` | domain research: support sessions shown in the audit log |
| `feedback.read` | `faglig_leder` | domain research: student feedback, only them |

With no active faglig leder in a school, nobody inside it may run these; the platform invites a new leader (0002 AC-20).

**Case audiences** (who sees a case, AC-3, enforced by `app_case_visible`)

| Audience | Faglig leder | Deputy lead, case in own area | Teacher or deputy outside area | Office |
|---|---|---|---|---|
| `restricted` | yes | only if owner or on the case | only if owner or on the case | only if owner or on the case |
| `standard` | yes | yes | only if owner or on the case | only if owner or on the case |
| `team` | yes | yes | yes | only if owner or on the case |

**Case actions** (on a visible case, AC-7 to AC-12; "leader" per AC-6)

| Action key | Allowed |
|---|---|
| `changeStep` (not into `cancelled`) | leader, owner |
| `cancel`, `reopen` | leader |
| `changeTitle`, `changeDue` | leader, owner |
| `changeSeverity`, `changeOwner` | leader |
| `changeClass` | faglig leder; deputy leader when old and new class are both in their areas |
| `changeAudience` | faglig leder any; deputy leader `standard` → `team` only |
| `saveSection`, `addEntry` | the section's `writers` |
| `shareEntry` | leader, on a section with `shareTo` |
| `addNote` | the type's `notesReaders` |
| `addPerson`, `removePerson` | leader, owner |
| `redact` | `faglig_leder` |
| every write | refused with `read_only` in a closed school |
| create | the type's `creators`; audience above the default needs a leader for the class |

The system actor may do every case action except `redact`. Reading inside a visible case follows the type's `readers`, `notesReaders` and `peopleReaders` (AC-10, AC-11, AC-13); spine fields and spine events, reasons included, are read by everyone who sees the case.

**Compliance scope: GDPR.** The school is controller, Grønt Lys processor (0002). This feature is the technical measure behind data minimisation (art. 5 (1) (c)), integrity and confidentiality (art. 5 (1) (f)) and privacy by default (art. 25 (2): personal data "som standard ikke gjøres tilgjengelige for et ubegrenset antall fysiske personer"). The default audience keeps a case to its leaders and the people on it; widening is a deliberate, logged act. Hiding the reporter from the affected teacher is a product choice, not a legal duty, and a data subject's access request (art. 15) under #44 may still have to disclose it; the faglig leder decides that case by case. Audit logging of refusals, audience changes and shares is required: this feature logs refusals by ids now, the timeline records every audience change and share, and #13 persists security events.

### Configuration required

None. No new environment variables or credentials.

### Critical test scenarios

- Happy path: a teacher reports a deviation (reporter), the faglig leder shares one fact, the affected teacher reads the case and sees the spine, that fact and themselves, with the reporter masked; the reporter sees the description; the MC deputy sees nothing (class B), verifies **AC-3**, **AC-10**, **AC-12**, **AC-13**.
- Hidden case: a teacher not on a `standard` case gets `not_found` from `readCase`, `updateCase` and `redactEvent`, the same as for a random uuid; a raw `select` and `update` by id on the app role see and change zero rows; a list query and a count exclude it, verifies **AC-3**, **AC-5**.
- Fail closed: with only `app.school_id` set, every case table returns zero rows; with `app.actor = 'system'` all of the school's cases, and none of another school's, verifies **AC-4**.
- Deputy: an MC deputy sees a `standard` class A case and may cancel it; a `restricted` one only when on it, and then without leader rights; a class B case not at all; after `ended_on` is set, nothing; moving the class from A to A1 works, to B returns `forbidden`, verifies **AC-3**, **AC-6**, **AC-7**.
- Owner who is a teacher: may move the step and the due date, gets `forbidden` on cancel, owner change and severity, verifies **AC-7**.
- Create: office creating a deviation works; a fixture type without `office` in `creators` returns `forbidden`; a teacher picking `restricted` works; a teacher picking `team` returns `forbidden`; the faglig leder picking `team` works and the `created` event holds it; a refused create takes no number, verifies **AC-8**.
- Audience: the faglig leder restricts a closed case; the deputy widens `standard` to `team` and gets `forbidden` going back; two changes with the same version give one `stale`, verifies **AC-9**.
- Sections and notes: the affected teacher saving `description` gets `forbidden`; a note by the reporter gets `forbidden`; `validateCaseType` refuses a section with a writer outside its readers, verifies **AC-10**, **AC-11**.
- Sharing: share, unshare, share again leaves the entry shared; sharing a redacted entry or a `description` event returns `invalid_share`; `addEntry` with `share: true` writes two events; an unshared entry and the share events never reach the affected teacher, verifies **AC-12**.
- Stale does not leak: the affected teacher's stale answer holds no unshared entry, note or hidden person, verifies **AC-14**.
- Closed school: every write returns `read_only` and `allowed` holds no write; reads still work, verifies **AC-5**, **AC-15**.
- One check: a `createServerFn` chain under `apps/web/src/` (a route included) without `schoolInput` and `schoolHandler` fails the guard test; `schoolHandler` with a school action the role lacks returns `forbidden` and logs one `permission_denied` line with ids only, verifies **AC-1**, **AC-2**, **AC-5**.
- Area table: a second current `mc` holder fails with `deputy_area_one_current`; a DELETE fails with `42501`; the catalog guard fails when a `_app_visible` policy is dropped, verifies **AC-16**.
- Role table: every row passes, verifies **AC-17**.

## Build plan

Tracer Bullet: task 1 is one thin, real thread from the database policy through core to a read and a write with integration tests on the Neon test branch. Each later task thickens one strand. The migration is sliced with it: task 1 adds `audience`, the function and the policies, task 2 the area table and the deputy branch, tasks 3 and 4 the new event kinds.

1. **Thin thread: a hidden case stays hidden.** Migration: `case_file.audience` (backfill, CHECK, column grant), `app_case_visible` without the deputy branch, the restrictive `_app_visible` policies on the four case tables, and `app.actor` in `setContext` with `withSchoolJob` setting `system`. Core `packages/core/src/access/` (the `@gront-lys/core/access` export): `AccessActor`, `caseAudiences`, `isCaseLeader` (faglig leder only for now), `can` for `changeStep`, and `caseView` passing the spine and sections through. Db: `loadCase` returns `audience`, `readCase`, `updateCase` takes `actor` and `action` and runs `can`. Integration tests: faglig leder sees the case, reporter sees it, a teacher not on it gets `not_found` from `readCase` and `updateCase` and zero rows from raw queries, a school job sees all, no user sees nothing. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-14**.
2. **Deputy areas.** Migration for `deputy_area_assignment` (grants, open school rules, catalog entry) and the deputy branch of `app_case_visible`. `withSchool` loads `deputyAreas`; `loadCase` joins the area; `isCaseLeader` for deputies. Integration tests for area, `restricted`, ended assignment and the unique current holder. Satisfies **AC-3**, **AC-6**, **AC-16**.
3. **Declarations and action rights.** `defineCaseType` gains `creators`, `defaultAudience`, `readers`, `writers` as `CaseAudience`, `notesReaders`, `peopleReaders`, `shareTo`; `validateCaseType` gains the new refusals; `deviation` declares them. `can` covers every case action and create, including `read_only` and the system actor. `createCaseRecord`, `updateCase` and `redactEvent` run it; `createCase` takes `audience`; `changeAudience` with `audience_changed` (generated CHECK migration); the freeze exceptions. Satisfies **AC-7**, **AC-8**, **AC-9**, **AC-10**, **AC-11**.
4. **Reading and sharing.** `caseView` filters sections, notes, people and person events, masks actors, folds shares and computes `allowed`; `loadAccessFacts`; `shareEntry` and `addEntry` with `share`, with `entry_shared` and `entry_unshared` (generated CHECK migration); the `stale` answer goes through `caseView`. Satisfies **AC-10**, **AC-11**, **AC-12**, **AC-13**, **AC-14**, **AC-15**.
5. **School matrix, the wrapper and the guards.** `schoolActions` with its table test; `schoolInput` and `schoolHandler` with the injected `resolveUserId` and the `permission_denied` log; the Vitest guard on every `createServerFn` chain; the catalog guard rule for the `_app_visible` policies; the role table test with fixture types. Satisfies **AC-1**, **AC-2**, **AC-5**, **AC-16**, **AC-17**.

## Consequences

**Positive**:
- No query on the app role can return a case its member has no part in, including queries written by later features (search #26, the inbox #29, reports #33), since visibility is in the database like tenancy already is.
- A new case type states its permissions in its declaration; #19 to #25 and #41 write no permission code.
- The UI gets `allowed` from the same function that enforces, so a button never shows for an action that would fail.
- Forgetting the check on a new server function fails CI.

**Negative / tradeoffs**:
- The rules are in two languages by design: visibility in SQL, actions and reading in TypeScript. A change to who sees a case is a migration, and its tests are integration tests on the Neon test branch, not fast unit tests.
- `app_case_visible` runs once per case row (and the child policies once per child row through the `case_file` subquery). At driving school volumes (hundreds of cases a year) that is invisible; a list of thousands would need measuring. Wrap it as `(select ...)` or add a member context setting only if a plan shows it.
- Inserts into `case_file` and `case_person` are not checked for visibility in the database; `can` is the only gate there. A db helper that inserts without `can` could create a case, though never read one it cannot see.
- Section and note hiding is enforced in core, not the database. A raw query inside a visible case returns everything; only `readCase` and `updateCase` filter. Server functions must use them (AC-14).
- The faglig leder sees every case, including one about themselves. The way around the leader is the deferred Owner role.
- Gapless references reveal that some case of a type exists between two a member can see; they reveal nothing else.
- Masking hides the reporter from the affected teacher, but not from an access request under GDPR art. 15, which the faglig leder answers under #44.
- Audit logging is not optional in this scope: refusals are logged by ids now, audience changes and shares land on the timeline, and #13 must persist them as security events.

**Neutral**:
- 0003's `writers` slot is now enforced, and `SectionWriter` is renamed `CaseAudience` with `leader` and `everyone` added; the `deviation` declaration changes accordingly.
- 0003's freeze rule gains `changeAudience` and `shareEntry` as exceptions.
- `withSchool` gains one query for deputy leads (their current areas).
- `packages/db/AGENTS.md` and `packages/core/AGENTS.md` need the `access` domain, `app.actor` and the visibility policies (for /sync).

## Follow-up

- [x] #7 sign in: call `configureSchoolFns` at boot with the app db, the logger, and a `resolveUserId` that reads the Better Auth session.
- [x] #8 core loop: the first `schoolHandler` server functions (Start requires a serializable return, so map section `content`, typed `Record<string, unknown>`, to a JSON value type at the edge), Paraglide labels for audiences and the masked actor ("en kollega"), actions shown from `allowed`, and the #19 form's warning that the title is seen by everyone on the case.
- [ ] #13 audit log: persist `permission_denied`, reads of `restricted` cases, audience changes and shares as security events.
- [ ] #17: the assign dialog with step up, refusing a holder who is not an active `deputy_lead`, ending an assignment with `ended_on`, and what happens to assignments when a deputy's role changes.
- [ ] #30 and #32: fan out must check each recipient by reading the case in that recipient's own context (`withSchool` as them); never send a case notification or SSE event to a member who cannot see the case.
- [ ] #26 search: keep search inside Postgres, so RLS covers it; any index outside the database would bypass visibility.
- [ ] #19 to #25 and #41: declare `creators`, `defaultAudience`, section `readers` and `writers`, `notesReaders` and `peopleReaders` per type, starting from the AC-17 fixtures; #41 decides whether a `restricted` office report may be delegated to a deputy.
- [ ] Owner role (Deferred): a way to run a case about the faglig leder without the leader seeing it.
- [ ] #44: how an access request handles a masked reporter.
- [x] 0003's Follow-up item for #5 closes when this ships.

## Build amendments

Found while building (2026-09-30), each kept to the spec's intent:

- **The wrapper is a validator and a handler, not a factory.** The Start compiler (1.171) only accepts `createServerFn` assigned to a variable at module top level, so `schoolFn({ … })` calling it inside cannot work. Each server function stays a top level `createServerFn(...)` built with `.validator(schoolInput(…))` and `.handler(schoolHandler(…))`, and the CI guard checks every chain for both instead of banning the import. `inputValidator` is deprecated in this version; `validator` is used.
- **`canChange` backs the declared action.** `updateCase` runs `can` on the declared action before `act`, as specified, and then `can` again for the action behind each event of the change. An owner may add a fact but not share it at once (`addEntry` with `share`), and a declared action can never carry more than it says.
- **Case school keys.** `case.read`, `case.create` and `case.update` join `case.list`, since every case server function needs a school action; all four roles pass, and `can` in the case helpers decides.
- **`deputyAreas` is loaded by `withSchool`** for deputies only, as planned; `loadAccessFacts` runs in `readCase` and in the `stale` answer, not on every write.
- **From the review** ([2026-09-30](../../reviews/2026-09-30-feat-permission-model.md)): `readCase` pages by readable events and returns `nextAfterEventId`; a member's create must name them as reporter (a caller bug otherwise, which throws); the create check also takes `ownerIsDefault`, so only a leader for the class may name another owner; `updateCase` and `redactEvent` answer `read_only` before any locking read, check the class a change really moves to, and throw when the change was built for another actor.
- **The account pair** (from spec 0006): a server function outside a school uses `accountInput` and `accountHandler` instead, and the guard test accepts either pair.
- **From the cleanup before slice 2** (2026-10-04): `updateCase` takes an `act` that may be async, still run after `can`, so a fact the change needs (the new owner's status) is read only once the declared action passed. A class code that is no class is `invalid_class` from `createCaseRecord` and `updateCase`, before `can`.

