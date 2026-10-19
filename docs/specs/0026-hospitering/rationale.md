# 0026. Hospitering: rationale

The decision record behind [index.md](index.md). `/develop` reads index.md; this file explains why.

## Context

The faglig leder must guide and control every teacher in person (tof § 6-6 (1) c, Statens vegvesen 2009), and sitting in on a lesson is the most direct way to do it. Schools also use observation between colleagues as quality work. Either way, an observation of an employee is personal data and an assessment, so each person's voice must stay their own, the observed teacher must be able to answer, and few people should see it. The result must be able to tick the teacher's line in the annual plan ([spec 0025](../0025-annual-plan/index.md)) when, and only when, the faglig leder was there.

## Options considered

### Option 1: A case type on the existing spine (chosen)

A `hospitering` declaration with sections per voice, flow roles for the people, and a call into the plan.

**Pros**:
- Lists, inbox, links, redaction, versions and permissions already exist; spec 0003 and spec 0004's fixture planned for exactly this type.
- Per section writers give "each voice writes only its own part" without new code.

**Cons**:
- Three registry additions, and inbox reasons that read which sections are saved, which costs the inbox query a little more.

### Option 2: Observations as executions on the plan only

Record an observation as a `plan_execution` with longer text fields, no case.

**Pros**:
- No case type; the plan holds everything.

**Cons**:
- No place for the teacher's reflection, corrections or a joint closing, no inbox items per voice, no links to follow ups, and no home for collegial observation, which never belongs on the leader's plan.

### Option 3: A separate hospitering table outside the case model

**Pros**:
- Free to shape exactly as F-045 describes.

**Cons**:
- Duplicates the timeline, permissions, people, inbox and list, and falls outside spec 0004's RLS, as spec 0020 rejected for meetings.

## Rationale


The plan is a list and lives in tables (spec 0025), but a hospitering is one event with several voices and a lifecycle, which is exactly what the case model was built for: spec 0003 named hospitering as a case type from the start, and spec 0004's AC-17 fixture already encodes its writers. Building it as a declaration costs one type file, three small registry flags and a values migration, and every list, inbox, link, redaction and permission rule comes for free.

The variant as category, rather than a section field, lets lists and the inbox filter on it as spec 0003 requires. Flow roles keep "exactly one observed" true without a general person limit feature. `orReason` turns "closing needs the joint closing or a reason" into a reusable rule instead of a special case in `changeStep`. Each of Kasper's picks narrows the type toward the legal reading (only the leader's own counts, never a whole staff audience) or toward GDPR (the observed teacher reads the comment about them).
