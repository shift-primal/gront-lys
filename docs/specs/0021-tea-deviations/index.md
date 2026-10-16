# 0021. TEA deviations: a step by step case type for training registered wrong in TSK, with the four day deadline as a chip, a numeric student reference, and the faglig leder verifying and closing

**Date**: 2026-10-16
**Status**: Accepted

## Summary

A TEA deviation records mandatory training that was registered wrong, or not at all, in TSK-registeret. Any member reports one in a short form. The form takes the school's elevnummer, never a name, plus the training date, what is wrong and the likely cause. The case title is built from the error type, the class and the training date, so the elevnummer never shows outside the report. The reporter gets a receipt and sees their report and its status, but nothing of the handling, not even the reasons given for moving or cancelling the case.

The faglig leder, or a deputy lead for the class's area, works the case one step at a time: triage, investigate, correct, notify. Each step shows only its own fields, earlier steps are read only, and a move needs that step's section saved since the case last came to the step. Only the faglig leder verifies the correction in TEA, closes the case, and writes the final report; a case waiting for that check lands in the faglig leder's inbox as "Til kontroll". When the error means the training is still unreported, the four day reporting deadline (tof § 7-6 (1)) is the case's due date, derived and never typed, so it shows as a "days left" chip on the list and in the inbox. Grønt Lys computes and stores, on the server, whether the training was reported late and whether it was corrected late.

Builds on [spec 0018](../0018-general-deviations/index.md) (category, `sectionRequired`, `listCases`, section and entry server functions), [spec 0019](../0019-follow-ups/index.md) (`stepMovers`, `step` on `CaseTarget`, `spawns`, the "Til kontroll" inbox reason) and [spec 0020](../0020-meetings/index.md) (`stepCheck`). Build it after #22, or bring those hooks with it if built earlier.

## Legal basis

From the faglig leder agent, quoting [docs/legal](../../legal/). Law and judgement are kept apart.

- **Four day rule, tof § 7-6 (1).** "Opplæringen må være innmeldt senest fire dager etter at den er gjennomført." The clock starts the day the training was done. The law does not say calendar or working days, or whether the training day counts.
  - Judgement: this spec uses calendar days with the training day as day 0, so the deadline is the training date + 4, and it does not roll over a weekend or public holiday. This is a cautious (early) reading, a "forsiktig frist". It is not confirmed with Statens vegvesen, and the UI says so in its help text.
- **Second deadline, same paragraph.** Each stage's mandatory training must be reported before the next stage's mandatory training starts. Class S training done over a short time may be reported in one batch. Grønt Lys does not know when the next stage starts, so it shows both as hints and computes neither.
- **No correction or notify duty.** There is no explicit duty to correct in TSK, to notify Statens vegvesen, or to tell the student, and no correction deadline. The nearest rules are § 6-6 (1) k ("sørge for innmelding"), § 5-5 (2) ("ajourføres umiddelbart") and GDPR art. 5 (1) d.
  - Judgement: "Not reportable" is the faglig leder's own judgement and is recorded as such, never as a legal finding. Measuring a late correction against the same four days (AC-6) is a product choice, not a legal deadline.
- **Who.** § 6-6 (1) k puts the duty on the faglig leder ("sørge for", not do personally). A deputy (faglig medansvarlig, § 6-6 (5)) may do the work by delegation, and the responsibility stays with the faglig leder.
  - Judgement: the faglig leder verifies, closes and writes the final report; a deputy may do the rest.
- **Personal data.** No fødselsnummer (pol § 12, GDPR art. 5 (1) c and art. 25). The student is referred to by the school's elevnummer (§ 5-5 (2)). A pseudonymous reference is still personal data (art. 4 nr. 5).
- **Retention.** Not regulated for these records. Five years, like the student register (§ 5-5 (4)), would be an analogy; it is decided with the retention work, not here.

## Requirements

**User stories**:
- As a teacher or office member, I want to report a TSK registration error in under a minute without writing the student's name, so that the faglig leder learns about it at once.
- As the reporter, I want a receipt and to see that my report is being handled, without seeing the investigation.
- As a faglig leder, I want to work a TEA deviation one step at a time, seeing only that step's fields, so that nothing is skipped and the record reads in order.
- As a faglig leder, I want the four day deadline in front of me on the list and in the inbox, so that I correct an unreported training before it is late.
- As a faglig leder, I want to record whether I judged the error reportable to Statens vegvesen, and why, so that the judgement can be shown later.

**Acceptance criteria** (the contract):
- **AC-1** (type): a `tea_deviation` case type, prefix `TEA`, label "TEA-avvik". Its steps:
  - `reported` (new, "Meldt") → `investigating` (in progress, "Undersøkes") → `correcting` (in progress, "Rettes i TSK") → `notifying` (in progress, "Varsling") → `verifying` (in progress, "Kontrolleres i TEA") → `closed` ("Lukket").
  - `verifying` → `correcting` ("Send tilbake", reason required).
  - `cancelled` ("Avbrutt"). Reopen goes to `reported` for a case cancelled at `reported` (at triage), and to `correcting` for every other case (AC-7).

  Fields: title `derived` (AC-2), due `derived` (AC-5), severity `optional`, class `required`, category `required`. The categories are the error types, and the error type is stored only in `category`: `not_registered` "Ikke meldt inn", `wrong_date` "Feil dato", `wrong_course` "Feil kurs eller trinn", `wrong_student` "Registrert på feil elev", `wrong_teacher` "Feil lærer", `wrong_class` "Feil klasse", `duplicate` "Registrert dobbelt", `other` "Annet". Person roles: `reporter`, `affected`. `creators`: every role. `defaultOwner`: `faglig_leder`. `defaultAudience`: `standard`. `spawns`: `['follow_up', 'meeting']`.
- **AC-2** (report form): "Meld TEA-avvik" (from the inbox's create menu, and from a teacher card with that teacher prefilled) asks:
  - "Elevnummer" (required, 1 to 9 digits, `student_reference_invalid` "Skriv elevnummeret, bare tall", hint "Skolens elevnummer. Ikke navn eller fødselsnummer."). Eleven digits, the length of a fødselsnummer, is always refused.
  - "Klasse" (required).
  - "Hva er feil?" (required, AC-1's error types; it sets the case's `category` and is not stored in the section).
  - "Når ble opplæringen gjennomført?" (required date, not after today: `date_in_future`).
  - "Lærer som hadde opplæringen" (optional, `activeTeachingMembers`).
  - "Kurs eller opplæring" (optional, 1 to 200, hint "For eksempel trinn 2, sikkerhetskurs på bane").
  - "Når ble feilen oppdaget?" (required, default today, not after today, not before the training date: `date_before_training`, "Datoen kan ikke være før opplæringen").
  - "Hvor ble feilen oppdaget?" (`reporting` "Ved innmelding", `tea_check` "Ved kontroll i TEA", `svv_notice` "Melding fra Statens vegvesen", `other` "Annet").
  - "Når ble opplæringen meldt inn i TSK?" (optional date, not after today, not before the training date). Not shown, and refused with `tsk_date_not_allowed`, when the error type is `not_registered`.
  - "Registreringstype" (`ordinary` "Vanlig", `backfill` "Historisk etterregistrering", default ordinary).
  - "Mulig årsak" (optional: `human_error` "Menneskelig feil", `missing_routine` "Manglende rutine", `misread_rules` "Misforstått regelverk", `system_error` "Feil i internt system", `transfer` "Overføring fra annen skole", `svv_notice` "Melding fra Statens vegvesen", `unknown` "Ukjent").
  - "Beskrivelse" (optional, 1 to 4000).

  Every free text field in every section of this type carries spec 0018 AC-12's hint (no health information, no names). The title is "<feiltype>, <klasse>, <opplæringsdato>", for example "Ikke meldt inn, B, 01.10.2026". The edge builds it with Paraglide at create, and core only validates it as any title. The elevnummer is never in the title. The title is `derived`: `changeTitle` on this type returns `field_not_allowed`, and `can` and `allowedActions` do not offer it. A later change of class or error type does not rebuild it.

  The case, its reporter and the `report` section are written in one transaction, with the form's id for repeats (spec 0003 AC-11). The create writes `report` on the reporter's behalf, bypassing the section's writers; that is the only write a reporter makes. The due date comes from `derivedDue` (AC-5), and a create input with a due date returns `field_not_allowed`. When the school has no active faglig leder, the create returns `no_owner` ("Skolen har ingen aktiv faglig leder. TEA-avvik kan ikke meldes før skolen har det.") and never falls back to the reporter as owner.
- **AC-3** (receipt): after saving, the reporter sees "Takk, TEA-avviket er meldt." with the reference and "Faglig leder følger det opp." The reporter keeps read access to the spine (status, dates), their `report` section, and the final report entries the faglig leder shares with them (AC-9), and to nothing else. The `report` section's readers are `leader`, `owner` and `reporter`; it is written at create and then only by leaders and the owner at `reported` and `investigating` (AC-4).
- **AC-4** (one step at a time): the registry gains `sectionSteps`, per section the steps at which it may be written (`validateCaseType` refuses an unknown step or section). A save at any other step returns `section_closed` ("Dette steget er ferdig. Send saken tilbake for å endre det."). `CasePageData` narrows the sections it sends by `sectionSteps`: the current step's section as a form, earlier sections read only, and later ones not sent at all. The sections are:
  - `report`: document, AC-2's fields except the error type. Readers `leader`, `owner`, `reporter`; writers `leader`, `owner`. Written at `reported` and `investigating`.
  - `triage`: document `{ isTeaError: boolean, text (1 to 4000) }`, "Vurdering av meldingen". Written at `reported`.
  - `investigation`: document `{ cause (AC-2's causes), text (1 to 10000) }`, "Undersøkelse". Written at `investigating`.
  - `correction`: document `{ action (1 to 4000), registeredOn (date, not after today, not before the training date) }`, "Retting i TSK". Written at `correcting`.
  - `notification`: document `{ decision, notifiedOn?, reason?, authorityFeedback? (1 to 4000) }`, "Varsling". `decision` is `notified` "Statens vegvesen er varslet" (`notifiedOn` required, not after today, not before the training date) or `not_reportable` "Ikke meldepliktig etter min vurdering" (`reason` 1 to 2000 required). Written at `notifying` and `verifying`, so feedback can come in late.
  - `verification`: document `{ checkedOn (date, not after today, not before the training date), result, text? }`, "Kontroll i TEA". `result` is `correct` "Riktig i TEA nå" or `still_wrong` "Fortsatt feil". Written at `verifying`.

  Readers of `triage` to `notification`: `leader`, `owner`; writers `leader`, `owner`. `verification` has readers `leader`, `owner`, `faglig_leder` and the writer `faglig_leder`, since `validateCaseType` needs every writer to be a reader. The `triage` hint says that "Ikke en TEA-feil" ends with "Avbryt" and a reason.
- **AC-5** (four day deadline): the registry gains the `FieldRule` `'derived'` and `derivedDue`, an optional pure function `derivedDue({ category, sections })` that returns the due date or nothing. On a type whose due is `derived`:
  - `createCase` takes the due date from `derivedDue` and refuses a client value (`field_not_allowed`).
  - `changeFields` and `changeDue` refuse a due date (`field_not_allowed`), and `can` and `allowedActions` stop offering `changeDue`.
  - Core re-derives the due date in the same change as every section save, every category change and every field change. The first derived due writes `due_set`; a later difference writes `due_changed`. Both carry the marker `derived: true` in the event body, not in the free text reason, and show as "Beregnet fra opplæringsdatoen". A derived due change bumps the case version like any change.

  For `tea_deviation`, by error type:
  - `not_registered` and `wrong_student` (the right student is still unreported): due is the training date + 4 calendar days, with no roll-over for a weekend or holiday, until `correction.registeredOn` is saved; then it is empty.
  - `duplicate`: never a due date, since the training was reported.
  - Every other type: as `not_registered`, except that due is empty from the start when `report.tskReportedOn` is set, since then the training was reported and only its content is wrong.

  The list and inbox show spec 0007's due badges as the chip: "<n> dager igjen", "Frist i dag", or, in red, "<n> dager over fristen". A case whose `registrationType` is `backfill` shows "Etterregistrering" instead of the red chip. The help text says "Fristen er en forsiktig frist: fire kalenderdager etter opplæringsdagen, uten å flyttes for helg eller helligdag. Det er en tidlig lesning av forskriften, ikke bekreftet av Statens vegvesen." The `report` and `correction` steps show the hint "Obligatorisk opplæring må også være meldt inn før neste trinn starter (tof § 7-6 (1)). Opplæring i klasse S over kort tid kan meldes inn samlet."
- **AC-6** (late flags): the registry gains `deriveSection(key, content, ctx)`, an optional pure type hook that core runs inside `saveSection` and the create, after validation and before storing. The section's input schema has no timing fields; the stored schema has them, and whatever a client sends for them is dropped and overwritten. For `tea_deviation`:
  - `report` gets `reportTiming`: `on_time` when `tskReportedOn` is on or before the training date + 4, `late` when it is after, and `unknown` when there is no report date.
  - `correction` gets `correctionTiming`: the same rule for `registeredOn`, measured from the training date + 4.

  Both show on the case page. The list's "Innmeldt" column uses `reportTiming`, or `correctionTiming` when the error type is `not_registered`. A category change to `not_registered` while `report.tskReportedOn` is set returns `tsk_date_not_allowed`.
- **AC-7** (moves): each forward move needs its section saved (spec 0018 `sectionRequired`). On this type the section of the step being left must have a save made after the case last entered that step (compared with the latest `step_changed` or `reopened` event into it), so an old save does not carry a move after send-back or reopen:
  - `reported` → `investigating` needs `triage` with `isTeaError` true (`stepCheck`: `triage_not_tea`, "Meldingen er vurdert som ikke en TEA-feil. Avbryt saken med en begrunnelse.").
  - `investigating` → `correcting` needs `investigation`.
  - `correcting` → `notifying` needs `correction`, and `investigation` saved at any time.
  - `notifying` → `verifying` needs `notification`.
  - `verifying` → `closed` needs `verification`, whose `result` must be `correct` (`stepCheck`: `verification_failed`, "Kontrollen viser at det fortsatt er feil. Send saken tilbake til retting.").

  The type declares `stepMovers: { verifying: ['faglig_leder'] }`, so only the faglig leder verifies, closes or sends back. A deputy lead for the area (a leader of the case, spec 0004) does every step before that. Cancel ("Ikke en TEA-feil" or another reason) and reopen are for leaders, as in spec 0003, except that cancel at `verifying`, and reopen of a case closed or cancelled from `verifying`, are for the faglig leder only.

  `reopenStep` may be a pure function of the case state; for this type it returns `reported` when the case was cancelled at `reported`, `investigating` when no `investigation` was ever saved, else `correcting`.
- **AC-8** (faglig leder audience): `CaseAudience` gains `faglig_leder`: the school's active faglig leder only, never a deputy, whatever the area or audience. `validateCaseType` accepts it in section readers and writers and in `stepMovers`. The spec 0004 role matrix tests it, and a registry test checks that `tea_deviation` passes `validateCaseType`.
- **AC-9** (final report): an entries section `finalReport` `{ text (1 to 4000) }`, "Sluttrapport", for the faglig leder only. Readers `leader`, `owner`, `faglig_leder`; writer `faglig_leder`. It is written at `verifying` and `closed`. The registry gains the section flag `writableWhenFrozen`, honoured in `sectionOf`, `offeredActions` and `canChange`; `finalReport` sets it, so it can be written on a closed case. A new server function `addTeaEntry` adds the entry. `shareTo` widens to `'affected' | 'reporter'`, and `finalReport` declares `shareTo: 'reporter'`, so the faglig leder can share single entries with the reporter, as facts are shared with the affected teacher in spec 0018. `validateCaseType` checks that the share role is one of the type's person roles.
- **AC-10** (list): a page "TEA-avvik" at `/s/<slug>/tea-avvik`, in the main navigation for every role, using `listCases` (newest first by number, 50 per page, "Vis flere").
  - Columns: reference, "Elevnummer", "Lærer", "Klasse", "Oppdaget", "Hva er feil", "Status", "Frist" (the chip), and "Innmeldt" ("I tide", "For sent", "Ukjent", from AC-6).
  - "Elevnummer", "Lærer", "Oppdaget" and "Innmeldt" come from the `report` and `correction` sections. The list query's join selects only the JSON keys these columns need, and core masks them per row: they show only on rows where the viewer reads that section (`inAudience` on the row's full `CaseTarget`); otherwise they are empty.
  - Filters: "Status" (spec 0018 AC-14's choices), "Hva er feil", and, for leaders only, "Lærer" and "Oppdaget fra" and "til" (dates, the `report.foundOn` range), with spec 0018's URL rules. For anyone else the server ignores the leader filters, so a viewer cannot deduce a hidden value by filtering.
  - A teacher sees the TEA deviations they reported, or are on.
- **AC-11** (inbox): every open TEA deviation is in the owner's inbox, sorted like every case by severity, then due date (spec 0007). The deputy lead for the area sees new ones as "vurder" through the existing leader rule. A case at a step whose `stepMovers` list `faglig_leder` (here `verifying`) is in the faglig leder's inbox as "Til kontroll" (spec 0019's reason), both in `picksCase` and in the SQL of `listInboxCases`, even when someone else owns it. The reporter gets no inbox item.
- **AC-12** (from the case): from a TEA deviation, a leader can create a follow up or a meeting (spec 0019 AC-10, spec 0020 AC-11). The archived report (F-064) is out of scope here.
- **AC-13** (permissions): spec 0004 as declared.
  - Every member may report.
  - The reporter reads the spine, `report` and shared final report entries. An `affected` teacher reads the spine only. A leader adds the teacher as `affected` by hand; the form's "Lærer som hadde opplæringen" does not.
  - The registry gains `reasonReaders: 'notes'` for this type: the reasons on step, close, cancel and reopen events show only to `notesReaders`. Everyone else sees the event with "Begrunnelse skjult".
  - Leaders and the owner write triage to notification. Only the faglig leder writes verification and the final report, and leaves `verifying`.
  - Leaders change the class, category, severity and audience. Nobody changes the title or the due date.
- **AC-14** (errors): the new `CaseError` members, each with its label:
  - `student_reference_invalid` "Skriv elevnummeret, bare tall".
  - `date_before_training` "Datoen kan ikke være før opplæringen".
  - `tsk_date_not_allowed` "Opplæringen er ikke meldt inn, så den har ingen innmeldingsdato".
  - `section_closed` "Dette steget er ferdig. Send saken tilbake for å endre det."
  - `triage_not_tea` "Meldingen er vurdert som ikke en TEA-feil. Avbryt saken med en begrunnelse."
  - `verification_failed` "Kontrollen viser at det fortsatt er feil. Send saken tilbake til retting."

  `date_in_future` comes from spec 0018; `no_owner` and `field_not_allowed` exist.

## Decision

**Chosen option**: Option 1: a declared `tea_deviation` type with one document section per step, small registry rules (`sectionSteps`, the `derived` field rule with `derivedDue`, `deriveSection`, `writableWhenFrozen`, `reasonReaders`, and the `faglig_leder` audience), the four day deadline as the case's due date where the training is still unreported, and the late flags computed into the stored sections.

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-router/`) · `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-form/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

One migration, values only: no new table or column.

**Changed values** (generated CHECKs): `caseTypeKeys` + `tea_deviation`; its steps and categories; `caseEventKinds` unchanged (`due_set` and `due_changed` carry `derived: true` in the body).

**Registry additions**:
- `FieldRule` + `'derived'`, and `fields` gains `title`.
- `derivedDue?: (input: { category: string, sections: SectionContents }) => string | undefined`.
- `deriveSection?: (key: Section, content: SectionContent, ctx: { category: string, sections: SectionContents }) => SectionContent`.
- `sectionSteps?: Partial<Record<Section, readonly Step[]>>`.
- `sectionRequiredSinceEntry?: boolean`.
- `reopenStep: Step | ((state: CaseState) => Step)`.
- `reasonReaders?: 'notes'`.
- `SectionDefinition.writableWhenFrozen?: boolean`.
- `CaseAudience` + `faglig_leder`.
- `shareTo: 'affected' | 'reporter'`.

**Type declaration**

| Field | `tea_deviation` |
|---|---|
| steps | `reported` (new: `investigating`), `investigating` (`correcting`), `correcting` (`notifying`), `notifying` (`verifying`), `verifying` (`closed`, `correcting`), `closed`, `cancelled` |
| `initialStep`, `reopenStep` | `reported`; `reported` when cancelled at `reported`, `investigating` with no `investigation` saved, else `correcting` |
| `reasonRequired` | `[{ from: 'verifying', to: 'correcting' }]` |
| `sectionRequired`, `sectionRequiredSinceEntry` | AC-7; `true` |
| `stepMovers` | `{ verifying: ['faglig_leder'] }` |
| `stepCheck` | `verification_failed`; `triage_not_tea` when `isTeaError` is false |
| `sectionSteps` | AC-4, AC-9 |
| `derivedDue` | AC-5, by category |
| `deriveSection` | `reportTiming`, `correctionTiming` (AC-6) |
| `fields` | title `derived`, due `derived`, severity `optional`, class `required`, category `required` |
| `personRoles`, `creators` | `reporter`, `affected`; every role |
| `defaultAudience`, `defaultOwner` | `standard`; `faglig_leder` |
| `notesReaders`, `peopleReaders` | `leader`, `owner`; `leader`, `owner` |
| `reasonReaders` | `'notes'` |
| sections | `verification` readers `leader`, `owner`, `faglig_leder`, writer `faglig_leder`; `finalReport` the same, with `writableWhenFrozen` and `shareTo: 'reporter'` |
| `spawns` | `['follow_up', 'meeting']` |
| `inboxLeadersSeeNew` | `true` |

### State transitions

```
reported ─► investigating ─► correcting ─► notifying ─► verifying ─► closed   (faglig leder only)
                                  ▲                          │
                                  └──── send back (reason) ──┘                 (faglig leder only)
any open step ──cancel (reason, leader; faglig leder only at verifying)──► cancelled
cancelled at reported ──reopen (reason, leader)──► reported
cancelled with no investigation saved ──reopen (reason, leader)──► investigating
other cancelled, closed ──reopen (reason, leader; faglig leder only from verifying)──► correcting
```

Each forward move needs the left step's section saved since the case last entered that step.

### API surface

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `teaDeviation` declaration (`core/cases/types/tea-deviation.ts`) | data | | | | `validateCaseType` |
| `teaReport(input, ctx)` (`core/cases/tea.ts`) | pure | AC-2's fields, teacher status | the `report` content (the input schema, no timing) | | `student_reference_invalid`, `date_in_future`, `date_before_training`, `tsk_date_not_allowed`, `member_not_found` |
| `teaDue({ category, sections })` | pure | category, report, correction | the derived due date | | |
| `teaDeriveSection(key, content, ctx)` | pure | section content, category | the content with `reportTiming` or `correctionTiming` | | |
| `createCase` (extended) | pure | | due from `derivedDue`, sections through `deriveSection`, the title validated | | `field_not_allowed` on a client due, `no_owner` |
| `saveSection` (extended) | pure | | checks `sectionSteps` and `writableWhenFrozen`, runs `deriveSection`, then re-derives due | | `section_closed` |
| `changeCategory`, `changeFields` (extended) | pure | | re-derive due | | `field_not_allowed` on a due, `tsk_date_not_allowed` |
| `changeDue`, `changeTitle` (extended) | pure | | | | `field_not_allowed` on a derived field |
| `changeStep` (extended) | pure | | `sectionRequiredSinceEntry` against the latest `step_changed` or `reopened` event | | `section_required` |
| `reopenCase` (extended) | pure | | `reopenStep` from the state | | |
| `can`, `allowedActions`, `offeredActions`, `canChange`, `sectionOf` (extended, `core/access/`) | pure | `CaseTarget` with `step` | no `changeDue` or `changeTitle` on a derived field; `writableWhenFrozen`; cancel and reopen at `verifying` for `faglig_leder` | | `forbidden` |
| `inAudience` (extended) | pure | `faglig_leder` | | | |
| `caseView` (extended) | pure | `reasonReaders` | reasons masked as "Begrunnelse skjult" | | |
| inbox `picksCase` and `listInboxCases` (extended) | read | `stepMovers` with `faglig_leder` | "Til kontroll" rows for the faglig leder | | |
| `createTeaDeviation` (server fn) | POST | AC-2's form | `{ reference }` | `case.create` | as `teaReport`, `no_owner` |
| `teaReportOptions` (server fn) | GET | `teacherMemberId?` | classes, teaching members, `today` | `case.create` | |
| `saveTeaSection` (server fn) | POST | `caseId`, section, versions, content | the case view | `case.update` | `section_closed`, `stale`, `forbidden` |
| `addTeaEntry` (server fn) | POST | `caseId`, section, `{ text }` | the case view | `case.update` | `section_closed`, `forbidden` |
| `listTeaDeviations` (server fn) | GET | AC-10's filters (leader filters ignored for others), `after?` | rows with the readable report fields | `case.list` | |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| report | today | Oslo date of `ctx.now`; `teaReportOptions.today` for the default |
| report | title | the edge, with Paraglide, from the error type, class and training date; core only validates it |
| report | error type | `category` only |
| report | owner | the active faglig leder; none gives `no_owner` |
| any save | `reportTiming`, `correctionTiming` | `deriveSection` in core, from the dates, never the client |
| create, any save, category or field change | due | `derivedDue` |
| list | report fields | only the needed JSON keys of `report` and `correction`, joined in the list query and masked per row in core by readers |
| verify, close, final report | who | `stepMovers` and section writers with `faglig_leder` |

### Key invariants

- A TEA deviation never holds a student's name or fødselsnummer by design: the reference field takes 1 to 9 digits, and every free text field carries the hint.
- The elevnummer is only in `report`, never in the title, so only readers of `report` see it.
- The title and the due date are derived, and nobody can type them.
- A move needs the left step's section saved since the case last entered that step.
- Only the faglig leder leaves `verifying`, cancels there, or writes the final report.
- A step's section is written only at that step, so the record reads in order; only `finalReport` is written on a closed case.
- The reporter never reads a handling section or a handling reason.

### Security model

- **Visibility**: spec 0004 unchanged. The reporter is on the case, so they see the spine, but the reasons on its step, close, cancel and reopen events show only to `notesReaders`.
- **Who may**: AC-13.
- **GDPR**: the elevnummer is pseudonymous personal data (art. 4 nr. 5). It is read only by those who read `report`, and never appears in a title, so never in logs, emails or the inbox. The list's join selects only the keys it shows, and core masks them per row; the leader only filters stop a viewer from deducing a hidden teacher or date. Removing an elevnummer means redacting every stored version of the `report` section that holds it, not only the current one.
- **Logs**: ids and kinds only.

### Configuration required

None.

### Critical test scenarios

- **Happy path** (verifies AC-1 to AC-7, AC-9, AC-11): a teacher reports a training not registered three days ago. The title shows the error type, class and date, not the elevnummer. The chip shows "1 dag igjen". A deputy triages, investigates and corrects, and the chip disappears. At `verifying` the case is in the faglig leder's inbox as "Til kontroll". The deputy cannot leave or cancel at `verifying` (`forbidden`). The faglig leder verifies "correct", closes, then writes and shares a final report on the closed case. The reporter sees the receipt, the status and the shared entry, and no handling section or reason.
- **Deadline** (verifies AC-5, AC-6): a training on 2026-10-01 has its deadline on 2026-10-05, and one on 2026-09-29 on Saturday 2026-10-03, with no roll-over. A TSK date of 2026-10-05 is `on_time`, 2026-10-06 is `late`, and none is `unknown`. A `duplicate` has no due date; a `wrong_student` with a TSK date keeps it. Changing the category re-derives the due date. A create with a due date, `changeDue` and `changeFields` with a due return `field_not_allowed`, and `changeTitle` does too. The first derived due writes `due_set` with `derived: true` in its body.
- **Spoofing** (verifies AC-6): a save that sends `reportTiming: 'on_time'` with a late TSK date is stored as `late`.
- **Steps** (verifies AC-4, AC-7): saving `investigation` at `correcting` returns `section_closed`. Closing with `still_wrong` returns `verification_failed`. Sending back without a reason returns `reason_required`. After a send back, the old `correction` save does not carry `correcting` → `notifying`, and after a reopen the old `verification` does not carry a close. A case cancelled at `reported` reopens to `reported`, others to `correcting`.
- **Input** (verifies AC-2, AC-14): an elevnummer with a letter returns `student_reference_invalid`, and so does an 11-digit number. A found date before the training date returns `date_before_training`. A TSK date on `not_registered` returns `tsk_date_not_allowed`. A double submit makes one case. A school with no active faglig leder gets `no_owner`.
- **Registry** (verifies AC-8, AC-9): `tea_deviation` passes `validateCaseType`, including `faglig_leder` as a reader of `verification` and `finalReport`.
- **List** (verifies AC-10, AC-13): another teacher sees none of these rows. An `affected` teacher sees the row with an empty elevnummer, and their result filtered by "Lærer" or "Oppdaget" equals their unfiltered one.

## Build plan

Tracer Bullet. One migration in task 1.

1. **Thin thread.** The declaration, `faglig_leder` audience, the `derived` field rule with `derivedDue`, `sectionSteps`, `deriveSection`, the migration, the report form with the edge-built title and receipt, `no_owner`, and the case page showing the current step with `CasePageData` narrowed by `sectionSteps`. The Paraglide keys for the type, its steps, categories, sections, errors and hints, and a TEA deviation in the demo seed. Satisfies **AC-1** to **AC-5**, **AC-8**, **AC-14**.
2. **Handling.** The rest of the step sections and moves, `sectionRequiredSinceEntry`, the `reopenStep` function, `stepMovers` and `stepCheck` for verify, the faglig leder only cancel and reopen at `verifying`, `reasonReaders`, the late flags, and the final report with `writableWhenFrozen`, `addTeaEntry` and sharing with the reporter. Demo seed cases at each step. Satisfies **AC-6**, **AC-7**, **AC-9**.
3. **List and inbox.** The "TEA-avvik" page with chip, masked columns and leader only filters, the inbox rows with "Til kontroll" for the faglig leder, create from the case, and e2e and axe at 390px. Satisfies **AC-10** to **AC-13**.

## Consequences

**Positive**:
- The four day rule reuses the due date, so the inbox, badges and sorting work with no new code.
- Step-locked sections make the record read in order without a separate workflow engine.
- `faglig_leder`, `sectionSteps`, `derived` fields, `deriveSection`, `writableWhenFrozen` and `reasonReaders` are reusable for hospitering (#25) and leader deviations.

**Negative / tradeoffs**:
- The day count is our cautious reading of the law, not a confirmed one; if Statens vegvesen says otherwise, `teaDue` changes in one place.
- A section written at the wrong step must be sent back to change, and a send back or reopen means saving the step's section again, which is slower for small fixes.
- The title is fixed at create, so a later change of class or error type leaves it showing the original values.
- The list joins two sections per row, selecting a few keys, to show the report fields.
- Removing an elevnummer means redacting every stored version of `report`.
- Several small registry rules widen what every type reads; each must be tested.

**Neutral**:
- No retention rule yet; it comes with the retention work.
- The archived report (F-064) and phone capture (F-090) come later.

## Follow-up

- [ ] Retention for TEA records (five years by analogy with § 5-5 (4), to decide).
- [ ] F-064 archived report from a closed TEA deviation.
- [ ] F-090 phone page for "report a TEA error".
- [ ] Ask Statens vegvesen how the four days are counted, and update `teaDue` if needed.
