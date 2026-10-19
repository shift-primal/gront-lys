# 0025. Annual plan and executions: rationale

The decision record behind [index.md](index.md). `/develop` reads index.md; this file explains why.

## Context

The faglig leder's central legal duty is to guide and control every teacher in every stage and course they teach, to set out each year in a plan how much and what that guidance and control will be, and to document in writing what was done (tof § 6-6 (1) c, (2)). Statens vegvesen checks at inspections that the plan exists and that the follow up is documented, and its 2009 reading asks for named teachers, rough timing (a month for new teachers, a half year for established ones), the content, how the work is done, and a dated record with concrete content of each guidance or control. The faglig leder must do the work in person. Until now Grønt Lys holds none of this: the readiness board (spec 0022) explicitly left the annual plan out for lack of data.

The plan is a different shape from the cases the product already models. A case is one thing that happens and moves through steps; a plan is a yearly list of many small planned items per teacher, each due in a period, each later carried out zero or more times. The questions asked of it are list questions: which lines are overdue today, which teachers have no line this year, what is planned for this teacher, how many were carried out. Those must run as plain queries, feed the readiness board and Innboks, and later the year wheel (#45) and the archived report (#33).

Trust matters as much as structure. Statens vegvesen does not regulate changes to the plan, but a plan that can be rewritten silently after the fact proves little. The domain research (F-020) chose a lock date after which every change needs a reason. The record of what was done is personal data about an employee (GDPR art. 6 (1) c for the duty itself), so teachers must be able to see what concerns them, and mistakes typed into free text must be removable the way spec 0024 removes them from cases.

Not deciding leaves the first real school without its most important legal document in the product, and keeps a hole in the readiness answer.

## Options considered

### Option 1: The plan as a case

One `annual_plan` case per year on the existing case spine, lines as a document section (or entries), executions as entries, the lock rule as a type rule.

**Pros**:
- Reuses the timeline, redaction, versions, notify and permissions as they are.
- No new tables or guards.

**Cons**:
- Lines inside a JSON section cannot be queried per teacher or per due date without unpacking JSON in every list; spec 0003 says anything a list or check filters on goes on the spine, never inside a section.
- A section save versions the whole plan, so two edits to different lines conflict, and the history is a snapshot of all lines per save instead of a change per line.
- Case visibility (owner, people, audience) does not fit "a teacher sees their own lines of a shared plan".

### Option 2: Plan tables beside the case model, with an append only history (chosen)

`annual_plan`, `plan_line`, `plan_execution` as typed tables, and `plan_event` as their history, guarded in the database like `case_event`.

**Pros**:
- Every question is a plain indexed query: overdue lines, teachers without a line, a teacher's own lines.
- Versions per line, so edits to different lines never conflict.
- RLS can say exactly "the leader sees all, a teacher sees their own lines", without the case visibility function.
- Executions can reference a hospitering case with a real foreign key and a unique rule.

**Cons**:
- A second append only history and redaction path beside the case timeline, with its own trigger and catalog checks.
- The plan's history is not in the school log until spec 0016 adds it.

### Option 3: Each plan line as its own case

A `plan_line` case type: one case per teacher and period, executions as entries, the lock rule in the type.

**Pros**:
- Each line gets a full case page, timeline and inbox item for free.
- Overdue lines would reach the inbox through the existing due date logic.

**Cons**:
- A school with 15 teachers gets 30 or more cases a year that crowd every case list, count and reference series.
- The year, the lock date, the method text and closing the year have no home (they belong to the plan, not to a line).
- Case visibility rules (owner, deputy areas, audiences) would need a special case for every line.

## Rationale

Option 2 fits the shape of the duty. The plan is a list to query, not a story to tell, and the forces that matter (overdue lines for Innboks, teachers without a line for the readiness board, a teacher's own view for GDPR access, the year wheel and the PDF report later) are all list questions over typed columns. Option 1 hides exactly those columns inside JSON, which spec 0003 forbids for anything a list filters on, and turns every line edit into a whole plan version. Option 3 gives each line a case page nobody needs and floods the case lists, while still leaving the plan level facts homeless.

The price of Option 2 is a second history. We keep it small by copying the proven case timeline rules rather than inventing new ones: append only in a trigger that binds every role, redaction as the single allowed change, `clock_timestamp()` order, events written in the same transaction as the change. The lock date with reasons gives the inspector's trust without freezing a plan that real life will change, and withdrawing instead of deleting keeps the record honest when the leader makes a mistake.

The teacher's confirm, the medansvarlig as "present" rather than a second registrar, and the rule that only a hospitering with the faglig leder present ticks a line, follow Statens vegvesen's reading that the faglig leder does this work in person and holds the main responsibility even where a medansvarlig takes part (tof § 6-6 (5)). Kasper chose each of them on 2026-10-19.

The readiness gap is per person rather than a separate "no plan" gap, because the board has no school level list (spec 0022 shows a missing leader on each class for the same reason), and "every teacher lacks a line" says the same thing as "there is no plan" while pointing at the fix.
