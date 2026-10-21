# 0015. Class authorisations and deputy areas: one authorisation per teacher and licence class with an append only log of checks, and deputy areas on the teacher card that set the role

**Date**: 2026-10-16
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0015-class-authorisations-deputy-areas).

## Summary

The faglig leder records which licence classes each teacher is approved to teach, and confirms each one in a small dialog: what was shown, the date checked, and the end of the approval period. Each class is one row per teacher, and every confirmation is a new row in a log that is never changed, so the history stays. Whether an authorisation is waiting, valid or historical is worked out from those rows and today's date, never stored. On the same card the leader gives a teacher a deputy area (MC, AM146 or Traktor), which needs a valid authorisation in each class of the area that the school offers, the leader's word on the three years of teaching practice, and a fresh identity check; giving the first area makes the person faglig medansvarlig and ending the last makes them a teacher again. The legal force is tof § 6-6 (1) f, j and (5) and tlf § 18 (6): the leader answers for who teaches what, so the record that matters is the check, kept as written.

## Decision

- **One `class_authorisation` row per member and licence class** (`schoolTable`, `version`, touch trigger): `member_id` (FK restrict), `class_code` (FK `licence_class`, `CHECK (class_code <> 'B78')`), `ended_on` (null while current). Unique partial key `class_authorisation_one_current (school_id, member_id, class_code) where ended_on is null`; index `(school_id, class_code) where ended_on is null` for the list filter. Recorded per licence class, not per tlf approval group (Kasper, 2026-10-16).
- **An append only `class_authorisation_check` log**: `authorisation_id` (FK restrict), `shown` (`svv`, `teacher_document`, `other`, the `authorisationShown` `as const` list), `shown_note` (1 to 200, only for `other`; nullable in the CHECK so anonymising can clear it), `checked_on`, `valid_until` (`CHECK valid_until >= checked_on`), `confirmed_by_member_id`, `confirmed_at` (the transaction's `now`). Trigger `class_authorisation_check_append_only` refuses UPDATE and DELETE on every role unless `app.purge` is on.
- **States are derived, never stored**: `authorisationState(row, checks, today)` in `packages/core/src/people/authorisation.ts` returns `ended | waiting | expired | expiring | valid` (AC-6). "Gyldig til" is the end of the approval period, with a non blocking 31 December hint (`periodEndHint`); "Utløper snart" at 90 days.
- **Leader only writes, "Kontroller senere" as the waiting state**, three "shown" choices; the person reads their own card read only; office and platform see nothing.
- **Deputy areas reuse spec 0004's `deputy_area_assignment`** (three areas MC, AM146, Traktor, one current holder each, `deputy_area_one_current`), plus the column `practice_confirmed_by_member_id` (null only on rows made before this spec; the insert policy requires it). The permissive `deputy_area_assignment_app_all` policy is replaced by an open in school SELECT and leader only INSERT and UPDATE.
- **Eligibility counts only the area's classes the school offers today** (`areaClasses`, `deputyEligibility` in `packages/core/src/people/deputy.ts`); no area is eligible without an offered class. The three years of practice rest on the leader's tick. Expiry never ends an assignment; readiness (spec 0022) shows it red.
- **The role follows the areas**: a new core action `{ kind: 'areaRole', to: 'teacher' | 'deputy_lead' }` in `memberTransition`, chosen by `roleAfterAreas`. `changeRole` refuses `deputy_lead` as a target, and the people page's `inviteMember` and `changeMemberRole` drop `deputy_lead` from their Zod enum (spec 0010 AC-3 and AC-11 amended). "Deaktiver" is refused with `deputy_areas_open` while the member holds an area; a role change to `office` is refused with `authorisations_open` while a current (also expired) authorisation exists.
- **Assign and end ask for step up** (spec 0014 AC-7), confirming a class does not: area changes alter case access (spec 0004), a class check does not. `assignDeputyArea` and `endDeputyArea` are in the step up guard list of `server-fn-guard.test.ts`.
- **`assigned_on` and a takeover's `ended_on` are always today**; backfilling past dates waits for the import (#34).
- **Server functions** (all `schoolInput` and `schoolHandler`, passing `targetMemberId` so the self rule applies): `addAuthorisations`, `confirmAuthorisation`, `endAuthorisation`, `removeAuthorisation` (key `authorisation.confirm`), `assignDeputyArea`, `endDeputyArea` (key `deputyArea.assign`, `stepUp`), and `getTeacherCard` and `listTeachers` extended (`classCode` filter). Build amendment: there is no separate `listTeacherChecks`; every check of each authorisation comes with the card (`getTeacherCard`). Every handler loads the target member first (not found when missing, `office` or anonymised) and every write takes the school lock with `lockLeaderContext`.
- **One db helper for area writes** (`packages/db/src/deputy-areas.ts`): ends or inserts the area rows, counts each affected member's current areas, then applies `areaRole` and writes the role and its `role_changed` event through `changeMember` from `people-admin.ts` (exported for this, without its area refusal).
- **Error mapping**: 23505 on either one current key → `stale`; 23514 → the matching field error (core checks first); 23503 deleting an authorisation with a check → `has_checks`; 42501 → throw (a bug).
- **`member_event` kinds** added: `authorisation_added`, `authorisation_confirmed`, `authorisation_ended`, `authorisation_removed`, `deputy_area_assigned`, `deputy_area_ended`. Migration `0027_class_authorisations.sql`.

## Rejected options

- **Latest check in columns on the authorisation row, history in `member_event`**: a re confirm overwrites the earlier proof, and events carry no values, so history is lost.
- **One row per approval period with a stored status moved by a job**: a stored status goes stale between runs and disagrees with readiness; needs scheduled checks (#28) first.
- **Record per tlf approval group**: readiness and offered classes are per licence class, and the base group is not a class.
- **Force "Gyldig til" to 31 December**: § 30 (2) extensions and early ends make other dates possible.
- **Require every class of the area for eligibility**: a school teaching only A2 would need A1 and A as well, which the law does not ask.
- **End a deputy assignment automatically on expiry**: would silently change case access on a date.
- **Step up on confirm too**: a class check does not change access.
- **Keep `deputy_lead` as an invitable role, allow area less deputies**: the role and the areas could disagree.
- **Per class deputies or several holders per area**: reworks spec 0004's `licence_class.deputy_area`, `app_case_visible` and the unique key for no legal gain.
- **Drop "Fjern"**: a typo should not leave a permanent ended line.
- **List `B78`**: no separate B78 approval exists in tlf.

## Acceptance criteria

- **AC-1** (who may): the teacher card gains "Klassegodkjenninger" and, on a `teacher` or `deputy_lead` card, "Faglig medansvarlig", after "Undervisning" and before "Kompetanse". The leader sees and edits both on every card (a `faglig_leder` card has no "Faglig medansvarlig"); the card's own teacher or deputy sees both read only, and only their own areas; office, other teachers and the platform get not found. A closed school shows them without buttons (`read_only`); a deactivated member's card is read only (`member_deactivated`).
- **AC-2** (list): current authorisations first (`ended_on` null, by `licence_class.sort_order`; an expired row stays here), then "Historikk" (ended, newest end first). Each row shows the class, the AC-6 state, "Gyldig til <date>" and "Kontrollert <date> av <name>, <shown>" from the latest check ("Navn fjernet" when anonymised). Empty: "Ingen klassegodkjenninger registrert." The leader has "Legg til klasser" and the row actions of AC-3 to AC-5.
- **AC-3** (add): "Legg til klasser" offers checkboxes ("Velg minst én klasse") of every `licence_class` except `B78` with no current authorisation, then "Kontroller nå" (default, the AC-4 fields with one "Gyldig til" per class, prefilled with the first date typed) or "Kontroller senere" (waiting). One transaction: one row per class, plus one check per class when checked now.
- **AC-4** (confirm): "Bekreft" on a waiting row, "Bekreft på nytt" on a valid, expiring or expired one. Fields: "Hva ble vist" (required: "Sett hos Statens vegvesen (TSK)", "Godkjenningsbevis fra læreren", "Annen dokumentasjon"), "Beskriv dokumentasjonen" (required only for other, 1 to 200, "Ikke skriv helseopplysninger her"), "Kontrollert dato" (default today, not in the future), "Gyldig til" (not before the check date, "Godkjenningen må gjelde på kontrolldatoen"; prefilled on "Bekreft på nytt"), and the required checkbox "Jeg har kontrollert at godkjenningen gjelder for klassen og godkjenningsperioden". Help says the first period depends on the person's group and ends 31 December in a year from 2026 to 2030 (tlf § 36), later periods are five years (§ 18 (6)), and to use the end date shown at Statens vegvesen (reworded 2026-10-18, PR #102); a date not on 31 December warns without blocking. Saving appends one check; earlier checks never change.
- **AC-5** (end and remove): every current row has "Avslutt" with "Avsluttet dato" (not after today, not before the row's `created_at` day, not before the latest "Kontrollert dato": "Datoen kan ikke være før siste kontroll"); it sets `ended_on`, the row moves to "Historikk", and the class can be added again. A waiting row with no checks also has "Fjern", which deletes it; a row with a check is never deleted. Ending the only valid class of a held area is allowed with the warning "<Navn> er faglig medansvarlig for <område>. Området mangler da godkjenning."
- **AC-6** (states, derived): with `today` in Europe/Oslo: `ended` when `ended_on` is set; `waiting` with no check; else from the latest check (highest `confirmed_at`, then highest uuidv7 `id`): `expired` when `valid_until` is before today, `expiring` when on or before today plus 90 days, else `valid`. Active means `valid` or `expiring` on a member who is not `deactivated` and has no `left` profile (so reactivating restores it). Never stored.
- **AC-7** (history): "Vis kontroller" lists every check newest first (date checked, valid until, what was shown with the description, confirmed by and when). Nothing in the log can be edited or deleted in the app.
- **AC-8** (deputy section): lists "MC (A1, A2, A)", "AM146", "Traktor (T)", each with "Har området siden <date>", "Innehas av <name>" or "Ingen"; the leader has "Tildel" or "Avslutt"; "Tidligere" lists this member's ended assignments. A `deputy_lead` with no current area shows "Faglig medansvarlig uten område. Tildel et område eller endre rollen til lærer på Personer."
- **AC-9** (eligibility): "Tildel" is enabled only when the member has an active authorisation in every class of the area the school offers today (`class_offered.removed_on` null, `licence_class.deputy_area`); otherwise disabled with "Skolen tilbyr ingen klasser i dette området" or "Mangler gyldig godkjenning i <klasser>". Only an `active` `teacher` or `deputy_lead` whose profile is not `left` gets "Tildel". When the leader holds active authorisations in every offered class of the area, the dialog notes, without blocking, that the school needs no medansvarlig for it (tof § 6-6 (5)).
- **AC-10** (assign): the "Tildel <område>" dialog states the law and requires "<Navn> har faktisk undervist i minst 3 år i <klasser>" (the law text ends with "Tell årene personen faktisk har undervist i klassen, ikke tiden siden klassegodkjenningen.", #193); with another holder it says the area ends for them and the button reads "Ta over området". Step up. One transaction under the school lock: re-check AC-9, end the other holder's row today (role to `teacher` if it was their last area), insert the new row with `assigned_on` today and `practice_confirmed_by_member_id` the leader, and make a `teacher` a `deputy_lead`. The section says, without blocking, that a change of faglig medansvarlig must be reported to Statens vegvesen straks, also when both stay at the school ("Meld skriftlig fra til Statens vegvesen straks når faglig medansvarlig byttes eller slutter i rollen, også når personene fortsetter ved skolen", tof § 5-3 (6), #193).
- **AC-11** (end, and the role follows the areas): "Avslutt" on a held area (confirm, step up) sets `ended_on` today; cases are unchanged; with no current area left the role becomes `teacher` in the same transaction. The people page no longer offers `deputy_lead` to invite or change to (still lets an area less `deputy_lead` change to `teacher` or `office`). "Deaktiver" is refused with "Avslutt ansvarsområdene først" (`deputy_areas_open`) while holding an area, so a current holder is always `active`.
- **AC-12** (teacher list): a "Klasser" cell with the codes of the active authorisations in `sort_order` plus "(venter)" when any is waiting, and a "Klasse" filter (all but `B78`, default "Alle klasser") keeping members with an active authorisation in it, in the URL search params beside `q`, `status` and `page`.
- **AC-13** (audit): every write records `member_event` rows in the same transaction with no values: `authorisation_added` (one per add), `authorisation_confirmed` (per confirm, and for an add checked now), `authorisation_ended`, `authorisation_removed`, `deputy_area_assigned`, `deputy_area_ended` (also on the other holder in a takeover), and `role_changed` when AC-10 or AC-11 changes a role. Events name no class or area; a removed waiting row leaves no class behind (accepted).
- **AC-14** (concurrency): confirm, end and remove send `version` and answer `stale` ("Noen andre har endret lærerkortet mens du skrev. Last inn siden på nytt.") when it changed. Confirm bumps the version first with `UPDATE class_authorisation SET updated_at = now() WHERE id = … AND version = … AND ended_on IS NULL RETURNING version` (zero rows is `stale`; it also locks against a parallel end), then inserts the check. Add answers `stale` on a unique violation. Assign sends the holder as loaded and answers `stale` when it, the member's role or status changed, the member already holds it, or `deputy_area_one_current` fires. End answers `stale` when already ended.
- **AC-15** (database backstop): on the app role only the school's active faglig leder may INSERT, UPDATE or DELETE `class_authorisation`, INSERT `class_authorisation_check`, and INSERT or UPDATE `deputy_area_assignment`. Nobody may UPDATE or DELETE a check, or DELETE an authorisation with a check (FK restrict) or a deputy row. SELECT on the two new tables only for the leader and the member's own person; `class_authorisation_check_append_only` refuses UPDATE and DELETE on every role unless `app.purge`. `deputy_area_assignment` SELECT stays open in the school. `teacher_record_role_check` covers the new table (no office rows). The new event kinds are leader only. The platform role has no access.
- **AC-16** (quality): WCAG 2.1 AA (keyboard, visible focus, labelled controls, 390px), axe passes, every string is a Paraglide message, `pnpm lint` passes.
- **AC-17** (date bounds): every date takes 1950-01-01 to today plus 20 years ("Ugyldig dato"), in core and the Zod schemas, as spec 0013 AC-17.

## Key invariants

- At most one current authorisation per member and class; at most one current holder per area.
- A check is never changed or deleted by the app; an authorisation with a check is never deleted.
- The state is always computed by `authorisationState`, so list, card, filter and readiness agree. The SQL class filter repeats the rule (latest check by `confirmed_at` then `id`, `valid_until >= today`, `ended_on` null, member not deactivated or `left`), and a unit plus integration test pins them together.
- Every new `deputy_area_assignment` row was eligible when written and records who confirmed the practice.
- A `deputy_lead` holds at least one current area (except members who were `deputy_lead` before this feature, flagged by AC-8); a `teacher` holds none; a current holder is always `active`.
- Only the active faglig leder writes the two new tables and the deputy table.
- No health data, certificate image or national id number is stored; `shown_note` carries help text against it.

## Gotchas

- "Not before the created day" (AC-5) is checked in core only, since the day depends on Europe/Oslo; the database cannot express it.
- `shown_note`'s CHECK allows null even for `other` on purpose, so anonymising can clear it; core and Zod require it.
- Confirm must bump the authorisation's version through the touch trigger before inserting the check, or two parallel confirms (or a confirm racing an end) both succeed.
- `licenceClassCodes` is an `as const` list of the 19 seeded codes for the Zod schemas; a test pins it to the `licence_class` seed, so a new class needs both.
- Integration tests that insert deputy rows as a non leader had to move to the leader or owner role once the permissive policy was dropped.
- Purge order (closed school purge and the test purge in `packages/db/tests/support/test-db.ts`): `class_authorisation_check` (with `app.purge` on), then `class_authorisation`, before `member`. Catalog: the check table is in `appendOnlyTriggerTables`, `class_authorisation` in `tablesAppMayDelete`.
- Ending or taking over an area takes the person's leader rights on that area's cases (spec 0004) at once; cases keep their people.
- An authorisation is per school (spec 0002): a teacher at two schools is entered twice. Readiness counts a B authorisation for an offered B78.

## Where it lives

- Core: `packages/core/src/people/authorisation.ts`, `packages/core/src/people/deputy.ts`, `areaRole` in `packages/core/src/tenancy/member.ts`
- Db: `packages/db/src/schema/authorisation.ts`, `packages/db/src/schema/deputy.ts`, `packages/db/src/authorisations.ts`, `packages/db/src/deputy-areas.ts`, `packages/db/src/people-admin.ts`, `packages/db/src/teachers.ts`, `packages/db/migrations/0027_class_authorisations.sql`
- Web: `apps/web/src/features/teachers/` (`authorisations.ts` and `authorisation-actions.ts`, `deputy-areas.ts` and `deputy-area-actions.ts`, `authorisation-section.tsx`, `deputy-section.tsx`, `teacher-list.tsx`)
- Tests: `packages/core/tests/people/authorisation.test.ts`, `packages/db/tests/authorisations.int.test.ts`, `packages/db/tests/deputy-areas.int.test.ts`, `apps/web/tests/features/access/server-fn-guard.test.ts`, `apps/web/e2e/teachers.spec.ts`

## Open

Open work is tracked in GitHub Issues:
- [Personal data access and deletion](https://github.com/shift-primal/gront-lys-app/issues/137)
- [Scheduled checks](https://github.com/shift-primal/gront-lys-app/issues/140)
- [Change notice to Statens vegvesen](https://github.com/shift-primal/gront-lys-app/issues/148)
- [Historical backfill and bulk import](https://github.com/shift-primal/gront-lys-app/issues/146)
- [Faglig leder handover and leaving](https://github.com/shift-primal/gront-lys-app/issues/158)
- [Approvals matrix](https://github.com/shift-primal/gront-lys-app/issues/150)
- [Send Statens vegvesen our open questions](https://github.com/shift-primal/gront-lys-app/issues/119)
