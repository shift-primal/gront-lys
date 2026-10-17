# Review, feat/follow-ups, 2026-10-17

**Reviewed by**: opus, inline (author on opus; no subagent on another model was available here, so this review shares the author model's blind spots)
**Scope**: 64 files, branch vs main (milestone 1 of spec 0019: AC-1, AC-2, AC-5, AC-12, AC-13, plus migration 0029 with `case_link`)
**Verdict**: Approve with nits

## Summary

The change adds the `follow_up` case type (`TIL`), the `controller` person role, `step` on `CaseTarget`, the registry rules `stepMovers`, `inboxLeadersSeeNew` and `defaultOwner: 'creator'`, "Nytt tiltak", the "Tiltak" list with "Gjelder meg", and migration 0029 with the `case_link` table. The permission rules match spec 0004 and spec 0019: `can` swaps leader or owner for the type's movers at a `stepMovers` step, cancel and reopen stay leaders only, `offeredActions` follows `can`, and nothing in this milestone can enter `for_control` (no step lists it, and `changeCasePerson` still takes only `affected`). The inbox rule holds in core and SQL alike. The RLS on `case_link` is right on both ends. No blocker or major finding; two minors fixed in this branch, and three notes for later milestones.

## Minor

### 🟡 `followUpOptions` gave the whole member roster to any member, `apps/web/src/features/cases/follow-up-actions.ts:72`
**Problem**: the server function runs under `case.create`, which every role holds (teachers and office report deviations). Its body ran no `can` check, so a teacher or office member calling it directly got every active member's id and name. Only the route checked `followUp.creators`, in the browser's loader.
**Why it matters**: AC-2 says "Nytt tiltak" is for creators only. Elsewhere the full list of active members (office included) reaches only a leader (`ownerOptions` needs `changeOwner`, "Parter" needs its writers). Small, but it is personal data a page should not hand out.
**Fix (done)**: the body now runs `can` for a follow up create first and answers `forbidden` (or `read_only`) before it reads any member. A new test in `apps/web/tests/features/cases/follow-up-actions.int.test.ts` checks that a teacher is refused.

### 🟡 The seed test compared the due date with the database clock, `packages/db/tests/seed/seed-demo.int.test.ts:130`
**Problem**: the new check used `c.due_on > current_date`, which is the database server's date (UTC on most servers), while the seed sets the due date from the Oslo date of `now`.
**Why it matters**: only a test, and 14 days of margin hide it today, but it repeats the pattern of an earlier bug (dates from the database clock), and the project rule is that `now` comes in from the edge.
**Fix (done)**: the query takes today in Europe/Oslo from the test process as a parameter (`$1::date`). The older inbox check in the same file (`c.due_on < current_date as overdue`, line 149) predates this branch and is left as it is.

## Nits and notes for later milestones (no change)
- ⚪ `packages/core/src/access/view.ts:117`, `link_added` and `link_removed` fall to `default: return true` in `caseView`, so every viewer would read them. Nothing writes those events yet, so nothing leaks now; AC-9 asks milestone 4 to drop them when the other case is hidden, and that must land with the first writer.
- ⚪ `packages/core/src/access/can.ts:241`, `canChange` maps `person_removed` to `removePerson` (leader or owner) and `note_added` to `addNote` (`notesReaders`: leader, owner). In milestone 3, "Godkjenn og lukk" and "Send tilbake" by a controller remove the controller in the same change, so the controller would be refused unless that change checks the removal as part of the move. Worth a test first in milestone 3.
- ⚪ `packages/db/src/schema/case.ts:344`, `case_link_unique` is on `(school_id, from_case_id, to_case_id)`, so a `related` pair could be stored twice, once each way. Spec 0019 says `related` is stored once and read both ways; #27 should keep that in `writeCaseLink` or add an order rule.
- ⚪ `apps/web/src/features/cases/follow-up-actions.ts:42`, a teacher who posts the create form directly learns `due_in_past` or `owner_not_active` before `forbidden`, since `createCaseRecord` builds the change before `can`. The comment says so, and it reveals nothing a member cannot see.

## Strengths
- `stepMovers` sits in one place in `can`, and `offeredActions` and `canChange` follow it for free, since both go through `can` with the case's `step`. The role table and `follow-up.test.ts` cover the owner, controller, affected teacher and leader at `for_control`, even though nothing reaches that step yet.
- The `case_link` policies are restrictive and need both ends visible through `case_file`'s own RLS, the DELETE policy adds `kind = 'related'`, FORCE RLS and the touch trigger are there, the grants are SELECT, INSERT and DELETE only, nothing for the platform role, and the catalog lists the table in `requiredRestrictivePolicies` and `tablesAppMayDelete`. `case-link.int.test.ts` proves every one of those against the real database, the hidden end included.
- `inboxLeadersSeeNew` is read the same way in `picksCase` and in `picked()` (`leadersSeeNew` built from the registry), so the nav count and the list agree.
- `due_in_past` and the overdue badge both use the `now` the edge passes in, against the Oslo date; no new query reads the database clock.
- "Gjelder meg" always uses the viewer's own member id from the scope, never one from the client, and the `case_person` subquery runs under RLS.

## Test coverage
Core: the type declaration, `followUpCreate` (Oslo date at the day's edge, owner and deadline rules), `defaultOwnerOf`, `stepMovers` in `can`, `offeredActions` and `validateCaseType`, the people and notes view for affected teachers and controllers, and `picksCase`. Db: the follow up CHECKs, `case_link` RLS, keys and grants, create on the app role, visibility, the inbox SQL and "Gjelder meg". Web: the three server function bodies (now with the refused options call) and the e2e flow. No gaps found for this milestone.
