# 0035. A TEA deviation takes the short path: report, fix in TSK, close, with the TSK fix handed to the teacher or the office

**Date**: 2026-10-24
**Status**: In Progress

Changes [spec 0021](../0021-tea-deviations/index.md) AC-1, AC-4, AC-7, AC-11 and AC-13. Comes from the faglig leder usertest of 2026-10-24 (findings 4 and 7, Silje).

## Summary

Silje reported a plain "Ikke meldt inn" and had to go through six steps (vurdering, undersøkelse, retting, varsling, kontroll in TEA, lukking) for a fix that takes two minutes in TSK, and the teacher who held the lesson was never told the job was now his. With this spec every TEA deviation takes the short path: a leader starts the correction and picks who does it in TSK (the teacher who held the lesson, someone in the office, or themselves), that person records what was fixed, the date and who did it, and sends it to the faglig leder, who closes it. Cause, varsling and the check in TEA become parts the faglig leder adds when the case needs them (a wrong student, a repeat error). The person fixing it sees the case in their I dag with the four day deadline, and reads only what they need for the fix.

## Requirements

**User stories**:
- As a faglig leder, I want to close a plain "Ikke meldt inn" in three moves, so that the record costs less than the fix.
- As a faglig leder, I want to hand the TSK fix to the teacher who held the lesson or to the office, so that the person who knows the lesson does the fix within the four days.
- As the teacher who held the lesson, I want to see on I dag that a fix in TSK is mine and by when, so that I am never surprised by it.

**Acceptance criteria**:
- **AC-1** (steps): the steps a new case passes are `reported` "Meldt" → `correcting` "Rettes i TSK" → `verifying` "Til faglig leder" (was "Kontrolleres i TEA") → `closed` "Lukket", plus `cancelled`. `investigating` "Undersøkes" and `notifying` "Varsling" stay only for open cases already at them (`investigating` → `correcting` through AC-2, `notifying` → `verifying`); no move enters them any more. The step bar shows the three steps of the short path, plus a step a case is at that is not on it.
- **AC-2** (start the correction): `startTeaCorrection` in core is the page's only way into `correcting` (from `reported`, `investigating`, or `verifying` as "Send tilbake" with a reason), and the only setter of the new person role `corrector` ("Retter i TSK"). A leader or the owner opens "Start retting" and picks "Hvem retter i TSK?" from the active members in the roles teacher, deputy lead, office and faglig leder (prefilled with the report's "Lærer som hadde opplæringen" when set and active, else the one starting), with the hint "Den som retter, må ha egen tilgang til TSK-registeret." (tof § 32-4 (1)). One change writes `person_added` for the corrector (none when already corrector), `person_removed` for any other corrector, and `step_changed`. No section is needed to start (the triage step is gone, and "Vurdering av meldingen" shows only on an older case that saved it); "Ikke en TEA-feil" stays a cancel with a reason. A case already at `correcting` keeps its corrector: "Start retting" is not offered there, and a leader or the owner may write the fix themselves. Leaving `correcting` removes the corrector in the same change, as spec 0019's controller.
- **AC-3** (the fix): at `correcting` the corrector, a leader or the owner writes "Retting i TSK": "Hva ble rettet?" (1 to 4000), "Når ble det registrert i TSK?" (not after today, not before the training date) "Hvem registrerte det?" (a member from the same list as AC-2, default the one saving), stored as `registeredByMemberId`, and the tick "Elevfortegnelsen er også rettet" (optional, stored as `studentRecordUpdated`; hint "Skolens egen elevfortegnelse skal også vise riktig dato (tof § 5-5)."). `correctionTiming` and `teaDue` work as before, so saving it clears the four day deadline. "Send til faglig leder" (`correcting` → `verifying`) needs the correction saved since the case entered `correcting`, and may be pressed by the corrector, a leader or the owner.
- **AC-4** (the corrector reads only what the fix needs): `corrector` is added to the readers of `report` and `correction`, and to the writers of `correction`; it reads the spine (reference, title, class, step, due), never the triage, cause, varsling, check, final report, notes, people or reasons (`notesReaders`, `peopleReaders` and `reasonReaders` unchanged). Once the case leaves `correcting` the corrector is no longer on it and reads nothing of it, unless they are on it in another role (reporter, affected).
- **AC-5** (I dag): an open TEA deviation at `correcting` is in the corrector's inbox as "Rett i TSK" (action `skriv`, grouped by the four day due date like every TEA deviation), with the four day chip, even when the corrector is not the owner. The faglig leder's "Til kontroll" at `verifying` (spec 0021 AC-11) is unchanged. The reporter still gets no inbox item.
- **AC-6** (the faglig leder's part): at `verifying`, only the faglig leder moves the case: "Lukk" (`closed`), or "Send tilbake" (AC-2, a reason). Closing needs nothing but the correction; if "Kontroll i TEA" was saved, its result must be `correct` (`verification_failed` as before). Under "Legg til" the faglig leder may write, at `verifying` and before it, the optional parts:
  - "Årsak" (the `investigation` section: cause and text), by leaders and the owner, at `reported`, `correcting` and `verifying`;
  - "Varsling" (the `notification` section), by leaders and the owner, at `correcting` and `verifying`;
  - "Kontroll i TEA" (the `verification` section), by the faglig leder, at `verifying`.
  The final report stays as AC-9 of spec 0021. None of the parts is required, but the faglig leder sees a suggestion above "Lukk": "Vurder å legge til årsak" when `correctionTiming` is `late`, when `foundWhere` is `svv_notice`, or when another TEA deviation with the same "Lærer som hadde opplæringen" was reported in the 365 days before this one (counted by the edge, never naming the other case); and "Vurder kontroll i TEA" when the error type is `wrong_student` or `foundWhere` is `svv_notice`.
- **AC-7** (words): the "Kontroll i TEA" part says under its title "Grønt Lys sender ingenting til TEA eller Statens vegvesen. Du sjekker selv i TEA at rettingen er registrert." The step guidance names the next move for each step of the short path, as spec 0021's guidance after a save (M1 of the usertest).
- **AC-8** (migration): `0042_tea_corrector.sql` adds `corrector` to `case_person_role_valid`. No new table or column; `registeredByMemberId` lives in the section's JSON, and steps keep their values.
- **AC-9** (phone and tablet first): the case page, "Start retting", "Retting i TSK" and "Legg til" work at 390px, 820px and 1180px wide, by keyboard, and pass axe; the corrector's view shows only the report, the fix form and the deadline.

## Decision

Change the declaration and add one flow, as spec 0019 did for the controller.

- **Core**: `tea-deviation.ts` gets the new `steps` (`reported: next ['correcting']`, `investigating: next ['correcting']`, `correcting: next ['verifying']`, `notifying: next ['verifying']`, `verifying: next ['closed', 'correcting']`), `sectionRequired` (`correcting` → `verifying` needs `correction`; `verifying` → `closed` nothing beyond `stepCheck`), `sectionSteps` (AC-6), `stepMovers` `{ correcting: ['leader', 'owner', 'corrector'], verifying: ['faglig_leder'] }`, `personRoles` + `corrector`, readers and writers (AC-4). `startTeaCorrection` in `flows.ts`, beside `sendToControl`. `teaReopenStep` always returns `reported`, so a reopened case starts again with "Start retting" and a corrector. `casePersonRoles` + `corrector`.
- **DB**: migration 0042 (AC-8).
- **Web**: "Start retting" dialog, the "Retting i TSK" form's new field, "Legg til" on the case page, the step bar, the inbox reason; strings in `nb.json`.

## Rejected options

- **Keep the chain and only let steps be skipped**: the step bar would still show six steps, and every skip is a choice the leader has to make for the plain case.
- **Close by itself when the correction is saved**: the faglig leder answers for the school's TSK records (tof § 6-6 (1) k, "sørge for"); one look and one tap keep that, and "Til kontroll" already brings it to them.
- **Use the `affected` role for the one fixing it**: affected reads only the spine and is set by hand; the corrector needs the elevnummer for exactly as long as the fix takes.
- **A short path for "Ikke meldt inn" only**: Kasper picked it for every error type; a wrong student or a repeat error gets the parts added, not a different flow.

## Key invariants

- Only `startTeaCorrection` enters `correcting` or sets a corrector, and leaving `correcting` removes them.
- The corrector reads the report and the fix, nothing else, and only while the case is at `correcting`.
- Only the faglig leder closes a TEA deviation.
- The elevnummer still never leaves `report` (spec 0021).

## Gotchas

- The plain move `reported` → `correcting` stays in `steps`, so `changeStep` still accepts it (the registry checks only the step table). The page never offers it as a plain move: every move to `correcting` is the "Start retting" dialog. A case moved that way has no corrector, and its leaders and owner write the fix.
- `investigation` is labelled "Årsak" now, on the page and in the timeline.
- "Meldingen" stays editable by leaders and the owner at `correcting` (it was until `investigating`), since the fix is when a wrong date shows; a saved correction still ends the four day due date.
- `stepMovers.correcting` names `corrector`, which makes it a step role: leaving the step removes it (`leavingStep`), and `addPerson` refuses it.

## Build plan

One milestone, one PR, after #210 merges (its migration 0041 comes first), branched fresh from main.

1. Core: the declaration, `startTeaCorrection`, `corrector`, `teaReopenStep`; unit tests for the short path, the corrector's reads and writes, send back, legacy steps (AC-1 to AC-4, AC-6).
2. DB: migration 0042; integration test: a teacher corrector reads `report` while at `correcting` and not after, and a case at `notifying` still reaches `closed`.
3. Web: the dialogs, the form field, "Legg til", step bar, inbox reason and words (AC-5 to AC-7).
4. E2e in `tea-deviations.spec.ts` at 390px and 820×1180: a teacher reports "Ikke meldt inn", the faglig leder hands it to that teacher, the teacher sees it on I dag, fixes it and sends it back, the faglig leder closes it; axe passes (AC-9).

## Consequences

- Open cases at `investigating` or `notifying` finish on their old steps; the demo seed and tests that walk the long chain change to the short path.
- A teacher sees an elevnummer of a case they did not report, while they fix it.

## Follow-up

- An email to the corrector when the fix is handed to them (#142).
- A receipt for the corrector after the case moves on (status and their own fix, the elevnummer masked), as the reporter has; the faglig leder agent's judgement, not needed for minimisation.

## Rationale

See [rationale.md](rationale.md).
