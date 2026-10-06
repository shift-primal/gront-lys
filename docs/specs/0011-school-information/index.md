# 0011. School information and teaching offer: one leader only page with a save per section, `class_offered` as spec 0002 designed it, and a small log of the changes Statens vegvesen must hear about

**Date**: 2026-10-06
**Status**: In Progress

## Summary

The faglig leder gets a "Skolen" page with five sections that each save on their own: name and approval, place of business, postal address, contact, and the classes the school offers. The school columns already exist (spec 0002), so the only new tables are `class_offered` (exactly as spec 0002 designed it, plus two small checks) and `school_event`, a tiny append only log of the changes the law says Statens vegvesen must hear about at once, which the change notice (#38) will read. No new school columns are added: the law asks only for the business name, org number, fixed place of business, the classes offered and an approved faglig leder, and those are all covered. The database now also refuses a school or class change from anyone but the active faglig leder (a trigger on `school`, so the row stays lockable for an invitee's accept, and policies on the new tables).

## Requirements

**User stories**:
- As a faglig leder, I want to keep my school's legal details, addresses and contact current, one section at a time, so that what Grønt Lys knows matches what Statens vegvesen approved.
- As a faglig leder, I want to record which classes we offer, when we started, when I saw each one on our approved offer in TEA, and when and why we stopped, so that readiness (#18) and the change notice (#38) have the truth.

**Acceptance criteria**:
- **AC-1** (page and who may): `/s/<slug>/skole` and a "Skolen" menu link exist only for the active faglig leder. Any other member gets the app's normal not found answer on the page and on a direct server function call (new read key `school.viewInfo`, writes use the existing `school.editInfo`). In a paused school every member sees the existing paused page. In a closed school the leader sees the page with no edit buttons, and every write answers `read_only` ("Skolen er avsluttet. Ingenting kan endres.").
- **AC-2** (sections): the page shows, in this order, "Navn og godkjenning", "Forretningssted", "Postadresse", "Kontakt" and "Klasser skolen tilbyr". The first four each show their saved values (or "Ikke fylt ut") and an "Endre" button that turns that section alone into a form with "Lagre" and "Avbryt". Saving one section never sends or changes another section's fields. Saving values equal to the stored ones writes nothing and records nothing.
- **AC-3** (name and approval): fields "Visningsnavn" (required, trimmed, 1 to 120), "Foretaksnavn" (optional, trimmed, 1 to 200; the help text says "Navnet i Brønnøysundregistrene"), "Organisasjonsnummer" (required, 9 digits with the mod 11 check, spaces removed before checking; "Ugyldig organisasjonsnummer") and "Godkjenningsreferanse" (optional, trimmed, 1 to 100; help text "Fra godkjenningsbrevet fra Statens vegvesen"). An empty optional field is stored as null.
- **AC-4** (org number change): when the typed org number differs from the stored one, "Lagre" first opens a confirm dialog "Endre organisasjonsnummer?" saying "Et nytt organisasjonsnummer kan bety et nytt foretak. Avklar med Statens vegvesen om skolen trenger ny godkjenning." with "Endre" and "Avbryt". Only "Endre" saves.
- **AC-5** (addresses): "Forretningssted" and "Postadresse" each take street (trimmed, 1 to 200), postcode (exactly 4 digits; "Postnummeret må ha fire sifre") and city (trimmed, 1 to 100). All three or none: a partly filled address is refused with "Fyll ut adresse, postnummer og sted, eller la alle stå tomme". "Postadresse" has a "Samme som forretningssted" button that copies the saved place of business into the form (nothing is linked; later edits stay apart).
- **AC-6** (contact): "Kontakt" takes name (trimmed, 1 to 120), phone (spaces removed, then `^\+?\d{8,15}$`; "Ugyldig telefonnummer") and email (valid, at most 254, stored lower cased), each optional on its own. The section says "Faglig leder er skolens kontaktperson mot Statens vegvesen (trafikkopplæringsforskriften § 6-6). Dette er skolens kontakt for alt annet."
- **AC-7** (notice hint): "Navn og godkjenning" and "Forretningssted" show, without blocking, "Endringer i foretaksnavn, organisasjonsnummer eller forretningssted skal meldes skriftlig til Statens vegvesen straks (trafikkopplæringsforskriften § 5-3)."
- **AC-8** (reportable log): in the same transaction as the save, a change to `legal_name` records one `school_event` `legal_name_changed`, a change to `org_number` records `org_number_changed`, and a change to any of `visit_street`, `visit_postcode`, `visit_city` records one `place_of_business_changed`. Each row holds the actor member, the kind and the time; no old or new values. Display name, approval reference, postal address and contact changes record nothing. A trigger refuses UPDATE and DELETE on `school_event` for every role, except an owner DELETE with `app.purge` on (the closed school purge, as `member_event`).
- **AC-9** (concurrency): every section save sends the `school.version` the page loaded and gets the new version back. If the row changed meanwhile (another tab, the admin renaming the school), the save writes nothing and answers `stale`: "Noen andre har endret skolen mens du skrev. Last inn siden på nytt."
- **AC-10** (class list): "Klasser skolen tilbyr" lists the current rows of `class_offered` (`removed_on` null) in `licence_class.sort_order`, each with the class label, "Tilbys fra <date>" and either "Sett i TEA <date>" or "Ikke bekreftet i TEA". An empty list says "Skolen har ikke registrert noen klasser ennå." "Vis tidligere klasser" also lists removed rows with "Tilbudt <from> til <removed>" and the reason. Dates show as `nb-NO` in Europe/Oslo.
- **AC-11** (add a class): "Legg til klasse" opens a dialog with a class select (only classes with no current row), "Tilbys fra" (default today in Europe/Oslo, not after today) and "Legg til". It inserts a row with `tea_confirmed_on` null. Refusals: `already_offered` ("Klassen er allerede registrert") on the partial unique index; `overlaps_previous` ("Datoen er før klassen sist ble fjernet") when the class has an earlier period whose `removed_on` is after the typed date.
- **AC-12** (seen on TEA): "Sett i TEA" on a current row opens a dialog with "Dato du så klassen i TEA" (default today, not after today) and sets `tea_confirmed_on`. On a row that already has a date the dialog also offers "Fjern datoen", which sets it back to null. The dialog says "Sjekk at klassen står på skolens godkjente tilbud i TEA. Det er TEA som gjelder, ikke registreringen her."
- **AC-13** (remove a class): "Fjern" on a current row opens a dialog with "Gjelder fra" (default today, not before the row's `offered_from`, not after today) and "Begrunnelse" (required, trimmed, 1 to 500, help text "Ikke skriv personopplysninger her"). It sets `removed_on` and `removal_reason`; the row then shows only under "Vis tidligere klasser" and can never be changed again. The dialog says "Endringer i klassetilbudet bør meldes til Statens vegvesen."
- **AC-14** (class concurrency): each class write sends that row's `version`; a changed or removed row answers `stale` with the AC-9 words, and the dialog stays open.
- **AC-15** (database backstop): on the app role the database refuses an UPDATE of `school` unless the transaction's user is the school's active faglig leder; refuses INSERT and UPDATE on `class_offered` unless the same holds; allows UPDATE on `class_offered` only of `tea_confirmed_on`, `removed_on` and `removal_reason`, and only on a row whose `removed_on` is null; grants no DELETE on `class_offered`; allows INSERT and SELECT on `school_event` only for the active faglig leder. Every member may SELECT `class_offered` in their school (#16 and #18 read it). The platform and owner roles are unaffected.
- **AC-16** (quality): the page and every dialog meet WCAG 2.1 AA (keyboard, visible focus, labelled controls, works at 390px), pass the axe run, every string is a Paraglide message, and `pnpm lint` passes.

## Decision

**Chosen option**: Option 1: one leader only page in the school with a save per section on the existing `school` columns, `class_offered` migrated as spec 0002 designed it, a database guard on school and class writes, and an append only `school_event` log for only the reportable changes.

Every legally required school detail already has a column, so #15 adds a page, rules and grants, not a bigger profile; the only new data is the class offer (designed in 0002) and the narrow log #38 needs to know what changed and when.

**Implementation skills**: `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `shadcn` (user level) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning, the legal basis, options compared and every sub decision with its runner up: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**

`school`: no new columns. Spec 0002's columns and checks stand (`display_name`, `legal_name`, `org_number`, `approval_reference`, `visit_*`, `postal_*`, `contact_*`, `version`). New: two table checks `school_visit_address_complete` and `school_postal_address_complete` (all three of street, postcode, city null, or all three not null), and the trigger `school_app_guard` (`BEFORE UPDATE ON school FOR EACH ROW`, SECURITY INVOKER like `member_app_guard`): when `current_user` is `gront_lys_app` and `app_actor_is_faglig_leder()` is false, it raises `insufficient_privilege` (42501); every other role passes untouched. It has no exception for an UPDATE that changes nothing, because no app role path issues one. It is a trigger, not a restrictive UPDATE policy, on purpose: Postgres applies an UPDATE policy's USING to `SELECT … FOR NO KEY UPDATE` too, so a leader only policy would hide the school row from `lockLeaderContext` whenever the caller is not yet the active leader, and the invitee's accept (`packages/db/src/invite.ts`, any role, the first leader's included) would answer `not_found`. The existing `school_app_update` policy (own school only) and the closed school rule stay as they are.

`class_offered` (new, `schoolTable`, so `id`, `school_id`, standard columns and the touch trigger)

| Column | Type | Null | Notes |
|---|---|---|---|
| `class_code` | text | no | FK `licence_class(code)` |
| `offered_from` | date | no | |
| `tea_confirmed_on` | date | yes | the date the leader saw the class on the approved offer in TEA |
| `removed_on` | date | yes | |
| `removal_reason` | text | yes | `CHECK (length(removal_reason) between 1 and 500)` |

Keys and rules (spec 0002, kept): `class_offered_current_unique` = `unique (school_id, class_code) where removed_on is null`; `CHECK ((removed_on is null) = (removal_reason is null))`; `CHECK (removed_on is null or removed_on >= offered_from)`. Index `(school_id, class_code, offered_from)` for the AC-11 overlap read. Policies: app SELECT where `school_id = app_school_id()`; app INSERT and UPDATE with `school_id = app_school_id() and app_actor_is_faglig_leder()`; a restrictive app UPDATE `USING (removed_on is null)`. Grants to `gront_lys_app`: SELECT, INSERT, UPDATE (`tea_confirmed_on`, `removed_on`, `removal_reason`) only.

`school_event` (new, `schoolTable`)

| Column | Type | Null | Notes |
|---|---|---|---|
| `actor_member_id` | uuid | no | FK `(school_id, actor_member_id) → member(school_id, id)` on delete restrict |
| `kind` | text | no | `legal_name_changed`, `org_number_changed`, `place_of_business_changed` (one `as const` array in core, `CHECK` from it) |

Index `(school_id, created_at)`. Append only trigger as `member_event` (AC-8). Policies: app SELECT and INSERT with `school_id = app_school_id() and app_actor_is_faglig_leder()`. Grants: SELECT, INSERT. Added to the catalog lists; the closed school purge, when it is built, deletes both tables with the school's other rows.

Relationships: `school` 1:N `class_offered` (`school_id`), `licence_class` 1:N `class_offered` (`class_code`), `school` 1:N `school_event`, `member` 1:N `school_event` (actor).

**State transitions** (`class_offered` row): current (`removed_on` null, `tea_confirmed_on` null or set, may move between the two) → removed (final). A class offered again is a new row (a new period).

**API surface** (server functions in `apps/web/src/features/school-info/server.ts`, all `schoolInput` and `schoolHandler`)

| Function | Method | Key inputs | Key outputs | Key | Key errors |
|---|---|---|---|---|---|
| `getSchoolInfo` | GET | `slug` | the four sections' values, `version`, `classes` (current and removed rows with `id`, `version`, `code`, `label`, dates, reason), `addableClasses` (`code`, `label`), `today`, `readOnly` | `school.viewInfo` | not found |
| `saveSchoolIdentity` | POST | `version`, `displayName`, `legalName?`, `orgNumber`, `approvalReference?` | `version` | `school.editInfo` | `stale`, `read_only`, field issues |
| `saveVisitAddress`, `savePostalAddress` | POST | `version`, `street?`, `postcode?`, `city?` | `version` | `school.editInfo` | `stale`, `read_only`, `address_incomplete` |
| `saveSchoolContact` | POST | `version`, `name?`, `phone?`, `email?` | `version` | `school.editInfo` | `stale`, `read_only`, field issues |
| `addOfferedClass` | POST | `classCode`, `offeredFrom` | `id` | `school.editInfo` | `already_offered`, `overlaps_previous`, `in_future`, `read_only` |
| `setClassTeaDate` | POST | `id`, `version`, `confirmedOn` (date or undefined to clear) | `version` | `school.editInfo` | `stale`, `in_future`, `read_only` |
| `removeOfferedClass` | POST | `id`, `version`, `removedOn`, `reason` | | `school.editInfo` | `stale`, `before_start`, `in_future`, `read_only` |

Saves use `UPDATE … WHERE id = school AND version = :version RETURNING version`; zero rows answers `stale` (the spec 0008 `renameSchool` pattern). Each section save first reads the row, compares, and returns the unchanged version without writing when nothing differs (AC-2).

**Error mapping**: `class_offered_current_unique` (23505) → `already_offered`; `school_visit_address_complete`, `school_postal_address_complete` (23514) → `address_incomplete` (core checks first; this is the backstop); `school_org_number_valid` (23514) → `invalid_org_number`; a 42501 from the leader policies or from `school_app_guard` → throw (a bug: `schoolHandler` should have refused first; `mapConstraintError` already rethrows any code it does not map, so this needs no extra code). Because the school guard raises instead of filtering, a non leader's save can never match zero rows and be misread as `stale`.

**Core** (`packages/core/src/tenancy/school-info.ts`, pure): the Zod schemas for each section (shared by browser and server, no words), `normalisePhone`, `reportableChanges(before, after)` → the `school_event` kinds of AC-8, `canAddClass(periods, offeredFrom, today)` → `Result<void, 'overlaps_previous' | 'in_future'>`, `canRemoveClass(row, removedOn, today)` → `Result<void, 'before_start' | 'in_future'>`, `schoolEventKinds`; the `school.viewInfo` key in `access/school.ts`.

**Value sourcing**

| Action | Value | Source |
|---|---|---|
| every action | the school, the actor | `schoolHandler` (slug → school, session → member) |
| `getSchoolInfo` | section values, `version` | `school` row |
| `getSchoolInfo` | class label, order | `licence_class.label`, `sort_order` |
| `getSchoolInfo` | `addableClasses` | `licence_class` minus current `class_offered` codes |
| `getSchoolInfo` | `today`, the date defaults | `osloDay(now)` (`packages/core/src/oslo.ts`), `now` passed in at the edge |
| `getSchoolInfo` | `readOnly` | `school.status = 'closed'` |
| saves | "changed?" and the event kinds | the row read in the same transaction vs the validated input, `reportableChanges` |
| `school_event` | `actor_member_id` | the leader's member id from `schoolHandler` |
| `addOfferedClass` | `overlaps_previous` | the class's earlier rows, `max(removed_on)` |
| class dialogs | "not after today" | `osloDay(now)` on the server; the browser uses the loaded `today` |

**Key invariants**
- At most one current row per class per school (partial unique index); a removed row never changes again (restrictive policy plus column grants).
- Periods of one class never overlap (AC-11 in core, checked after `lockLeaderContext` so two adds cannot race past it).
- An address is whole or empty (core and the two checks).
- Only the active faglig leder writes `school` (app role), `class_offered` or `school_event` (AC-15).
- `school_event` is append only and holds ids and kinds only.
- Readiness ("ready", "missing TEA") is never stored; #18 derives it from these rows.

**Security model**: only the active faglig leder reads or edits the page (`school.viewInfo`, `school.editInfo`, both leader only; tof § 6-6 (1) h makes them the contact towards Statens vegvesen), backed by RLS, the AC-15 policies on `class_offered` and `school_event`, and the `school_app_guard` trigger on `school`. Every member can read `class_offered` rows of their own school only. The contact name, phone and email may be a person's data (GDPR, the school is controller); they are never logged (the redacting logger), never put in `school_event`, and the system admin's existing platform view keeps showing school details as spec 0002 promised. Each write first takes the school lock with `lockLeaderContext` (as the people page does), so two class adds or two saves run one after the other.

**Configuration required**: none.

**Critical test scenarios**
- Happy path (e2e): the leader opens "Skolen", fills "Navn og godkjenning", saves, then "Forretningssted", adds class B from today, marks it seen in TEA, removes it with a reason, and finds it under "Vis tidligere klasser"; axe passes at 390px; verifies **AC-2**, **AC-3**, **AC-5**, **AC-10** to **AC-13**, **AC-16**.
- Org number: a changed number shows the dialog, "Avbryt" saves nothing, "Endre" saves and records `org_number_changed`; an invalid number is refused; verifies **AC-3**, **AC-4**, **AC-8**.
- Log: changing the place of business records one `place_of_business_changed`; changing the postal address, contact or display name records nothing; an unchanged save writes nothing; UPDATE and DELETE on `school_event` are refused; verifies **AC-2**, **AC-8**.
- Stale (integration): two saves with the same version, the second answers `stale` and writes nothing; the same for two class writes on one row; verifies **AC-9**, **AC-14**.
- Class rules (unit and integration): adding a class already current answers `already_offered`; adding it again dated before its last removal answers `overlaps_previous`; removing before `offered_from` or in the future is refused; a removed row cannot be updated on the app role; verifies **AC-11**, **AC-13**, **AC-15**.
- Database guard (integration): as a teacher on the app role, an UPDATE of `school`, an INSERT or UPDATE of `class_offered`, and an INSERT or SELECT on `school_event` are refused; a SELECT of `class_offered` passes; as the leader all pass; the platform and owner roles still update `school`; a teacher invited to a school that already has an active leader accepts through the real accept path, which takes `lockLeaderContext`'s `FOR NO KEY UPDATE` on the school row (the reason the guard is a trigger; a new case beside the leader accept in `apps/web/tests/features/invite/actions.int.test.ts`, which today only accepts a faglig leder invite); an app role UPDATE of another school matches zero rows and raises nothing; verifies **AC-15**.
- Auth: a teacher, a deputy and an office person get not found on `/s/<slug>/skole` and on each server function; a closed school answers `read_only`; verifies **AC-1**.

## Build plan

Tracer Bullet: one thin thread through every layer first (core rule, migration, one section end to end), then thicken.

1. Core: the section schemas, `normalisePhone`, `reportableChanges`, `canAddClass`, `canRemoveClass`, `schoolEventKinds`, the `school.viewInfo` key, with unit tests; satisfies **AC-3**, **AC-5**, **AC-6**, **AC-8**, **AC-11**, **AC-13**.
2. Migration `0020_school_information`: `class_offered` and `school_event` with their checks, indexes, policies, grants and trigger; the two address checks and the `school_app_guard` trigger on `school`; the catalog lists and the purge; integration tests for every policy, grant and check. Run `pnpm db:migrate:test`; satisfies **AC-8**, **AC-15**.
3. Thin thread: `apps/web/src/features/school-info/`, `getSchoolInfo`, `saveSchoolIdentity` with the org number dialog and the event rows, the `/s/$schoolSlug/skole` route and the "Skolen" menu link for the leader; satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-7**, **AC-8**, **AC-9**.
4. The other three sections: both addresses (with "Samme som forretningssted") and contact; satisfies **AC-2**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-9**.
5. Classes: the list, "Vis tidligere klasser", and the add, TEA date and remove dialogs; satisfies **AC-10**, **AC-11**, **AC-12**, **AC-13**, **AC-14**.
6. The e2e happy path with axe, the auth and closed school checks; satisfies **AC-1**, **AC-16**.

## Consequences

**Positive**:
- Every detail the law asks of a school has a home, with no new school columns and no rework of 0002's design.
- #38 gets what it needs without a second history: class periods from `class_offered`, other reportable changes from `school_event`.
- The database, not just the app, now keeps non leaders out of school and class writes.

**Negative / tradeoffs**:
- One `version` for the whole school row: saving one section after another tab saved a different section answers `stale`, even though the fields do not overlap. Rare for one leader; the fix is a reload.
- `school_event` holds no old values, so #38's letter can state the new value and the date, not "from X to Y". If Statens vegvesen wants the old value, #38 adds it.
- No owner, website, billing or sub unit fields yet (Kasper chose the existing columns only, 2026-10-06); a school that wants them has nowhere to put them.
- A class added by mistake cannot be deleted; it is removed with a reason ("Lagt til ved en feil"), and #38 will have to recognise that.

**Neutral**:
- One visiting address per school record; a school with a second place of business (tof § 5-3 (5)) is either noted outside the app or provisioned as a separate school sharing the org number, as 0002 allows.
- Postal address, contact and approval reference changes are not logged.
- The school guard is the project's second app role guard trigger (after `member_app_guard`): a guard that must not block a row lock lives in a trigger, not in an UPDATE policy. A future table that is locked with `FOR UPDATE` or `FOR NO KEY UPDATE` by someone who may not update it follows the same rule.
- On the app role, `school` is written only by its active faglig leder, by design. A system write (a worker job, or a later #38 column such as "last notified") has no user in the transaction, so it goes through the platform or owner role, never the app role.

## Follow-up

- [ ] #38: read `class_offered` periods and `school_event` for the change notice; decide whether a removal "lagt til ved en feil" is left off the letter.
- [ ] #18: derive "ready" per class from `class_offered.tea_confirmed_on` plus cover; decide whether deputies get read access to this page (a `school.viewInfo` roles change).
- [ ] Unconfirmed in the law (faglig leder agent, 2026-10-06): whether a new org number needs a new approval, and the notice deadline for name, org number and class changes. Worth asking Statens vegvesen before #38.
- [x] Before `feat/school-information` merges: correct the comment above `school_app_guard()` in `packages/db/migrations/0020_school_information.sql`. It says an UPDATE that leaves every column alone passes (copied from `member_app_guard`), but the function rightly has no such exception. Comment only, no SQL change. In the same pass, add the two new database guard tests (a teacher's accept in a school with an active leader, and an UPDATE of another school matching zero rows).
- [ ] Opening hours must be notified in writing (tof § 5-3 (3)); not in #15. Decide later whether Grønt Lys tracks them.
