# 0035. A TEA deviation takes the short path: report, fix in TSK, close, with the TSK fix handed to the teacher or the office

**Date**: 2026-10-24
**Status**: Done

Condensed on 2026-10-24. The full original (user stories, build plan, consequences, rationale with the faglig leder agent's legal reading) is at [git 0cb024c](https://github.com/shift-primal/gront-lys-app/tree/0cb024c01c7754cedea2db1b154da69648744165/docs/specs/0035-tea-short-path). Built in #216 (migration 0042).

Changes [spec 0021](../0021-tea-deviations/index.md) AC-1, AC-4, AC-7, AC-11 and AC-13. Comes from the faglig leder usertest of 2026-10-24 (findings 4 and 7, Silje).

## Summary

Silje reported a plain "Ikke meldt inn" and had to go through six steps for a fix that takes two minutes in TSK, and the teacher who held the lesson was never told the job was his. Now every TEA deviation takes the short path: a leader starts the correction and picks who does it in TSK (the teacher, the office, or themselves); that person records what was fixed, when and by whom, and sends it to the faglig leder, who closes it. Cause, varsling and the check in TEA are parts the faglig leder adds when the case needs them. The person fixing it sees the case on I dag with the four day deadline and reads only what the fix needs.

The faglig leder agent: tof § 6-6 (1) k says the faglig leder "sørge for" the reporting, not that she does it herself, and the regulation expects teachers and office in TSK (§ 7-6 (3), § 32-2 (1), § 32-4 (1), own access by role). No rule says who closes or asks for a check in TEA; her look and close show the oversight § 6-6 (1) asks for. The corrector reads the elevnummer only while fixing (GDPR art. 5 (1) c, art. 25 (2)).

## Decision

Change the TEA declaration and add one flow, as spec 0019 did for the controller.

- **Core** (`tea-deviation.ts`): steps `reported → correcting`, `investigating → correcting`, `correcting → verifying`, `notifying → verifying`, `verifying → closed | correcting`; `sectionRequired` (`correcting → verifying` needs `correction`); `sectionSteps` for the optional parts; `stepMovers` `{ correcting: ['leader', 'owner', 'corrector'], verifying: ['faglig_leder'] }`; person role `corrector`; readers and writers (AC-4). `startTeaCorrection` in `flows.ts` beside `sendToControl`. `teaReopenStep` always returns `reported`.
- **DB**: migration `0042_tea_corrector.sql` adds `corrector` to `case_person_role_valid`. `registeredByMemberId` and `studentRecordUpdated` live in the section JSON.
- **Web**: "Start retting" and "Send tilbake", the fix form's new fields, "Legg til", the suggestions above "Lukk", the step bar and the inbox reason; strings in `nb.json`. The demo seed walks the short path, and the office fixes one case.

## Rejected options

- **Keep the chain and let steps be skipped**: the bar still shows six steps, and every skip is a choice for the plain case.
- **Close by itself when the fix is saved**: the faglig leder answers for the school's TSK records; one look and one tap keep that.
- **Use the `affected` role**: it reads only the spine and is set by hand; the corrector needs the elevnummer exactly while fixing.
- **A short path for "Ikke meldt inn" only**: Kasper picked it for every error type; a wrong student or repeat error gets parts added, not another flow.

## Acceptance criteria

- **AC-1** (steps): a new case passes `reported` "Meldt" → `correcting` "Rettes i TSK" → `verifying` "Til faglig leder" → `closed` "Lukket", plus `cancelled`. `investigating` and `notifying` stay only for open cases already at them; no move enters them. The step bar shows the three steps plus a legacy step a case is at.
- **AC-2** (start the correction): `startTeaCorrection` is the page's only way into `correcting` (from `reported`, `investigating`, or `verifying` as "Send tilbake" with a reason) and the only setter of `corrector` ("Retter i TSK"). A leader or the owner picks "Hvem retter i TSK?" from active teachers, deputy leads, office and faglig leder (prefilled with the report's teacher when active, else themselves), hint "Den som retter, må ha egen tilgang til TSK-registeret." (tof § 32-4 (1)). One change writes `person_added`, `person_removed` for another corrector, and `step_changed`. No section is needed to start; "Vurdering av meldingen" shows only on older cases that saved it; "Ikke en TEA-feil" stays a cancel with a reason. At `correcting`, "Start retting" is not offered and leaders may write the fix. Leaving `correcting` removes the corrector.
- **AC-3** (the fix): the corrector, a leader or the owner writes "Retting i TSK": "Hva ble rettet?" (1 to 4000), "Når ble det registrert i TSK?" (not after today, not before the training date), "Hvem registrerte det?" (`registeredByMemberId`, default the one saving) and "Elevfortegnelsen er også rettet" (`studentRecordUpdated`, tof § 5-5). `correctionTiming` and `teaDue` work as before. "Send til faglig leder" needs the fix saved since entering `correcting`.
- **AC-4** (the corrector reads only what the fix needs): `corrector` reads `report` and `correction` and writes `correction`, plus the spine; never the triage, cause, varsling, check, final report, notes, people or reasons. Once the case leaves `correcting` they read nothing, unless on it in another role.
- **AC-5** (I dag): a case at `correcting` is in the corrector's inbox as "Rett i TSK" (`skriv`, grouped by the four day due date) with the four day chip, even when they are not the owner. "Til kontroll" for the faglig leder is unchanged; the reporter gets no item.
- **AC-6** (the faglig leder's part): at `verifying` only the faglig leder moves the case: "Lukk", or "Send tilbake" with a reason. Closing needs only the fix; a saved "Kontroll i TEA" must be `correct`. Under "Legg til": "Årsak" (`investigation`, leaders and owner, at `reported`, `correcting`, `verifying`), "Varsling" (`notification`, at `correcting`, `verifying`), "Kontroll i TEA" (`verification`, faglig leder, at `verifying`). Suggestions above "Lukk": "Vurder å legge til årsak" when the fix was late, `foundWhere` is `svv_notice`, or the same teacher had another TEA deviation in the 365 days before (counted at the edge, never naming it); "Vurder kontroll i TEA" for `wrong_student` or `svv_notice`.
- **AC-7** (words): "Kontroll i TEA" says "Grønt Lys sender ingenting til TEA eller Statens vegvesen. Du sjekker selv i TEA at rettingen er registrert."; the step guidance names the next move on each step of the short path.
- **AC-8** (migration): `0042_tea_corrector.sql` adds `corrector` to `case_person_role_valid`; no new table or column, steps keep their values.
- **AC-9** (phone and tablet first): the case page, "Start retting", "Retting i TSK" and "Legg til" work at 390px, 820px and 1180px, by keyboard, and pass axe; the corrector sees only the report, the fix form and the deadline.

## Key invariants

- Only `startTeaCorrection` enters `correcting` or sets a corrector, and leaving `correcting` removes them.
- The corrector reads the report and the fix, nothing else, and only while the case is at `correcting`.
- Only the faglig leder closes a TEA deviation.
- The elevnummer never leaves `report` (spec 0021).

## Gotchas

- The plain move `reported → correcting` stays in `steps`, so `changeStep` still accepts it; the page never offers it. A case moved that way has no corrector, and its leaders write the fix.
- `investigation` is labelled "Årsak" on the page and in the timeline.
- "Meldingen" stays editable by leaders and the owner at `correcting`, since a wrong date often shows during the fix; a saved fix still ends the four day due date.
- `stepMovers.correcting` naming `corrector` makes it a step role: `leavingStep` removes it and `addPerson` refuses it.
- A reopen always goes back to `reported`, so a reopened case starts again with "Start retting".
- Whether Statens vegvesen expects TSK corrections documented in a set way is open; only they can say.

## Where it lives

- Core: `packages/core/src/cases/types/tea-deviation.ts`, `startTeaCorrection` in `packages/core/src/cases/flows.ts`
- DB: `packages/db/migrations/0042_tea_corrector.sql`
- Web: `apps/web/src/features/tea/` (`start-correction.tsx`, `tea-parts.tsx`, `step-sections.tsx`, `tea-sections.tsx`)
- Tests: `packages/core/tests/cases/`, `apps/web/e2e/tea-deviations.spec.ts`

## Open

An email to the corrector when the fix is handed to them: [#142](https://github.com/shift-primal/gront-lys-app/issues/142).
