# 0011. School information and teaching offer: one leader only page with a save per section, `class_offered` as spec 0002 designed it, and a small log of the changes Statens vegvesen must hear about

**Date**: 2026-10-06
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0011-school-information).

## Summary

The faglig leder gets a "Skolen" page with five sections that each save on their own: name and approval, place of business, postal address, contact, and the classes the school offers. The law (tof § 5-2 (2)) asks a school only for its business name, org number, fixed place of business, the classes offered and an approved faglig leder, and [spec 0002](../0002-data-model-tenancy/index.md) already has a column for each, so no school columns are added. The new tables are `class_offered` (as spec 0002 designed it, plus two checks) and `school_event`, a tiny append only log of the changes Statens vegvesen must hear about at once (tof § 5-3 (6)), which the change notice (#38) will read. The database now refuses a school or class change from anyone but the active faglig leder.

## Decision

- **Option 1**: one leader only page on the existing `school` columns with a save per section, `class_offered` migrated as spec 0002 designed it, a database guard on school and class writes, and an append only `school_event` for only the reportable changes. Kasper confirmed the field set, who reads the page, class dates, the wrong class undo, the log's shape and the org number dialog on 2026-10-06.
- **Migration `0020_school_information`**:
  - `school`: no new columns. Two checks, `school_visit_address_complete` and `school_postal_address_complete` (street, postcode and city all null or all set). Trigger `school_app_guard` (`BEFORE UPDATE ON school FOR EACH ROW`, `SECURITY INVOKER` like [spec 0010](../0010-teacher-office-accounts/index.md)'s `member_app_guard`): when `current_user` is `gront_lys_app` and `app_actor_is_faglig_leder()` is false it raises `insufficient_privilege` (42501); every other role passes. No "nothing changed" exception, since the only app role UPDATE is the leader's save and an unchanged save writes nothing. No `OLD.id = app_school_id()` check either, since the existing `school_app_update` policy (own school only) already limits the row. The closed school rule stays.
  - `class_offered` (`schoolTable`): `class_code` (FK `licence_class(code)`), `offered_from` date, `tea_confirmed_on` date (the day the leader saw the class on the approved offer in TEA), `removed_on` date, `removal_reason` (`length between 1 and 500`). Spec 0002's rules: `class_offered_current_unique` = `unique (school_id, class_code) where removed_on is null`; `(removed_on is null) = (removal_reason is null)`; `removed_on is null or removed_on >= offered_from`. Index `(school_id, class_code, offered_from)` for the overlap read. Policies: app SELECT in own school; app INSERT and UPDATE also need `app_actor_is_faglig_leder()`; a restrictive app UPDATE `USING (removed_on is null)`. Grants: SELECT, INSERT, UPDATE of (`tea_confirmed_on`, `removed_on`, `removal_reason`) only; no DELETE.
  - `school_event` (`schoolTable`): `actor_member_id` (FK `(school_id, actor_member_id) → member(school_id, id)` on delete restrict) and `kind` (`legal_name_changed`, `org_number_changed`, `place_of_business_changed`, CHECK from `schoolEventKinds` in core). Index `(school_id, created_at)`. Append only trigger as `member_event`. App SELECT and INSERT for the leader only. Both new tables are in the catalog lists.
- **Class row states**: current (`tea_confirmed_on` null or set, may move between the two) → removed (final). A class offered again is a new row, a new period.
- **Core** (`packages/core/src/tenancy/school-info.ts`, pure): the Zod schema of each section (shared by browser and server, no words), `normalisePhone`, `reportableChanges(before, after)` → the AC-8 kinds, `canAddClass(periods, offeredFrom, today)` → `overlaps_previous | in_future`, `canRemoveClass(row, removedOn, today)` → `before_start | in_future`, `schoolEventKinds`. Access key `school.viewInfo` (leader only, read) beside the existing `school.editInfo` in `access/school.ts`. `today` comes from `osloDay(now)` (`packages/core/src/oslo.ts`), `now` passed in at the edge.
- **Server functions** (`apps/web/src/features/school-info/server.ts`, `schoolInput` plus `schoolHandler`): `getSchoolInfo` (`school.viewInfo`: the four sections, `version`, current and removed `classes`, `addableClasses` = `licence_class` minus current codes, `today`, `readOnly` when closed); `saveSchoolIdentity`, `saveVisitAddress`, `savePostalAddress`, `saveSchoolContact`, `addOfferedClass`, `setClassTeaDate` (`confirmedOn` undefined clears it), `removeOfferedClass` (all `school.editInfo`). DB side in `packages/db/src/school-info.ts`.
- **Saves**: each takes the school lock with `lockLeaderContext` first, reads the row, compares with `reportableChanges`, returns the unchanged version without writing when nothing differs, else `UPDATE … WHERE id = school AND version = :version RETURNING version`; zero rows answers `stale` (the spec 0008 `renameSchool` pattern). Overlap is checked after the lock, so two adds cannot race past it.
- **Error mapping**: `class_offered_current_unique` (23505) → `already_offered`; the two address checks (23514) → `address_incomplete` (core checks first); `school_org_number_valid` (23514) → `invalid_org_number`; 42501 from the policies or `school_app_guard` → throw (a bug; `mapConstraintError` already rethrows unmapped codes).
- **Privacy**: the contact name, phone and email may be a person's data (GDPR, the school is controller); they are never logged or put in `school_event`. The system admin's platform view keeps showing school details as spec 0002 promised. Every member may read `class_offered` of their own school.
- **Readiness is never stored**: [spec 0022](../0022-compliance-readiness-board/index.md) derives it from these rows. The page stays leader only (`school.viewInfo` unchanged by #18).

## Rejected options

- **The full F-070 profile** (sub unit number, website, owner, ownership type and date, owner contact, billing address): no law asks for them, a longer form for every school, and more personal data. Nullable columns are easy to add later.
- **A full audit log of every field with old and new values**: keeps old contact data forever against data minimisation; more than #38 needs.
- **No log, #38 diffs snapshots**: loses when a change happened, and a change undone between letters vanishes.
- **A restrictive UPDATE policy `USING (app_actor_is_faglig_leder())` as the school guard** (the spec's first draft, `school_app_leader_update`): Postgres applies an UPDATE policy's USING to `SELECT … FOR NO KEY UPDATE` too, so `lockLeaderContext` would find no row whenever the caller is not yet the active leader, and the invitee's accept would answer `not_found`. It would also make a non leader's save match zero rows and read as `stale`.
- **A split policy `USING (true) WITH CHECK (app_actor_is_faglig_leder())`**: works, but one "tidy up" of USING silently breaks every accept, and the trigger reads like `member_app_guard`.
- **A page per section**: one URL for guided setup (#47) to link.
- **Every leader role reads the page, read only**: it stays leader only, like the people page; #18 could have widened it and did not.
- **A version per section** (new columns): the row `version` is the existing pattern.
- **Blocking an org number change until a reason is given**: the new approval question is unconfirmed, so the page advises.
- **A `postal_same` flag**: a copy button needs no extra column or sync rule.
- **`libphonenumber`**: a dependency for one field.
- **Future class dates**: the page records what happened; planned changes are not tracked.
- **Reopening the old row when a class is offered again**: periods must never overlap for #38.
- **Deleting a wrongly added class within a grace period**: keeps the trail honest.
- **TEA date set once only**: a leader must be able to fix a typo.
- **Logging approval reference changes**: it is Statens vegvesen's own data.

## Acceptance criteria

- **AC-1** (page and who may): `/s/<slug>/skole` and a "Skolen" menu link exist only for the active faglig leder; any other member gets the normal not found answer on the page and on a direct server function call (read key `school.viewInfo`, writes `school.editInfo`). In a paused school everyone sees the paused page. In a closed school the leader sees the page with no edit buttons, and every write answers `read_only` ("Skolen er avsluttet. Ingenting kan endres.").
- **AC-2** (sections): in order "Navn og godkjenning", "Forretningssted", "Postadresse", "Kontakt", "Klasser skolen tilbyr". The first four show saved values (or "Ikke fylt ut") and "Endre", which turns that section alone into a form with "Lagre" and "Avbryt". Saving one section never sends or changes another's fields. Saving values equal to the stored ones writes and records nothing.
- **AC-3** (name and approval): "Visningsnavn" (required, trimmed, 1 to 120), "Foretaksnavn" (optional, 1 to 200; help "Navnet i Brønnøysundregistrene"), "Organisasjonsnummer" (required, 9 digits with the mod 11 check, spaces removed first; "Ugyldig organisasjonsnummer") and "Godkjenningsreferanse" (optional, 1 to 100; help "Fra godkjenningsbrevet fra Statens vegvesen"). An empty optional field is stored as null.
- **AC-4** (org number change): a changed org number makes "Lagre" first open "Endre organisasjonsnummer?" saying "Et nytt organisasjonsnummer kan bety et nytt foretak. Avklar med Statens vegvesen om skolen trenger ny godkjenning." with "Endre" and "Avbryt"; only "Endre" saves.
- **AC-5** (addresses): "Forretningssted" and "Postadresse" each take street (trimmed, 1 to 200), postcode (exactly 4 digits; "Postnummeret må ha fire sifre") and city (trimmed, 1 to 100), all three or none ("Fyll ut adresse, postnummer og sted, eller la alle stå tomme"). "Postadresse" has "Samme som forretningssted", which copies the saved place of business into the form; nothing is linked.
- **AC-6** (contact): name (trimmed, 1 to 120), phone (spaces removed, then `^\+?\d{8,15}$`; "Ugyldig telefonnummer") and email (valid, at most 254, lower cased), each optional. The section says "Faglig leder er skolens kontaktperson mot Statens vegvesen (trafikkopplæringsforskriften § 6-6). Dette er skolens kontakt for alt annet."
- **AC-7** (notice hint): "Navn og godkjenning" and "Forretningssted" show, without blocking, "Endringer i foretaksnavn, organisasjonsnummer eller forretningssted skal meldes skriftlig til Statens vegvesen straks (trafikkopplæringsforskriften § 5-3)."
- **AC-8** (reportable log): in the save's transaction, a change to `legal_name` records one `school_event` `legal_name_changed`, to `org_number` `org_number_changed`, and to any of `visit_street`, `visit_postcode`, `visit_city` one `place_of_business_changed`; each holds actor, kind and time, no values. Display name, approval reference, postal address and contact record nothing. A trigger refuses UPDATE and DELETE on `school_event` for every role, except an owner DELETE with `app.purge` on (as `member_event`).
- **AC-9** (concurrency): every section save sends the `school.version` the page loaded and gets the new one back. If the row changed meanwhile (another tab, the admin renaming the school), it writes nothing and answers `stale`: "Noen andre har endret skolen mens du skrev. Last inn siden på nytt."
- **AC-10** (class list): the current `class_offered` rows (`removed_on` null) in `licence_class.sort_order`, each with the label, "Tilbys fra <date>" and "Sett i TEA <date>" or "Ikke bekreftet i TEA". Empty: "Skolen har ikke registrert noen klasser ennå." "Vis tidligere klasser" adds removed rows with "Tilbudt <from> til <removed>" and the reason. Dates `nb-NO`, Europe/Oslo.
- **AC-11** (add a class): "Legg til klasse" opens a dialog with a class select (only classes with no current row), "Tilbys fra" (default today in Europe/Oslo, not after today) and "Legg til", inserting a row with `tea_confirmed_on` null. Refusals: `already_offered` ("Klassen er allerede registrert"); `overlaps_previous` ("Datoen er før klassen sist ble fjernet") when an earlier period's `removed_on` is after the typed date.
- **AC-12** (seen on TEA): "Sett i TEA" on a current row opens a dialog with "Dato du så klassen i TEA" (default today, not after today) and sets `tea_confirmed_on`; with a date already set it also offers "Fjern datoen" (back to null). It says "Sjekk at klassen står på skolens godkjente tilbud i TEA. Det er TEA som gjelder, ikke registreringen her."
- **AC-13** (remove a class): "Fjern" opens a dialog with "Gjelder fra" (default today, not before `offered_from`, not after today) and "Begrunnelse" (required, trimmed, 1 to 500, help "Ikke skriv personopplysninger her"), setting `removed_on` and `removal_reason`; the row then shows only under "Vis tidligere klasser" and never changes again. It says "Endringer i klassetilbudet bør meldes til Statens vegvesen."
- **AC-14** (class concurrency): each class write sends the row's `version`; a changed or removed row answers `stale` with the AC-9 words, and the dialog stays open.
- **AC-15** (database backstop): on the app role the database refuses an UPDATE of `school` unless the user is the school's active faglig leder; refuses INSERT and UPDATE on `class_offered` unless the same holds; allows UPDATE on `class_offered` only of `tea_confirmed_on`, `removed_on`, `removal_reason` and only while `removed_on` is null; grants no DELETE on it; allows INSERT and SELECT on `school_event` only for the active leader. Every member may SELECT `class_offered` in their school. Platform and owner roles are unaffected.
- **AC-16** (quality): the page and every dialog meet WCAG 2.1 AA (keyboard, visible focus, labelled controls, 390px), pass axe, use only Paraglide strings, and `pnpm lint` passes.

## Key invariants

- At most one current row per class per school; a removed row never changes again (restrictive policy plus column grants).
- Periods of one class never overlap (core, checked under the school lock).
- An address is whole or empty (core and the two checks).
- Only the active faglig leder writes `school` (on the app role), `class_offered` or `school_event`.
- `school_event` is append only and holds ids and kinds only.
- Readiness is never stored; it is derived from these rows.
- On the app role `school` is written only by its active leader, so a system write (a worker job, a later #38 "last notified" column) goes through the platform or owner role.

## Gotchas

- A guard that must not block a row lock lives in a trigger, not an UPDATE policy: an UPDATE policy's USING also filters `SELECT … FOR UPDATE` and `FOR NO KEY UPDATE`. `school_app_guard` is the project's second such trigger; any future table locked by someone who may not update it follows the same rule.
- Because the guard raises instead of filtering, a non leader's save fails loudly and is never misread as `stale`.
- The guard is proved by a teacher accepting an invite in a school that already has an active leader (`apps/web/tests/features/invite/actions.int.test.ts`) and by an app role UPDATE of another school matching zero rows and raising nothing (`packages/db/tests/school-info.int.test.ts`).
- One `version` for the whole school row: saving one section after another tab saved a different one answers `stale`. Rare for one leader; reload fixes it.
- `school_event` holds no old values, so #38's letter can state the new value and the date, not "from X to Y".
- A class added by mistake cannot be deleted; it is removed with a reason ("Lagt til ved en feil"), and #38 must recognise that.
- One visiting address per school record; a second place of business (tof § 5-3 (5)) is noted outside the app or provisioned as a separate school sharing the org number, as spec 0002 allows.
- Class changes need no event: each period is its own row.
- [Spec 0016](../0016-audit-log/index.md) (designed, not built yet) lets the owner delete `school_event` rows older than five years (`app.purge` set to `retention`) and shows the log in the school's "Logg".
- The law is unconfirmed on whether a new org number needs a new approval, so the page advises ("Avklar med Statens vegvesen") and never asserts.

## Where it lives

- Migration: `packages/db/migrations/0020_school_information.sql`; schema `packages/db/src/schema/class-offered.ts`, `school-event.ts`
- DB: `packages/db/src/school-info.ts`; tests `packages/db/tests/school-info.int.test.ts`
- Core: `packages/core/src/tenancy/school-info.ts`, `packages/core/src/access/school.ts`
- Web: `apps/web/src/features/school-info/` (`server.ts`, `actions.ts`, `school-page.tsx`, `school-sections.tsx`, `classes-section.tsx`, `class-dialogs.tsx`, `words.ts`), route `apps/web/src/routes/s/$schoolSlug/skole.tsx`; tests `apps/web/tests/features/school-info/`
- E2E: `apps/web/e2e/school-info.spec.ts`

## Open

- [ ] #38: read `class_offered` periods and `school_event` for the change notice; decide whether a removal "lagt til ved en feil" is left off the letter.
- [ ] Unconfirmed in the law (faglig leder agent, 2026-10-06): whether a new org number needs a new approval, and the notice deadline for name, org number and class changes. Ask Statens vegvesen before #38.
- [ ] Opening hours must be notified in writing (tof § 5-3 (3)); decide whether Grønt Lys tracks them (in the scope's Deferred list).
- [ ] The closed school purge deletes `class_offered` and `school_event` (with `app.purge` on) before `member` (in the scope's Deferred list).
