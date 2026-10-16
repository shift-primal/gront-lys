# 0021. TEA deviations: rationale

Back to [the spec](index.md).

## Context

F-047 to F-049 describe TEA deviations: mandatory training registered wrong, or not at all, in TSK-registeret. A teacher or office member reports one quickly, with a pseudonymous student reference. The reporter gets a receipt but no access to the handling. The faglig leder works it one step at a time (triage, investigate, correct, notify, verify, close), and each step shows only its own fields. A "days left" chip tracks the four day rule in tof § 7-6 (1).

The forces:

- The case spine and the hooks from specs 0018 to 0020 carry most of it.
- The law is thin. It sets the four day rule and puts the duty on the faglig leder, and says nothing on how to correct or whether to notify. The design must not present the product's judgement as law.
- Student data must stay minimal.
- "Each step shows only its own fields" must hold on the server, not only in the UI.

## Options considered

### Option 1: a declared type, one document section per step, written only at its step; the deadline as the due date (chosen)

**Pros**:
- The inbox, badges and sorting already work on due dates, so the chip is free.
- Step-locked sections give an ordered record with one small rule.
- The faglig leder's sole right to verify uses `stepMovers`, already designed in 0019.

**Cons**:
- Three registry additions: `sectionSteps`, `derivedDue` and the `faglig_leder` audience.
- Fixing an earlier step means sending the case back.

### Option 2: one big document section, with the UI hiding fields by step

**Pros**: no new rule.
**Cons**: the server would accept any field at any step, so the order is not enforced, and the record shows what is current, not what was decided at each step.

### Option 3: the four day deadline as its own column and job

**Pros**: the due date stays free for a manual deadline.
**Cons**: it is a new column, a new badge and new inbox sorting. A TEA case has no other natural deadline.

## Rationale

Kasper's picks (2026-10-16), with the runner up in brackets:

- **Calendar days, with the training day as day 0** [working days]. This is the safest reading per the faglig leder agent. It is not confirmed with Statens vegvesen, so it is marked as judgement in the help text and kept in one function.
- **The school's elevnummer** [the TSK number, or free text]. It is the minimal reference the school already holds (§ 5-5 (2)), and the field takes digits only, so a name cannot go in.
- **The faglig leder verifies and closes, and a deputy for the area may do the rest** [any leader of the case closes]. This follows § 6-6 (1) k: the duty stays with the faglig leder, while the work may be delegated.

Decided in the spec, with the runner up in brackets:

- The error type is the case category [its own field], so the shared filter from 0018 works.
- The title is built by the server [typed], so no name ends up in a title everyone sees.
- "Not reportable" is recorded as the leader's judgement with a reason [as a legal outcome], because the law sets no notify duty.
- `reportTiming` is computed and stored on the server [computed on read], per F-048's "computes and stores", and `unknown` when there is no report date [guessing].
- "Ikke en TEA-feil" ends in cancel with a reason [a close], since there was nothing to close.
- The final report is shared with the reporter one entry at a time [a document with a share flag], which reuses the entry sharing from 0018.
- The second deadline (before the next stage starts) is a hint, not a computed deadline [a "next stage starts" date field], since the school does not record it elsewhere.

## Cross check

Pending.
