# 0015. Class authorisations and deputy areas: one authorisation per teacher and licence class with an append only log of checks, and deputy areas on the teacher card that set the role

**Date**: 2026-10-16
**Status**: In Progress

## Summary

The faglig leder records which licence classes each teacher is approved to teach, and confirms each one in a small dialog: what was shown, the date checked, and the end of the approval period. Each class is one row per teacher, and every confirmation is a new row in a log that is never changed, so the history stays. Whether an authorisation is waiting, valid or historical is worked out from those rows and today's date, never stored. On the same card the leader gives a teacher a deputy area (MC, AM146 or Traktor), which needs a valid authorisation in each class of the area that the school offers, the leader's word on the three years of teaching practice, and a fresh identity check; giving the first area makes the person faglig medansvarlig and ending the last makes them a teacher again.

## Requirements

**User stories**:
- As a faglig leder, I want to record which classes each teacher is approved for and confirm each against what I was shown, so that I can prove only qualified staff teach (tof § 6-6 (1) f).
- As a faglig leder, I want an authorisation to stop counting when its approval period ends, and to confirm it again without retyping, so that my records follow the five year periods (tlf § 18 (6)).
- As a faglig leder, I want to make a teacher faglig medansvarlig for MC, AM146 or Traktor only when they hold the approvals, so that the school may teach those classes when I lack the competence myself (tof § 6-6 (5)).
- As a faglig leder, I want to filter the teacher list by class, so that I see at once who may teach it.
- As a teacher or faglig medansvarlig, I want to see my own class authorisations and areas on my card.

**Acceptance criteria** (the contract):
- **AC-1** (who may): the teacher card (spec 0013) gains two sections after "Undervisning" and before "Kompetanse": "Klassegodkjenninger" and, on a `teacher` or `deputy_lead` card, "Faglig medansvarlig". The faglig leder sees and edits both on every card (their own included for "Klassegodkjenninger"; a `faglig_leder` card has no "Faglig medansvarlig" section). The card's own `teacher` or `deputy_lead` sees both read only, and in "Faglig medansvarlig" only their own current and past areas (no other holders). Office, other teachers and the platform never see them; every server function answers not found to them as spec 0013 AC-1 does. In a closed school both show with no buttons and every write answers `read_only`. A deactivated member's card shows them read only (`member_deactivated` on a write).
- **AC-2** (list): "Klassegodkjenninger" lists the member's authorisations: current ones first (`ended_on` null: waiting, expired, expiring and valid, by `licence_class.sort_order`; an expired row stays here because it can be renewed), then "Historikk" (ended only, newest end first). Each row shows the class label, the state words of AC-6, "Gyldig til <date>" when it has a check, and "Kontrollert <date> av <name>, <shown>" from the latest check (`<name>` is "Navn fjernet" for an anonymised member). An empty list says "Ingen klassegodkjenninger registrert." The leader has "Legg til klasser", and per row the actions AC-3 to AC-5 allow.
- **AC-3** (add): "Legg til klasser" opens a dialog with "Klasser" (checkboxes, at least one, "Velg minst én klasse"), listing every `licence_class` except `B78` (an automatic only B is covered by the B approval) that the member has no current authorisation for (current = `ended_on` null). Below it "Kontroll" offers "Kontroller nå" (the default) or "Kontroller senere". "Kontroller senere" saves the classes as waiting. "Kontroller nå" shows the AC-4 fields once, except "Gyldig til", which is one field per chosen class (each prefilled with the first date typed, since approval periods differ by class group); "Hva ble vist", the description, "Kontrollert dato" and the checkbox are shared. One transaction: one `class_authorisation` row per class, plus one check per class (with its own "Gyldig til") when checked now.
- **AC-4** (confirm): a waiting row has "Bekreft"; a valid, expiring or expired row has "Bekreft på nytt". The dialog takes "Hva ble vist" (required radio: "Sett hos Statens vegvesen (TSK)", "Godkjenningsbevis fra læreren", "Annen dokumentasjon"), "Beskriv dokumentasjonen" (required only for "Annen dokumentasjon", trimmed, 1 to 200, help "Ikke skriv helseopplysninger her"), "Kontrollert dato" (required, default today, not after today, "Datoen kan ikke være frem i tid"), "Gyldig til" (required, the end of the approval period, not before "Kontrollert dato", "Godkjenningen må gjelde på kontrolldatoen"; on "Bekreft på nytt" prefilled with the latest check's date, so it can be confirmed again unchanged), and a required checkbox "Jeg har kontrollert at godkjenningen gjelder for klassen og godkjenningsperioden" ("Du må bekrefte kontrollen"). Help text: "Godkjenningsperioden er fem år og slutter 31. desember (trafikklærerforskriften § 18 (6)). Bruk sluttdatoen du ser hos Statens vegvesen." A "Gyldig til" that is not 31 December shows, without blocking, "Godkjenningsperioder slutter vanligvis 31. desember. Sjekk datoen." Saving appends one check row; earlier checks are never changed.
- **AC-5** (end and remove): every current row (waiting, expired, expiring or valid) has "Avslutt", which takes "Avsluttet dato" (required, not after today, not before the authorisation's `created_at` day, and not before its latest check's "Kontrollert dato": "Datoen kan ikke være før siste kontroll") and confirms "Avslutte godkjenningen for <klasse>? Bruk dette når læreren har mistet godkjenningen i klassen." It sets `ended_on`; the row moves to "Historikk" and the class can be added again as a new row. A waiting row with no checks also has "Fjern" ("Fjerne <klasse>? Bruk dette bare når den ble registrert ved en feil."), which deletes it. A row with a check is never deleted. "Avslutt" on a class that is the only valid one for an area the member holds is allowed, with the warning "<Navn> er faglig medansvarlig for <område>. Området mangler da godkjenning." (readiness, #18, shows it red).
- **AC-6** (states, derived): with `today` in Europe/Oslo: `ended` when `ended_on` is set ("Avsluttet <date>"); otherwise `waiting` with no check ("Venter på kontroll"); otherwise from the latest check (highest `confirmed_at`, then highest `id`, which is a time ordered uuidv7): `expired` when `valid_until` is before today ("Utløpt"), `expiring` when it is within 90 days, on or before today plus 90 days ("Utløper snart"), else `valid` ("Gyldig"). An authorisation counts as active only when its state is `valid` or `expiring` and its member is not `deactivated` and has no `left` profile (derived, so reactivating a member restores it). The state is never stored.
- **AC-7** (history): each row has "Vis kontroller", listing every check newest first: date checked, valid until, what was shown (with the description), confirmed by and when. Nothing in the log can be edited or deleted in the app.
- **AC-8** (deputy section): "Faglig medansvarlig" lists the three areas in order "MC (A1, A2, A)", "AM146", "Traktor (T)". Each shows "Har området siden <date>" when this member holds it, else the current holder ("Innehas av <name>") or "Ingen". The leader has "Tildel" on an area the member does not hold and "Avslutt" on one they hold. Below, "Tidligere" lists this member's ended assignments (area, from, to). A `deputy_lead` with no current area shows "Faglig medansvarlig uten område. Tildel et område eller endre rollen til lærer på Personer."
- **AC-9** (eligibility): "Tildel" is enabled only when, for the area, the member has an active authorisation (AC-6) in every class of the area that the school offers today (`class_offered` with `removed_on` null; `licence_class.deputy_area` = the area). Otherwise it is disabled with one line saying why: "Skolen tilbyr ingen klasser i dette området", or "Mangler gyldig godkjenning i <klasser>". Only an `active` member with role `teacher` or `deputy_lead` whose profile is not `left` gets "Tildel" (`invited`, `no_login` and `deactivated` members, and `office` or `faglig_leder` cards, get none, and the card says nothing more). When the school offers at least one class of the area and the faglig leder has an active authorisation in every one of them, the dialog shows, without blocking, "Du har selv godkjenning i disse klassene, så skolen trenger ikke en faglig medansvarlig for området (trafikkopplæringsforskriften § 6-6 (5))."
- **AC-10** (assign): the "Tildel <område>" dialog shows the law ("Faglig medansvarlig må ha undervisningsrett og minst 3 års undervisningspraksis i hver klasse i området (trafikkopplæringsforskriften § 6-6 (5)). Faglig leder har likevel hovedansvaret.") and a required checkbox "<Navn> har minst 3 års undervisningspraksis i <klasser>" ("Du må bekrefte undervisningspraksis"). When another member holds the area, it also says "<Navn> har området i dag. Det avsluttes når du tildeler det." and the button reads "Ta over området". It asks for step up (spec 0014 AC-7). In one transaction under the school lock: re-checks AC-9; ends the other holder's current row with `ended_on` = today (and, if that was their last area, sets them to `teacher` as AC-11); inserts the new row with `assigned_on` = today and `practice_confirmed_by_member_id` = the leader; if the member is `teacher`, sets the role to `deputy_lead`. The section shows, without blocking, "Endringer av faglig medansvarlig kan være meldepliktige til Statens vegvesen (trafikkopplæringsforskriften § 5-3 (6))."
- **AC-11** (end, and the role follows the areas): "Avslutt" on a held area (after the confirm "Avslutte <område> for <navn>? Saker i området beholder sine personer, men <navn> leder dem ikke lenger.", with step up) sets `ended_on` = today. Cases are not changed. When the member then holds no current area, their role becomes `teacher` in the same transaction. Giving a `teacher` their first area makes them `deputy_lead` (AC-10). The people page no longer offers `deputy_lead` as a role to invite or to change to (spec 0010 AC-3 and AC-11 amended); it still lets a `deputy_lead` with no current area change to `teacher` or `office`. "Deaktiver" on the people page is refused with "Avslutt ansvarsområdene først" (`deputy_areas_open`) while the member holds a current area, as leaving through the card already is (spec 0013 AC-9), so a current holder is always `active`.
- **AC-12** (teacher list): the list (spec 0013 AC-2) gains a "Klasser" cell with the codes of the member's active authorisations in `sort_order` (for example "B, BE, A2"), plus "(venter)" when any is waiting, and a "Klasse" filter (all `licence_class` except `B78`, "Alle klasser" by default) that keeps members with an active authorisation in that class. The filter lives in the URL search params beside `q`, `status` and `page`.
- **AC-13** (audit): every write records `member_event` rows in the same transaction, with the actor, the card's member, the kind and the time, and no values: `authorisation_added` (one per add, whatever the number of classes), `authorisation_confirmed` (one per confirm, and one for an add with "Kontroller nå"), `authorisation_ended`, `authorisation_removed`, `deputy_area_assigned`, `deputy_area_ended` (on the other holder too in a takeover), and `role_changed` with `from_role` and `to_role` when AC-10 or AC-11 changes a role. Events name no class or area (ids and kinds only, as spec 0013); the class and area history lives in the tables themselves, and only a removed waiting row leaves no class behind (accepted).
- **AC-14** (concurrency): confirm, end and remove send the authorisation's `version` and answer `stale` ("Noen andre har endret lærerkortet mens du skrev. Last inn siden på nytt.") when it changed. Confirm bumps the version too: it first runs `UPDATE class_authorisation SET updated_at = now() WHERE id = … AND version = … AND ended_on IS NULL RETURNING version` (the touch trigger bumps `version`; zero rows answers `stale`), which also locks the row against a parallel "Avslutt", then inserts the check. Add answers `stale` when any chosen class got a current row meanwhile (unique violation). Assign sends the area's current holder id as loaded (or none) and answers `stale` when it differs, when the member already holds the area, or when the member's role or status changed since loading; a parallel assign that hits `deputy_area_one_current` answers `stale`. End sends the assignment id and answers `stale` when it is already ended.
- **AC-15** (database backstop): on the app role the database refuses, unless the transaction's user is the school's active faglig leder: any INSERT, UPDATE or DELETE on `class_authorisation`, any INSERT on `class_authorisation_check`, and any INSERT or UPDATE on `deputy_area_assignment`. Nobody on the app role may UPDATE or DELETE `class_authorisation_check`, or DELETE a `class_authorisation` that has a check (FK restrict) or `deputy_area_assignment`. SELECT on `class_authorisation` and `class_authorisation_check` is allowed only to the active faglig leder and the member's own person. `class_authorisation_check` also has a `class_authorisation_check_append_only` trigger refusing UPDATE and DELETE on every role unless `app.purge` is on, like `member_event`. `deputy_area_assignment` SELECT stays open inside the school (spec 0004 reads it for case visibility). Office members get no authorisation row (the `teacher_record_role_check` trigger covers the new table). The new `member_event` kinds are leader only. The platform role has no access to the two new tables.
- **AC-16** (quality): the sections and every dialog meet WCAG 2.1 AA (keyboard, visible focus, labelled controls, works at 390px), pass the axe run, every string is a Paraglide message, and `pnpm lint` passes.
- **AC-17** (date bounds): every date here takes 1950-01-01 to today plus 20 years ("Ugyldig dato"), in core and the Zod schemas, as spec 0013 AC-17.

## Decision

**Chosen option**: Option 1: one `class_authorisation` row per member and licence class (current while `ended_on` is null), an append only `class_authorisation_check` log holding every confirmation, states derived in core from those rows and today, and the existing `deputy_area_assignment` made leader only and written by a step up dialog on the card that also moves the role between `teacher` and `deputy_lead`.

It records exactly what the law asks the leader to make sure of (who may teach which class) with proof that cannot be quietly rewritten, keeps readiness (#18) a pure computation over rows, and reuses the deputy table and case access spec 0004 already built.

**Implementation skills**: `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `shadcn` (user level) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning, the legal basis from the faglig leder agent, the options compared and every sub decision with its runner up: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one migration, `NNNN_class_authorisations` with the next free number when built: the journal ends at `0023` today and #12 M3 adds the next one)

`class_authorisation` (new, `schoolTable`: `id`, `school_id`, standard columns, `version`, the touch trigger)

| Column | Type | Null | Notes |
|---|---|---|---|
| `member_id` | uuid | no | FK `(school_id, member_id) → member(school_id, id)` on delete restrict |
| `class_code` | text | no | FK `licence_class(code)`; `CHECK (class_code <> 'B78')` |
| `ended_on` | date | yes | null while current. "Not before the created day" (AC-5) is checked in core only, since that day depends on Europe/Oslo |

Keys: `class_authorisation_one_current`: `unique (school_id, member_id, class_code) where ended_on is null`; index `(school_id, member_id)`; index `(school_id, class_code) where ended_on is null` for the list filter.

`class_authorisation_check` (new, `schoolTable`, append only)

| Column | Type | Null | Notes |
|---|---|---|---|
| `authorisation_id` | uuid | no | FK `(school_id, authorisation_id) → class_authorisation(school_id, id)` on delete restrict; index `(school_id, authorisation_id, confirmed_at desc, id desc)` |
| `shown` | text | no | `svv`, `teacher_document`, `other` (one `as const` array in core, `CHECK` from it) |
| `shown_note` | text | yes | `CHECK (length between 1 and 200)`; `CHECK (shown_note is null or shown = 'other')` (core and Zod require it for `other`; the check allows null so anonymising can clear it) |
| `checked_on` | date | no | |
| `valid_until` | date | no | `CHECK (valid_until >= checked_on)` |
| `confirmed_by_member_id` | uuid | no | FK `(school_id, confirmed_by_member_id) → member(school_id, id)` on delete restrict |
| `confirmed_at` | timestamptz | no | the transaction's `now` |

`deputy_area_assignment` (exists, spec 0004) gains one column:

| Column | Type | Null | Notes |
|---|---|---|---|
| `practice_confirmed_by_member_id` | uuid | yes | FK `(school_id, …) → member(school_id, id)`; the leader who ticked the three years. Null only on rows made before this migration (none in production today); every new row sets it (core and the insert policy `with check (practice_confirmed_by_member_id is not null)`) |

`member_event`: `memberEventKinds` gains `authorisation_added`, `authorisation_confirmed`, `authorisation_ended`, `authorisation_removed`, `deputy_area_assigned`, `deputy_area_ended`; the kind `CHECK` is regenerated. `member_event_roles_by_kind` is unchanged (the existing `role_changed` carries the roles). The insert policy needs no change: these kinds come from the leader, which it already allows.

Policies and grants (app role, `gront_lys_app`):
- `class_authorisation` and `class_authorisation_check` SELECT: `school_id = app_school_id() and (app_actor_is_faglig_leder() or self)`, self inline as spec 0013 (for the check table through its authorisation's `member_id`).
- `class_authorisation` INSERT, UPDATE, DELETE and `class_authorisation_check` INSERT: `app_actor_is_faglig_leder()`. Grants: SELECT, INSERT, UPDATE (`ended_on`, `version`, `updated_at`), DELETE on `class_authorisation`; SELECT, INSERT on `class_authorisation_check` (no UPDATE, no DELETE).
- `deputy_area_assignment`: the migration drops the permissive `deputy_area_assignment_app_all` (from `0013_permission_model.sql`) by name and replaces it with a SELECT policy (`school_id = app_school_id()`, unchanged reach) and INSERT and UPDATE policies with `app_actor_is_faglig_leder()`. Grants unchanged (SELECT, INSERT, `UPDATE (ended_on)`), plus INSERT covers the new column. Existing integration tests that insert deputy rows as a non leader (`permissions.int.test.ts`, `tenancy.int.test.ts`, to check) move to the leader or the owner role.
- `teacher_record_role_check` is attached to `class_authorisation` too (no row for an `office` member). The role change to `office` on the people page is already refused while a non `left` profile exists (spec 0013 AC-14); it is also refused while the member has a current authorisation, expired ones included (`ended_on` null: "Personen har klassegodkjenninger. Avslutt dem først.", `authorisations_open`).
- No platform grants. `schoolTable` brings the open school policies, so a closed school is read only. Catalog: `class_authorisation_check` joins `appendOnlyTriggerTables`, `class_authorisation` joins `tablesAppMayDelete`, both join the school table lists. The closed school purge (and the test purge in `packages/db/tests/support/test-db.ts`) deletes `class_authorisation_check` (with `app.purge` on), then `class_authorisation`, before `member`; `deputy_area_assignment` is already listed.

Relationships: `member` 1:N `class_authorisation` (at most one current per class); `class_authorisation` 1:N `class_authorisation_check`; `licence_class` 1:N `class_authorisation`; `member` 1:N `deputy_area_assignment` (at most one current holder per area per school, existing).

**State transitions**

`class_authorisation` (derived, AC-6): `waiting` → (confirm) → `valid` / `expiring` → (date passes) → `expired` → (confirm again with a later date) → `valid`. Ended is final; a new row starts again. `waiting` with no check → (Fjern) → deleted. Any of `waiting`, `valid`, `expiring`, `expired` → (Avslutt) → `ended`. An expired row is renewed with "Bekreft på nytt" or ended; adding the class again needs it ended first, so it is never duplicated.

`deputy_area_assignment` (spec 0004): current → ended (final). Member role: `teacher` → `deputy_lead` on the first current area; `deputy_lead` → `teacher` when the last current area ends.

**API surface** (server functions in `apps/web/src/features/teachers/authorisations.ts` and `deputy-areas.ts`, all `schoolInput` and `schoolHandler`, card functions pass `targetMemberId` so the self rule applies; reads come with `getTeacherCard`)

| Function | Method | Key inputs | Key outputs | Key | Key errors |
|---|---|---|---|---|---|
| `getTeacherCard` (extended) | GET | `slug`, `memberId` | adds `authorisations` (id, class, state, version, latest check, check count), `deputy` (per area: held since, holder id and name, eligibility reason), `deputyHistory`, `leaderCovers` per area | `teacher.viewCard` | not found |
| `listTeacherChecks` | GET | `authorisationId` | every check with the confirmer's name | `teacher.viewCard` (target from the row) | not found |
| `addAuthorisations` | POST | `memberId`, `classes[]` (1 to 18, distinct codes; each `{ code, validUntil? }`, `validUntil` required when `check` is sent), `check?` (`shown`, `shownNote?`, `checkedOn`, `attested: true`) | ids | `authorisation.confirm` | `stale`, `read_only`, `member_deactivated`, `not_allowed` (office or left), field issues |
| `confirmAuthorisation` | POST | `id`, `version`, `shown`, `shownNote?`, `checkedOn`, `validUntil`, `attested: true` | `version` | `authorisation.confirm` | `stale`, `read_only`, `ended`, field issues |
| `endAuthorisation` | POST | `id`, `version`, `endedOn` | `version` | `authorisation.confirm` | `stale`, `read_only`, `ended`, `before_check` |
| `removeAuthorisation` | POST | `id`, `version` | | `authorisation.confirm` | `stale`, `read_only`, `has_checks` |
| `assignDeputyArea` | POST | `memberId`, `area`, `expectedHolderId?`, `practiceConfirmed: true` | | `deputyArea.assign`, `stepUp` | `stale`, `read_only`, `not_eligible` (with reason), `not_allowed` (not an active teacher or deputy), `step_up_required` |
| `endDeputyArea` | POST | `assignmentId` | | `deputyArea.assign`, `stepUp` | `stale`, `read_only`, `step_up_required` |
| `listTeachers` (extended) | GET | adds `classCode?` | rows add `classes`, `hasWaiting` | `teacher.list` | |

`authorisation.confirm` and `deputyArea.assign` already exist (spec 0004, leader only, write). `confirmAuthorisation`, `endAuthorisation`, `removeAuthorisation` and `listTeacherChecks` find the target member through the authorisation's `member_id`; `endDeputyArea` through the assignment's. Every handler loads the target member first and answers not found when it is missing, `office` (except reads of an ended history, which the card does not show) or anonymised. Every write takes the school lock with `lockLeaderContext`. `assignDeputyArea` and `endDeputyArea` join the step up guard list in `server-fn-guard.test.ts` (spec 0014). The role change in AC-10 and AC-11 is a new core action in `memberTransition`, `{ kind: 'areaRole', to: 'teacher' | 'deputy_lead' }`, allowed only on an `active` member moving between `teacher` and `deputy_lead`; the existing `changeRole` now refuses `deputy_lead` as a target (`invalid_transition`), and the people page's `changeMemberRole` and `inviteMember` drop `deputy_lead` from their Zod enum. One new db helper in `packages/db/src/deputy-areas.ts` runs the whole write under the school lock: it ends or inserts the area row(s) first, counts each affected member's current areas, then for each member whose role must move applies `areaRole` and writes the role and its `role_changed` event (reusing the private `changeMember` from `people-admin.ts`, exported for this, without its area refusal). `deactivateMember` gains the `deputy_areas_open` refusal (AC-11).

**Error mapping**: `class_authorisation_one_current` (23505) → `stale`; `deputy_area_one_current` (23505) → `stale`; the date, length and `shown` checks (23514) → the matching field error (core first, these are the backstop); 23503 on deleting an authorisation with a check → `has_checks` (core first); 42501 from a policy or trigger → throw (a bug).

**Core** (`packages/core/src/people/authorisation.ts` and `deputy.ts`, pure): `authorisationShown` (`svv`, `teacher_document`, `other`), the Zod schemas (add, confirm, end, assign; shared by browser and server, no words), `authorisableClasses(classes)` (all but `B78`), `authorisationState(row, checks, today)` → `'ended' | 'waiting' | 'expired' | 'expiring' | 'valid'`, `isActiveAuthorisation`, `latestCheck`, `canEnd`, `canRemove`, `areaClasses(area, licenceClasses, offered)` (the area's classes the school offers today), `deputyEligibility(member, profile, authorisations, offeredAreaClasses, today)` → `Result<void, 'no_offered_classes' | { missing: readonly string[] } | 'not_allowed'>` (`not_allowed` unless `active`, `teacher` or `deputy_lead`, profile not `left`), `leaderCoversArea(...)` → boolean (false with no offered class), `roleAfterAreas(role, currentAreaCount)` → `teacher | deputy_lead | unchanged`, `periodEndHint(validUntil)` (true when not 31 December), `licenceClassCodes` (an `as const` list of the 19 seeded codes, with a test pinned to the `licence_class` seed, so the Zod schemas can validate codes), and the existing `addDays` from `packages/core/src/oslo.ts`.

**Value sourcing**

| Action | Value | Source |
|---|---|---|
| every action | school, actor member and role | `schoolHandler` |
| card | target member, role, status, profile status | `member`, `teacher_profile` (spec 0013) |
| AC-2 | class label and order | `licence_class.label`, `sort_order` |
| AC-2, AC-7 | latest and all checks | `class_authorisation_check` by `authorisation_id`, ordered by `confirmed_at` desc, then `id` desc |
| AC-2, AC-7 | confirmer's name | `member.given_name`, `family_name` of `confirmed_by_member_id`; "Navn fjernet" when anonymised |
| AC-3 | classes to offer | `authorisableClasses(licence_class)` minus the member's current `class_code`s |
| AC-4 | prefilled "Gyldig til" | the latest check's `valid_until` |
| AC-4, AC-5, AC-6, AC-9 | `today` | `osloDay(now)`, `now` at the edge |
| AC-4 | `confirmed_at`, `confirmed_by_member_id` | the transaction's `now`; the actor from `schoolHandler` |
| AC-5 | the authorisation's created day, the latest check date | `osloDay(class_authorisation.created_at)`; the latest check's `checked_on` |
| AC-5 | the area warning | the member's current `deputy_area_assignment` rows and `areaClasses` |
| AC-6 | "today plus 90 days" | `addDays(today, 90)` |
| AC-8 | holder of each area (leader view only) | current `deputy_area_assignment` (any member in the school) joined to `member` names |
| AC-9 | offered classes of the area | `class_offered` (`removed_on` null) joined to `licence_class.deputy_area` |
| AC-9 | the leader covers the area | the active `faglig_leder` member's authorisations through the same `deputyEligibility` rule |
| AC-10 | `assigned_on`, takeover `ended_on` | `today` |
| AC-10 | `practice_confirmed_by_member_id` | the actor, sent only with `practiceConfirmed: true` |
| AC-10, AC-11 | the new role | `roleAfterAreas` over the member's role and current area count after the write |
| AC-6, AC-12 | member counts as active | `member.status`, `teacher_profile.employment_status` |
| AC-12 | classes cell, filter | active authorisations computed in core over the page's rows (at most 50 members), filter in SQL by a current row whose latest check (by `confirmed_at`, `id`) has `valid_until >= today`, on a member that is not deactivated and not `left` |
| AC-13 | event kinds | the action, plus `role_changed` from `roleAfterAreas` |
| AC-14 | `version`, `expectedHolderId` | as loaded by `getTeacherCard` |

**Key invariants**
- At most one current authorisation per member and class; at most one current holder per area (unique partial keys).
- A check is never changed or deleted by the app; an authorisation with a check is never deleted.
- The state of an authorisation is always computed (`authorisationState`), never stored, so list, card, filter and #18 agree. The SQL filter in AC-12 uses the same rule (latest check by `confirmed_at` then `id`, `valid_until >= today`, `ended_on` null, member not deactivated or left) and a unit plus integration test pins them together.
- Every new `deputy_area_assignment` row was eligible at the time it was written and records who confirmed the practice. Later expiry does not end it; #18 shows it.
- A `deputy_lead` holds at least one current area, except members who were `deputy_lead` before this feature (the card flags them, AC-8). A `teacher` holds none. A current holder is always `active` (assign needs it, deactivate and leave are refused while holding).
- Only the active faglig leder writes the two new tables and the deputy table.
- No health data, certificate image or national id number is stored; `shown_note` carries help text against it.

**Security model**: the faglig leder reads and writes every authorisation and area (tof § 6-6 (1) f and j make them answer for who teaches what); the person reads their own; office and the platform see none. Deputy area changes change case access (spec 0004), so they ask for step up (spec 0014). Compliance scope is GDPR, school as controller and Grønt Lys as processor (spec 0002): authorisations are ordinary personal data about employees (art. 6 (1) c with tof § 6-6), no special category data. The log is kept with the school's records and purged with the school; anonymising a member clears `shown_note` through the `app.purge` exception of the append only trigger (Follow-up). Every write is audited in `member_event` (AC-13); no value goes to a log or Sentry.

**Configuration required**: none.

**Critical test scenarios**
- Happy path (e2e): the leader opens a teacher card, adds B and BE checked now (seen at Statens vegvesen, valid until 31.12.2028), sees both "Gyldig", the list shows "B, BE" and the "Klasse" filter on BE keeps the teacher; adds A1, A2, A "senere", the school offers A2; confirms A2; "Tildel" MC is enabled, the step up dialog appears, the three years box is required, assigning makes the person "Faglig medansvarlig"; axe passes at 390px; verifies **AC-1** to **AC-4**, **AC-8** to **AC-10**, **AC-12**, **AC-16**.
- States (unit): `authorisationState` around today, today plus 90 days, an ended row, several checks out of order; `periodEndHint`; `deputyEligibility` with no offered classes, a missing class, an expired one, an office member; verifies **AC-6**, **AC-9**.
- Confirm again (integration): "Bekreft på nytt" with the same date appends a second check, the first is unchanged; an expired row confirmed with a later date is valid again; a stale version answers `stale`; verifies **AC-4**, **AC-7**, **AC-14**.
- End and remove (integration): ending a valid or an expired row lets the class be added again as a new row; an end date before the latest check answers `before_check`; removing a row with a check answers `has_checks`; removing a waiting row deletes it; verifies **AC-5**.
- Double confirm (integration): two confirms with the same version: the second answers `stale` and writes no check; a confirm racing an end leaves either the check or the end, never a check on an ended row; verifies **AC-14**.
- Leavers (unit and integration): a deactivated or `left` member's valid authorisation does not count as active and drops out of the class filter; reactivating restores it; deactivating a member who holds an area answers `deputy_areas_open`; an `invited` member gets no "Tildel"; verifies **AC-6**, **AC-9**, **AC-11**, **AC-12**.
- Takeover (integration): assigning MC held by another member ends their row, sets them to `teacher` when it was their last area, writes both members' events; a parallel assign answers `stale`; ending the last area makes the member `teacher`; verifies **AC-10**, **AC-11**, **AC-13**, **AC-14**.
- Step up (integration): `assignDeputyArea` and `endDeputyArea` on a session not confirmed in 10 minutes answer `step_up_required` and write nothing; the guard test fails when either loses `stepUp: true`; verifies **AC-10**, **AC-11**.
- Database guard (integration): as a teacher on the app role, reading another member's authorisations returns none, inserting an authorisation, a check or a deputy row is refused; as the leader and as the owner, updating or deleting a check is refused unless `app.purge` is on; deleting an authorisation with a check fails; an office member's authorisation is refused by the trigger; the platform role is refused; verifies **AC-15**.
- Auth: office gets not found on every new function; a teacher reads their own sections and gets not found on another's checks; a closed school answers `read_only`; verifies **AC-1**.
- People page: inviting or changing a role to `deputy_lead` is rejected by the schema and by core; changing a member with a current (also expired) authorisation to office answers `authorisations_open`; verifies **AC-11**, **AC-15**.
- Add with several dates (integration): adding B and C checked now with different "Gyldig til" stores one check per class with its own date; verifies **AC-3**.

## Build plan

Tracer Bullet: one thin thread through every layer first (core rule, migration, one card section end to end), then thicken.

1. Core: `authorisation.ts` and `deputy.ts` with the schemas, `authorisationState`, eligibility, `roleAfterAreas`, `periodEndHint`, the new member event kinds, with unit tests; satisfies **AC-3** to **AC-6**, **AC-9** to **AC-11**, **AC-17**.
2. Migration: the two tables, their keys and checks, the append only trigger, the deputy column, dropping `deputy_area_assignment_app_all` and the leader only policies on all three, grants, the role check trigger on the new table, the regenerated kind check, catalog lists, the purge order and the test purge; integration tests for every policy, grant, trigger and key. Merge main and regenerate the number first if another migration landed (build order rule). Satisfies **AC-13**, **AC-15**.
3. Thin thread: "Klassegodkjenninger" on the card with the list, "Legg til klasser" (both paths) and "Bekreft", `getTeacherCard` extended, the self read only view; satisfies **AC-1** to **AC-4**, **AC-6**, **AC-13**, **AC-14**.
4. History, "Avslutt", "Fjern" and "Vis kontroller"; satisfies **AC-5**, **AC-7**, **AC-13**, **AC-14**.
5. Deputy areas: the section, eligibility, the assign and end dialogs with step up and the takeover, the `areaRole` core action and the deputy area db helper, the people page enum change, the `deputy_areas_open` refusal on deactivate and the `authorisations_open` refusal; satisfies **AC-8** to **AC-11**, **AC-13** to **AC-15**.
6. The teacher list "Klasser" cell and "Klasse" filter; satisfies **AC-12**.
7. The e2e happy path with axe, the auth and closed school checks; satisfies **AC-1**, **AC-16**.

## Consequences

**Positive**:
- #18 (readiness) gets everything it needs as rows: offered classes, each teacher's active classes, the leader's own classes, and area holders.
- The proof of each check is kept as written, so the school can show an inspector what was checked, when and by whom.
- The `deputy_lead` role now always means "holds an area", so case access (spec 0004) and the role agree.

**Negative / tradeoffs**:
- The leader types every authorisation; nothing is fetched from Statens vegvesen (no API) and teachers cannot suggest their own.
- The three years of practice rest on the leader's tick, not a computed date; a wrong tick is recorded with the leader's name, not prevented.
- Recertification reminders in the inbox (F-032, 90 days before) wait for scheduled checks (#28); until then only the "Utløper snart" words show.
- An authorisation is per school (spec 0002): a teacher at two schools is entered twice.
- Removing `deputy_lead` from the invite and role change amends spec 0010; a deputy is now always made on the card.
- Two more tables in the purge and catalog lists, six more `member_event` kinds.
- Ending or taking over an area takes the person's leader rights on that area's cases (spec 0004) at once; the cases keep their people, nobody is moved.
- "Deaktiver" on the people page now needs the person's areas ended first, one more step for the leader.

**Neutral**:
- `B78` is never authorised on its own; #18 counts a B authorisation for an offered B78.
- `assigned_on` and a takeover's `ended_on` are always today; backfilling past assignments waits for the import (#34).
- A medansvarlig change is shown as possibly reportable, not added to a letter; #38 reads `deputy_area_assignment` history when it is built.

## Follow-up

- [ ] #18: derive class cover from the leader's own active authorisations, area holders (with their current eligibility), and the § 6-6 (3) and (4) exceptions for S and the heavy classes; count B for B78.
- [ ] #28: an inbox item 90 days before an authorisation's `valid_until` (F-032).
- [ ] #38: decide whether a faglig medansvarlig change belongs on the change notice (§ 5-3 (6) "andre forhold", unconfirmed).
- [ ] #34 (import): backfilled authorisations labelled "reference only" (F-081) and past deputy assignments with their real dates.
- [ ] Anonymising a member (spec 0002) should clear `class_authorisation_check.shown_note` (with `app.purge` on, the append only exception); add it to the anonymise step.
- [ ] #51 (handover): a successor who is `deputy_lead` must have their areas ended in the handover write (or it is refused with `deputy_areas_open`), since a faglig leder holds no area.
- [ ] Ask Statens vegvesen: whether TSK shows a per class end date, how "3 års undervisningspraksis" is counted, and whether a medansvarlig change must be reported.
- [ ] #40 (approvals matrix): read and confirm from these same rows, never a copy.
- [ ] Existing `deputy_lead` members with no area (made through spec 0010) are flagged on the card, not converted; check production for any before the build.
