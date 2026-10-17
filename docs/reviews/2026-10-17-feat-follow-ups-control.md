# Review, feat/follow-ups-control, 2026-10-17

**Reviewed by**: opus, inline (author on opus; no subagent on another model was available here, so this review shares the author model's blind spots)
**Scope**: 37 files, `git diff origin/feat/follow-ups-sections...HEAD` (milestone 3 of spec 0019: AC-6, AC-7, AC-8)
**Verdict**: Approve with nits

## Summary

The change adds "Send til kontroll" (`sendToControl` and `sendFollowUpToControl`), the two moves out of control ("Godkjenn og lukk" and "Send tilbake"), the controller as a place held only at a step (`stepRoles`), and the inbox reason `for_control` with `viewerRoles`. The permission change in `canChange` opens nothing beyond the controller's two moves, the rule "exactly one controller, never the owner" holds on every path, and the new order in `applyCaseChange` is safe under RLS. No blocker or major finding. Two minor points and a few notes below; none changed, since neither is a wrong result on the normal path and both want a small design choice from you.

Lint, typecheck and the whole suite pass (167 files, 2413 tests, the integration tests on Postgres 18).

## What was checked

### The permission change in `canChange`

`eventAction` checks two kinds of event as the move they ride on, and nothing else:

- A `person_added` or `person_removed` for a role in `stepRoles(def)` (only `controller` today) is checked as the change's own step action (`changeStep`, `cancel` or `reopen`). Without a step event in the same change it falls through to `addPerson` or `removePerson` with its `role`, which `canCase` refuses for a step role on every step and for every actor. So the controller can only arrive with "Send til kontroll" (checked as `changeStep` from `in_progress`: owner or leader) and only leave with a move out of control (controller or leader), a cancel (leader) or nothing.
- A `note_added` is checked as `changeStep` only when the change moves the case (`changeStep`, not cancel or reopen) and the case sits at a step listed in `stepMovers`. That check is the same one the move itself passes, so the note adds no right the actor does not already have for the move. A plain note from the controller is still `addNote`, refused by `notesReaders`.

Who is refused: the owner (not in `stepMovers.for_control`, not a leader) cannot close, send back or cancel in control; an affected teacher can move nothing; another member who is neither owner nor leader cannot send to control. `changeCasePerson` with `role: 'controller'` is refused by `can` with `forbidden` before `act` runs, and `act`'s own `role_not_allowed` is only a backstop. The role table, `follow-up-control.test.ts` and both integration files cover these.

### "Exactly one controller, never the owner"

- **Send**: only from `in_progress` on a follow up; refuses the owner (`controller_is_owner`) and anyone not active (`member_not_found`); any other controller on the case is removed in the same change, and re-picking the one already there writes no remove and add pair. Two sends racing each other meet the row lock and the second answers `stale`.
- **Leaving control**: `changeStep` and `cancel` remove every person in the step roles of the step the case leaves, so "Send tilbake", "Godkjenn og lukk" and a cancel from control all leave none.
- **Reopen**: only from `closed` or `cancelled`, which control can only reach through the two paths above, so a reopened follow up has no controller.
- **Owner change**: `changeFields` refuses the current controller as the new owner. A move into control with a raw `moveCase` is `invalid_transition` (`in_progress.next` does not list `for_control`).
- **Person changes**: `addPerson`, `removePerson` and `changeCasePerson` refuse the controller role, as above.

### The new order in `applyCaseChange`

People are now removed after the events are written. Inside one transaction the effect is the same set of writes; only the order of the deletes moved. It is what makes a teacher controller's own close work: the `case_event` insert policy needs the case visible, and after the delete it is not. The `case_person` delete policy is checked on the row before it goes, when the case is still visible. Nothing else depended on the old order: no trigger on `case_event` reads `case_person`, adds still come before removes (so a change never deletes a row it just inserted), and the section write still comes before both. On `id_taken` the change still writes the same partial set it wrote before this change (see the notes).

### The inbox `viewerRoles` subquery

Both subqueries (`viewerRoles` and `holdsStepRole`) filter `case_person` on `member_id = input.memberId`, the viewer, so no other person's place is read, and they run under the same RLS as the case rows. `stepRoleTriples` is built from `stepRoles(def, step)` per `stepMovers` key, the same registry fact core's `pickOf` reads (`stepMovers[c.step]` against `viewerRoles`, where audience words like `leader` never match a person role). Both take open stages only, and the triple holds the current step, so the list, the count and core agree; the integration tests check the count against the list.

### Note visibility for the controller

`caseView` lets a member read a note they wrote themselves. The controller reads their own note on a move and no other note; the owner and the leader read it through `notesReaders`. The rule is not limited to follow ups (see the notes).

### The database clock

No new code reads it. `sendFollowUpToControlAction` takes `now` from the edge like the other actions. The `for_control` reason's time is `stepChangedAt`, the `created_at` of the newest `step_changed`, which the database sets on insert; that is the same source the `handling` reason already used.

## Minor

### ✅ Fixed: a repeated move out of control answers `not_found` for a controller who left, `apps/web/src/features/cases/actions.ts:648` (the move dialog now reads it as having left the case, through `leftCase` in `case-words.ts`, and goes to the inbox as for `visible: false`)
**Problem**: `moveCaseAction` passes the note id as `replay`, so a repeat of the same form answers with the first result (spec 0003, AC-11). `replayedWrite` reads `case_event` under RLS. After a teacher controller's "Godkjenn og lukk" or "Send tilbake" with a note, they no longer see the case, so the lookup finds nothing, `loadCase` answers `not_found`, and the dialog shows "not found" for a move that went through.
**Why it matters**: only when the first answer was lost and the browser sends the same form again (a dropped connection, a double send). Nothing is written twice, but the controller is told the move failed.
**Suggested fix**: either let the move dialog treat `not_found` on a control move as having left the case (go to the inbox, as `visible: false` already does), or give the replay lookup a way to find the actor's own event (a small `SECURITY DEFINER` lookup like the invite one). The first is a UI choice, the second a migration, so this review leaves the choice to you.

### 🟡 The inbox pick no longer uses the owner index for teachers, `packages/db/src/inbox.ts:55`
**Problem**: `picked()` was `open and owner = me` for a member who does not lead; it is now `open and (owner = me or exists(controller here))`. The `or` keeps Postgres from using `case_file_open_owner_idx` alone, so the nav count and the list read every open case of the school and run `app_case_visible` on each.
**Why it matters**: the count runs on every page. At a driving school's size (hundreds of open cases) it costs little; it grows with the school.
**Suggested fix**: none now. If it shows up, split it into a `union` of the owned rows and the `case_person` rows (served by `case_person_member_role_idx`), or note it beside the inbox paging in the known limits.

## Nits and notes (no change)

- ⚪ `packages/core/src/access/view.ts:114`, "a member reads the note they wrote" holds for every type, not just follow ups: a former owner who still sees a deviation now reads their own old notes. It is their own text, so it reveals nothing, but the comment names only the controller.
- ⚪ `packages/core/src/cases/define.ts:103`, `stepRoles` turns every person role named in `stepMovers` into a place held only at that step. Today that is just the controller; a later type listing `affected` there would have its affected teachers removed when the case leaves the step. Worth one line in `validateCaseType` or the comment when a second type uses `stepMovers`.
- ⚪ `packages/db/src/cases.ts:518`, an `id_taken` still returns after the patch, the other events and the removes are written, and `withSchool` commits them. That was so before this change too. It needs a note id that belongs to an event the actor cannot see, so it is out of reach in practice; the comment in `updateCase` ("nothing else was written with it") is no longer quite true for a move with a note.
- ⚪ `apps/web/src/features/cases/case-words.ts:92`, `step_changed` now shows its reason on every type (`case_event_step_changed_reason`), as `cancelled` already did. Spine events are read by everyone who sees the case, so this is no new reader, just new words.

## Strengths

- `canChange` stays one place for "what the change really does": the step role and the note follow the move, with the same check, so the controller's rights come from the registry (`stepMovers`) and not from code about controllers.
- `sendToControl` reads the controller's status only after `can` passed, and every check runs before the first write.
- `moveCaseAction` answers `visible`, so the page leaves a case the actor no longer sees instead of reloading into a not found page.
- The inbox SQL and core read the same registry fact, and the integration tests check the count against the list and that a controller at another step gets no row.

## Test coverage

Core covers `sendToControl` (owner refused, inactive member, wrong step or type, re-pick, replace), leaving control on all three paths, the role table for the moves and person changes, the controller's reads and writes, and the inbox pick, group, reason and action. The integration tests cover the server functions on the app role end to end: the offer and its member list, every refusal, the inbox and the count, and both moves by a teacher controller who then loses sight of the case. The e2e spec drives send, send back and approve in the browser. Untested: the repeated move in the first minor finding.
