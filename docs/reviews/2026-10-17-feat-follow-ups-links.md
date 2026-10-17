# Review, feat/follow-ups-links, 2026-10-17

**Reviewed by**: opus, inline (author on opus; no subagent on another model was available here, so this review shares the author model's blind spots)
**Scope**: 38 files, `git diff origin/feat/follow-ups-control...HEAD` (milestone 4 of spec 0019: AC-9, AC-10, AC-11)
**Verdict**: Approve with nits

## Summary

The change adds the `case_link` writes and reads (`writeCaseLink`, `listCaseLinks`), the `link` case action, `spawns` on a case type with `canSpawn` in core, "Opprett tiltak" on a deviation (in "Konklusjon" and "Flere valg") with its prefill, "Koblede saker" on every case page, and the link lines on the timeline, dropped by `caseView` when the other case is hidden. The error order, the no number on a refusal rule, the replay and the RLS paths all hold, and nothing new reaches the browser. No blocker or major finding, so nothing changed in the code. Three minor points and a few notes below.

Lint, typecheck and the whole suite pass (169 files, 2447 tests, the integration tests on Postgres 18). No code changed, so e2e was not run again for this review.

## What was checked

### `canSpawn` and the error order

`createCaseRecord` with a `source` runs, in order: the replay lookup, the read only check (a closed school's transaction cannot even take the row lock), `loadCase` with the lock under RLS (`not_found` for a hidden or guessed id, the same answer for both), then `canSpawn` on the source's full target. `canSpawn` refuses with `forbidden` before it looks at `spawns`: the member must pass `can` for `link` (leader or owner), be `isCaseLeader` (an owner who leads nothing is refused), and hold a role in the new type's `creators`; only then does a source type that does not list the type answer `cannot_spawn`. The read only answer comes before `not_found`, but it is the same for a hidden and a visible source, so it tells nothing. `followUpOptionsAction` runs the same `canSpawn` for the prefill, after its own create check, and the route turns every refusal into the same not found page.

Every one of these runs before `nextCaseNumber`, and `build` and the create check also come before it, so a refusal takes no number. A failure after the number (a hidden end in `writeCaseLink`, which throws there) rolls the savepoint back, number included. The integration tests check the counter after each refusal.

### Replay

`replayedCreate` answers first, before the source is read, so a repeat of the same form id returns the first follow up and writes no second link and no second pair of `link_added`. Two sends racing each other queue on the source's row lock; the second then meets `case_file_pkey` in its savepoint, which undoes its number and its link, and answers with the first case. The test checks one link and two link events after the replay.

### `writeCaseLink` under RLS and the version

The link row goes in first, in its own savepoint. A hidden end fails the restrictive insert policy (`42501`) and an id that is no case of this school fails the composite foreign key (`23503`); both answer `not_found`, the savepoint is rolled back, and no event is written. `applyCaseChange` treats that answer as a bug and throws, since the source was loaded under RLS just before. The two `link_added` events are plain inserts on `case_event`; no trigger on `case_event` touches `case_file`, and nothing updates either case row, so neither version moves. Both db and web integration tests check the versions.

### `listCaseLinks`

One query joins `case_file` under RLS, and the `case_link` select policy needs both ends visible, so a link to a hidden case is no row at all. It returns only the other case's id, type, number, title, step and stage, never a count, and the page shows nothing that counts links. The tests check that a reporter who cannot see the follow up gets an empty list and that neither the follow up's reference nor its id appears anywhere in their page data, and the same for a teacher on the follow up who cannot see the deviation.

### `caseView` and the link lines

`link_added` and `link_removed` are readable only when `body.caseId` is in `linkedCaseIds`, which `loadAccessFacts` fills from `listCaseLinks` under the reader's RLS. No list given means every link event is dropped, and an event without a case id is dropped too. Every server path that turns events into lines (`readCase`, `viewOf` for a stale answer, "Vis eldre") goes through `loadAccessFacts`. `lineOf` adds the other case's reference only from the same visible links, and `eventWords` falls back to the plain "other" words if none is found. No other reader of `case_event` (the inbox reads only `step_changed` and `reopened`) shows link events.

### The prefill

`spawnSource` loads the source under the creator's RLS, runs `canSpawn`, and takes the people through `caseView`, so only people the creator may read. It keeps the `affected` people who are in `activeTeachingMembers` (active members with a teaching role, filtered in SQL under the same RLS); a former member is left out, which the test covers. The save checks each affected id again through `memberStatuses`, so a change after the prefill answers `member_not_found`.

### `readCase` and the full `target`

`CaseReading.target` carries every person on the case, the masked reporter included. It has two readers: `caseByReferenceAction`, which uses it only for `canSpawn` and builds `CasePageData` field by field (`people` is still `view.people`), and `olderCaseLinesAction`, which returns only lines, names and a cursor. Neither sends `target` to the browser.

### The database clock

No new code reads it. `case_event.created_at` is `clock_timestamp()`, and the timeline orders by `(created_at, id)`; this is safe for the source because `createCaseRecord` holds the source's row lock from before the first read until commit, so its `link_added` lands in order with any other write to the deviation. On the new case the link event is inserted after its own events, so `created` stays first. `today` comes from the edge as before.

## Minor

### 🟡 A link line removed by #27 will vanish for everyone, `packages/core/src/access/view.ts:129`
**Problem**: a link event shows only when its other case is in `linkedCaseIds`, which comes from the links that exist now. Once #27 deletes a `related` link, `link_removed` and the earlier `link_added` both name a case that is no longer linked, so both lines drop out of the timeline even for a leader who sees both cases.
**Why it matters**: not today (no link can be removed yet), but the history of a link would not survive its removal, which the timeline exists to keep.
**Suggested fix**: when #27 lands, check a link event against "the viewer can see the other case" (a visibility lookup on the ids the events name) rather than against the current links. Noted for #27; no change now.

### 🟡 `listCaseLinks` runs twice on each case page, `apps/web/src/features/cases/actions.ts:422`
**Problem**: `readCase` already lists the links inside `loadAccessFacts`, and `caseByReferenceAction`, `olderCaseLinesAction` and `staleOf` list them again for the lines and "Koblede saker".
**Why it matters**: one extra small query per page load and per "Vis eldre", served by the link indexes. It costs little.
**Suggested fix**: none now. If it matters, return the links from `readCase` (beside `target`) and reuse them.

### 🟡 A save refused with `not_found` reads as "try again", `apps/web/src/features/cases/follow-up-page.tsx:28`
**Problem**: if the creator can no longer see the source by the time they save, the save answers `not_found` and the form shows the generic "Kunne ikke opprette tiltaket. Prøv igjen.", and trying again fails the same way.
**Why it matters**: rare, and nothing is written; the words just do not say why.
**Suggested fix**: optional. Word `not_found` with a source as "the case is no longer available" or send the creator back to the inbox. A wording choice, so left to you.

## Nits and notes (no change)

- ⚪ `packages/core/src/access/can.ts:256`, the explicit `read_only` check in `canSpawn` repeats the one `can` makes for `link`; harmless.
- ⚪ `packages/core/src/access/can.ts:264`, `canSpawn` calls `caseTypeOf(type)`, which throws on an unknown type instead of answering `cannot_spawn`; only `follow_up` is passed today.
- ⚪ `packages/db/src/case-links.ts:139`, `hiddenEnd` reads every `42501` as a hidden end, so a missing grant would also look like `not_found`; the catalog guard covers the grants, and the caller throws on it anyway.
- ⚪ `offeredActions` now lists `link` in `offered.case` for leaders and owners; the page does not use it yet and it reveals nothing.
- ⚪ `notifyCase` now also fires for the source; the payload is ids and a kind only, and no listener exists yet.

## Strengths

- The error order sits in one place (`createCaseRecord`), runs before the number, and the integration test checks the counter after every refusal.
- The link writes rely on the database for visibility (restrictive policies on both ends) and keep the core free of any notion of who sees what.
- The leak tests are strong: they serialise the whole page data and check that neither the reference nor the id of the hidden case appears.

## Test coverage

Core: `canSpawn` across roles, areas, restricted cases, a closed source and the order `forbidden` then `cannot_spawn`; `link` in the role table and in `canChange`; `caseView` dropping link events; `validateCaseType` on `spawns`; `followUpCreate` with a source. DB: the link and both events with no version bump, a hidden end writing nothing, listing by kind and direction, one end hidden. Web: the prefill, the refusals with no number, the replay, both pages for a leader, and the hidden link for the reporter and for the affected teacher, plus a follow up from a closed deviation. The e2e covers the flow from "Opprett tiltak". Not covered: a guessed id from another school (`23503`) in `writeCaseLink`, which the same code path handles.
