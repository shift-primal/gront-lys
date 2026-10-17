# Review, feat/follow-ups-list, 2026-10-17

**Reviewed by**: opus, inline (author on opus; no subagent on another model was available here, so this review shares the author model's blind spots)
**Scope**: 18 files, `git diff ae8cde6 7d17bf2` (milestone 5 of spec 0019: AC-12)
**Verdict**: Approve with nits (two minor points fixed in this branch)

## Summary

The change finishes "Tiltak": the "Ansvarlig", "Status" (with "Til kontroll"), "Frist" and "Hva slags" filters beside "Gjelder", the three presets "Forfalt", "Mine" and "Til kontroll" as links in a `TabNav`, and the new `listCases` filters (`step`, `ownerMemberId`, `controllerMemberId`, a `due` window on open stages). Every filter runs in SQL under RLS, every day it compares against comes from the edge, and nothing on the page counts a case. No blocker or major finding. One minor point was a real defect, a filter the page could hold but not show, and is fixed here with tests, as is a wording slip the verify run found on every follow up; two more minor points and a few notes are left as they are.

Lint, typecheck and the whole suite pass after the fix (169 files, 2477 tests, the integration tests on Postgres 18), and the whole e2e suite passes with the new step (375 tests).

## What was checked

### The database clock

No new code reads it. `listFollowUpsAction` takes `now` once at the edge and `today = osloDay(now)`; `followUpCaseListFilters` turns "Frist" into `{ before: today }` or `{ from: today, through: addDays(today, 7) }`, and `dueWithin` compares `due_on` against those values as parameters. The rows' `overdue` badge (`caseListRow` with the same `now`) and the "Forfalt" filter therefore agree on the day, and the week matches spec 0007's "due within a week" badge (`daysLeft` 0 to 7). Both windows also need an open stage, so a closed follow up is never "Forfalt", and a case with no due date is in no window (`due_on < x` on null is not true).

### RLS and what the filters can tell

Every new condition is another `and` on the query that RLS already narrows. `ownerMemberId` is a column of the visible row and the owner is a visible column anyway. `controllerMemberId` and "Gjelder meg" share `onCaseAs`, an exists on `case_person` that runs under the same RLS; the controller filter only ever takes the viewer's own id (`kontroll` is `meg` or nothing), so nobody can probe who controls what. An "Ansvarlig" id is used only when it is an active member the viewer is offered, and the roster is offered only to the roles that already see it on "Nytt tiltak". The presets carry no counts, and the empty states tell an empty list from an empty filter through `anyCases` under RLS, never a number.

### The URL and its defaults

`followUpListFilters` gives each field its own `.catch`, so a bad value falls back to its default alone and never fails the page (the e2e opens `?status=gammel&frist=igaar&ansvarlig=noen&kontroll=deg&category=near_miss`). `followUpSearchOf` leaves every default out, "Gjelder" included when it equals the viewer's own default, so a plain `/tiltak` is each viewer's default list and the leader's presets are exactly `?frist=overdue`, `?ansvarlig=meg` and `?status=for_control`, the non leader's last one `?status=for_control&kontroll=meg`, as AC-12 writes them. Filter changes build on the current URL (`search: (current) => …`), so two quick changes both hold. "Vis flere" sends the applied filters back with the cursor.

### UI rules

Every new string is a Paraglide message. The presets use the kit's `TabNav` and `tabLinkStyles`, the filters `Field` and `Select` with no restyle, and the grid only arranges. Each filter has a visible label, the preset nav has a name ("Snarveier"), and the current preset is marked with `aria-current="page"` by the router, never by colour alone. At 390px each row is a card; the e2e checks axe and sideways scroll on the leader's list, the phone list, the phone preset and the empty list. Named exports only, `undefined` throughout.

## Minor

### 🟡 `kontroll=meg` could narrow the list without showing it, `apps/web/src/features/cases/follow-up-list-page.tsx:304` (fixed)
**Problem**: the non leader's "Til kontroll" preset adds `kontroll=meg`, which has no control of its own on the page. Changing "Status" from there kept it, so a teacher who picked "Alle" saw only the follow ups they control while every visible filter said "Gjelder meg, Alle". A shared link like `?kontroll=meg` did the same.
**Why it matters**: a filter the person cannot see or undo (other than by a preset or "Nullstill filter") makes the list look like it is missing cases.
**Fix made**: core's new `followUpListController` keeps `kontroll=meg` only while the status is "Til kontroll"; `followUpCaseListFilters` (what SQL runs), `followUpSearchOf` (the URL) and the action's applied filters all use it, so the URL, the filters shown and the rows agree. Tests: core (`list.test.ts`), the URL words (`list-words.test.ts`), the integration test on Postgres (`case-list.int.test.ts`) and an e2e step (the controller's phone list drops `kontroll=meg` when "Status" goes to "Alle").

### 🟡 A follow up's first line used the deviation's words, `apps/web/src/features/cases/case-words.ts:49` (fixed, found by the verify run)
**Problem**: not in this diff but on every follow up since milestone 1: the timeline's `created` line read "Meldte avviket" and the facts said "Meldt av", the words of a deviation.
**Why it matters**: an inspector reading a follow up's history would read that a deviation was reported.
**Fix made**: `createdLine` and `createdTerm` in `labels.ts` pick "Opprettet tiltaket" and "Opprettet av" for a follow up and keep the deviation's words otherwise, with tests in `labels.test.ts` and `case-words.test.ts`. The inbox line for a new follow up ("Meldt av … Venter på din vurdering.") and the toast after "Start arbeidet" ("Saken er under behandling") still use the deviation's words; left for a later pass, words only.

### 🟡 "Ansvarlig" offers members only to those who create follow ups, `apps/web/src/features/cases/follow-up-actions.ts:243`
**Problem**: AC-12 lists "Ansvarlig" as "Meg", any active member, "Alle", with no role named. The change gives the roster only to the faglig leder and deputy leads; teachers and office get "Meg" and "Alle", and an id from the URL falls back to every owner for them.
**Why it matters**: little in practice: a non leader sees only the follow ups that concern them, and each row already names its owner. It keeps the member roster to the people who already see it on "Nytt tiltak", which fits the GDPR minimisation the spec asks for.
**Suggested fix**: none in code. Record the narrowing in spec 0019 the next time `/architect` touches it, so the AC and the build say the same thing. The CHANGELOG already states it.

### 🟡 A deputy lead with no follow up in their view reads "Ingen tiltak er opprettet ennå.", `apps/web/src/features/cases/follow-up-list-page.tsx:129`
**Problem**: the empty state picks its words from `canCreate`, and a deputy lead may create; when RLS shows them no follow up (all in other areas, or restricted), the words say none exist, which may not be true.
**Why it matters**: words only; nothing is counted or named. It came with milestone 1's empty state and this change only added the member variant.
**Suggested fix**: optional. Word it as "Ingen tiltak du kan se ennå." for everyone but the faglig leder, or leave it.

## Nits and notes (no change)

- ⚪ `apps/web/src/features/cases/follow-up-actions.ts:243`, `activeMembers` runs on every list load for creators, also when no member id is in the URL; one small query.
- ⚪ `packages/db/src/case-list.ts:90`, `openStages` falls back to `[]` if `caseListStages('open')` ever returns undefined, which would make every due window empty; it cannot today (`open` is two stages), and the core tests pin it.
- ⚪ The leader's "Til kontroll" preset is `status=for_control` with "Gjelder" at "Alle"; a deputy lead sees every follow up in control that RLS shows them, not only their area's, which is what RLS decides and what AC-12 says.
- ⚪ Spec 0019 is already `Accepted` (it was ratified before the build), so the done mark only moves the scope.

## Strengths

- The filter logic sits in core as pure functions over a `today` passed in, so the presets, the URL and the SQL read from one place, and the core tests pin the windows across a month's end and the end of summer time.
- The integration tests run every filter, the presets per role and the bad values against Postgres under RLS, with rows on both sides of each window edge ("Due today", "Day after the week", "MC last week day").
- The e2e drives the presets, every filter, a reload, the bad URL, the phone cards, both empty states and axe, for a leader and three teachers in different places on the cases.

## Test coverage

Core: `followUpListFilters` (every field and its fallback), `followUpListPresets` per role, `followUpCaseListFilters` (the step for "Til kontroll", `meg` as the viewer, the due windows, and now `kontroll=meg` only with "Til kontroll"). DB: the default per role, "Forfalt", "Neste 7 dager" on its edges, "Til kontroll" as a step, "Ansvarlig", "Hva slags" with "Ikke satt", a combination under RLS, every preset per role and the bad values. Web: the URL names, the roster per role, an unknown "Ansvarlig" id, the words. E2e: the whole list flow at 1280px and 390px. Not covered: "Vis flere" inside a filtered follow up list (the deviation list's e2e covers the same `listCases` keyset and the same button).
