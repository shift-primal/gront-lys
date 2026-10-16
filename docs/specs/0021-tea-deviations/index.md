# 0021. TEA deviations: a step by step case type for training registered wrong in TSK, with the four day deadline as a chip, a numeric student reference, and the faglig leder verifying and closing

**Date**: 2026-10-16
**Status**: Proposed

## Summary

A TEA deviation records mandatory training that was registered wrong, or not at all, in TSK-registeret. Any member reports one in a short form. The form takes the school's elevnummer, never a name, plus the training date, what is wrong and the likely cause. The reporter gets a receipt and sees their report and its status, but nothing of the handling.

The faglig leder, or a deputy lead for the class's area, works the case one step at a time: triage, investigate, correct, notify. Each step shows only its own fields, and earlier steps are read only. Only the faglig leder verifies the correction in TEA and closes the case. The four day reporting deadline (tof § 7-6 (1)) is the case's due date, so it shows as a "days left" chip on the list and in the inbox. Grønt Lys computes and stores whether the training was reported late.

Builds on [spec 0018](../0018-general-deviations/index.md) (category, `sectionRequired`, `listCases`, section and entry server functions), [spec 0019](../0019-follow-ups/index.md) (`stepMovers`, `step` on `CaseTarget`, `spawns`) and [spec 0020](../0020-meetings/index.md) (`stepCheck`). Build it after #22, or bring those hooks with it if built earlier.

## Legal basis

From the faglig leder agent, quoting [docs/legal](../../legal/). Law and judgement are kept apart.

- **Four day rule, tof § 7-6 (1).** "Opplæringen må være innmeldt senest fire dager etter at den er gjennomført." The law does not say calendar or working days, or whether the training day counts. This spec uses calendar days with the training day as day 0, so the deadline is the training date + 4. This is the safest reading. It is judgement, not confirmed with Statens vegvesen, and the UI says so in its help text.
- **Second deadline, same paragraph.** Each stage's mandatory training must be reported before the next stage's mandatory training starts. Grønt Lys does not know when the next stage starts, so it shows this as a hint and does not compute it.
- **No correction or notify duty.** There is no explicit duty to correct in TSK, to notify Statens vegvesen, or to tell the student, and no correction deadline. The nearest rules are § 6-6 (1) k ("sørge for innmelding"), § 5-5 (2) ("ajourføres umiddelbart") and GDPR art. 5 (1) d. "Not reportable" is therefore the faglig leder's own judgement and is recorded as such, never as a legal finding.
- **Who.** § 6-6 (1) k puts the duty on the faglig leder ("sørge for", not do personally). A deputy (faglig medansvarlig, § 6-6 (5)) may do the work by delegation, and the responsibility stays with the faglig leder.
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
  - `cancelled` ("Avbrutt"), and reopen to `correcting`.

  Fields: due derived (AC-5), severity `optional`, class `required`, category `required`. The categories are the error types: `not_registered` "Ikke meldt inn", `wrong_date` "Feil dato", `wrong_course` "Feil kurs eller trinn", `wrong_student` "Registrert på feil elev", `wrong_teacher` "Feil lærer", `wrong_class` "Feil klasse", `duplicate` "Registrert dobbelt", `other` "Annet". Person roles: `reporter`, `affected`. `creators`: every role. `defaultOwner`: `faglig_leder`. `defaultAudience`: `standard`. `spawns`: `['follow_up', 'meeting']`.
- **AC-2** (report form): "Meld TEA-avvik" (from the inbox's create menu, and from a teacher card with that teacher prefilled) asks:
  - "Elevnummer" (required, 1 to 12 digits, `student_reference_invalid` "Skriv elevnummeret, bare tall", hint "Skolens elevnummer. Ikke navn eller fødselsnummer.").
  - "Klasse" (required).
  - "Hva er feil?" (required, AC-1's error types).
  - "Når ble opplæringen gjennomført?" (required date, not after today: `date_in_future`).
  - "Lærer som hadde opplæringen" (optional, `activeTeachingMembers`).
  - "Kurs eller opplæring" (optional, 1 to 200, hint "For eksempel trinn 2, sikkerhetskurs på bane").
  - "Når ble feilen oppdaget?" (required, default today, not after today, not before the training date: `date_before_training`, "Feilen kan ikke være oppdaget før opplæringen").
  - "Hvor ble feilen oppdaget?" (`reporting` "Ved innmelding", `tea_check` "Ved kontroll i TEA", `svv_notice` "Melding fra Statens vegvesen", `other` "Annet").
  - "Når ble opplæringen meldt inn i TSK?" (optional date, not before the training date).
  - "Registreringstype" (`ordinary` "Vanlig", `backfill` "Historisk etterregistrering", default ordinary).
  - "Mulig årsak" (optional: `human_error` "Menneskelig feil", `missing_routine` "Manglende rutine", `misread_rules` "Misforstått regelverk", `system_error` "Feil i internt system", `transfer` "Overføring fra annen skole", `svv_notice` "Melding fra Statens vegvesen", `unknown` "Ukjent").
  - "Beskrivelse" (optional, 1 to 4000, with spec 0018 AC-12's hint).

  The title is set by the server ("<feiltype>, elev <elevnummer>") and never typed. The case, its reporter and the `report` section are written in one transaction, with the form's id for repeats (spec 0003 AC-11).
- **AC-3** (receipt): after saving, the reporter sees "Takk, TEA-avviket er meldt." with the reference and "Faglig leder følger det opp." The reporter keeps read access to the spine (status, dates), their `report` section, and the final report entries a leader shares with them (AC-9), and to nothing else. The `report` section's readers are `leader`, `owner` and `reporter`; it is written only at create and by leaders and the owner at `reported` and `investigating` (AC-4).
- **AC-4** (one step at a time): the registry gains `sectionSteps`, per section the steps at which it may be written (`validateCaseType` refuses an unknown step or section). A save at any other step returns `section_closed` ("Dette steget er ferdig. Send saken tilbake for å endre det."). The case page shows the current step's section as a form, earlier sections read only, and later ones not at all. The sections are:
  - `report`: document, AC-2's fields. Readers `leader`, `owner`, `reporter`; writers `leader`, `owner`. Written at `reported` and `investigating`.
  - `triage`: document `{ isTeaError: boolean, text (1 to 4000) }`, "Vurdering av meldingen". Written at `reported`.
  - `investigation`: document `{ cause (AC-2's causes), text (1 to 10000) }`, "Undersøkelse". Written at `investigating`.
  - `correction`: document `{ action (1 to 4000), registeredOn (date, not after today) }`, "Retting i TSK". Written at `correcting`.
  - `notification`: document `{ decision, notifiedOn?, reason?, authorityFeedback? (1 to 4000) }`, "Varsling". `decision` is `notified` "Statens vegvesen er varslet" (`notifiedOn` required) or `not_reportable` "Ikke meldepliktig etter min vurdering" (`reason` 1 to 2000 required). Written at `notifying` and `verifying`, so feedback can come in late.
  - `verification`: document `{ checkedOn (date, not after today), result, text? }`, "Kontroll i TEA". `result` is `correct` "Riktig i TEA nå" or `still_wrong` "Fortsatt feil". Written at `verifying`.

  Readers of every section except `report`: `leader`, `owner`. Writers: `leader`, `owner` for triage to notification, and the new audience `faglig_leder` for verification. The `triage` hint says that "Ikke en TEA-feil" ends with "Avbryt" and a reason.
- **AC-5** (four day deadline): the registry gains `derivedDue`, an optional pure function of the type's sections that returns the due date or nothing. `changeDue` on such a type returns `field_not_allowed`. Core re-derives the due date in the same change as every section save, and writes `due_changed` with the system reason key `derived` ("Beregnet fra opplæringsdatoen") when it differs. For `tea_deviation`:
  - Due is the training date + 4 calendar days.
  - It becomes empty once `correction.registeredOn` is saved.
  - It is empty from the start when `report.tskReportedOn` is set and the error type is not `not_registered`, since then the training was reported and only its content is wrong.

  The list and inbox show spec 0007's due badges as the chip: "<n> dager igjen", "Frist i dag", or, in red, "<n> dager over fristen". The help text says "Fristen regnes som fire kalenderdager etter opplæringsdagen. Det er den sikreste lesningen av forskriften." The `report` and `correction` steps show the hint "Obligatorisk opplæring må også være meldt inn før neste trinn starter (tof § 7-6 (1))."
- **AC-6** (late flag): core computes `reportTiming` on every `report` save. It is `on_time` when `tskReportedOn` is on or before the training date + 4, `late` when it is after, and `unknown` when there is no report date. It is never sent by the client and is stored in the section content. `correction` gets `correctionTiming` the same way from `registeredOn`. Both show on the case page; `reportTiming` also shows on the list.
- **AC-7** (moves): each forward move needs its section saved (spec 0018 `sectionRequired`):
  - `reported` → `investigating` needs `triage` with `isTeaError` true (`stepCheck`: `triage_not_tea`, "Meldingen er vurdert som ikke en TEA-feil. Avbryt saken med en begrunnelse.").
  - `investigating` → `correcting` needs `investigation`.
  - `correcting` → `notifying` needs `correction`.
  - `notifying` → `verifying` needs `notification`.
  - `verifying` → `closed` needs `verification`, whose `result` must be `correct` (`stepCheck`: `verification_failed`, "Kontrollen viser at det fortsatt er feil. Send saken tilbake til retting.").

  The type declares `stepMovers: { verifying: ['faglig_leder'] }`, so only the faglig leder verifies, closes or sends back. A deputy lead for the area (a leader of the case, spec 0004) does every step before that. Cancel ("Ikke en TEA-feil" or another reason) and reopen are for leaders, as in spec 0003.
- **AC-8** (faglig leder audience): `CaseAudience` gains `faglig_leder`: the school's active faglig leder only, never a deputy, whatever the area or audience. `validateCaseType` accepts it in section readers and writers and in `stepMovers`. The spec 0004 role matrix tests it.
- **AC-9** (final report): an entries section `finalReport` `{ text (1 to 4000) }`, "Sluttrapport". Readers and writers are `leader` and `owner`, and it is written at `verifying` and `closed` (a freeze exception, like the events in spec 0019). `shareTo` widens to `'affected' | 'reporter'`, and `finalReport` declares `shareTo: 'reporter'`, so a leader can share single entries with the reporter, as facts are shared with the affected teacher in spec 0018. `validateCaseType` checks that the share role is one of the type's person roles.
- **AC-10** (list): a page "TEA-avvik" at `/s/<slug>/tea-avvik`, in the main navigation for every role, using `listCases` (newest first by number, 50 per page, "Vis flere").
  - Columns: reference, "Elevnummer", "Lærer", "Klasse", "Oppdaget", "Hva er feil", "Status", "Frist" (the chip), and "Innmeldt" ("I tide", "For sent", "Ukjent").
  - "Elevnummer", "Lærer", "Oppdaget" and "Innmeldt" come from the `report` section and show only on rows where the viewer reads that section (`inAudience` on the row's full `CaseTarget`); otherwise they are empty.
  - Filters: "Status" (spec 0018 AC-14's choices), "Lærer", "Hva er feil", "Oppdaget fra" and "til" (dates, the `report.foundOn` range), with spec 0018's URL rules.
  - A teacher sees the TEA deviations they reported, or are on.
- **AC-11** (inbox): every open TEA deviation is in the owner's inbox, sorted by due date like every case (spec 0007). The deputy lead for the area sees new ones as "vurder" through the existing leader rule. The reporter gets no inbox item.
- **AC-12** (from the case): from a TEA deviation, a leader can create a follow up or a meeting (spec 0019 AC-10, spec 0020 AC-11). The archived report (F-064) is out of scope here.
- **AC-13** (permissions): spec 0004 as declared.
  - Every member may report.
  - The reporter reads the spine, `report` and shared final report entries. An `affected` teacher, when a leader adds one, reads the spine only.
  - Leaders and the owner write triage to notification. Only the faglig leder writes verification and leaves `verifying`.
  - Leaders change the class, category, severity and audience.

## Decision

**Chosen option**: Option 1: a declared `tea_deviation` type with one document section per step, three small registry rules (`sectionSteps`, `derivedDue`, and the `faglig_leder` audience), the four day deadline as the case's due date, and the late flag computed into the report.

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-router/`) · `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-form/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

One migration, values only: no new table or column.

**Changed values** (generated CHECKs): `caseTypeKeys` + `tea_deviation`; its steps and categories; `caseEventKinds` unchanged (`due_changed` takes the system reason key `derived`).

**Registry additions**:
- `sectionSteps?: Partial<Record<Section, readonly Step[]>>`.
- `derivedDue?: (sections: SectionContents) => string | undefined`.
- `CaseAudience` + `faglig_leder`.
- `shareTo: 'affected' | 'reporter'`.

**Type declaration**

| Field | `tea_deviation` |
|---|---|
| steps | `reported` (new: `investigating`), `investigating` (`correcting`), `correcting` (`notifying`), `notifying` (`verifying`), `verifying` (`closed`, `correcting`), `closed`, `cancelled` |
| `initialStep`, `reopenStep` | `reported`, `correcting` |
| `reasonRequired` | `[{ from: 'verifying', to: 'correcting' }]` |
| `sectionRequired` | AC-7 |
| `stepMovers` | `{ verifying: ['faglig_leder'] }` |
| `stepCheck` | `verification_failed`; `triage_not_tea` when `isTeaError` is false |
| `sectionSteps` | AC-4, AC-9 |
| `derivedDue` | AC-5 |
| `fields` | due derived, severity `optional`, class `required`, category `required` |
| `personRoles`, `creators` | `reporter`, `affected`; every role |
| `defaultAudience`, `defaultOwner` | `standard`; `faglig_leder` |
| `notesReaders`, `peopleReaders` | `leader`, `owner`; `leader`, `owner` |
| `spawns` | `['follow_up', 'meeting']` |
| `inboxLeadersSeeNew` | `true` |

### State transitions

```
reported ─► investigating ─► correcting ─► notifying ─► verifying ─► closed   (faglig leder only)
                                  ▲                          │
                                  └──── send back (reason) ──┘                 (faglig leder only)
any open step ──cancel (reason, leader)──► cancelled
closed, cancelled ──reopen (reason, leader)──► correcting
```

### API surface

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `teaDeviation` declaration (`core/cases/types/tea-deviation.ts`) | data | | | | `validateCaseType` |
| `teaReport(input, ctx)` (`core/cases/tea.ts`) | pure | AC-2's fields, teacher status | the `report` content with `reportTiming`, the server title, the due date | | `student_reference_invalid`, `date_in_future`, `date_before_training`, `member_not_found` |
| `teaDue(sections)` | pure | report, correction | the derived due date | | |
| `saveSection` (extended) | pure | | checks `sectionSteps`, then re-derives due | | `section_closed` |
| `changeDue` (extended) | pure | | | | `field_not_allowed` on a derived type |
| `inAudience` (extended) | pure | `faglig_leder` | | | |
| `createTeaDeviation` (server fn) | POST | AC-2's form | `{ reference }` | `case.create` | as `teaReport` |
| `teaReportOptions` (server fn) | GET | `teacherMemberId?` | classes, teaching members, `today` | `case.create` | |
| `saveTeaSection` (server fn) | POST | `caseId`, section, versions, content | the case view | `case.update` | `section_closed`, `stale`, `forbidden` |
| `listTeaDeviations` (server fn) | GET | AC-10's filters, `after?` | rows with the readable report fields | `case.list` | |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| report | today | Oslo date of `ctx.now`; `teaReportOptions.today` for the default |
| report | title | Paraglide, from the error type and elevnummer, built in core |
| report | `reportTiming`, `correctionTiming` | core, from the dates, never the client |
| any save | due | `derivedDue` |
| list | report fields | the `report` section joined in the list query, filtered per row by readers |
| verify, close | who | `stepMovers` with `faglig_leder` |

### Key invariants

- A TEA deviation never holds a student's name or fødselsnummer by design: the reference field takes digits only, and every text field carries the hint.
- The due date is always derived, and nobody can type it.
- Only the faglig leder leaves `verifying`.
- A step's section is written only at that step, so the record reads in order.
- The reporter never reads a handling section.

### Security model

- **Visibility**: spec 0004 unchanged. The reporter is on the case, so they see the spine.
- **Who may**: AC-13.
- **GDPR**: the elevnummer is pseudonymous personal data (art. 4 nr. 5). It is read only by those who read `report`, and never appears in logs, titles in emails, or the inbox preview beyond the title.
- **Logs**: ids and kinds only.

### Configuration required

None.

### Critical test scenarios

- **Happy path** (verifies AC-1 to AC-7, AC-9): a teacher reports a training not registered three days ago. The chip shows "1 dag igjen". A deputy triages, investigates and corrects, and the chip disappears. The deputy cannot leave `verifying` (`forbidden`). The faglig leder verifies "correct", writes and shares a final report, and closes. The reporter sees the receipt, the status and the shared entry, and no handling section.
- **Deadline** (verifies AC-5, AC-6): a training on 2026-10-01 has its deadline on 2026-10-05. A TSK date of 2026-10-05 is `on_time`, 2026-10-06 is `late`, and none is `unknown`. `changeDue` returns `field_not_allowed`.
- **Steps** (verifies AC-4, AC-7): saving `investigation` at `correcting` returns `section_closed`. Closing with `still_wrong` returns `verification_failed`. Sending back without a reason returns `reason_required`.
- **Input** (verifies AC-2): an elevnummer with a letter returns `student_reference_invalid`. A found date before the training date returns `date_before_training`. A double submit makes one case.
- **List** (verifies AC-10, AC-13): another teacher sees none of these rows. An `affected` teacher sees the row with an empty elevnummer.

## Build plan

Tracer Bullet. One migration in task 1.

1. **Thin thread.** The declaration, `faglig_leder` audience, `sectionSteps`, `derivedDue`, the migration, the report form with receipt, and the case page showing the current step. Satisfies **AC-1** to **AC-5**, **AC-8**.
2. **Handling.** The rest of the step sections and moves, `stepMovers` and `stepCheck` for verify, the late flags, and the final report shared with the reporter. Satisfies **AC-6**, **AC-7**, **AC-9**.
3. **List and inbox.** The "TEA-avvik" page with chip and filters, the inbox rows, create from the case, and e2e and axe at 390px. Satisfies **AC-10** to **AC-13**.

## Consequences

**Positive**:
- The four day rule reuses the due date, so the inbox, badges and sorting work with no new code.
- Step-locked sections make the record read in order without a separate workflow engine.
- `faglig_leder` and `sectionSteps` are reusable for hospitering (#25) and leader deviations.

**Negative / tradeoffs**:
- The day count is our reading of the law, not a confirmed one; if Statens vegvesen says otherwise, `teaDue` changes in one place.
- A section written at the wrong step must be sent back to change, which is slower for small fixes.
- The list joins one section per row to show the report fields.

**Neutral**:
- No retention rule yet; it comes with the retention work.
- The archived report (F-064) and phone capture (F-090) come later.

## Follow-up

- [ ] Retention for TEA records (five years by analogy with § 5-5 (4), to decide).
- [ ] F-064 archived report from a closed TEA deviation.
- [ ] F-090 phone page for "report a TEA error".
- [ ] Ask Statens vegvesen how the four days are counted, and update `teaDue` if needed.
