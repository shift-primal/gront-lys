# 0025. Annual plan and executions: one plan per calendar year with a line per teacher and period, every guidance or control recorded on its line, and a history an inspector can trust

**Date**: 2026-10-19
**Status**: Proposed

## Summary

The faglig leder must make a yearly plan for guiding and controlling every teacher, and document in writing what was actually done (trafikkopplæringsforskriften § 6-6 (2)). Grønt Lys gets an "Årsplan" page: one plan per calendar year, a line per teacher saying what to guide or check and roughly when (a month, a few months, or a half year), and on each line a record of every guidance or control carried out, with its date, how it was done and what happened. After the lock date (15 January by default) every change to a line needs a reason, and every change lands in a history nobody can edit. Teachers see their own lines and confirm what was recorded about them, the readiness board warns about teachers with no line, Innboks counts overdue lines, and at year end the leader closes the plan with a reason for each line never carried out. It covers scope #23 and #24; hospitering (#25, [spec 0026](../0026-hospitering/index.md)) ticks a line through the same record.

## Legal basis

From the faglig leder agent (2026-10-19), quoting [docs/legal](../../legal/). Law and judgement are kept apart.

- **The plan and the record are law**, tof § 6-6 (1) c and (2): "veilede og kontrollere alle lærere som faglig leder er ansvarlig for, i alle trinn og kurs som den enkelte læreren gir undervisning i" and "Faglig leder skal utarbeide en årlig plan der omfang og innhold i veiledningen og kontrollen ... fastlegges og beskrives. Gjennomført veiledning og kontroll skal dokumenteres skriftlig." The law says neither per teacher, per class, how often, nor calendar or school year.
- **Statens vegvesen's 2009 reading** (guidance, not law, [statens-vegvesen.md](../../legal/statens-vegvesen.md)): the plan names each teacher, what to guide and check, and roughly when; a new teacher at least to the month, an established one can be per half year; "Selv de beste lærere skal imidlertid ha en viss oppfølging årlig"; the plan also explains how guidance and control are done ("redegjøre for hvordan"), which may be general; each completed guidance or control is documented "med dato i tillegg til konkret informasjon om hva som har foregått"; leader and teacher may "kvittere ut" together (a suggestion). The faglig leder does it in person, never by video, never handed to other staff or a consultant; in AM146, A1, A2 and A the medansvarlig takes part in most of it (tof § 6-6 (5) adds T; "Faglig leder har likevel hovedansvaret").
- **Inspection**, tof § 5-11 (5): the faglig leder must show the documents on demand, and Statens vegvesen may ask for a dated printout signed by the faglig leder. That printout is #33 (F-063), not this spec.
- **Not regulated**: frequency, calendar versus school year, changing the plan during the year, keeping a change log, the teacher's right to comment, and how long the record is kept. Every one of those here is a product choice, and the UI never calls it law.
- **Personal data**: the plan and the record rest on GDPR art. 6 (1) c (the duty in § 6-6 (2)). The teacher has the right of access (art. 15), so they see their own lines. Evaluative notes beyond the minimum need art. 6 (1) f; the free text hint keeps notes to what was done.

## Requirements

**User stories**:
- As a faglig leder, I want a plan per year that names each teacher, what I will guide or check, and roughly when, so that I meet tof § 6-6 (2) and can show it at an inspection.
- As a faglig leder, I want to record each guidance or control on its line with date, method and content, so that the written documentation exists the moment the work is done.
- As a faglig leder, I want changes after the lock date explained and kept, so that an inspector can trust the plan was not rewritten afterwards.
- As a faglig leder, I want to be warned about teachers with no line and lines that are overdue, so that nobody is left without follow up for a year.
- As a teacher, I want to see what is planned for me and confirm what was recorded, so that I can prepare and the record carries both our names.

**Acceptance criteria** (the contract):
- **AC-1** (create a plan): the active faglig leder sees "Lag årsplan for <år>" on "Årsplan" when the year has no plan: the current Oslo year at any time, and the next year from 1 November. The dialog asks "Låsedato" (default 15 January of that year, a date inside the year; hint "Etter låsedatoen må hver endring begrunnes. Planen låses aldri helt.") and "Slik gjennomføres veiledning og kontroll" (optional at create, 1 to 4000, hint "Beskriv generelt hvordan du veileder og kontrollerer, for eksempel for nye og erfarne lærere. Statens vegvesen ber om det."). A second plan for the same year returns `plan_exists` ("Det finnes allerede en årsplan for <år>"). One transaction writes the plan, the kept suggested lines (AC-2) and their events, with the form's id as the idempotency key.
- **AC-2** (suggested lines): the create dialog lists suggestions as a checklist, all ticked: each line of last year's plan that was not removed and whose teacher is still an active member in `planRoles` (`teacher`, `deputy_lead`), moved one year with the same months, kind, class, topic and purpose (`source` `last_year`); then, for each active member in `planRoles` with no suggestion yet, one line: purpose `new_teacher` "Ny lærer" with the month after `teacher_profile.employed_from` as its period when that date is within the twelve months before 1 January of the plan year or inside the plan year (January when earlier), else purpose `routine` "Rutine" for "1. halvår" (`source` `new_teacher` or `by_hand`). The faglig leder never gets a line. Unticked suggestions are not written. With no suggestions the dialog says "Ingen forslag. Du legger til linjer etterpå."
- **AC-3** (a line): "Legg til linje" asks "Lærer" (an active member in `planRoles`, required), "Hva" (`guidance` "Veiledning", `control` "Kontroll", `both` "Veiledning og kontroll", required), "Klasse" (optional, a currently offered class), "Hva det gjelder" (1 to 200, hint "For eksempel trinn 3, kjøring i by, eller sikkerhetskurs på bane"), "Når" (a month, "Fra måned" and "Til måned", or "1. halvår" or "2. halvår", always inside the plan year; stored as `period_start` the first day and `period_end` the last day), "Formål" (`routine` "Rutine", `new_teacher` "Ny lærer", `follow_up` "Oppfølging", `other` "Annet", required) and "Kommentar" (optional, 1 to 1000). The line's due date is `period_end`. Every free text field (topic, comment, method, notes, reasons, gap reasons) shows spec 0018 AC-12's hint.
- **AC-4** (lock date): while today (Oslo) is on or before `lock_on`, adding, changing and removing a line needs no reason. From the day after, each needs a non blank reason ("Hvorfor endres planen?", 1 to 1000), else `reason_required`; the reason is stored on the event. "Endre låsedato" is offered only while today is on or before `lock_on`, to a date inside the year that is not before today (`lock_in_past`). Executions never need a reason: they are the record, not the plan.
- **AC-5** (history): every write to a plan, line or execution writes one `plan_event` in the same transaction with its kind, the changed values as `{ from, to }` per field (or the full new line or execution), the reason when given, the actor and the time. Each line shows "Historikk" inline (who, when, what changed, why). `plan_event` refuses UPDATE and DELETE on every role, the owner included, except an exact redaction by the faglig leder (spec 0003 AC-8's rule: `redacted_at`, `redacted_by_member_id`, `redaction_reason` set, the free text in `body` and `reason` nulled) and the owner's purge. "Fjern innhold" (spec 0024's dialog, step up) is offered on history lines with free text. A current value is changed by an ordinary edit first.
- **AC-6** (remove a line): "Fjern linje" sets `removed_at` (with a reason after the lock); a line with a counted execution returns `line_has_execution` ("Linjen har en registrert gjennomføring. Trekk den tilbake først."). Removed lines show under "Fjernede linjer" with their history and are never overdue, never suggested and never asked for a gap reason.
- **AC-7** (record an execution): "Registrer gjennomført" on a line (the active faglig leder only) asks "Dato" (not after today: `date_in_future`; inside the plan year: `date_outside_year`), "Hvordan" (`lesson_observation` "Hospitering i timen", `conversation` "Veiledningssamtale", `records_review` "Gjennomgang av elevdokumentasjon", `other` "Annet"), "Hva ble gjort" (1 to 4000, hint "Skriv konkret hva dere gikk gjennom. Faglig leder må være til stede, video holder ikke.") and "Medansvarlig til stede" (optional; offered only when the line's class has a `licence_class.deputy_area`, listing that area's current holder). `performed_by_member_id` is the actor. A line counts as carried out while it has at least one execution not withdrawn, and shows "Gjennomført <n> ganger" with each execution's date, method, note, who performed it and who was present.
- **AC-8** (withdraw): "Trekk tilbake" on an execution (the active faglig leder) needs a reason (1 to 1000) and sets `withdrawn_at` and `withdrawn_reason`. The execution stays on the line struck through with "Trukket tilbake: <grunn>", no longer counts, and cannot be confirmed. Withdrawing twice is an empty change.
- **AC-9** (from a hospitering): `countHospitering` writes an execution with `hospitering_case_id`, method `lesson_observation`, `done_on` the case's due date, the note the faglig leder confirms (prefilled from the case's purpose) and `co_present_member_id` the second observer when that is the line class's area holder. It refuses with `invalid_hospitering` unless the case is a closed `hospitering` of category `leader`, the active faglig leder is one of its `observer` people, its `observed` person is the line's teacher, and its date is inside the plan year; a case already counted on any line (not withdrawn) returns `hospitering_counted`. The execution shows the case reference, linked for readers who see the case. [Spec 0026](../0026-hospitering/index.md) AC-7 calls it.
- **AC-10** (teacher confirms): on a teacher's own line, each execution not withdrawn and not yet confirmed shows "Bekreft at dette stemmer". Confirming sets `teacher_confirmed_at` to the server's time and writes `execution_confirmed`; again is an empty change; a withdrawn one returns `execution_withdrawn`. The faglig leder sees "Bekreftet av <navn> <dato>" or "Ikke bekreftet". The line counts as carried out without it. Confirming works on a closed plan too.
- **AC-11** (what teachers and medansvarlige see): "Årsplan" is in the main navigation for `faglig_leder`, `deputy_lead` and `teacher`, never `office` (`not_found`). A teacher or deputy lead sees "Min plan": the plan's year, lock date and method text, their own lines that are not removed (period, kind, class, topic, purpose, comment, status, gap reason) with each line's executions and history, and under "Der du var med" the executions that name them present (date, method, note, the teacher's name and the line's topic). They read nothing else of the plan and write only AC-10's confirm. With no plan or no line they see "Du har ingen linjer i årsplanen for <år>."
- **AC-12** (status and overdue): `lineStatus(line, executions, teacher, today)` in core gives `removed`, `left` (the teacher is deactivated or their profile is `left`), `done` (a counted execution), `overdue` (`period_end` before today, Oslo), else `planned`. An overdue line shows spec 0007's badge as "<n> dager forsinket" (`daysLeft`). A `left` line shows "Sluttet" and is never overdue. A closed plan shows no overdue badge.
- **AC-13** (the plan page): `/s/<slug>/arsplan` with `?ar=<år>` (default the current Oslo year; a year with no plan offers AC-1 to the faglig leder). The faglig leder sees the year switcher (every year with a plan, plus the current and, from 1 November, the next), the lock date with "Låst" or "Åpen for endringer til <dato>", the method text with "Endre", counts ("<n> linjer", "<n> gjennomført", "<n> forsinket"), filters "Lærer" and "Status" (`alle`, `forsinket`, `ikke_gjennomfort`, `gjennomfort`) in the URL, and the lines grouped by teacher (family name order), each row showing period, kind, class, topic, purpose and status. Teachers with no line show under "Uten linje" with "Legg til linje" prefilled. It works at 390px and by keyboard.
- **AC-14** (readiness gap): `readiness` (spec 0022) gains a yellow person gap `plan_line_missing` ("Har ingen linje i årsplanen for <år>", rule `tof_6_6_2`) for each active member in `planRoles` (not deactivated, profile not `left`) with no line that is not removed in the current Oslo year's plan, whether or not that plan exists. Its fix is a link to `/arsplan?ny=<memberId>`, which opens "Legg til linje" for that teacher (or "Lag årsplan" first when the year has no plan). `ReadinessFacts` gains the current year's plan lines (member ids only).
- **AC-15** (Innboks lines): the faglig leder's Innboks shows, beside the readiness summary, "<n> linjer i årsplanen er forsinket" linking to `?status=forsinket` (nothing at zero), from the same `lineStatus`. A teacher or deputy lead with executions on their own lines that are neither withdrawn nor confirmed, in a plan for this year or last year, sees "Du har <n> gjennomføringer å bekrefte" linking to "Min plan". Real inbox items wait for #29.
- **AC-16** (close the year): from 1 December of the plan year (Oslo), the faglig leder sees "Avslutt året". Earlier it returns `too_early`. The dialog lists every line that is `planned` or `overdue` and asks "Hvorfor ble den ikke gjennomført?" (1 to 1000) for each (`gap_reason_required`); `left` and `removed` lines are listed as information only. Closing writes the gap reasons, `closed_at`, `closed_by_member_id` and `plan_closed` in one transaction. On a closed plan every write returns `plan_closed`, except AC-10's confirm, redaction and "Åpne året igjen" (the faglig leder, a reason, `plan_reopened`, clears `closed_at`; gap reasons stay and can be edited).
- **AC-17** (permissions): school actions `plan.read` (`faglig_leder`, `deputy_lead`, `teacher`), `plan.manage` (`faglig_leder`) and `plan.confirm` (`deputy_lead`, `teacher`) join spec 0004's matrix and its table test. RLS backs it: the faglig leder reads every row of the four tables; anyone else in `planRoles` reads `annual_plan`, the `plan_line` rows with their own `member_id`, the `plan_execution` rows on those lines or naming them as `co_present_member_id`, and the `plan_event` rows of their own lines. Only the active faglig leder inserts and updates (policies on the school's active leader, as the teacher card tables in migration 0021), except the line's teacher updating only `teacher_confirmed_at` (a guard trigger, as `teacher_profile_app_guard`). `performed_by_member_id` must be the acting member (`app_confirmer_is_actor`). The app role has no DELETE on any of them. A closed school is read only.
- **AC-18** (conflicts and repeats): plan and line writes carry `expectedVersion` (`stale` with the current values, writing nothing); adding a line or an execution uses the form's id, so a repeat returns the first result and the same id for something else returns `id_conflict` (spec 0003 AC-11). A refused write writes nothing. Each write sends `pg_notify('school_events', …)` with the school id, kind `plan` and the plan id only.
- **AC-19** (retention): the four tables join `purgeOrder` (spec 0024) children first; a pseudonymised leaver's lines and executions stay with the member id. Nothing else is deleted before the school purge (the five years of spec 0024 are a product choice).

## Decision

**Chosen option**: Option 2, four plan tables beside the case model, with an append only history guarded like the case timeline.

- **Tables** (migration `0035_annual_plan.sql`, all `schoolTable` with forced RLS, open school rules and composite FKs): `annual_plan`, `plan_line`, `plan_execution`, `plan_event` as in *Feature design*. Generated CHECKs from core's value lists (`planLineKinds`, `planPurposes`, `planLineSources`, `executionMethods`, `planEventKinds`).
- **Core** (`packages/core/src/planning/`, exported as `@gront-lys/core/planning`): values, `planPeriod` (month, month range, half year to dates and back; due date), `suggestLines`, the plan actions (`createPlan`, `savePlanMethod`, `moveLock`, `addLine`, `changeLine`, `removeLine`, `addExecution`, `countHospitering`, `withdrawExecution`, `confirmExecution`, `closePlan`, `reopenPlan`, `redactPlanEvent`), each `(state, input, ctx)` with `ctx = { now, actor }` returning `Result<PlanChange, PlanError>` and never writing; `lineStatus`, `overdueLines`, `planRoles`. The readiness gap goes in `packages/core/src/readiness/`.
- **DB** (`packages/db/src/schema/plan.ts`, `packages/db/src/plans.ts`): `readPlan` (the leader's whole plan), `readMyPlan` (a member's own lines and present executions), `planYears`, `loadPlanForUpdate` (row lock on the plan, then the lines), `applyPlanChange`, `overdueLineCount`, `unconfirmedCount`, `planLineMembers` (for readiness). Each helper runs core's check before its first write.
- **Server functions** (`apps/web/src/features/planning/server.ts`, `schoolInput` and `schoolHandler`): `getPlan`, `getMyPlan`, `planSuggestions`, `createPlan`, `savePlanMethod`, `movePlanLock`, `addPlanLine`, `changePlanLine`, `removePlanLine`, `addPlanExecution`, `withdrawPlanExecution`, `confirmPlanExecution`, `closePlan`, `reopenPlan`, `redactPlanEvent` (step up), `planSummary`. `countHospitering` is called by spec 0026's server function.
- **Web**: route `apps/web/src/routes/s/$schoolSlug/arsplan/`, the plan page, "Min plan", the line, execution, close and lock dialogs, the Innboks lines in `features/planning/summary.tsx`, Paraglide keys `plan_*`.
- **Picks** (Kasper, 2026-10-19): only guidance or control with the faglig leder present ticks a line; calendar year; warn on the board and the plan for a teacher with no line; the teacher confirms but the line counts without it; only the faglig leder registers, naming the medansvarlig as present; teachers see their own lines; overdue lines as an Innboks summary until #29; periods as a month, a month range or a half year; close from 1 December; a medansvarlig sees own lines and executions naming them.
- **Decided in the spec**: an execution made by mistake is withdrawn with a reason, never deleted; the lock date only moves before it passes; lines of a teacher who left are `left`, never overdue and never asked for a gap reason; suggestions come from last year's plan and `employed_from` (frequency rules are #39); the faglig leder never gets a line; the history allows redaction as the case timeline does; the readiness gap is per person, so a missing plan shows on every teacher instead of a separate school gap.

### Milestones

Tests cite these build plan tasks. Build after #13's last milestone frees the migration lane, and before spec 0026's migration.

1. Thin thread: migration 0035 with all four tables, core values, periods and the plan actions for create (no suggestions), add line and record an execution; the plan page for the faglig leder with one line and its execution; school actions and RLS; a demo plan in the seed (AC-1, AC-3, AC-7, AC-13, AC-17, AC-18, AC-19).
2. Lock, history and suggestions: lock date and reasons, change and remove, "Historikk" inline with redaction, the method text, suggested lines (AC-2, AC-4, AC-5, AC-6).
3. Teachers, confirm and warnings: "Min plan" and "Der du var med", confirm, withdraw, status and overdue badges, the Innboks lines, the readiness gap and its prefilled fix, `countHospitering` (AC-8 to AC-12, AC-14, AC-15).
4. Close the year: the close dialog with gap reasons, reopen, the frozen plan, e2e and axe at 390px (AC-16).

## Feature design

**Data model sketch**:

| Table | Columns | Constraints |
|---|---|---|
| `annual_plan` | `id` uuid, `school_id`, `year` smallint, `lock_on` date, `method` text null (1 to 4000), `closed_at` timestamptz null, `closed_by_member_id` uuid null, `version`, `created_at`, `updated_at` | `annual_plan_year_unique (school_id, year)`; CHECK `year between 2020 and 2100`; CHECK `lock_on` inside `year`; CHECK closed columns both set or both null; FK closer to `member` |
| `plan_line` | `id` uuid, `school_id`, `plan_id`, `member_id`, `kind` text, `class_code` text null, `topic` text (1 to 200), `period_start` date, `period_end` date, `purpose` text, `source` text, `comment` text null (1 to 1000), `removed_at` timestamptz null, `gap_reason` text null (1 to 1000), `version`, timestamps | FKs `(school_id, plan_id)` to `annual_plan`, `(school_id, member_id)` to `member`, `class_code` to `licence_class`; CHECKs from the value lists; `period_start` is a first of month, `period_end` a last of month, `period_start <= period_end`; index `(school_id, plan_id, member_id)` and `(school_id, member_id)` |
| `plan_execution` | `id` uuid, `school_id`, `line_id`, `done_on` date, `method` text, `hospitering_case_id` uuid null, `note` text (1 to 4000), `performed_by_member_id`, `co_present_member_id` null, `teacher_confirmed_at` timestamptz null, `withdrawn_at` timestamptz null, `withdrawn_reason` text null, `version`, timestamps | FKs to `plan_line`, `member` (twice), `(school_id, hospitering_case_id)` to `case_file`; CHECK withdrawn columns both set or both null; CHECK `method = 'lesson_observation'` when `hospitering_case_id` is set; partial unique `plan_execution_hospitering_unique (school_id, hospitering_case_id) where hospitering_case_id is not null and withdrawn_at is null`; index `(school_id, line_id)` |
| `plan_event` | `id` uuid, `school_id`, `plan_id`, `line_id` null, `execution_id` null, `kind` text, `body` jsonb null, `reason` text null, `actor_member_id`, `created_at` (`clock_timestamp()`), `redacted_at`, `redacted_by_member_id`, `redaction_reason` | FKs to plan, line, execution, member; CHECK kind from `planEventKinds`; CHECK `plan_event_reason_required` for `execution_withdrawn` and `plan_reopened` unless redacted; trigger `plan_event_append_only()` (only an exact redaction, every role); index `(school_id, line_id, created_at, id)` |

Relationships: `annual_plan` 1:N `plan_line` 1:N `plan_execution`; `plan_execution` N:1 `case_file` (optional); `plan_event` N:1 plan, and optionally line and execution. Event kinds: `plan_created`, `method_saved`, `lock_moved`, `line_added`, `line_changed`, `line_removed`, `execution_added`, `execution_withdrawn`, `execution_confirmed`, `gap_reason_set`, `plan_closed`, `plan_reopened`. Redactable kinds: `method_saved`, `line_added`, `line_changed`, `line_removed`, `execution_added`, `execution_withdrawn`, `gap_reason_set`, `plan_reopened`.

**State transitions**:
- Plan: `open` (`closed_at` null; before or after `lock_on`) → `closed` (from 1 December) → `open` again by reopen with a reason.
- Line: `planned` → `overdue` (time passes) → `done` (an execution counts); any of these → `removed`; `left` whenever the teacher leaves. Withdrawing the last execution puts a line back to `planned` or `overdue`.
- Execution: counted → withdrawn (final); `teacher_confirmed_at` set once, any time before withdrawal.

**API surface** (server functions, all `schoolInput` plus `schoolHandler`):

| Function | Action key | Key inputs | Key outputs | Key errors |
|---|---|---|---|---|
| `getPlan` | `plan.manage` | `year?` | plan, lines grouped by teacher with status, executions, history, teachers without a line, `today`, `readOnly` | `not_found` |
| `getMyPlan` | `plan.read` | `year?` | plan header, own lines with executions and history, "Der du var med" | `not_found` (office) |
| `planSuggestions` | `plan.manage` | `year` | suggested lines with teacher names | `plan_exists` |
| `createPlan` | `plan.manage` | `id`, `year`, `lockOn`, `method?`, `lines` (kept suggestions) | `{ year }` | `plan_exists`, `invalid_year`, `lock_outside_year` |
| `savePlanMethod`, `movePlanLock` | `plan.manage` | `planId`, `expectedVersion`, value | plan | `stale`, `lock_in_past`, `plan_closed` |
| `addPlanLine` | `plan.manage` | `id`, `planId`, line fields, `reason?` | line | `reason_required`, `member_not_planned`, `period_outside_year`, `invalid_class`, `plan_closed` |
| `changePlanLine`, `removePlanLine` | `plan.manage` | `lineId`, `expectedVersion`, changed fields, `reason?` | line | `stale`, `reason_required`, `line_has_execution`, `plan_closed` |
| `addPlanExecution` | `plan.manage` | `id`, `lineId`, `doneOn`, `method`, `note`, `coPresentMemberId?` | execution | `date_in_future`, `date_outside_year`, `co_present_invalid`, `line_removed`, `plan_closed` |
| `withdrawPlanExecution` | `plan.manage` | `executionId`, `reason` | execution | `reason_required`, `plan_closed` |
| `confirmPlanExecution` | `plan.confirm` | `executionId` | execution | `execution_withdrawn`, `not_found` |
| `closePlan` | `plan.manage` | `planId`, `expectedVersion`, `gapReasons` by line id | plan | `too_early`, `gap_reason_required`, `stale` |
| `reopenPlan` | `plan.manage` | `planId`, `expectedVersion`, `reason` | plan | `reason_required`, `stale` |
| `redactPlanEvent` | `plan.manage`, step up | `eventId`, `reason` | event | `already_redacted`, `not_redactable` |
| `planSummary` | `plan.read` | none | `{ overdue }` for the faglig leder, `{ toConfirm }` for others | none (Innboks skips the line on `not_found`) |

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| every action | today, the plan year bounds, "after the lock date", "from 1 December", overdue | `osloDay(ctx.now)` from the server clock, never the client or the database clock |
| create | suggested lines | last year's `plan_line` rows (not removed), active members in `planRoles` (`member.status`, `teacher_profile.employment_status`), `teacher_profile.employed_from` |
| add line | teacher list, classes | `activeMembers` filtered to `planRoles`; `class_offered` current rows with `licence_class` |
| add execution | "Medansvarlig til stede" options | `licence_class.deputy_area` of the line's class and that area's current `deputy_area_assignment` |
| add execution | `performed_by_member_id` | the acting member (the active faglig leder) |
| count hospitering | `done_on`, `hospitering_case_id`, co present, note prefill | the case's `due_on`, its id, its second `observer` person, its `plan` section's purpose (spec 0026) |
| confirm | `teacher_confirmed_at` | `ctx.now` |
| status | `left` | `member.status = 'deactivated'` or `teacher_profile.employment_status = 'left'` |
| readiness gap | lines per member this year | `planLineMembers(tx, year)` read in `readReadinessFacts` |
| Innboks | counts | `overdueLineCount(tx, today)`, `unconfirmedCount(tx, memberId, years)` |
| history | who and when | `plan_event.actor_member_id`, `created_at`; names from `memberNames` |

**Key invariants**:
- One plan per school and year; a line, its period and its executions are always inside that year.
- After the lock date no line changes without a reason, and every change of any kind leaves a `plan_event` that is never edited except by a redaction.
- Only the active faglig leder registers guidance or control, and each record names who performed it, when, how and what happened.
- A hospitering counts for at most one line, and only a closed leader hospitering with the faglig leder as observer counts.
- An execution is never deleted; a withdrawn one never counts and is never confirmed.
- A closed plan changes only by reopening with a reason (the teacher's confirm and redaction aside).
- A teacher reads only their own lines and the executions naming them; office reads nothing.
- Nothing stored is derived: status, overdue and counts are computed on read from `lineStatus`.

**Security model**: school data under spec 0002's RLS; plan access as AC-17, written once in RLS policies plus the `plan.*` school actions in `can` (no case visibility involved, since a plan is not a case). Personal data: the teacher's name (by member id), what is planned for them and what was done; no health data or student names (the hint on every text field, redaction for mistakes). Compliance scope: GDPR art. 6 (1) c, art. 5 (1) c, art. 15 (the teacher's view). `plan_event` is the audit trail of the plan; adding it to the school log (spec 0016) is a follow up. Logs and notifications carry ids and kinds only.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: create the 2027 plan with last year's lines suggested, record a guidance on a line, the teacher confirms it, close the year with a reason for the one line never carried out, verifies **AC-1**, **AC-2**, **AC-7**, **AC-10**, **AC-16**.
- Lock date: a change on 15 January needs no reason, on 16 January it returns `reason_required`, and with a reason the history shows it, verifies **AC-4**, **AC-5**.
- Failure case: two leaders' tabs change the same line, the second gets `stale` and nothing is written; a repeated execution form returns the first result, verifies **AC-18**.
- Overdue and left: a line ending 31 March is "<n> dager forsinket" on 2 April (Oslo), and shows "Sluttet" once the teacher is deactivated, verifies **AC-12**.
- Hospitering: a collegial or still open case returns `invalid_hospitering`, a second count of the same case `hospitering_counted`, verifies **AC-9**.
- Auth/permission: a teacher reading another teacher's line through a raw query gets zero rows; office gets `not_found` from `getMyPlan`; a teacher's update of anything but `teacher_confirmed_at` fails, verifies **AC-11**, **AC-17**.
- Append only: an UPDATE of a `plan_event` that is not a redaction fails on every role, verifies **AC-5**.
- Readiness: a teacher with no line this year gets `plan_line_missing`; adding a line clears it, verifies **AC-14**.

## Build plan

1. Migration 0035 (`pnpm db:generate` plus a custom part for forced RLS, grants, the policies, the confirm guard trigger, `plan_event_append_only()` and the touch triggers); catalog guard entries (`appendOnlyLogTables`, no app DELETE); the four tables in `purgeOrder`, satisfies **AC-5**, **AC-17**, **AC-19**.
2. Core `planning`: values, `planPeriod`, `planRoles`, `createPlan`, `addLine`, `addExecution` with their errors and tests, satisfies **AC-1**, **AC-3**, **AC-7**.
3. DB `plans.ts`: `readPlan`, `loadPlanForUpdate`, `applyPlanChange` with the replay and version checks and `pg_notify`, satisfies **AC-18**.
4. School actions `plan.read`, `plan.manage`, `plan.confirm` in `schoolActions` and the role table test; server functions `getPlan`, `createPlan`, `addPlanLine`, `addPlanExecution`, satisfies **AC-17**.
5. The plan page for the faglig leder with the create, line and execution dialogs and the navigation item; demo plan in the seed, satisfies **AC-1**, **AC-3**, **AC-7**, **AC-13**.
6. Lock date, change and remove with reasons, "Historikk", redaction, the method text, satisfies **AC-4**, **AC-5**, **AC-6**.
7. `suggestLines` and `planSuggestions` with the checklist in the create dialog, satisfies **AC-2**.
8. "Min plan", "Der du var med", confirm, withdraw, `lineStatus` and the badges, satisfies **AC-8**, **AC-10**, **AC-11**, **AC-12**.
9. `countHospitering` (core and db), ready for spec 0026, satisfies **AC-9**.
10. Readiness gap `plan_line_missing` with its words and the `?ny=` fix; `planSummary` and the Innboks lines, satisfies **AC-14**, **AC-15**.
11. Close and reopen with gap reasons and the frozen plan; Playwright and axe over the plan page, "Min plan" and the dialogs at 390px, satisfies **AC-16**, **AC-13**.

## Consequences

**Positive**:
- The school's documentation of guidance and control (§ 6-6 (2)) exists in one place, per teacher and per year, with dates, content and a trail an inspector can trust.
- Lists, overdue counts and the readiness gap are plain SQL over typed columns.
- Teachers see and confirm their own record, which serves both the "kvittere ut" suggestion and GDPR access.

**Negative / tradeoffs**:
- Four new tables and an append only guard that repeat what the case model already does for cases (timeline, redaction, versions), so two such histories exist.
- The plan's history is not in the school log ("Logg") until spec 0016 adds `plan_event` as a sixth source.
- No real inbox items: overdue lines and confirm requests are summary lines until #29.
- Suggestions ignore frequency rules (#39) and teacher categories, so the leader adjusts more by hand at first.
- The signed, dated printout for an inspection (tof § 5-11 (5)) waits for #33.

**Neutral**:
- `readiness` gains its first gap that reads data outside the people tables.
- A new feature folder `planning` in core, db and web, as AGENTS.md's folder by feature names it.
- Migration 0035 must be the only migration in flight when it merges (the migration lane rule).

## Follow-up

- [ ] Spec 0016 (audit log): add `plan_event` to the "Logg" union as a sixth source, with words for each kind.
- [ ] #33: the annual plan report as an archived PDF, dated and marked for the faglig leder's signature (tof § 5-11 (5)).
- [ ] #29: overdue lines and confirm requests as real inbox items, replacing AC-15's summary lines.
- [ ] #39: suggestions from minimum frequency rules, and a warning when a teacher passes their interval.
- [ ] #45: the year wheel reads plan lines by `period_end`.
- [ ] #44: how an access request exports a teacher's lines, executions and history.
- [ ] #51: a faglig leder handover keeps the plan; the new leader inherits it, and `performed_by_member_id` keeps the old leader's id.
- [ ] Ask Statens vegvesen whether the 2009 reading still applies, and whether a calendar year plan is what inspections expect.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
