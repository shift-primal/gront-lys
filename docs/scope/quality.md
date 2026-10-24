# Epic: Quality

Deviations, reports from the office, and student feedback. Back to [the scope index](./index.md).

## Slice 4: Cases

### 19. General deviations · done
The general deviation case type thickened from the Slice 1 thread (F-050, F-051, F-052): a list with filters, facts (each optionally shared with the affected teacher), assessments, statements, parties, and a conclusion that can create follow ups. Health data warnings on free text. Done · spec [0018](../specs/0018-general-deviations/index.md)

### 20. TEA deviations · done
Training registered wrong in the road authority's systems (F-047, F-048, F-049): report with a pseudonymous student reference, then the short path: the faglig leder or a deputy hands the TSK fix to the teacher who held the lesson, the office or themselves, that person records the fix, and the faglig leder closes it; cause, varsling and the check in TEA are parts added when the case needs them, and a final report can be shared with the reporter. The four day reporting rule shows as a "days left" chip on the list and in the inbox, the corrector's included. Done · specs [0021](../specs/0021-tea-deviations/index.md), [0035](../specs/0035-tea-short-path/index.md)

## Next

### 41. Office reports and handling · needs a decision
Office staff file reports (F-056, F-057) that land in the faglig leder's inbox with a receipt number. The leader can mark one sensitive, delegate it to a deputy lead in that area, close it with an outcome, or convert it to a deviation, meeting, or follow up, keeping the report as the first fact.
**Done when:** a filed report becomes an inbox item; converting it keeps the report on the new case's timeline; sensitive reports and leader notes are never visible to office staff.
Tasks: [issue 151](https://github.com/shift-primal/gront-lys-app/issues/151)

### 42. Student feedback · needs a decision
Anonymous student feedback on a teacher (F-053, F-054): the school sends a one time link by email without storing the address, the student answers, and only the faglig leder can read it.
**Done when:** a request sends one working link that expires after use; the email address is never stored; answers show only to the faglig leder; the link cannot be abused to post many answers.
Tasks: [issue 152](https://github.com/shift-primal/gront-lys-app/issues/152)

### 43. Leader deviation log · needs a decision
Leader deviations (F-055) created on their own when the faglig leder or a deputy misses a legal deadline, with the rule shown and the next check time visible.
**Done when:** a missed routine or deadline creates a leader deviation on the next scheduled check; each entry names the rule it broke; the page shows when the check last ran.
Tasks: [issue 153](https://github.com/shift-primal/gront-lys-app/issues/153)
