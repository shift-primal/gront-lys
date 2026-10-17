# Epic: Planning

Follow ups, meetings, and the year's legally required guidance and control. Back to [the scope index](./index.md).

## Slice 4: Cases

### 21. Follow ups · done
Follow ups (tiltak) as a case type (F-027, F-028, F-029): owner, deadline, priority, affected teachers, subtasks, and deadline changes that need a reason. Can be created from a deviation's conclusion or a meeting decision.
**Done when:** a follow up can be created standalone or from another case (linked on its own), worked through its statuses, and closed; changing the deadline asks for a reason; the list filters by owner, status, and due date.
**Spec:** [0019](../specs/0019-follow-ups/index.md)
- [x] Design it (spec): `/architect follow ups`
- [x] Build it: `/develop follow ups`
  - [x] Thin thread: type, controller role, `step` on `CaseTarget`, `stepMovers`, create, case page, list default (AC-1, AC-2, AC-5, AC-12, AC-13)
  - [x] Sections: description, subtasks, progress (AC-3, AC-4)
  - [x] Control and inbox (AC-6 to AC-8)
  - [x] Case links and create from a deviation (AC-9 to AC-11)
  - [x] Full list with filters and presets (AC-12)
- [x] Verify it: `/check verify follow ups`
- [x] Test it: `/test follow ups` (core `tests/cases/` and `tests/access/`, the `cases-follow-up`, `case-links`, `case-list` and `inbox` integration tests, the web `follow-up-*` integration tests, and `apps/web/e2e/follow-ups.spec.ts` with axe at 390px and on desktop)

### 22. Meetings · in-progress
Meetings as a case type (F-023 to F-026): participants, type, agenda points, decisions that can spawn follow ups, minutes, a private leader note, read receipts, and close, move, or cancel with a reason.
**Done when:** a meeting can be planned, held, and closed; a decision can create a linked follow up; teachers and office staff never see the private note; participants can confirm they read the minutes.
**Spec:** [0020](../specs/0020-meetings/index.md)
- [x] Design it (spec): `/architect meetings`
- [x] Build it: `/develop meetings`
  - [x] Thin thread: type, creator ownership, office limits, create form, list (AC-1 to AC-3, AC-14, AC-15) (core `tests/cases/types/meeting.test.ts`, `meeting-list.test.ts` and `registry.test.ts`, the db `meetings.int.test.ts`, the web `features/meetings/actions.int.test.ts`, and `apps/web/e2e/meetings.spec.ts` with axe at 390px and on desktop)
  - [x] Sections: agenda, decisions, minutes, leader note (AC-4 to AC-6) (core `tests/cases/types/meeting-sections.test.ts` and `tests/access/view.test.ts`, the web `features/cases/meeting-sections.int.test.ts` and `features/meetings/agenda-template.test.ts`, and the second test in `apps/web/e2e/meetings.spec.ts` with axe at 390px)
  - [x] Dates and closing: move, open decisions, one follow up per decision (AC-7 to AC-10) (core `tests/cases/meeting.test.ts` and `entries.test.ts`, the db `case-entries.int.test.ts`, the web `features/cases/meeting-closing.int.test.ts`, `case-words.test.ts` and `form-errors.test.ts`, and the third test in `apps/web/e2e/meetings.spec.ts` with axe at 390px)
  - [x] Read receipts and inbox (AC-11, AC-12) (core `tests/cases/minutes-receipts.test.ts`, `tests/inbox/items.test.ts` and `tests/cases/types/meeting.test.ts`, the web `features/cases/meeting-receipts.int.test.ts`, `case-words.test.ts` and `features/inbox/words.test.ts`, and the fourth test in `apps/web/e2e/meetings.spec.ts` with axe at 390px)
  - [x] Escalate a deviation and the full list (AC-13, AC-14) (core `tests/cases/types/meeting.test.ts`, `meeting-list.test.ts`, `registry.test.ts` and `tests/access/role-table.test.ts`, the web `features/meetings/list-escalate.int.test.ts`, `list-words.test.ts`, `features/cases/case-words.test.ts`, `labels.test.ts` and `follow-up-links.int.test.ts`, and the fifth test in `apps/web/e2e/meetings.spec.ts` with axe at 390px)
- [ ] Verify it: `/check verify meetings`
- [x] Test it: `/test meetings` (`pnpm test` 184 files, 2690 tests, integration against Postgres; `pnpm e2e` 402 tests in Chromium, axe at 390px and 1280px)

## Slice 5: The year's guidance and control

### 23. Annual plan · needs a decision
The yearly plan for guiding and controlling each teacher (F-019, F-020, F-022): create with suggested lines from last year, a lock date after which every change needs a reason, a real planned date per line, and closing the year.
**Done when:** a new plan starts with suggested lines; lines can be edited freely before the lock date and only with a reason after it; each line has a due date; a closed plan can no longer change.
- [ ] Design it (spec): `/architect annual plan`

### 24. Plan executions
Register a completed guidance or control on a plan line (F-021): link a hospitering case or record another control. Overdue lines go to the inbox.
**Done when:** a plan line can be ticked off by linking a hospitering or entering a control; an overdue line shows up in the inbox with how many days late.
- [ ] Build it: `/develop plan executions`

### 25. Hospitering · needs a decision
Peer observation as a case type (F-044, F-045, F-046): a short planning form, then the observer's observation, the observed teacher's reflection and fact corrections, a joint closing, and the leader's comment, each written only by its owner. Closing a case offers to count it for the teacher's plan line. Follow ups and deviations can be spun off.
**Done when:** each person gets an inbox item for their own section and can only write that section; closing needs the joint closing or a reason; a closed hospitering can tick its plan line in one step; people are picked by name.
- [ ] Design it (spec): `/architect hospitering`

## Next

### 39. Hospitering frequency rules and categories
Minimum frequency rules per category or teacher, and purpose categories (F-041, F-042, F-043), kept on a settings page. Breaches show in the inbox.
**Done when:** the faglig leder can set a minimum interval, and a teacher who passes it gets an inbox item; categories can be added or hidden.
- [ ] Build it: `/develop hospitering frequency rules and categories`

### 45. Year wheel
An annual calendar of everything due (F-014): routines, plan lines, recertifications, and deadlines, read from the same data as the inbox.
**Done when:** the year wheel shows every due item for the year, each links to its case, and it never disagrees with the inbox.
- [ ] Build it: `/develop year wheel`
