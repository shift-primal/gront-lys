# 0003. One case model: a shared case spine, typed sections, and an append only timeline

**Date**: 2026-09-29
**Status**: Accepted

## Summary

Every kind of case (deviations, TEA deviations, follow ups, meetings, hospitering, office reports) is one row in one `case_file` table with the same spine: reference, type, title, owner, one severity scale, four shared stages with type specific steps, due date, class and people involved. Whatever differs per type lives in sections (JSON checked by the type's Zod schema), and everything that happens lands on one append only timeline (`case_event`) that the database itself refuses to edit, except for a guarded redaction that removes mistyped personal data and leaves a marker. Two people saving the same thing get a friendly "someone changed this" instead of overwriting each other, and a double click never makes two cases. #4 builds the spine in `packages/core` and `packages/db` with one minimal real type (`deviation`) and no UI; #8 builds the first screen on top of it.

## Requirements

**User stories**:
- As a faglig leder, I want every case to have the same stages, severity scale and timeline, so that the inbox, lists and reports can treat them alike and one "high or critical" count is right.
- As a faglig leder, I want an inspector to trust that nothing on a case was changed after the fact, so that the timeline counts as the written documentation tof § 6-6 (2) asks for.
- As a faglig leder, I want to remove health data or a student's name that someone typed by mistake, with a visible trace, so that the record is both trustworthy and lawful under GDPR art. 5 (1) (c) and art. 9.
- As a teacher writing my part of a case, I want my save refused with a clear "someone changed this" rather than silently lost or silently overwriting a colleague.
- As the builder of later slices, I want to add a case type by declaring its steps and sections only, so that #19 to #25 and #41 never touch the spine.

**Acceptance criteria**:
- **AC-1**: A case type is added by one declaration in `packages/core/src/cases/types/` (key, reference prefix, steps with their stage and allowed moves, reopen step, sections with kind and Zod schema, field rules, allowed person roles, default owner) registered in `caseTypes`, plus the migration `pnpm db:generate` produces from it. No spine code changes. A test declares a fixture type and takes it from create to closed through the same core functions, applying each `CaseChange` in memory; a raw insert of that type is refused by the type CHECK, which proves the CHECK comes from the registry (the database round trip is proven with `deviation`). `validateCaseType` refuses a malformed declaration: an `initialStep` that is not a step in `new`, `reporter` missing from `personRoles`, not exactly one step in `cancelled`, no step in `closed`, a reopen step outside `in_progress`, a move to an unknown step, a move back to an earlier stage, a move into the `cancelled` step (only `cancel` goes there), a move out of a `closed` or `cancelled` step (only `reopen` leaves them), a duplicate step or section key, or a prefix that is not 2 to 4 capital letters (Æ, Ø, Å allowed) or is used by another type.
- **AC-2**: Creating a case gives it the next number for its type in its school, starting at 1 (the first deviation is AVV-1 in every school). Numbers are never reused. Two creates at the same moment in one school get different numbers, and a create that is refused or rolls back leaves no gap. More generally, a refused action writes nothing (no number, no row, no event, no notify): every check runs before the first write, because `withSchool` commits whatever its callback returns, errors included.
- **AC-3**: `createCase` writes, in one transaction, the case in the type's initial step, the reporter as a `case_person` with role `reporter` (when a member reports), and a `created` event. The owner is the given owner, else the type's default: for `faglig_leder`, the school's active faglig leder, or the reporter when there is none. A create with no owner, no reporter and no active leader returns `no_owner`. The reporter is always an active member, since `withSchool` only admits active members, so the fallback needs no status check. Severity, class and due date follow the type's field rules: a missing required value returns `field_required`, a value for a field the type marks `absent` returns `field_not_allowed`.
- **AC-4**: A move to a step the type does not allow from the current step returns `invalid_transition`. The database rejects any `(type, step, stage)` combination the registry does not list (`23514`, `case_file_type_step`). `closed_at` is set exactly when the stage is `closed` or `cancelled` (CHECK).
- **AC-5**: Moving a due date that was already set, reopening, cancelling, and any move the type flags as needing a reason return `reason_required` when the reason is missing or blank. The database rejects a `due_changed`, `reopened` or `cancelled` event with no reason unless it is redacted.
- **AC-6**: A `closed` or `cancelled` case refuses every change with `case_frozen`, except reopen and redact. Reopen needs a reason, moves the case to the type's reopen step (stage `in_progress`) and clears `closed_at`. Both closed and cancelled cases can be reopened.
- **AC-7**: On every role, an UPDATE of a `case_event` row that is not exactly a redaction is rejected by a trigger (`23514`, `case_event_append_only`), the owner included. The app and platform roles have no DELETE on `case_event`; the owner may delete, for the school purge. The catalog guard fails CI when `case_event` loses its trigger or gains a DELETE or wider UPDATE grant for the app or platform role, and when any school table outside `tablesAppMayDelete` grants DELETE to the app role.
- **AC-8**: Redacting an event that holds free text needs a member actor (`actor_required` for the system) and a reason. It records `redacted_at`, `redacted_by_member_id` and `redaction_reason`, sets `reason` to null, and sets `body` to null only for a kind in `redactableKinds`; any other kind keeps its `body` (such as a `{ from, to }` step or due date) and loses only its reason. The event keeps its place on the timeline and reads "Innhold fjernet" with who, when and why. Redacting it again returns `already_redacted`; an event with no free text (no redactable body, no reason) returns `not_redactable`. Redaction also works on a closed or cancelled case. Text that is still in a current value (a section's content, the title) is removed by an ordinary save first, then each past event that holds it (the `created` event, `title_changed`, earlier `section_saved` snapshots) is redacted one by one; nothing is redacted in bulk.
- **AC-9**: Saving a `document` section validates the content with the type's schema (`invalid_content` otherwise), raises that section's `version` by one, and writes a `section_saved` event with the full new content. An `entries` section is never updated: each entry is an `entry_added` event, validated the same way, and a correction is a new entry whose `corrects_event_id` points at an unredacted entry in the same section of the same case (`invalid_correction` otherwise). A section key the type does not declare returns `unknown_section`, and writing a section with the other kind's action returns `wrong_section_kind`.
- **AC-10**: A spine change (`changeStep`, `cancel`, `reopen`, `changeFields`) or a document save carries `expectedVersion`, the version the form loaded (none for the first save of a section). When it differs from the stored one, the action returns `stale` with the current case (or section) and the events after the newest event the caller had seen, and writes nothing. Two first saves of the same section at once: one wins, the other gets `stale`. Notes, entries and people changes carry no version and never conflict, but every write locks the case row first, so a note can never land on a case another person is closing at that moment (it gets `case_frozen`). A save of one section never makes the spine or another section stale.
- **AC-11**: Repeating a create, note or entry with the same id (made by the edge when the form opens) returns the first result and writes nothing: no second number, no second event. The repeat is recognised before any other check, so a retried note on a case that has just closed still answers with the first result. Reusing an id for a different case or a different kind of write, or an id already used in another school (invisible under RLS, so the insert hits the primary key, `23505`), returns `id_conflict`.
- **AC-12**: All five tables follow spec 0002: `schoolTable`, forced RLS, the open school rules, composite foreign keys. A case, event, section or person can never reference another school's case or member, even with a correct id. On the app role inside school B none of school A's case rows are visible, and inside a closed school every case write is refused. The platform role has no grant on any case table. The catalog guard passes.
- **AC-13**: The app role has no DELETE on `case_file`, `case_counter`, `case_section` or `case_event`. `case_person` is the only case table it may delete from (listed in `tablesAppMayDelete`), and each removal writes a `person_removed` event in the same transaction.
- **AC-14**: Every case write sends `pg_notify('school_events', …)` in the same transaction with the school id, the case id and the kind `case`, never a title, text or name.
- **AC-15**: The `deviation` type exists with prefix `AVV`, steps `reported` (new) → `handling` (in progress) → `closed` (closed), and `cancelled` (cancelled), with `reported` → `closed` also allowed, reopen to `handling`, a `description` section (document) and a `facts` section (entries), severity and class optional, due date optional, person roles `reporter` and `affected`, and the faglig leder as default owner.
- **AC-16**: An event with `actor_kind = 'member'` must have `actor_member_id`, and one with `actor_kind = 'system'` must not (CHECK). Core functions take the actor as `{ kind: 'member', memberId } | { kind: 'system' }`.
- **AC-17**: `due_on` is a calendar date. `isOverdue(dueOn, now)` is true from the day after `dueOn` in Europe/Oslo, and `daysLeft(dueOn, now)` counts calendar days in Europe/Oslo (0 on the due day, negative when late).
- **AC-18**: At create and at every owner change, the owner must be an `active` member of the school (`owner_not_active`). An owner who later leaves stays the owner; nothing moves on its own.
- **AC-19**: Adding a person checks the role against the type's allowed roles (`role_not_allowed`) and the member against active or deactivated members of the school (`member_not_found`); adding the same member in the same role again is a no op that writes no row and no event. Removing a person who is not on the case in that role returns `person_not_found`. The `reporter` cannot be removed (`reporter_fixed`).

## Decision

**Chosen option**: Option 1: one spine table, JSON sections checked by per type Zod schemas, and one append only event table guarded in the database.

`case_file` holds what every case shares, `case_section` holds each editable section, `case_event` is the timeline (the only history there is), `case_person` lists the members involved, and `case_counter` hands out references. Type behaviour is data in core (a registry of declarations), and the database checks the parts it can: valid `(type, step, stage)` triples, reasons on the right events, no edits on the timeline.

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

Conventions from [spec 0002](../0002-data-model-tenancy/index.md) apply unchanged: `uuidv7()` ids, `timestamptz` instants, `date` for calendar dates read in Europe/Oslo, value lists as `as const` arrays in core that generate the CHECKs, named constraints, `ON DELETE RESTRICT`. Every table below is declared with `schoolTable`, so it also has `id`, `school_id`, `created_at`, `updated_at`, `version`, `unique (school_id, id)`, forced RLS, the app policy, the three open school policies and the touch trigger. The table is `case_file` because `case` is a reserved word in SQL.

**`case_file`**: one row per case.

| Column | Type | Null | Notes |
|---|---|---|---|
| `type` | text | no | CHECK from `caseTypeKeys` |
| `number` | integer | no | from `case_counter`; `case_file_number_unique`: `unique (school_id, type, number)` |
| `title` | text | no | CHECK `char_length(btrim(title)) between 1 and 200` |
| `stage` | text | no | `new`, `in_progress`, `closed`, `cancelled` |
| `step` | text | no | `case_file_type_step`: CHECK `(type, step, stage) in (…)`, generated from the registry |
| `severity` | text | yes | `low`, `medium`, `high`, `critical` |
| `owner_member_id` | uuid | no | `case_file_owner_fk`: `(school_id, owner_member_id) → member(school_id, id)` |
| `class_code` | text | yes | FK `licence_class(code)` |
| `due_on` | date | yes | |
| `closed_at` | timestamptz | yes | `case_file_closed_at_matches_stage`: CHECK `(stage in ('closed', 'cancelled')) = (closed_at is not null)` |

Indexes: `(school_id, stage, due_on)` for lists and overdue checks; `(school_id, owner_member_id) where stage in ('new', 'in_progress')` for "mine".

**`case_counter`**: one row per school and type.

| Column | Type | Null | Notes |
|---|---|---|---|
| `type` | text | no | CHECK from `caseTypeKeys`; `case_counter_type_unique`: `unique (school_id, type)` |
| `last_number` | integer | no | the number the latest case of this type got |

The next number is one statement inside the create transaction: `insert into case_counter (school_id, type, last_number) values ($1, $2, 1) on conflict (school_id, type) do update set last_number = case_counter.last_number + 1 returning last_number`. The row lock serialises creates of one type in one school, and a rollback undoes the increment, so there are no gaps.

**`case_section`**: one row per `document` section that has been saved at least once.

| Column | Type | Null | Notes |
|---|---|---|---|
| `case_id` | uuid | no | `(school_id, case_id) → case_file(school_id, id)` |
| `section_key` | text | no | a key the type declares; `case_section_key_unique`: `unique (school_id, case_id, section_key)` |
| `content` | jsonb | no | CHECK `jsonb_typeof(content) = 'object' and octet_length(content::text) <= 65536` |

Its own `version` (from `schoolTable`) is the conflict check for that section.

**`case_event`**: the timeline. Append only.

| Column | Type | Null | Notes |
|---|---|---|---|
| `case_id` | uuid | no | `(school_id, case_id) → case_file(school_id, id)` |
| `created_at` | timestamptz | no | overrides the standard default with `clock_timestamp()` (the moment of the insert, not the transaction's start). Every write locks the case row first, so per case the insert order, the commit order and `(created_at, id)` agree |
| `kind` | text | no | see the kinds below |
| `actor_kind` | text | no | `member` or `system` |
| `actor_member_id` | uuid | yes | `(school_id, actor_member_id) → member`; `case_event_actor_matches_kind`: CHECK `(actor_kind = 'member') = (actor_member_id is not null)` |
| `section_key` | text | yes | set for `entry_added` and `section_saved`, so #5 can hide a section's history with the section |
| `reason` | text | yes | CHECK `reason is null or char_length(btrim(reason)) between 1 and 1000` |
| `body` | jsonb | yes | the change (`{ from, to }`), the note or entry, or the section snapshot; same size CHECK as `content` |
| `corrects_event_id` | uuid | yes | `(school_id, corrects_event_id) → case_event(school_id, id)` |
| `redacted_at` | timestamptz | yes | |
| `redacted_by_member_id` | uuid | yes | `(school_id, redacted_by_member_id) → member` |
| `redaction_reason` | text | yes | 1 to 1000 characters |

Checks on `case_event`:
- `case_event_reason_required`: `kind not in ('due_changed', 'reopened', 'cancelled') or reason is not null or redacted_at is not null`.
- `case_event_redaction_complete`: the three redaction columns are all null or all set, and when set, `reason` is null, and `body` is null when `kind` is in `redactableKinds` (generated from the core list).
- Index `(school_id, case_id, created_at, id)`: the timeline order.

Event kinds (`caseEventKinds` in core): `created`, `step_changed`, `closed`, `cancelled`, `reopened`, `title_changed`, `severity_changed`, `owner_changed`, `class_changed`, `due_set`, `due_changed`, `note_added`, `entry_added`, `section_saved`, `person_added`, `person_removed`. `due_set` is the first due date or a cleared one coming back; `due_changed` moves or clears a date that was set, and needs a reason. Kinds whose body is free text (`redactableKinds`): `created`, `title_changed`, `note_added`, `entry_added`, `section_saved`. Any event with a `reason` can also be redacted, which clears the reason only.

Event bodies (`caseEventBodySchema` in `values.ts`, a Zod discriminated union on `kind`; `applyCaseChange` parses every body before insert). Dates are `YYYY-MM-DD` strings, ids are uuids:

| Kind | `body` |
|---|---|
| `created` | `{ title, step, severity?, classCode?, dueOn?, ownerMemberId }` |
| `step_changed`, `closed`, `cancelled`, `reopened` | `{ from, to }` (step keys) |
| `title_changed` | `{ from, to }` (titles) |
| `severity_changed`, `class_changed`, `due_set`, `due_changed` | `{ from?, to? }` (absent means empty) |
| `owner_changed` | `{ from, to }` (member ids) |
| `note_added` | `{ text }` |
| `entry_added`, `section_saved` | `{ content }` (the section's schema shape) |
| `person_added`, `person_removed` | `{ memberId, role }` |

The guard trigger `case_event_append_only()` (`BEFORE UPDATE`, every role, the owner included, the same kind of guard as `school_closed_is_final`) raises `23514` with the message naming `case_event_append_only` unless the update is exactly a redaction: `old.redacted_at is null`, `new.redacted_at`, `new.redacted_by_member_id` and `new.redaction_reason` set, `new.reason` null, `new.body` null when the kind is in `redactableKinds` and unchanged otherwise, and every other column except `updated_at` and `version` unchanged. The touch trigger still bumps those two. DELETE has no trigger: grants keep the app and platform roles out, and the owner deletes only in the purge.

**`case_person`**: members involved in a case.

| Column | Type | Null | Notes |
|---|---|---|---|
| `case_id` | uuid | no | `(school_id, case_id) → case_file(school_id, id)` |
| `member_id` | uuid | no | `(school_id, member_id) → member(school_id, id)` |
| `role` | text | no | `reporter`, `affected`, `participant`, `observer`, `observed`; `case_person_unique`: `unique (school_id, case_id, member_id, role)` |

Index `(school_id, member_id)` for "cases about me". Students and outside parties are never rows here; they appear as a pseudonymous reference or plain text inside a section, under that type's schema.

**Designed here, built later: `case_link`** (migrated by #21 or #27, whichever comes first, with the same recipe): `from_case_id`, `to_case_id` (both composite FKs to `case_file`), `kind` (`related`, `created_from`); `unique (school_id, from_case_id, to_case_id)`; CHECK `from_case_id <> to_case_id`; `related` is stored once and read both ways. Adding or removing a link writes `link_added` or `link_removed` on both cases; those two kinds join `caseEventKinds` in that migration. It joins `tablesAppMayDelete`.

**Relationships**

| From | To | Cardinality | Key |
|---|---|---|---|
| `case_file` | `case_section` | 1:N (one per document section) | `(school_id, case_id)` |
| `case_file` | `case_event` | 1:N | `(school_id, case_id)` |
| `case_file` | `case_person` | 1:N | `(school_id, case_id)` |
| `member` | `case_file` | 1:N, as owner | `(school_id, owner_member_id)` |
| `member` | `case_event` | 1:N, as actor or redactor | `(school_id, actor_member_id)`, `(school_id, redacted_by_member_id)` |
| `member` | `case_person` | 1:N | `(school_id, member_id)` |
| `case_event` | `case_event` | 1:N, a correction | `(school_id, corrects_event_id)` |
| `licence_class` | `case_file` | 1:N | `class_code` |
| `school` | `case_counter` | 1:N, one per type | `(school_id, type)` |

**Grants** (explicit in the migration, as in 0002)

| Table | `gront_lys_app` | `gront_lys_platform` |
|---|---|---|
| `case_file` | SELECT, INSERT, UPDATE on `title`, `stage`, `step`, `severity`, `owner_member_id`, `class_code`, `due_on`, `closed_at` | none |
| `case_counter` | SELECT, INSERT, UPDATE on `last_number` | none |
| `case_section` | SELECT, INSERT, UPDATE on `content` | none |
| `case_event` | SELECT, INSERT, UPDATE on `body`, `reason`, `redacted_at`, `redacted_by_member_id`, `redaction_reason` (the trigger narrows it to a redaction) | none |
| `case_person` | SELECT, INSERT, DELETE | none |

### The type registry

`packages/core/src/cases/` (exported as `@gront-lys/core/cases`, a new subpath in `package.json`):

| File | Owns |
|---|---|
| `values.ts` | `caseStages`, `severities`, `caseEventKinds`, `redactableKinds`, `actorKinds`, `casePersonRoles`, `sectionKinds`, plus their Zod schemas |
| `registry.ts` | `CaseTypeDefinition`, `defineCaseType`, `validateCaseType`, `caseTypes`, `caseTypeKeys`, `caseTypeSteps` (the `(type, step, stage)` triples the CHECK is generated from), `caseReference(type, number)` |
| `types/deviation.ts` | the `deviation` declaration (AC-15) |
| `case.ts` | the pure case actions (API surface below) |
| `due.ts` | `isOverdue`, `daysLeft` (Europe/Oslo) |

A declaration:

```ts
export const deviation = defineCaseType({
  key: 'deviation',
  prefix: 'AVV',
  steps: {
    reported: { stage: 'new', next: ['handling', 'closed'] },
    handling: { stage: 'in_progress', next: ['closed'] },
    closed: { stage: 'closed', next: [] },
    cancelled: { stage: 'cancelled', next: [] },
  },
  initialStep: 'reported',
  reopenStep: 'handling',
  // A move the type wants explained: { from: 'x', to: 'y' } pairs.
  reasonRequired: [],
  fields: { severity: 'optional', class: 'optional', due: 'optional' },
  personRoles: ['reporter', 'affected'],
  defaultOwner: 'faglig_leder',
  sections: {
    description: { kind: 'document', schema: z.object({ text: z.string().trim().min(1).max(10000) }), writers: ['owner', 'reporter'] },
    facts: { kind: 'entries', schema: z.object({ text: z.string().trim().min(1).max(4000) }), writers: ['owner'] },
  },
})
```

`writers` is a slot for #5: #4 stores and exports it but enforces nothing about who writes. Labels are never in the declaration; the UI reads Paraglide messages keyed by type, step and section (`case_type_deviation`, `case_step_deviation_reported`, …), added by #8.

Rules for changing a type later (to keep old rows and snapshots readable): section schemas change additively only (new fields optional, nothing renamed or removed, readers tolerate missing fields), and a step is retired, never removed, while any row uses it (it stays in the generated CHECK and leaves every `next` list). A breaking change needs a data migration in the same change.

### State transitions

`case_file.stage` and `step` (rules in `packages/core/src/cases/case.ts`):

- create → the type's `initialStep` (stage `new`).
- `changeStep(to)`: only to a step in the current step's `next`. Stages only move forward (`new` → `in_progress` → `closed`); the registry check refuses a `next` that goes back a stage. A move listed in `reasonRequired` needs a reason. Entering a `closed` step sets `closed_at = now` and writes `closed`; any other move writes `step_changed`.
- `cancel`: from `new` or `in_progress` to the type's `cancelled` step, with a reason; sets `closed_at`, writes `cancelled`.
- `reopen`: from `closed` or `cancelled` to `reopenStep`, with a reason; clears `closed_at`, writes `reopened`.
- In `closed` or `cancelled` everything else returns `case_frozen`; `redact` still works.

```
new ──► in_progress ──► closed
 │  └───────────────────►  │      (a type may allow new → closed)
 └──► cancelled ◄── in_progress
closed, cancelled ──reopen (reason)──► in_progress
```

### API surface

Pure functions and db helpers, not HTTP endpoints. The server functions that call them, with Zod input and the permission check, come with #8 on top of #5.

Every core action takes `(state, input, ctx)` where `ctx = { now: Date, actor: Actor }` and `Actor = { kind: 'member', memberId } | { kind: 'system' }`, and returns `Result<CaseChange, CaseError>`. A `CaseChange` is the writes to make: an optional case patch with the expected version, an optional section write with its expected version, people to add or remove, and the events to insert. Core never writes; `applyCaseChange` does.

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `createCase(input, ctx)` (`core/cases/case.ts`) | pure | `id`, `type`, `title`, `ownerMemberId?`, `reporterMemberId?`, `severity?`, `classCode?`, `dueOn?`, `activeLeaderId?`, `owner?: { status }` | `CaseChange` with the new row (no `number` yet), reporter person and `created` event | n/a (school scope at the edge; `can` from #5) | `field_required`, `field_not_allowed`, `no_owner`, `owner_not_active` |
| `changeStep(case, { to, expectedVersion, reason? }, ctx)` | pure | the case state, target step, the version the form loaded | patch + `step_changed` or `closed` | n/a | `invalid_transition`, `reason_required`, `case_frozen` |
| `cancel(case, { expectedVersion, reason }, ctx)`, `reopen(case, { expectedVersion, reason }, ctx)` | pure | the case state, the version the form loaded, reason | patch + `cancelled` or `reopened` | n/a | `reason_required`; `cancel`: `case_frozen`; `reopen`: `invalid_transition` on a case that is not closed or cancelled |
| `changeFields(case, { expectedVersion, title?, severity?, ownerMemberId?, owner?, classCode?, dueOn?, reason? }, ctx)` | pure | the case state, the version the form loaded, the fields to change. A key left out means unchanged; `null` means clear (this input only, per the repo's "null at the boundary" rule) | one patch, one event per changed field (`title_changed`, `due_set`, `due_changed`, …). The reason goes only on events whose kind needs one (`due_changed`); the others get none. Nothing changed gives an empty change: no write, no event, no notify | n/a | `field_required`, `field_not_allowed`, `owner_not_active`, `reason_required` (moving or clearing a set due date), `case_frozen` |
| `addNote(case, { id, text }, ctx)` | pure | event id from the form, text (1 to 4000) | `note_added` event | n/a | `case_frozen`, `invalid_content` |
| `saveSection(case, section?, { key, content, expectedVersion? }, ctx)` | pure | current section (or none), new content, the section version the form loaded (none for a first save) | section write + `section_saved` with the full content | n/a | `unknown_section`, `wrong_section_kind`, `invalid_content`, `case_frozen` |
| `addEntry(case, { id, key, content, correctsEventId?, corrected? }, ctx)` | pure | event id from the form, content, the corrected event (read by the edge) | `entry_added` event | n/a | `unknown_section`, `wrong_section_kind`, `invalid_content`, `invalid_correction`, `case_frozen` |
| `addPerson(case, { memberId, role, member?: { status } }, ctx)`, `removePerson(case, { memberId, role }, ctx)` | pure | the case state with its people, member and role, the member's status (absent when the edge found no such member) | person write + `person_added` or `person_removed`; an add that is already there gives an empty change | n/a | `role_not_allowed`, `member_not_found`, `person_not_found`, `reporter_fixed`, `case_frozen` |
| `redact(event, { reason }, ctx)` | pure | the event (kind, body, reason, redacted_at), a reason | the redaction columns for that event, with `body` cleared only for `redactableKinds` | n/a (#5: faglig leder only by default) | `actor_required` (system actor), `already_redacted`, `not_redactable`, `reason_required` |
| `validateCaseType(def)` (`core/cases/registry.ts`) | pure | a declaration | `Result<def, string[]>` | n/a | the problems listed in AC-1 |
| `caseReference(type, number)` | pure | type key, number | `'AVV-17'` | n/a | n/a |
| `isOverdue(dueOn, now)`, `daysLeft(dueOn, now)` (`core/cases/due.ts`) | pure | `YYYY-MM-DD`, instant | boolean, integer | n/a | n/a |
| `nextCaseNumber(tx, { schoolId, type })` (`packages/db/src/cases.ts`) | write, inside the caller's transaction | school, type | `number` | inside `withSchool` or `withSchoolJob` | none (row lock serialises) |
| `createCaseRecord(tx, { id, type, build })` (`packages/db/src/cases.ts`) | write | the new case id and type, and `build()`, which runs `createCase` | `Result<{ caseId, number, replayed: boolean }, CaseError \| 'id_conflict'>` | inside `withSchool` or `withSchoolJob` | `id_conflict`, any error `build` returns |
| `updateCase(tx, { caseId, seenEventId, replayId?, act })` (`packages/db/src/cases.ts`) | write | case id, the newest event id the form loaded, the form's event id for a note or entry, and `act(state)`, which runs one core action on the locked state | `Result<{ case, section?, replayed: boolean }, CaseError \| 'not_found' \| 'id_conflict' \| { stale: { current, events } }>` | same | `not_found`, `stale` (with the current case or section and `eventsSince`), `id_conflict`, any error `act` returns |
| `applyCaseChange(tx, change)` (`packages/db/src/cases.ts`) | write, internal | a `CaseChange` that has already passed every check | the written rows | only called by `createCaseRecord` and `updateCase` | none expected; a constraint error goes through `mapConstraintError` and is thrown (a bug, not a user error) |
| `loadCase(tx, { caseId, lock? })` | read | case id; `lock: true` adds `for update` | `{ case, sections, people }` or `not_found` | same | `not_found` |
| `listCaseEvents(tx, { caseId, afterEventId?, limit })` | read | case id, optional cursor (an event id), limit (default and max 200) | events in `(created_at, id)` order after `(select created_at, id from case_event where id = $afterEventId)`, redacted ones without their cleared text | same | none |
| `eventsSince(tx, { caseId, seenEventId })` | read | the newest event id the form loaded | events after it, for the `stale` answer | same | none |
| `redactEvent(tx, { eventId, act })` | write | event id, `act(event)` running `redact` on the locked event | the updated event | same | `not_found`, `already_redacted`, any error `redact` returns |

How the writes work. The rule behind all of them: `withSchool` commits whatever its callback returns, errors included, so every check runs before the first write, and a refusal leaves nothing behind (AC-2).
- `updateCase`, in order: (1) when `replayId` is given, read the event by id; when it exists on this case with the same kind, answer `replayed: true` (AC-11), before any other check. (2) `loadCase` with `for update`, which locks the case row, so writes to one case run one at a time and the frozen check sees the committed state (AC-10). (3) Run `act(state)`; an error returns here. (4) Compare the change's `expectedVersion` with the locked case's `version` (or the section's); a mismatch reads `eventsSince` in the same transaction and returns `stale`. (5) Only now `applyCaseChange`: case patch (`… where id = $1 and version = $expected`, which can no longer miss under the lock), section write (first save: `insert … on conflict (school_id, case_id, section_key) do nothing returning id`; zero rows means `stale`, and this is also a check before any other write; later saves: `update … where version = $expected`), people, events, then `pg_notify`. An empty change writes nothing and sends nothing.
- `createCaseRecord`, in order: read the case by id; when it exists with the same type answer `replayed: true`, another type gives `id_conflict`. Then run `build()`; an error returns here, before any write. Only then `nextCaseNumber`, set that number on the new row, and `applyCaseChange`. Two identical creates at the same moment: the second insert hits the primary key, its transaction fails and rolls back (counter included), and the edge reads again in a new transaction and answers `replayed`.
- Ids used in another school (AC-11): RLS hides that row, so the pre-read finds nothing and the insert fails with `23505` on the primary key. For a create, the edge's re-read then also finds nothing and answers `id_conflict`. For notes and entries, `insert … on conflict (id) do nothing` returns zero rows; when the re-read finds no visible row, or one on another case or of another kind, the answer is `id_conflict`.
- `stale` answer (AC-10): the form sends `expectedVersion` and `seenEventId`; the answer carries the current state plus `eventsSince`, and the form keeps the user's own input.
- Text in notes, entries, titles, reasons and section content rejects the character `\u0000` in the Zod schemas (`jsonb` and `text` refuse it with `22P05`); `values.ts` exports a `caseText(max)` schema every declaration uses. `due_on` is mapped with Drizzle's `date` in `mode: 'string'`, so it never passes through a JS `Date`.

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| create | case `id` | made by the edge (uuidv7) when the form opens, carried in the form (AC-11) |
| create | `number`, reference | `nextCaseNumber` in the same transaction; shown as `caseReference(type, number)` with the type's `prefix` |
| create | initial `step`, `stage` | the type's `initialStep` and that step's `stage` |
| create | `reporterMemberId` | `scope.memberId` from `withSchool`; none for a system create |
| create | reporter's status | always `active`: `withSchool` admits only active members |
| create | owner | the input owner, else the type's `defaultOwner`: `activeLeaderId` (the school's `member` with role `faglig_leder` and status `active`, read by the edge), else the reporter |
| create, owner change | owner's status | the owner's `member.status`, read by the edge in the same transaction |
| every action | `now` | the edge's clock, passed in |
| every event | actor | `{ kind: 'member', memberId: scope.memberId }` from `withSchool`; `{ kind: 'system' }` in worker jobs (`withSchoolJob`) |
| every event | `created_at` | database default `clock_timestamp()` (the moment of the insert) |
| timeline order | ordering | `(created_at, id)` |
| step change | allowed targets, reason needed | the type's `steps[current].next` and `reasonRequired` |
| close, cancel | `closed_at` | `now` |
| reopen | target step | the type's `reopenStep` |
| due change | whether a reason is needed | the stored `due_on`: set before means `due_changed` (reason), empty before means `due_set` |
| overdue, days left | today | the Europe/Oslo date of `now` (`Intl.DateTimeFormat` with `timeZone: 'Europe/Oslo'`, as `retention.ts` does); `daysLeft` is the difference of the two calendar dates, each read as UTC midnight, never milliseconds divided by a day, so clock changes do not matter |
| section save | section `content` validity | the type's `sections[key].schema` |
| section save | expected version | `case_section.version` the form loaded (none for a first save) |
| spine change | expected version | `case_file.version` the form loaded |
| stale answer | "what changed" | `eventsSince(seenEventId)`, read in the same transaction before returning; the form carries the newest event id it loaded |
| spine and section actions | `expectedVersion` | the form, which carries the `version` it loaded |
| replay check | the earlier write | the event or case with the form's id, read before any other check |
| event body | its shape | `caseEventBodySchema` for its kind |
| entry correction | corrected event | the edge reads it by `correctsEventId` in the same case; core checks kind, section and redaction |
| add person | member status | `member.status` read by the edge |
| redact | redactor | `scope.memberId`; who may is #5's check (faglig leder by default) |
| redaction marker | "Innhold fjernet" text | a Paraglide message (added by #8), with `redacted_at`, the redactor's display name (0002's rule, "Navn fjernet" when anonymised) and `redaction_reason` |
| notify | payload | `{ schoolId, kind: 'case', id }` |
| CHECK lists | valid types, triples, kinds, roles, stages, severities | the core arrays and `caseTypeSteps`, read by the Drizzle schema |

### Key invariants

- Every case belongs to exactly one type in the registry, and its `(type, step, stage)` is a triple the registry lists (database CHECK).
- A case's `number` is unique per school and type, and never reused (unique constraint plus the counter).
- `closed_at` is set exactly when the stage is `closed` or `cancelled`.
- A timeline event is never changed after insert except by one redaction that removes its text, and never deleted except by the purge (trigger plus grants, every role for the trigger).
- Moving a set due date, reopening and cancelling always carry a reason, unless the reason itself was later redacted.
- The owner is always a member of the case's school (composite FK); it was active when chosen (core).
- A document section's history is complete: every save is a snapshot event.
- An entry is never edited; a correction is another entry pointing back.
- A refused action writes nothing: every check runs before the first write, since `withSchool` commits whatever its callback returns.
- Writes to one case run one at a time (the case row lock), so per case the timeline order is the commit order.
- Nothing about a case is readable from another school, and nothing is writable in a closed school (0002's rules on every table).
- The app role never deletes a case, an event, a section or a counter.
- Notifications carry ids and a kind only.

### Security model

- **Tenancy**: 0002 unchanged. All five tables are school tables; the catalog guard proves the recipe on each (AC-10 of 0002, AC-12 here).
- **Who may do what**: not decided here. #5 adds one `can(actor, action, case)` check at the edge before any core action, enforces the `writers` slots per section, and decides per case visibility and sensitive cases. The model gives #5 what it needs: sections as their own rows, `section_key` on every section event, people with roles on the case. Default for redaction: faglig leder only.
- **Compliance scope: GDPR.** Cases hold personal data about teachers, and sometimes about students (pseudonymous references only) or health (never wanted, sometimes typed). The school is controller, Grønt Lys processor (0002). Data minimisation (art. 5 (1) (c)) and privacy by design (art. 25): no student or outside person table, pseudonymous references inside sections, and a redaction path for art. 9 data typed by mistake. Rectification (art. 16) is a correction entry or a new section save; erasure of a mistake is redaction. Where the school must keep the record, erasure is limited by art. 17 (3) (b); the timeline is the school's written documentation of guidance and control under tof § 6-6 (2). No retention period for cases is set here; they go with the school purge (0002), and #44 decides earlier removal.
- **Audit**: the timeline is the case's history for the school and an inspector. The security audit log (who opened what, failed access, read events on sensitive cases) is #13, not this table.
- **Notifications and logs**: `pg_notify` and pino logs carry ids and kinds only, never titles, text or names.

### Configuration required

None. No new environment variables or credentials.

### Critical test scenarios

- Happy path: in school A, create a deviation (AVV-1, reporter as person, `created` event), move it to `handling`, save the description, add a fact, close it; the timeline shows every step in order, verifies **AC-2**, **AC-3**, **AC-9**, **AC-15**.
- Numbering: two creates at the same moment get AVV-1 and AVV-2; a rolled back create leaves no gap; school B's first deviation is also AVV-1, verifies **AC-2**.
- New type: a fixture type declared only in the test goes from create to closed through core, applied in memory; a raw insert of that type fails the type CHECK; a malformed declaration is refused with each listed problem, verifies **AC-1**.
- Invalid move: `reported` to an undeclared step returns `invalid_transition`; a raw insert with an unknown triple fails with `case_file_type_step`, verifies **AC-4**.
- Reasons: moving a set due date, reopening and cancelling without a reason return `reason_required`; a raw `cancelled` event with no reason fails the CHECK, verifies **AC-5**.
- Frozen: every action on a closed case returns `case_frozen` except reopen and redact; reopen goes to `handling` and clears `closed_at`, verifies **AC-6**.
- Append only: on the app role, updating an event's body, kind or case fails with `case_event_append_only`; so does the owner; DELETE fails with `42501` for app and platform, verifies **AC-7**, **AC-13**.
- Redaction: a note is redacted with a reason; body null, marker set, it stays in place; a second redaction returns `already_redacted`; redaction on a closed case works, verifies **AC-8**.
- Conflict: two saves of the description with the same expected version: the second gets `stale` with the first's `section_saved` event; a note added between them conflicts with nothing; saving `description` never stales a spine change; two first saves at once give one save and one `stale`; a note sent while another transaction closes the case waits for the lock and gets `case_frozen`, verifies **AC-10**.
- Refusal leaves nothing: a create refused by a field rule takes no number (the next create still gets the next number in line), and a `stale` save writes no event and sends no notify, verifies **AC-2**, **AC-10**.
- Double submit: the same create twice gives one case and one number; the same note id twice gives one event; a note id reused on another case gives `id_conflict`, verifies **AC-11**.
- Tenancy: inside school B, no case rows of school A are visible; a case whose owner is school B's member is rejected by the composite FK; every case write in a closed school is refused; the platform role gets `42501` on each table, verifies **AC-12**.
- System actor: a system event with a member id, or a member event without one, fails the CHECK, verifies **AC-16**.
- Due date: `isOverdue` is false on the due day and true the day after at 00:30 Oslo time, including across the October clock change, verifies **AC-17**.
- Owner and people: a deactivated owner returns `owner_not_active`; adding a role the type does not allow returns `role_not_allowed`; removing the reporter returns `reporter_fixed`; removal writes `person_removed`, verifies **AC-13**, **AC-18**, **AC-19**.
- Notify: a listener on `school_events` gets exactly the ids and kind for a case write, and nothing on a rolled back one, verifies **AC-14**.

## Build plan

Tracer Bullet: task 1 is one thin, real thread through core, schema, migration, db helper and an integration test on the Neon test branch. Each later task thickens one strand. The migration is sliced with it: task 1 creates four tables, task 3 adds `case_section`, task 5 opens the guard trigger to redaction.

1. **Thin thread: create and move a deviation.** Core `values.ts`, `registry.ts` with `defineCaseType`, `caseTypeSteps`, `caseReference`, the `deviation` type, `createCase` and `changeStep` (the `@gront-lys/core/cases` export). Drizzle schema and one migration for `case_file`, `case_counter`, `case_event` (with the redaction columns, and the append only trigger refusing every UPDATE for now), `case_person`, with grants, FORCE RLS, touch triggers and the generated CHECKs. `caseEventBodySchema`, `caseText`. `loadCase` with the lock, `nextCaseNumber`, `createCaseRecord`, `updateCase`, `applyCaseChange` (case patch and events only), `pg_notify`. Integration test: create AVV-1 in school A, move to `handling`, school B sees nothing, the event cannot be updated or deleted. Satisfies **AC-2**, **AC-3**, **AC-4**, **AC-7**, **AC-12**, **AC-14**, **AC-15**, **AC-16**.
2. **Spine rules.** `changeFields`, `cancel`, `reopen`, the reason rules, the freeze, the owner rules, `due.ts`, and the `case_event_reason_required` CHECK. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-17**, **AC-18**.
3. **Sections, entries, notes and people.** Migration for `case_section`; `saveSection`, `addEntry` with corrections, `addNote`, `addPerson`, `removePerson`; `applyCaseChange` writes sections and people; `loadCase`, `listCaseEvents`. Satisfies **AC-9**, **AC-13**, **AC-19**.
4. **Conflicts and double submits.** Version checks on the case and on sections, `stale` with `eventsSince`, id replay for create, note and entry, `id_conflict`. Satisfies **AC-10**, **AC-11**.
5. **Redaction.** Migration that replaces the trigger body with the redaction only rule and adds the `case_event_redaction_complete` CHECK and the column grants; `redact` and `redactEvent`. Satisfies **AC-7**, **AC-8**.
6. **Guards and the second type.** `validateCaseType` with its test, a fixture type run end to end in core, the catalog guard rules: `CatalogTable` gains the app and platform role's table grants (from `information_schema.table_privileges`) and column grants (from `information_schema.column_privileges`), and whether `case_event` has the `case_event_append_only` trigger (from `pg_trigger`); `tablesAppMayDelete` starts as `['case_person']`, and the rule is first run against the tables that exist today, so `member` (no DELETE) passes, and the remaining integration tests for tenancy and the platform role. Satisfies **AC-1**, **AC-7**, **AC-12**, **AC-13**.

## Consequences

**Positive**:
- The inbox, lists, search and reports read one table with one stage set and one severity scale, so "high or critical" is one query, not seven.
- A new case type is a declaration plus a generated migration; #19 to #25 and #41 never touch the spine.
- The timeline promise holds in the database for every role, not just in the app, which is what makes it evidence.
- Per section rows and versions give one save per section (the #6 direction) and let two people write their own parts at once.
- Redaction lets a school fix a GDPR mistake without breaking the record or asking support.

**Negative / tradeoffs**:
- Type specific fields inside JSON cannot have database constraints or cheap indexes. Anything the inbox, a list or a scheduled check must filter or sort on goes on the spine (a new column through `/architect`), never inside a section.
- Section schemas must change additively forever, or with a data migration; old snapshots on the timeline keep their old shape.
- The generated `(type, step, stage)` CHECK means every new type or step is a migration, even though no hand written SQL is needed.
- The guard trigger also binds the owner, so fixing bad data in `case_event` by hand means disabling the trigger in a reviewed migration.
- Redaction removes text, but the fact that something was removed stays visible; a school must accept that trace.
- The counter row lock serialises creates of one type in one school. At driving school volume that is invisible.

**Neutral**:
- `case_file` is the table name because `case` is reserved in SQL; code can call it `case` everywhere else.
- The `created_at` of events is `clock_timestamp()`, unlike every other table's `now()`, because the timeline order must match the commit order; with the case row lock it does.
- Case data leaves only with the school purge until #44 designs earlier removal.

## Follow-up

- [x] #5 permission model ([spec 0004](../0004-permission-model/index.md)): the `can(actor, action, case)` check, the `writers` slots, per case visibility, sensitive cases, and who may redact (default faglig leder only).
- [x] #8 core loop: the first server functions over these helpers, the Paraglide labels for type, steps, sections and the "Innhold fjernet" marker, and the first screen.
- [ ] #29 and #18: flag open cases whose owner has left the school (nothing moves on its own, AC-18).
- [ ] #21 or #27: migrate `case_link` as designed here.
- [ ] #13 audit log: read events on sensitive cases, and redactions as security events too.
- [ ] #44: whether cases or single events are removed before the school purge, and how.
- [ ] Purge closed schools (Deferred, from spec 0002): delete the case tables before `member`, in the order `case_event`, `case_section`, `case_person`, `case_file`, `case_counter` (all foreign keys are `RESTRICT`; the `corrects_event_id` self reference is fine inside one DELETE), with an integration test that purges a school holding cases.
- [ ] #34 backfill import: imported cases use `actor_kind = 'system'` and may carry past `created_at` on the `created` event; decide then whether imported events need their own kind.
