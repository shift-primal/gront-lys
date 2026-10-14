# 0013. Teacher list and teacher card: a leader only list, one card per teacher with a save per section, spec 0002's profile and health tables, a competence table, and every change in `member_event`

**Date**: 2026-10-14
**Status**: Proposed

## Summary

The faglig leder gets a "Lærere" page that lists every teacher, faglig medansvarlig and the leader themself, with search and a status filter, and a teacher card per person split into small sections that each save on their own: contact, employment, health certificate, teaching (TGK, TIM, first aid) and competences. A teacher or faglig medansvarlig opens only their own card, through "Mitt lærerkort", and may change their own mobile number only when the leader allows it. The data lands in spec 0002's `teacher_profile` and `teacher_health` tables plus one new `teacher_competence` table, the database refuses anyone but the leader (or the teacher, for their own mobile), and every change is one row in the existing `member_event` log. The leader's handover and leave flow is not part of this; it becomes its own feature.

## Requirements

**User stories**:
- As a faglig leder, I want to find a teacher quickly and see their status, mobile and health certificate date at a glance, so that I know who can teach.
- As a faglig leder, I want to keep each teacher's record correct one section at a time (contact, employment, health certificate, teaching, competences), so that I never face a wall of fields.
- As a faglig leder, I want to record when a teacher starts and leaves, so that I can tell Statens vegvesen within two weeks (tof § 5-3).
- As a faglig leder, I want to see who teaches TGK, TIM and first aid, and be warned when a first aid teacher has no valid instructor approval recorded (tof § 6-1 (5)).
- As a teacher, I want to see my own card and, when my leader allows it, update my own mobile number.

**Acceptance criteria** (the contract):
- **AC-1** (who may): `/s/<slug>/laerere` (the list) and a "Lærere" menu link exist only for the active faglig leder (new key `teacher.list`). `/s/<slug>/laerere/<memberId>` (the card) opens for the faglig leder on any card, and for a `teacher` or `deputy_lead` on their own card only (existing key `teacher.viewCard`); those two roles get a "Mitt lærerkort" menu link to it. Every other case gets the app's normal not found answer on the page and on a direct server function call: an office member, a teacher opening someone else's card, a member id that is not in this school, is an `office` member, or is anonymised. In a closed school the card and list show with no edit buttons, and every write answers `read_only` ("Skolen er avsluttet. Ingenting kan endres."). In a paused school every member sees the existing paused page.
- **AC-2** (list): the list shows the school's members with role `faglig_leder`, `deputy_lead` or `teacher` that are not anonymised, ordered by family name, given name, then id in Norwegian order (`collate "nb-NO-x-icu"`, as the people page), 50 per page (a page past the end shows the last page). Each row shows the full name (a link to the card), the role in bokmål ("Faglig leder", "Faglig medansvarlig", "Lærer"), the email (or "Ingen e-post"), the mobile (or nothing), the employment status ("Aktiv", "Vikar", "Sluttet"), the health certificate date with the AC-7 warning words, and a short "TGK", "TIM", "Førstehjelp" marker for each teaching toggle that is on. A member with no `teacher_profile` row shows as "Aktiv" with no mobile and no markers. A `deactivated` member always shows "Sluttet", whatever the profile says; an `invited` or `no_login` member shows their profile status like anyone else.
- **AC-3** (search and filter): a search box filters on given name, family name and email (case ignored, contains, trimmed, at most 100 characters; empty shows all). A status filter offers "Nåværende" (the default: employment status `active` or `substitute` and member status not `deactivated`), "Aktiv", "Vikar" and "Sluttet" (employment status `left` or member status `deactivated`). Search, filter and page live in the URL search params, so a reload or the back button keeps them. An empty result says "Ingen lærere passer søket."
- **AC-4** (card header): the card shows the full name, role, email, mobile, employment status and period ("Fra <date>", "Fra <date> til <date>", or "Ikke registrert"), and, only for the faglig leder and the card's own person, the health certificate date with the AC-7 words. A deactivated member's card says "Personen er deaktivert og kan ikke logge inn.", shows "Sluttet" as the status, and every section is read only (no "Endre", no competence buttons; the server answers `member_deactivated`). A member deactivated on the people page keeps their health row; only leaving through the card deletes it (AC-9). An `active` member whose profile is still `left` (reactivated on the people page) gets the notice "Personen er aktiv igjen. Oppdater ansettelsen." on the card. Dates show as `nb-NO` in Europe/Oslo.
- **AC-5** (sections): below the header the card shows, in this order, "Kontakt", "Ansettelse", "Helseattest" (only for the leader and the card's own person), "Undervisning" and "Kompetanse". Each of the first four shows its saved values (or "Ikke fylt ut") and, for whoever may edit it, an "Endre" button that turns that section alone into a form with "Lagre" and "Avbryt". Saving one section never sends or changes another section's fields. Saving values equal to the stored ones writes nothing and records nothing. "Kompetanse" is a list with its own dialogs (AC-10).
- **AC-6** (contact): "Kontakt" takes "Mobil" (optional; spaces removed, then `^\+?\d{8,15}$`; "Ugyldig telefonnummer"; empty stores null). For the faglig leder it also has "Læreren kan endre egen kontaktinfo" (a switch, off by default). The card's own `teacher` or `deputy_lead` sees "Endre" on "Kontakt" only while that switch is on, and their form has "Mobil" only. The leader edits their own contact like any other card. Names and email are not edited here: names stay with the people page and spec 0010, email is the login.
- **AC-7** (health certificate): "Helseattest" takes "Gyldig til" (a date, required to save; "Fjern datoen" clears it after a confirm). Only the faglig leder may edit it. It says "Trafikklærere må vise helseattest for klasse D hvert femte år (trafikklærerforskriften § 18 (5)). Registrer bare datoen, aldri selve attesten eller helseopplysninger." Wherever the date shows, a date before today in Europe/Oslo adds "Utløpt", and a date within the next 6 months (on or before today plus 6 months) adds "Utløper snart" (calendar months, a day past the month's end clamped to its last day, so 31 August gives 28 or 29 February; the window to hand in a new one opens 6 months before, § 18 (5)).
- **AC-8** (employment): "Ansettelse" takes "Status" ("Aktiv", "Vikar", "Sluttet"), "Ansatt fra" (optional date) and "Ansatt til" (optional date, not before "Ansatt fra"; "Sluttdatoen kan ikke være før startdatoen"). Only the faglig leder may edit it. "Sluttet" requires "Ansatt til" ("Fyll ut når personen sluttet") and opens a confirm "Sette <name> som sluttet?" saying "Personen blir deaktivert og kan ikke lenger logge inn i skolen. Helseattestdatoen slettes." with "Sett som sluttet" and "Avbryt". The section shows, without blocking, "Skolen skal melde fra skriftlig til Statens vegvesen innen to uker når en lærer begynner eller slutter (trafikkopplæringsforskriften § 5-3)."
- **AC-9** (leaving): saving "Sluttet" in one transaction under the school lock sets the profile to `left` with the dates, deletes the member's `teacher_health` row if any, and deactivates the member through spec 0010's own write paths: an `active` or `no_login` member goes through the same deactivate as spec 0010 AC-9 (which also deletes a `no_login` member's invite row); an `invited` member is first withdrawn as spec 0010 AC-5 (to `no_login`), then deactivated. It records `employment_changed`, plus `health_removed` when a row was deleted and `member_deactivated` (or `invite_withdrawn` then `member_deactivated`) for the member change. It is refused with "Avslutt ansvarsområdene først" (`deputy_areas_open`) while the member has a current deputy area (`deputy_area_assignment.ended_on` is null), as spec 0010 AC-11 does for a role change. It is refused with `not_allowed` ("Dette kan du ikke gjøre her.") on a `faglig_leder` member and on the actor's own card; the leader leaves only through the handover feature. Changing a `left` profile back to "Aktiv" or "Vikar" is allowed only once the member is not `deactivated` (reactivated on the people page, spec 0010 AC-10, which does not touch the profile); while the member is deactivated the section has no "Endre". Moving out of `left` clears `employed_to`. The faglig leder may edit their own "Ansettelse" except to "Sluttet".
- **AC-10** (teaching): "Undervisning" has three switches: "Underviser på trafikalt grunnkurs (TGK)", "Underviser på Trafikant i mørket (TIM)" and "Underviser i førstehjelp". Only the faglig leder may edit them. With "førstehjelp" on and no current `first_aid_instructor` competence (AC-11; current = `valid_from` on or before today and `valid_to` null or on or after today), the section shows, without blocking, "Førstehjelp kan bare undervises av personer med instruktørgodkjenning fra Norsk Førstehjelpsråd (trafikkopplæringsforskriften § 6-1 (5)). Registrer godkjenningen under Kompetanse." and the list marker reads "Førstehjelp (mangler godkjenning)".
- **AC-11** (competences): "Kompetanse" lists the member's `teacher_competence` rows, current first (by type order, then `valid_from` descending), then expired ones under "Utløpt" (`valid_to` before today). Each row shows the type in bokmål, description, issuer, "Fra <date>", "Til <date>" or "Varig", and the note. The faglig leder has "Legg til kompetanse", and per row "Endre" and "Fjern". The add and edit dialog takes "Type" (required, from the list in the feature design), "Beskrivelse" (optional, trimmed, 1 to 200), "Utstedt av" (optional, trimmed, 1 to 120), "Gyldig fra" (required date, not after today), "Gyldig til" (optional date, not before "Gyldig fra"), and "Merknad" (optional, trimmed, 1 to 500, help text "Ikke skriv helseopplysninger eller andre sensitive opplysninger her"). "Fjern" asks "Fjerne denne kompetansen? Bruk dette bare når den ble registrert ved en feil." and deletes the row. An empty list says "Ingen kompetanse registrert."
- **AC-12** (audit): every write in AC-6 to AC-11 records `member_event` rows in the same transaction, one per changed thing, with the actor member, the card's member, the kind and the time, and no values: `contact_changed` (mobile), `contact_permission_changed` (the switch), `health_changed` (set or changed date), `health_removed`, `employment_changed`, `teaching_changed`, `competence_added`, `competence_changed`, `competence_removed`. Each save records at most one event per kind (one `teaching_changed` for any number of switches, one `employment_changed` for status and dates together), so a "Kontakt" save can record both `contact_changed` and `contact_permission_changed`. A save that changes nothing records nothing; a first save of default values for a member with no row writes no row and no event.
- **AC-13** (concurrency): every section save sends the `version` of the row it loaded (`teacher_profile`, `teacher_health`, or the competence row; none when the row does not exist yet) and gets the new version back. If the row changed or was created meanwhile, the save writes nothing and answers `stale`: "Noen andre har endret lærerkortet mens du skrev. Last inn siden på nytt." A `teacher_profile` row is created on the first save of "Kontakt", "Ansettelse" or "Undervisning"; two first saves at once leave one row and answer the second `stale`.
- **AC-14** (office never): a `teacher_profile`, `teacher_health` or `teacher_competence` row is never written for an `office` member (core `canHaveTeacherProfile`, and a database check). On the people page, changing a member's role to `office` is refused with "Personen har et lærerkort. Sett ansettelsen til sluttet først." while a `teacher_profile` row exists whose status is not `left`. A former teacher's competence rows stay as history; once the member is `office` their card answers not found (AC-1).
- **AC-15** (database backstop): on the app role the database refuses, unless the transaction's user is the school's active faglig leder: any INSERT or DELETE on `teacher_profile`, `teacher_health` and `teacher_competence`, any UPDATE on `teacher_health` and `teacher_competence`, and any UPDATE of `teacher_profile` other than the card's own person changing only `mobile` while `teacher_can_edit_contact` is true. It allows SELECT on the three tables only to the active faglig leder and to the member's own person. It allows the new `member_event` kinds only from the leader, except `contact_changed` by the card's own person. The platform role has no access to the three tables. The owner role is unaffected.
- **AC-16** (quality): the list, the card and every dialog meet WCAG 2.1 AA (keyboard, visible focus, labelled controls, works at 390px), pass the axe run, every string is a Paraglide message, and `pnpm lint` passes.
- **AC-17** (date bounds): every date field on the card takes dates from 1950-01-01 to today plus 20 years ("Ugyldig dato"), in core and the Zod schemas.

## Decision

**Chosen option**: Option 1: a leader only teacher list and a card per teacher with a save per section, built on spec 0002's `teacher_profile` (without `sick_leave`, plus three teaching booleans) and `teacher_health`, one new `teacher_competence` table, row level policies and a guard trigger that leave only the leader (and the teacher, for their own mobile) able to write, and new kinds in the existing `member_event` log.

It gives the leader one place per teacher, shares the least personal data (nobody but the leader and the person sees a card, and only they see the health date), and reuses the member event log so the audit log (#13) reads one table per person.

**Implementation skills**: `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `shadcn` (user level) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning, the legal basis, options compared and every sub decision with its runner up: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (one migration, `0021_teacher_card`, numbered after #15's `0020_school_information`)

`teacher_profile` (new, `schoolTable`, so `id`, `school_id`, standard columns, `version` and the touch trigger)

| Column | Type | Null | Notes |
|---|---|---|---|
| `member_id` | uuid | no | FK `(school_id, member_id) → member(school_id, id)` on delete restrict; `unique (school_id, member_id)` |
| `mobile` | text | yes | normalised, `CHECK (mobile ~ '^\+?[0-9]{8,15}$')` |
| `employment_status` | text | no | default `'active'`; `active`, `substitute`, `left` (one `as const` array in core, `CHECK` from it). Spec 0002's `sick_leave` is dropped (awaiting Kasper's answer, 2026-10-14) |
| `employed_from` | date | yes | |
| `employed_to` | date | yes | `CHECK (employed_to is null or employed_from is null or employed_to >= employed_from)`; `CHECK (employment_status <> 'left' or employed_to is not null)` |
| `teacher_can_edit_contact` | boolean | no | default false |
| `teaches_tgk` | boolean | no | default false |
| `teaches_tim` | boolean | no | default false |
| `teaches_first_aid` | boolean | no | default false |

`teacher_health` (new, `schoolTable`)

| Column | Type | Null | Notes |
|---|---|---|---|
| `member_id` | uuid | no | FK as above; `unique (school_id, member_id)` |
| `certificate_valid_until` | date | no | |

`teacher_competence` (new, `schoolTable`)

| Column | Type | Null | Notes |
|---|---|---|---|
| `member_id` | uuid | no | FK as above; index `(school_id, member_id)` |
| `kind` | text | no | one `as const` array in core, `CHECK` from it (list below) |
| `description` | text | yes | `CHECK (length between 1 and 200)` |
| `issuer` | text | yes | `CHECK (length between 1 and 120)` |
| `valid_from` | date | no | |
| `valid_to` | date | yes | null means it does not expire; `CHECK (valid_to is null or valid_to >= valid_from)` |
| `note` | text | yes | `CHECK (length between 1 and 500)` |

Competence kinds, in this order, with their bokmål labels: `teacher_training` "Trafikklærerutdanning", `class_extension` "Klasseutvidelse eller spesialutdanning", `continuing_education` "Etterutdanning", `faglig_leder_training` "Utdanning for faglig leder", `safety_course_instructor` "Instruktør for sikkerhetskurs", `first_aid_instructor` "Instruktørgodkjenning i førstehjelp (Norsk Førstehjelpsråd)", `be_b96` "Godkjent for BE og B96", `load_securing` "Lastsikring", `other` "Annet". The teacher approval itself and its classes are not a competence; they are class authorisations (#17).

Office guard: a trigger `teacher_record_role_check` on all three tables refuses INSERT or UPDATE when the member's role is `office` (AC-14).

`member_event`: `memberEventKinds` gains `contact_changed`, `contact_permission_changed`, `health_changed`, `health_removed`, `employment_changed`, `teaching_changed`, `competence_added`, `competence_changed`, `competence_removed`; the kind `CHECK` is regenerated. `member_event_roles_by_kind` is unchanged (the new kinds carry no roles). Its app INSERT policy becomes `app_actor_is_faglig_leder() or (kind = 'invite_accepted' and …as today) or (kind = 'contact_changed' and actor_member_id = member_id and the member's user_id = app_user_id())`.

Policies and grants (app role, `gront_lys_app`):
- SELECT on all three: `school_id = app_school_id() and (app_actor_is_faglig_leder() or self)`, where self is written inline, as the `member_invite` policies do: `exists (select 1 from member m where m.school_id = <table>.school_id and m.id = <table>.member_id and m.user_id = app_user_id())`. No new function.
- INSERT and DELETE on all three, UPDATE on `teacher_health` and `teacher_competence`: `with check` / `using` `app_actor_is_faglig_leder()`.
- UPDATE on `teacher_profile`: `using` and `with check` (leader or self, the check also pinning `member_id` to self), plus a guard trigger `teacher_profile_app_guard` (as `member_app_guard`): when the current role is `gront_lys_app` and the actor is not the active faglig leder, refuse unless every column other than `mobile`, `version` and `updated_at` (including `school_id` and `member_id`) is unchanged and `OLD.teacher_can_edit_contact` is true. It compares columns explicitly, as `member_app_guard` does, since it runs before the touch trigger.
- Grants: SELECT, INSERT, UPDATE, DELETE on the three tables. No grants to `gront_lys_platform`. `schoolTable` brings the restrictive open school policies (`_app_open_*`), so a closed school is read only here too. Added to the catalog lists; the closed school purge deletes the three tables before `member`. The self `contact_changed` insert into `member_event` uses no `RETURNING`, since the teacher cannot read `member_event` (as the invite accept); an integration test runs it as a teacher.

This amends spec 0002's invariant "nothing school owned is deleted by the app role" for two cases, both leader only and both logged: a `teacher_health` row (removed date, and on leaving, for storage limitation) and a `teacher_competence` row registered by mistake. Members, profiles and events are still never deleted.

Relationships: `member` 1:0..1 `teacher_profile`, `member` 1:0..1 `teacher_health`, `member` 1:N `teacher_competence`, all on `(school_id, member_id)`.

**State transitions** (`teacher_profile.employment_status`): `active` ⇄ `substitute`; `active` or `substitute` → `left` (leader, deactivates the member, AC-9); `left` → `active` or `substitute` only while the member is not `deactivated`. No row behaves as `active`.

**API surface** (server functions in `apps/web/src/features/teachers/server.ts`, all `schoolInput` and `schoolHandler`; the card functions pass `targetMemberId` so the self rule of `can` applies)

| Function | Method | Key inputs | Key outputs | Key | Key errors |
|---|---|---|---|---|---|
| `listTeachers` | GET | `slug`, `q?`, `status?` (`current` default, `active`, `substitute`, `left`), `page?` | `rows` (id, names, role, email, mobile, status, healthValidUntil, teaching flags, firstAidMissing), `page`, `pageCount`, `today` | `teacher.list` | not found |
| `getTeacherCard` | GET | `slug`, `memberId` | header values, the profile with `version`, the health row with `version` (only with `teacher.viewHealth`), competences with `version`, `canEdit` per section, `today`, `readOnly` | `teacher.viewCard` | not found |
| `saveTeacherContact` | POST | `memberId`, `version?`, `mobile` (string, always sent, empty clears), `canEditContact?` (sent only by the leader; from a self caller it answers `not_allowed`) | `version` | `teacher.editCard`, or `teacher.editOwnContact` for self | `stale`, `read_only`, `not_allowed`, field issues |
| `saveTeacherEmployment` | POST | `memberId`, `version?`, `status`, `employedFrom?`, `employedTo?` | `version` | `teacher.editCard` | `stale`, `read_only`, `not_allowed`, `member_deactivated`, `end_required`, `end_before_start` |
| `saveTeacherHealth` | POST | `memberId`, `version?`, `validUntil` or undefined to remove | `version?` | `teacher.editCard` | `stale`, `read_only` |
| `saveTeacherTeaching` | POST | `memberId`, `version?`, `tgk`, `tim`, `firstAid` | `version` | `teacher.editCard` | `stale`, `read_only` |
| `addTeacherCompetence` | POST | `memberId`, `kind`, `description?`, `issuer?`, `validFrom`, `validTo?`, `note?` | `id` | `teacher.editCard` | `in_future`, `end_before_start`, `read_only` |
| `saveTeacherCompetence` | POST | `id`, `version`, same fields | `version` | `teacher.editCard` | `stale`, `in_future`, `end_before_start`, `read_only` |
| `removeTeacherCompetence` | POST | `id`, `version` | | `teacher.editCard` | `stale`, `read_only` |

New action keys in `access/school.ts`: `teacher.list` (`faglig_leder`), `teacher.editCard` (`faglig_leder`, write), `teacher.editOwnContact` (no roles; self for `teacher`, `deputy_lead`; write). The switch itself is checked in core after the key (`not_allowed` when off) and by the guard trigger. `saveTeacherCompetence` and `removeTeacherCompetence` find the target member through the competence row's `member_id`. "Mitt lærerkort" links to the actor's own member id from `schoolHandler`. Every handler first loads the target member in this school and answers not found when it is missing, `office` or anonymised (AC-1). Saves with a `version` use `UPDATE … WHERE id = … AND version = :version RETURNING version`; zero rows answers `stale`. A first save without a `version` inserts; a unique violation on `(school_id, member_id)` answers `stale`. Each save reads the row first and returns the unchanged version without writing when nothing differs (AC-5). Every write first takes the school lock with `lockLeaderContext`.

**Error mapping**: `teacher_profile_school_id_member_id_unique`, `teacher_health_school_id_member_id_unique` (23505) → `stale`; the date and length checks (23514) → the matching field error (core checks first; these are the backstop); a 42501 from the policies or the guard trigger, or the office trigger, → throw (a bug: `schoolHandler` and core should have refused first).

**Core** (`packages/core/src/people/teacher.ts`, pure): the Zod schemas per section (shared by browser and server, no words), `employmentStatuses`, `competenceKinds`, `canHaveTeacherProfile(role)`, `healthWarning(validUntil, today)` → `'expired' | 'expiring' | undefined`, `isCurrentCompetence(row, today)`, `firstAidMissing(teachesFirstAid, competences, today)`, `canEditSection(actor, target, section, profile)` → which sections the actor may edit, `leave(profile, member, input)` → `Result<{ profile, member, healthRemoved }, 'not_allowed' | 'end_required' | 'end_before_start'>` (the spec 0002 rule that `left` deactivates in the same write), `profileChanges(before, after)` → the AC-12 kinds; `normalisePhone` reused from spec 0011's core.

**Value sourcing**

| Action | Value | Source |
|---|---|---|
| every action | the school, the actor (member id, role) | `schoolHandler` (slug → school, session → member) |
| card actions | the target member, its role and status | `member` row by `memberId` in this school (RLS) |
| list, card | full name, role | `member.given_name`, `family_name`, `role` |
| list, card | email | `user.email` through `member.user_id`; "Ingen e-post" when null |
| list, card | mobile, status, period, toggles, contact switch | `teacher_profile`; defaults (`active`, false) when no row |
| list, card | health date | `teacher_health.certificate_valid_until`, only when `can(teacher.viewHealth)` |
| list, card | "Utløpt", "Utløper snart" | `healthWarning(date, today)`; `addMonths(today, 6)`, clamped to the month's end (new in `packages/core/src/oslo.ts`) |
| list, card | first aid warning | `firstAidMissing` over `teaches_first_aid` and the member's `teacher_competence` rows |
| list, card | `today`, "not after today" | `osloDay(now)` (`packages/core/src/oslo.ts`), `now` passed in at the edge |
| list | "Nåværende", "Sluttet" | `teacher_profile.employment_status` (or `active`) and `member.status` |
| card | `canEdit` per section, `readOnly` | `canEditSection` over the actor, the target, the profile; `school.status = 'closed'` |
| leaving | `deactivated_at` | the transaction's `now` |
| `member_event` | actor, member, kind | the leader's or self member id from `schoolHandler`, the target id, `profileChanges` |

**Key invariants**
- At most one `teacher_profile` and one `teacher_health` per member (unique keys); none for an `office` member (core and trigger).
- A profile is `left` only with an end date, and the write that sets `left` also deactivates the member (one core write, spec 0002). A later reactivation on the people page may leave an `active` member with a `left` profile; the card flags it (AC-4).
- Leaving yourself or the faglig leder is refused in core only; the database does not check it (the leader may write their own member row for other reasons).
- A `left` profile has no `teacher_health` row.
- Only the active faglig leder writes the three tables, except the card's own person changing their own mobile while the switch is on (AC-15).
- Only the leader and the person see a card, a health date or a competence row (policies and `can`).
- `member_event` holds ids and kinds only, never a mobile, date or competence text.
- The first aid warning, the health words and the list markers are computed in core over the fetched rows (at most 50 a page), never in SQL, so list and card always agree.
- Readiness (the teacher's dot, "ready to teach class X") is never stored; #18 derives it from these rows and #17's authorisations.

**Security model**: the leader reads and edits every card (tof § 6-6 (1) f makes them responsible that only qualified staff teach); a teacher or faglig medansvarlig reads only their own card and writes only their own mobile when allowed; office staff and the platform never see any of it. Compliance scope is GDPR, with the school as controller and Grønt Lys as processor (spec 0002). The health certificate date is treated as health data (GDPR art. 9) out of caution, with pol § 6 (1) (employment law duties) as the basis: it sits in its own table behind leader and self policies, is never logged, never in `member_event`, never in the platform views, and is deleted when the teacher leaves. Nothing on the card stores a certificate, diagnosis, sick leave or national id number. Mobile and competence notes are personal data and go through the redacting logger like everything else. Every write is audited in `member_event` (AC-12).

**Configuration required**: none.

**Critical test scenarios**
- Happy path (e2e): the leader opens "Lærere", searches a teacher, opens the card, saves "Kontakt" with a mobile and the switch on, "Ansettelse" from a date, "Helseattest" five years ahead, turns on TGK and first aid and sees the missing approval warning, adds a `first_aid_instructor` competence and the warning goes; axe passes at 390px; verifies **AC-2**, **AC-3**, **AC-5** to **AC-7**, **AC-10**, **AC-11**, **AC-16**.
- Self (e2e): the teacher opens "Mitt lærerkort", sees the health date, no "Endre" on anything but "Kontakt", changes the mobile; with the switch off, no "Endre" and the server function answers `not_allowed`; verifies **AC-1**, **AC-4**, **AC-6**.
- Leaving (integration): setting "Sluttet" without an end date is refused; with one, the profile is `left`, the member `deactivated`, the health row gone, and the three events written; on the faglig leder and on yourself it answers `not_allowed`; with a current deputy area it answers `deputy_areas_open`; an invited member ends withdrawn then deactivated; a deactivated member's employment cannot change; verifies **AC-8**, **AC-9**, **AC-12**.
- Warnings (unit): `healthWarning` around today, today plus 6 months and month ends; `firstAidMissing` with expired, future and open ended competences; verifies **AC-7**, **AC-10**.
- Stale (integration): two saves with one version, the second answers `stale`; two first saves at once leave one row; verifies **AC-13**.
- Database guard (integration): as a teacher on the app role, the self `contact_changed` event inserts; reading another member's rows returns none; updating own `mobile` passes only with the switch on; updating any other column, or inserting or deleting on any of the three tables, is refused; as office, an insert for an office member is refused even for the leader; as the platform role every access is refused; verifies **AC-14**, **AC-15**.
- Auth: office gets not found on the list and every card; a teacher gets not found on the list and on another's card; a closed school answers `read_only`; verifies **AC-1**.
- Role change: changing a teacher with a current profile to office answers the AC-14 refusal; verifies **AC-14**.

## Build plan

Tracer Bullet: one thin thread through every layer first (core rule, migration, the list and one card section end to end), then thicken section by section.

1. Core: the section schemas, `employmentStatuses`, `competenceKinds`, `canHaveTeacherProfile`, `healthWarning`, `isCurrentCompetence`, `firstAidMissing`, `canEditSection`, `leave`, `profileChanges`, the new member event kinds and the three action keys, with unit tests; satisfies **AC-1**, **AC-7** to **AC-12**, **AC-14**, **AC-17**.
2. Migration `0021_teacher_card`: the three tables, their checks, indexes, policies, grants, `teacher_profile_app_guard`, `teacher_record_role_check`, the regenerated `member_event` kind check and insert policy, the catalog lists and the purge; integration tests for every policy, grant, trigger and check. Run `pnpm db:migrate:test`; satisfies **AC-12**, **AC-14**, **AC-15**.
3. Thin thread: `apps/web/src/features/teachers/`, `listTeachers` with search, filter and paging, `getTeacherCard`, `saveTeacherContact` (leader and self), the `/s/$schoolSlug/laerere` and `/s/$schoolSlug/laerere/$memberId` routes, the "Lærere" and "Mitt lærerkort" menu links; satisfies **AC-1** to **AC-6**, **AC-12**, **AC-13**.
4. Employment, health and teaching sections, the leaving confirm and write, the role change refusal on the people page; satisfies **AC-7** to **AC-10**, **AC-12** to **AC-14**.
5. Competences: the list, the add, edit and remove dialogs, the first aid warning tied to them; satisfies **AC-10**, **AC-11**, **AC-12**, **AC-13**.
6. The e2e happy path and self path with axe, the auth and closed school checks; satisfies **AC-1**, **AC-16**.

## Consequences

**Positive**:
- Spec 0002's teacher tables finally land, so #17 (authorisations), #18 (readiness) and #38 (change notice) have the teacher facts they read.
- The health date has one home, seen by two people, and goes when the teacher leaves.
- One audit table per person: #13 shows the people page and the card changes together.

**Negative / tradeoffs**:
- The faglig medansvarlig cannot see the teacher list. If #17 gives deputies per class duties, they will need a read view and a `teacher.list` roles change.
- Only the leader records competences and the health date, so a teacher who renews a certificate must tell the leader. A "teacher suggests, leader confirms" flow is a later feature if it hurts.
- Teacher records stay per school (spec 0002): a teacher at two schools has their competences entered twice, and the two may disagree.
- Expiry reminders in the inbox (health certificate, competences) are not built here; they need scheduled checks (#28). The list and card only show the warning words.
- The class filter and the "sort by recertification date" of F-030 wait for #17, which owns class authorisations.
- `member_event` grows nine kinds; the kind check is regenerated by the migration.

**Neutral**:
- Setting "Sluttet" also deactivates the login, so the people page and the card agree; reactivating on the people page does not undo "Sluttet" (spec 0010 AC-10), the leader changes it on the card.
- Names are still edited nowhere in the app; a typo needs the invite flow again or the owner. Left as is.

## Follow-up

- [ ] New scope feature (from spec 0013): the faglig leder handover and leave flow, with the successor invite, the "no successor" choice (spec 0002), the § 5 approval warning, and naming the invite a handover withdraws. Specs 0002 and 0010 parked these on #16.
- [ ] #28: expiry reminders for the health certificate (6 months before) and for competences with a `valid_to`.
- [ ] #17: the class filter and "sort by recertification date" on the teacher list; decide whether deputies read the list.
- [ ] #18: the readiness dot per teacher on the list and card header.
- [ ] #38: read `teacher_profile.employed_from` and `employed_to` (and `employment_changed` events) for the two week start and leave notice.
- [ ] Unconfirmed: whether the health certificate date is health data under GDPR art. 4 (15) and art. 9; built as if it is. Worth a lawyer's or Datatilsynet's view before launch (#35, #44).
- [ ] Unconfirmed: the period of a Norsk Førstehjelpsråd instructor approval; the competence takes whatever `valid_to` the leader types.
- [ ] Anonymising a member (spec 0002, `retainedUntil`) should also null `teacher_profile.mobile`, delete any `teacher_health` row and clear competence `description`, `issuer` and `note`; add this to the anonymise step when it is built.
- [ ] An `office` member who once taught keeps their competence rows, which no card shows; accepted for now.
- [ ] #44: the health date and competences are personal data to include in access and deletion requests.
- [ ] Editing a member's names (typos) has no UI yet; decide where it belongs (the people page is the likely home).
