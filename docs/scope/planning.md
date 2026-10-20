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
spec [0025](../specs/0025-annual-plan/index.md) (shared with #24) · migration `0035` · code in `packages/core/src/planning/`, `packages/db/src/plans.ts`, `apps/web/src/features/planning/`
Tasks: [issue 122](https://github.com/shift-primal/gront-lys-app/issues/122)

### 24. Plan executions · in-progress
Register a completed guidance or control on a plan line (F-021): link a hospitering case or record another control. Overdue lines go to the inbox.
**Done when:** a plan line can be ticked off by linking a hospitering or entering a control; an overdue line shows up in the inbox with how many days late.
spec [0025](../specs/0025-annual-plan/index.md) (shared with #23; recording an execution lands in #23's thin thread) · build after #23's first two milestones
Tasks: [issue 122](https://github.com/shift-primal/gront-lys-app/issues/122)

### 25. Hospitering · in-progress
Peer observation as a case type (F-044, F-045, F-046): a short planning form, then the observer's observation, the observed teacher's reflection and fact corrections, a joint closing, and the leader's comment, each written only by its owner. Closing a case offers to count it for the teacher's plan line. Follow ups and deviations can be spun off.
**Done when:** each person gets an inbox item for their own section and can only write that section; closing needs the joint closing or a reason; a closed hospitering can tick its plan line in one step; people are picked by name.
spec [0026](../specs/0026-hospitering/index.md) · build after spec 0025's migration (migration `0036`, values only); "Tell for årsplanen" needs #24 · code in `packages/core/src/cases/types/hospitering.ts`, `packages/core/src/cases/hospitering.ts`, `apps/web/src/features/hospitering/`
Tasks: [issue 123](https://github.com/shift-primal/gront-lys-app/issues/123)

## Next

### 39. Hospitering frequency rules and categories
Minimum frequency rules per category or teacher, and purpose categories (F-041, F-042, F-043), kept on a settings page. Breaches show in the inbox.
**Done when:** the faglig leder can set a minimum interval, and a teacher who passes it gets an inbox item; categories can be added or hidden.
Tasks: [issue 149](https://github.com/shift-primal/gront-lys-app/issues/149)

### 45. Year wheel
An annual calendar of everything due (F-014): routines, plan lines, recertifications, and deadlines, read from the same data as the inbox.
**Done when:** the year wheel shows every due item for the year, each links to its case, and it never disagrees with the inbox.
Tasks: [issue 154](https://github.com/shift-primal/gront-lys-app/issues/154)
