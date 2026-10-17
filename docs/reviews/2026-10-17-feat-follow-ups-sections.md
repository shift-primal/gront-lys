# Review, feat/follow-ups-sections, 2026-10-17

**Reviewed by**: opus, inline (author on opus; no subagent on another model was available here, so this review shares the author model's blind spots)
**Scope**: 27 files, branch vs main after merging main at f865ebc (milestone 2 of spec 0019: AC-3, AC-4, and the optional "Flere detaljer" fields of AC-2)
**Verdict**: Approve with nits

## Summary

The change gives a follow up its three sections ("Beskrivelse", "Deloppgaver", "Fremdrift"), the subtask tick, and "Flere detaljer" on "Nytt tiltak" with the teachers it concerns. The section readers and writers match AC-3 exactly: all three are read by leader, owner, affected and controller; description and subtasks are written by leader and owner only, progress also by the controller, so the controller can never tick. `doneOn` is always the Oslo date of `ctx.now`, the client can only send `done`, an item already done keeps its first date, and a save that leaves the list as saved writes nothing. At create, the affected teachers are read in the creator's own transaction (under RLS) and only active teaching members pass; every check, the permission check included, runs before the first write, so a refused create writes nothing and takes no number. No blocker, major or minor finding; a few notes below, none changed.

## Nits and notes (no change)

- ⚪ `apps/web/src/features/cases/follow-up-actions.ts:57`, `createFollowUpAction` reads the affected teachers' status and role before `createCaseRecord` runs the create check, so a member who may not create a follow up and posts the form directly hears `member_not_found`, `date_in_future` or `invalid_content` before `forbidden`. It reveals nothing new: whether an id is an active teaching member is what `reportOptions` already shows every member. It is the same order the milestone 1 review noted for `due_in_past`.
- ⚪ `packages/core/src/cases/flows.ts:356`, a tick is an empty change only when the whole list it sends equals the saved list. If someone else changed another item first, the tick answers `stale` and the page reloads, which is what AC-4 asks ("`stale` when someone else saved first"). Worth knowing when you read the e2e or support reports.
- ⚪ `apps/web/src/features/cases/follow-up-sections.tsx:511`, "Behold mine" on the edit form after a conflict sends the form's done states, so it can untick an item someone ticked while you were editing. That is what keeping your version means; just a note for the docs.
- ⚪ `apps/web/src/features/cases/follow-up-sections.tsx:363`, each tick box is named by the subtask's text, while AC-4 words the action "Ferdig". The live status says "Ferdig: <text>" after each tick, so a screen reader still hears it. Fine as it is.
- ⚪ `apps/web/src/features/cases/server.ts:93`, `saveDeviationSection` and `addDeviationEntry` now serve follow ups too. Their names will mislead once meetings (#22) use them; you may want to rename them then.

## Strengths

- One rule set for who reads what: the case page builds every follow up section through `documentOf` and `entrySections`, both gated on `view.readsSections`, and the timeline's `section_saved` and `entry_added` lines go through the same `caseView` check. Entries pass through `caseView` too, so an affected teacher sees the controller's progress notes with the author masked, as on the timeline.
- `followUpSubtasksInputSchema` has no `doneOn` at all, so a client date is dropped before core sees it; `subtaskOf` puts every item's keys in one order, so the empty change compare is exact.
- The create keeps the deviation's pattern: `isTeachingMember` checks status and role, `Object.hasOwn` guards the lookup, ids are deduplicated, and a found date without a text is refused in both the browser form and core.
- `followUpOptions` hands out the teacher list and classes only after its own `can` check, as the milestone 1 fix asked.
- No new code reads the database clock; every date comes from `osloDay(ctx.now)` or `osloDay(new Date())` at the edge.

## Test coverage

Core: section declarations, readers and writers per audience, the description's found date, every subtask rule (server date, kept date, untick, empty change, shrink and reorder, first save, limits, duplicate ids, frozen case), "Forfalt", and the create details (affected only when active and teaching, found date rules). Integration: the three sections per viewer, the description save, tick with version and `stale`, the repeated tick, controller and affected teacher refused, progress writers, and the create details (written in one change, refused ones write nothing and take no number, a repeat lands on the first case). E2e: the owner's sections, the controller adding only progress, and "Flere detaljer" seen by the teacher it concerns. No gaps that matter found. If you want one more, an integration test that a create refused with `forbidden` while it names affected teachers writes no `case_person` row would pin the order in `createCaseRecord`; the code already makes that true.
