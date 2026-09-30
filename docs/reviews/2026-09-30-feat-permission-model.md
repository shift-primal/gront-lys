# Review, claude/task-kzndna (permission model), 2026-09-30

**Reviewed by**: the `code-review` skill at high effort, in a forked context (same model family as the author; no separate fresh model session was available)
**Scope**: 49 files, branch vs main (merge base e0b5911)
**Verdict**: Approve after fixes (all six correctness findings that needed code are fixed in this branch; two are kept as documented limits)

## Summary
Builds spec 0004: case visibility in Postgres (`app_case_visible` behind restrictive policies on the four case tables, `app.actor` for worker jobs, `deputy_area_assignment`), one pure `can` plus `caseView` in `@gront-lys/core/access` driven by per type declarations, the db helpers running both, and `schoolInput` / `schoolHandler` with a CI guard for server functions. The review found ten issues, none a leak of a hidden case through the database. The worst was a closed school throwing instead of answering `read_only`. Each finding below was checked against the code (and the first against Postgres) before acting.

## Major
### 🔴 Closed school: case writes throw instead of `read_only`, `packages/db/src/cases.ts` (updateCase, redactEvent)
**Problem**: Both helpers took a `FOR UPDATE` lock before `can`, and `withSchool` has already set the transaction read only, so Postgres raised `25006` ("cannot execute SELECT FOR UPDATE in a read-only transaction", confirmed) and `read_only` was unreachable. The closed school test only covered create.
**Fixed**: both answer `read_only` for a read only member before any query (AC-5). Test: `lets the faglig leder of a closed school read, and offers no write`.

## Minor
### 🟡 `readCase` paged raw events, then filtered, `packages/db/src/cases.ts` (readCase)
**Problem**: The limit applied before `caseView`, so a reader who may not see notes could get a short or empty page with no cursor past the hidden events.
**Fixed**: `readCase` fills the page with readable events and returns `nextAfterEventId`. Test: `pages the timeline by readable events`.

### 🟡 A create its own creator cannot see threw an RLS error, `packages/db/src/cases.ts` (createCaseRecord)
**Problem**: A member create without the member as reporter left the case invisible to them, and the `created` event insert then failed `case_event_app_visible_insert` (42501).
**Fixed**: a member's create must name them as reporter (spec 0003 already sources the reporter from `scope.memberId`). Breaking that is a bug in the caller, so it throws. Four older tests that skipped the reporter were corrected.

### 🟡 `canChange` trusted the declared class, `packages/db/src/cases.ts` (updateCase)
**Problem**: The area passed to `canChange` came from the declared `toClassCode`, so an `act` moving the case to another class passed both checks.
**Fixed**: `updateCase` reads the area of the class in the change's own patch. Test: `checks the class a change really moves to`.

### 🟡 Any creator could name the owner, `packages/core/src/access/can.ts` (canCreate)
**Problem**: Only leaders may change the owner (AC-7), but a teacher could create a case owned by themselves and gain owner rights (notes, people, steps).
**Fixed**: the create action carries `ownerIsDefault` (the active faglig leder, else the reporter). Naming anyone else needs a leader for the class. Tests in `can.test.ts` and `lets only a leader name an owner at create`.

### 🟡 The recorded actor could differ from the checked one, `packages/db/src/cases.ts` (updateCase, redactEvent)
**Problem**: `act` builds its own `CaseContext`, so the timeline could name a member other than the one `can` checked.
**Fixed**: both helpers throw when an event's actor (or the redactor) is not `timelineActor(actor)`. Test: `refuses a change built for another actor`.

## Kept as documented limits
### 🟡 `case_person` has no INSERT visibility policy, `packages/db/src/schema/case.ts`
Any app role insert of a `case_person` row makes the case visible to that member, and `can` is the only gate. The spec records this under Negative / tradeoffs: a restricted case is invisible until its reporter row exists, so a plain policy would block the create. Closing it needs a "created in this transaction" test that survives the create's savepoint, which is design work. **Follow-up**: revisit before any server function inserts people outside `updateCase`.

### 🟡 Child policies call `app_case_visible` per row, `packages/db/src/schema/case.ts`
Every event, section or person row re-evaluates its case's visibility, and the definer function cannot be inlined. The spec already notes this and says to measure first. Negligible at driving school volumes (a case has tens to hundreds of events). **Follow-up**: measure when #29 or #26 lists many cases, and consider a per statement set of visible case ids.

## Nits (fixed)
- ⚪ `loadCase` read the area in a second query; it now joins `licence_class` (`for update of case_file`).
- ⚪ `sharedEntryIds` copied a Set per event (O(n²)); it now takes the latest event per entry through a Map.

## Strengths
- Visibility is enforced where a forgotten filter cannot bypass it, and the catalog guard fails CI if a policy or the function's grants drift.
- One `can` answers the checks and the UI's `allowed`, so they cannot disagree; `canChange` makes a declared action honest.
- Denials log ids only, and a hidden case answers exactly like a missing one.
