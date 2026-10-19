# Epic: Planning

Follow ups, meetings, and the year's legally required guidance and control. Back to [the scope index](./index.md).

## Slice 4: Cases

### 21. Follow ups · done
Follow ups (tiltak) as a case type (F-027, F-028, F-029): owner, deadline, priority, affected teachers, subtasks, and deadline changes that need a reason. Can be created from a deviation's conclusion or a meeting decision. Done · spec [0019](../specs/0019-follow-ups/index.md)

### 22. Meetings · done
Meetings as a case type (F-023 to F-026): participants, type, agenda points, decisions that can spawn follow ups, minutes, a private leader note, read receipts, and close, move, or cancel with a reason. Done · spec [0020](../specs/0020-meetings/index.md)

## Slice 5: The year's guidance and control

### 23. Annual plan · in-progress
The yearly plan for guiding and controlling each teacher (F-019, F-020, F-022): create with suggested lines from last year, a lock date after which every change needs a reason, a real planned date per line, and closing the year.
**Done when:** a new plan starts with suggested lines; lines can be edited freely before the lock date and only with a reason after it; each line has a due date; a closed plan can no longer change.
spec [0025](../specs/0025-annual-plan/index.md) (shared with #24) · build after #13's last milestone frees the migration lane (migration `0035`) · code in `packages/core/src/planning/`, `packages/db/src/plans.ts`, `apps/web/src/features/planning/`
- [x] Design it (spec): `/architect annual plan`
- [ ] Build it: `/develop annual plan`
  - [ ] Thin thread: the four tables, create, a line and an execution on the leader's plan page, RLS, demo plan (spec 0025 milestone 1: AC-1, AC-3, AC-7, AC-13, AC-17 to AC-19)
  - [ ] Lock, history and suggestions: lock date and reasons, change and remove, "Historikk" with redaction, suggested lines (milestone 2: AC-2, AC-4 to AC-6)
  - [ ] Close the year: gap reasons, reopen, the frozen plan, e2e and axe at 390px (milestone 4: AC-16)
- [ ] Verify it: `/check verify annual plan`
- [ ] Test it: `/test annual plan`

### 24. Plan executions · in-progress
Register a completed guidance or control on a plan line (F-021): link a hospitering case or record another control. Overdue lines go to the inbox.
**Done when:** a plan line can be ticked off by linking a hospitering or entering a control; an overdue line shows up in the inbox with how many days late.
spec [0025](../specs/0025-annual-plan/index.md) (shared with #23; recording an execution lands in #23's thin thread) · build after #23's first two milestones
- [ ] Build it: `/develop plan executions`
  - [ ] Teachers, confirm and warnings: "Min plan" and "Der du var med", confirm, withdraw, status and overdue badges, the Innboks lines, the readiness gap, `countHospitering` (spec 0025 milestone 3: AC-8 to AC-12, AC-14, AC-15)
- [ ] Verify it: `/check verify plan executions`
- [ ] Test it: `/test plan executions`

### 25. Hospitering · in-progress
Peer observation as a case type (F-044, F-045, F-046): a short planning form, then the observer's observation, the observed teacher's reflection and fact corrections, a joint closing, and the leader's comment, each written only by its owner. Closing a case offers to count it for the teacher's plan line. Follow ups and deviations can be spun off.
**Done when:** each person gets an inbox item for their own section and can only write that section; closing needs the joint closing or a reason; a closed hospitering can tick its plan line in one step; people are picked by name.
spec [0026](../specs/0026-hospitering/index.md) · build after spec 0025's migration (migration `0036`, values only); "Tell for årsplanen" needs #24 · code in `packages/core/src/cases/types/hospitering.ts`, `packages/core/src/cases/hospitering.ts`, `apps/web/src/features/hospitering/`
- [x] Design it (spec): `/architect hospitering`
- [ ] Build it: `/develop hospitering`
  - [ ] Thin thread: the declaration and three registry additions, migration 0036, the create form, each section to its writer, demo hospitering (spec 0026 milestone 1: AC-1 to AC-4, AC-10 to AC-12)
  - [ ] Flow and inbox: the date rule, moving the date, closing with a joint closing or a reason, "Endre deltakere", inbox reasons (milestone 2: AC-5, AC-6)
  - [ ] List, spawn and the plan: the list, "Opprett tiltak" and "Ta opp i møte", "Tell for årsplanen", e2e and axe at 390px (milestone 3: AC-7 to AC-9)
- [ ] Verify it: `/check verify hospitering`
- [ ] Test it: `/test hospitering`

## Next

### 39. Hospitering frequency rules and categories
Minimum frequency rules per category or teacher, and purpose categories (F-041, F-042, F-043), kept on a settings page. Breaches show in the inbox.
**Done when:** the faglig leder can set a minimum interval, and a teacher who passes it gets an inbox item; categories can be added or hidden.
- [ ] Build it: `/develop hospitering frequency rules and categories`

### 45. Year wheel
An annual calendar of everything due (F-014): routines, plan lines, recertifications, and deadlines, read from the same data as the inbox.
**Done when:** the year wheel shows every due item for the year, each links to its case, and it never disagrees with the inbox.
- [ ] Build it: `/develop year wheel`
