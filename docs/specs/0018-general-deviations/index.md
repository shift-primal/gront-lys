# 0018. General deviations: a shared category on every case, the full report form, four new sections, a conclusion before closing, and the deviation list

**Date**: 2026-10-16
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0018-general-deviations).

## Summary

This thickens the deviation from slice 1 (spec 0007) into the full record the faglig leder works in. Every case gets one optional category on its row (for a deviation: vehicle incident, broken equipment, incident with a student, broken routine, near miss or other), so lists can filter by it, and later case types reuse the same column. The report form asks for the category, when it happened, how it was found, a vehicle, and which teacher it concerns (a suggestion only the leader acts on). The case gains four sections the leader and owner write (statements, parties, assessment, conclusion), closing from handling needs a saved conclusion, and a new "Avvik" page lists every deviation the viewer may see, filtered by status, severity, class and category. It is also where the leader finds cases in handling owned by someone else, which never reach their inbox.

## Decision

- **One shared nullable `case_file.category`**, declared per type in the registry (`categories`, `fields.category`: `required`, `optional` or `absent`), with a generated CHECK `case_file_type_category` from `caseTypeCategories`, built like `case_file_type_step`. Whatever a list filters on goes on the case row (spec 0003). The app role gets INSERT and UPDATE on the column. No new index (the list pages on `case_file_number_unique`), no backfill: existing rows keep null and show "Ikke satt". `caseEventKinds` gains `category_changed` (`{ from?, to? }`, not redactable); the `created` body gains `category?`.
- **`changeCategory`** is a new leader only case action, in `caseActionKeys`, `fieldActions`, `eventActions`, `canCase`, `allowedActions` and spec 0004's role matrix test. A category the type does not list is `invalid_category`, a new `CaseError`, checked in core at create and change.
- **Everything else stays in sections** under spec 0004's readers and writers; no new table. Deviation sections:

  | Key | Kind | Content | Readers and writers | Share |
  |---|---|---|---|---|
  | `description` | document | `{ text, occurredOn?, foundBy?, vehicle?, suggestedAffectedMemberId? }` | read leader, owner, reporter; write owner, reporter | |
  | `facts` | entries | `{ text }` | leader, owner | affected |
  | `statements` | entries | `{ text, givenBy }` | leader, owner | affected |
  | `parties` | document | `{ parties: { role, memberId?, label? }[] }`, max 20 | leader, owner | |
  | `assessment` | document | `{ text, finding, immediateAction }` | leader, owner | |
  | `conclusion` | document | `{ text, outcome }` | leader, owner | |

  Value lists (`as const` in `packages/core/src/cases/types/deviation.ts`): `deviationCategories`, `deviationFoundBy`, `deviationPartyRoles` (also `givenBy`), `deviationFindings`, `deviationOutcomes`. Page order: "Hva det gjelder", "Fakta", "Uttalelser", "Parter", "Vurdering", "Konklusjon", "Historikk".
- **The leader adds the affected teacher**; the reporter's pick is only a suggestion inside the description. **Statements are recorded by the leader or owner**, shareable one by one like facts. **Parties are listed with no access.**
- **A per move `sectionRequired` rule** in the registry (`define.ts`, `registry.ts`): handling to closed needs a saved `conclusion`; reported to closed needs a reason (`reasonRequired`).
- **The reporter's severity goes straight onto the case**; the leader adjusts it. The assessment has no second risk scale: the case's severity is the risk.
- **Date, how found and vehicle stay in the description**; they move to the spine only when a list needs them.
- **The list reads spine columns only**, paged with keyset "Vis flere" on case `number`, with no total count.
- **Server functions** in `apps/web/src/features/cases/server.ts`: `reportDeviation` and `reportOptions` (extended: `{ classes, teachers, today }`), `saveCaseSection` (every document section saves here; `updateCaseFields` lost its `description` branch and gained `category`), `addCaseEntry`, `shareCaseEntry`, `changeCasePerson` (`affected` add and remove), `moveCase` (`section_required`, `reason_required`), and `listDeviations` (build amendment: in `server.ts` with its action in `list-actions.ts`, not a separate `list.ts`). Db: `listCases` in `packages/db/src/case-list.ts` (spine rows, owner names, and the page's `case_person` rows in one query, so each row has a full `CaseTarget`) and `activeTeachingMembers` in `packages/db/src/people.ts`. Migration `0028_general_deviations.sql`.

### Milestones

1. Category on every case, report form and description (AC-1 to AC-4, AC-6, AC-12).
2. Affected teacher, sharing and the four new sections (AC-5, AC-7 to AC-10, AC-15).
3. Conclusion before closing (AC-11).
4. Deviation list with filters (AC-13, AC-14, AC-16).

## Rejected options

- **A deviation specific `deviation_detail` table**: breaks "a new type never touches the spine"; every later type would want its own table, RLS, grants and catalog guard.
- **Filter on JSON inside the description**: RLS is per case, not per section, so a list filtering on section content would leak a category to someone who may not read it.
- **No type filter**: one column now saves three later.
- **The reporter adds the affected teacher at once**: the leader decides when a colleague learns about a report, before anything is checked.
- **The affected teacher writes a reply section**: two affected teachers would read each other's replies; needs a "read your own entries" rule.
- **Conclusion optional**: a closed deviation with no outcome is a weak record.
- **A word check for health data while typing**: misses most cases and flags harmless text; a reminder plus redaction covers it.
- **Colleagues named as parties become case people**: naming a witness must not open the case to them.
- **A "suggested severity" in the description**: severity changes are already leader only, and a critical report should top the inbox at once.
- **Parties as an entries section**: a short list that is corrected, not a log; document snapshots keep the history.
- **Numbered pages with a count**: counting under RLS costs a full scan per page.
- **Only leaders see the teacher picker**: colleague names inside one school are not sensitive, and the suggestion is useless if the reporter cannot pick.

## Acceptance criteria

- **AC-1** (category on the spine): `case_file.category` (nullable); each type declares `categories` and `fields.category`; CHECK `case_file_type_category` allows null or a listed `(type, category)` pair. `validateCaseType` refuses `absent` with categories, and `required` or `optional` with none. `createCase` applies the rule as for severity (`field_required`, `field_not_allowed`) and refuses an unlisted category (`invalid_category`); `created` gains `category?`. `changeFields` takes `category` (left out is unchanged, `null` clears, `field_required` when required), writes `category_changed` `{ from?, to? }`. `changeCategory` is leader only, like `changeSeverity` (spec 0004 AC-7). Existing rows show "Ikke satt".
- **AC-2** (deviation categories): `vehicle_incident` "Feil eller skade på kjøretøy", `equipment` "Annet utstyr i stykker" (renamed 2026-10-24 after the usertest, so a fault on a car is one clear choice), `student_incident` "Hendelse med elev i bilen", `broken_routine` "Brutt rutine", `near_miss` "Nestenulykke", `other` "Annet"; `fields.category: 'required'`.
- **AC-3** (report form): "Meld avvik" asks in order: "Hva slags avvik?" (required, "Velg hva slags avvik det er"), "Kort tittel" (hint "Alle som har tilgang til saken ser tittelen. Ikke skriv navn eller helseopplysninger."), "Når skjedde det?" (optional, default `reportOptions.today`, not after today in Europe/Oslo by the server's clock: `date_in_future`, "Datoen kan ikke være frem i tid"), "Kjøretøy" (only for `vehicle_incident`, 1 to 40, a hidden value is dropped before save), "Hvordan ble det oppdaget?" (optional: `own_observation`, `teacher_report`, `student_feedback`, `hospitering`, `office_report`, `routine_control`, `other`), "Gjelder det en lærer?" (optional, AC-6's list, "Ingen bestemt" first, hint "Valgfritt. Avvik handler om å lære, ikke om skyld. Faglig leder avgjør når læreren får se saken."), then severity ("Ditt forslag, faglig leder vurderer det."), class and "Hva skjedd?". Every free text field carries AC-12's hint. One transaction as today; the repeat rule (spec 0007 AC-2) holds.
- **AC-4** (description section): the schema gains optional `occurredOn`, `foundBy`, `vehicle` (1 to 40) and `suggestedAffectedMemberId`, additively. Readers and writers unchanged. The case page shows them in "Hva det gjelder" and its writers edit them with the same rules (`date_in_future` on the server). Every document section saves through `saveCaseSection`; `updateCaseFields` loses its `description` branch. A `vehicle` saved under another category is kept and shown, never cleared.
- **AC-5** (adding the affected teacher): the suggestion never puts anyone on the case. When set, the member still `active` and not already `affected`, a description reader who may `addPerson` (leaders and the owner) sees "Foreslått berørt lærer: <navn>" with "Legg til som berørt" (role and status checked again then). A reporter may suggest themselves. The leader can add or remove any active member as `affected` from "Personer". Adding writes `person_added`; the affected teacher then sees the spine and shared facts and statements, including those shared earlier; the confirm says "<Navn> får se saken og alt som er delt med berørt lærer."
- **AC-6** (who can be picked): every `active` member with role `teacher`, `deputy_lead` or `faglig_leder`, by name, from `activeTeachingMembers` (role filter in SQL). Picking yourself is allowed; every reporter, office included, sees these names.
- **AC-7** (statements): `statements` entries section, "Uttalelser", `{ text (1 to 4000), givenBy }` with `affected_teacher` "Berørt lærer", `other_teacher` "Annen lærer", `student` "Elev", `office` "Kontoret", `other` "Annen". Never edited, corrected by a new entry, shareable one by one with the affected teacher.
- **AC-8** (parties): `parties` document section, "Parter", at most 20, `role` from the `givenBy` keys. `affected_teacher`, `other_teacher` and `office` take a `memberId` (an active or deactivated member of the school, status read at the edge in the same transaction; otherwise `member_not_found`, the same for another school's member as for none); `student` and `other` take a `label` (1 to 80, "Skriv elevnummer, ikke navn." ("elevnummer", the word TSK uses, since 2026-10-24)); anything else is `invalid_content`. A party is never a `case_person`. Shows the role and the name ("Navn fjernet" when anonymised) or the label.
- **AC-9** (assessment): `assessment` document section, "Vurdering", `{ text (1 to 10000), finding, immediateAction }`, `finding` one of `deviation` "Avvik", `guidance_need` "Behov for veiledning", `complaint` "Klage", `misunderstanding` "Misforståelse", `other` "Annet"; `immediateAction` "Krever strakstiltak". When true and the severity is unset or before `high`, it shows, without blocking, "Vurder å sette alvorlighet til høy eller kritisk, så saken kommer øverst i innboksen."
- **AC-10** (conclusion): `conclusion` document section, "Konklusjon", `{ text (1 to 10000), outcome }`, `outcome` one of `confirmed` "Bekreftet", `partly_confirmed` "Delvis bekreftet", `not_confirmed` "Ikke bekreftet", `reclassified` "Omklassifisert".
- **AC-11** (closing): the registry gains `sectionRequired` (`{ from, to, section }`); `validateCaseType` refuses an unknown step or a section that is not a `document` section of the type. `changeStep` returns `section_required` (writing nothing) when the section has no `case_section` row (a redacted snapshot counts). Check order: `invalid_transition`, `section_required`, `reason_required`. `CasePageData` carries, per allowed move, the missing section and whether a reason is needed, so the dialog never reads the registry. The move dialog shows "Skriv konklusjonen før du lukker saken." with a link instead of the close button, and asks "Hvorfor lukkes saken uten behandling?" on a close from "Meldt". Reopen keeps the conclusion; closing again needs no new save.
- **AC-12** (health data reminder): every free text field on a deviation (title, description, facts, statements, assessment, conclusion, notes, reasons, party labels) shows "Ikke skriv helseopplysninger, sykefravær eller straffbare forhold. Skriv elevnummer, ikke navn." ("elevnummer", the word TSK uses, since 2026-10-24) (the title uses AC-3's hint). Nothing checks the text; mistakes are redacted (spec 0003 AC-8).
- **AC-13** (deviation list): "Avvik" at `/s/<slug>/avvik`, in the main navigation for every role, lists the deviations RLS lets the viewer see, newest first by `number`, 50 per page with "Vis flere" (keyset on `number`). No severity or age sort. Columns: reference (link), "Meldt" (Oslo date), "Hva slags" (or "Ikke satt"), "Klasse" ("Uten klasse"), "Tittel", "Alvorlighet", "Status" (the step), "Ansvarlig" ("Navn fjernet" when anonymised), "Alder" (Oslo calendar days, open cases only), and "Meldt av" (only when `inAudience(actor, target, peopleReaders)` holds for the row's full `CaseTarget` or the viewer is the reporter). At 390px each row is a card with reference, title, status, severity and owner.
- **AC-14** (filters): "Status" (`open` "Åpne" default, `new` "Meldt", `in_progress` "Under behandling", `closed` "Lukket", `cancelled` "Avbrutt", `all` "Alle"; on the stage, while the column shows the step), "Alvorlighet" (any of the four levels and "Ikke satt", repeated `?severity=`), "Klasse" (one class, "Uten klasse" or all) and "Hva slags" (one category, "Ikke satt" or all). "None" is the sentinel `_none`. Filters are URL search params validated with Zod (unknown falls back to the default), run in SQL. The cursor is not in the URL; a malformed one falls back to page one. Empty: "Ingen avvik passer filteret." with "Nullstill filter"; an empty school: "Ingen avvik er meldt ennå." with "Meld avvik".
- **AC-15** (permissions): the list uses `case.list` (every role); visibility is RLS only, so a teacher sees what they report, own or are on (plus area cases for a deputy lead) and office only theirs. On a case the new sections follow their readers and writers: the affected teacher sees shared facts and statements only, never the description, parties, assessment, conclusion or suggestion. `changeCategory` is for leaders; `addPerson` for leaders and the owner.
- **AC-16** (no new access paths): the list and the case page leak nothing the viewer may not read: no section content, no suggestion, no reporter name outside AC-13's rule, and no filter reveals a count of cases the viewer cannot see.

## Key invariants

- A case's `category` is null or one its type lists (database CHECK).
- A deviation never closes from handling without a saved conclusion; a close from reported always has a reason.
- Naming a teacher on the report, or a party in "Parter", never gives access; only `case_person` does, and only leaders and the owner add one.
- The list shows only spine columns; no section content ever appears in a list.
- Section schemas change additively (spec 0003), so every old `section_saved` snapshot still reads.
- No health data, sick leave or criminal matters in the record (GDPR art. 9); students only by reference.

## Gotchas

- The list pages on case `number`, not `created_at`: microsecond timestamps break a millisecond cursor, and the number index already exists.
- The generated category CHECK must stay valid for a type with no categories (a fixture type tests it); every new category list is a migration, as steps are.
- "Not in the future" is checked on the server against the Europe/Oslo date of `ctx.now`, not the browser's date.
- Member status and role for the suggestion and for parties are read at the edge in the same transaction and passed into core.
- "Meldt av" is decided on each row's full `CaseTarget`, so `listCases` must load the page's people.
- The status filter works on the stage while the column shows the step.
- RLS runs `app_case_visible` per row, so a narrow filter still reads every deviation of the school (spec 0004's known limit). Loaded pages are lost on back navigation.
- The vehicle is free text until vehicles exist, so the same car can be written two ways.

## Where it lives

- Core: `packages/core/src/cases/define.ts`, `registry.ts`, `case.ts`, `flows.ts`, `list.ts`, `types/deviation.ts`
- Db: `packages/db/src/schema/case.ts`, `packages/db/src/case-list.ts`, `packages/db/src/people.ts` (`activeTeachingMembers`), `packages/db/migrations/0028_general_deviations.sql`
- Web: `apps/web/src/features/cases/` (`server.ts`, `actions.ts`, `entry-actions.ts`, `list-actions.ts`, `list-page.tsx`, `report-page.tsx`, `case-page.tsx`, `description-section.tsx`, `entries-section.tsx`, `work-sections.tsx`, `people-section.tsx`, `move-dialog.tsx`), routes `apps/web/src/routes/s/$schoolSlug/avvik.tsx` and `meld-avvik.tsx`
- Tests: `apps/web/tests/features/cases/actions.int.test.ts`, `apps/web/e2e/deviation-list.spec.ts`

## Open

Open work is tracked in GitHub Issues:
- [Ideas parked for later](https://github.com/shift-primal/gront-lys-app/issues/162)
- [Office reports and handling](https://github.com/shift-primal/gront-lys-app/issues/151)
- [Personal data access and deletion](https://github.com/shift-primal/gront-lys-app/issues/137)
