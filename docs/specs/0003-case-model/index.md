# 0003. One case model: a shared case spine, typed sections, and an append only timeline

**Date**: 2026-09-29
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0003-case-model).

## Summary

Every kind of case (deviations, TEA deviations, follow ups, meetings, hospitering, office reports) is one row in one `case_file` table with the same spine: reference, type, title, owner, one severity scale, four shared stages with type specific steps, due date, class and people involved. Whatever differs per type lives in sections (JSON checked by the type's Zod schema), and everything that happens lands on one append only timeline (`case_event`) that the database itself refuses to edit, except for a guarded redaction that removes mistyped personal data and leaves a marker. That timeline is the school's written documentation of guidance and control (tof § 6-6 (2)), so an inspector can trust it was not changed after the fact. Two people saving the same thing get a friendly "someone changed this" instead of overwriting each other, and a double click never makes two cases. #4 built the spine in `packages/core` and `packages/db` with one real type (`deviation`) and no UI; later types are declarations only.

## Decision

- **One spine table, JSON sections checked by per type Zod schemas, one append only event table guarded in the database.** Five `schoolTable` tables on the spec [0002](../0002-data-model-tenancy/index.md) recipe: `case_file` (the spine; `case` is reserved in SQL), `case_counter`, `case_section`, `case_event`, `case_person`. Migrations `0009` to `0012`.
- **`case_file`** holds type, number, title, stage, step, severity, owner, class, `due_on` (`date`) and `closed_at`, with CHECKs `case_file_type_valid` and `case_file_type_step` generated from the registry (`caseTypeKeys`, `caseTypeSteps`), `case_file_number_unique`, `case_file_closed_at_matches_stage`, and `case_file_owner_fk`.
- **References** are a type prefix plus a per school, per type counter (`AVV-17`, `caseReference`). `nextCaseNumber` is one `insert … on conflict (school_id, type) do update … returning last_number` on `case_counter` inside the create transaction: the row lock serialises creates and a rollback undoes it, which a Postgres sequence cannot promise.
- **Sections**: a `document` section is one `case_section` row (jsonb, 64 KB cap) with its own `version`, and every save also writes a full `section_saved` snapshot. An `entries` section has no row: each entry is an `entry_added` event, a correction is a new entry with `corrects_event_id`.
- **Timeline `case_event`**: the only history. Kinds (`caseEventKinds`): `created`, `step_changed`, `closed`, `cancelled`, `reopened`, `title_changed`, `severity_changed`, `owner_changed`, `class_changed`, `due_set`, `due_changed`, `note_added`, `entry_added`, `section_saved`, `person_added`, `person_removed` (later specs add more). `due_set` is a first or restored date; `due_changed` moves or clears a set one. `redactableKinds`: `created`, `title_changed`, `note_added`, `entry_added`, `section_saved`. Bodies are the Zod union `caseEventBodySchema`, parsed before every insert. Order is `(created_at, id)`. Guards: CHECKs `case_event_reason_required`, `case_event_redaction_complete`, `case_event_actor_matches_kind`, and the trigger `case_event_append_only()` (every role, the owner included) that allows only an exact redaction. Redaction is recorded on the event itself.
- **People**: `case_person` with roles `reporter`, `affected`, `participant`, `observer`, `observed`; members only, students and outside parties stay pseudonymous text inside sections. The app deletes a row (with `person_removed`) rather than soft removing it.
- **Grants**: app role SELECT, INSERT and column limited UPDATE on all five; DELETE only on `case_person`; platform role nothing. `tablesAppMayDelete` in `catalog.ts` lists what the app may delete.
- **Type registry** (`@gront-lys/core/cases`): one `defineCaseType` declaration per type in `types/`, registered in `caseTypes`: key, prefix, steps with stage and `next`, `initialStep`, `reopenStep`, `reasonRequired`, field rules (`severity`, `class`, `due`: required, optional, absent), `personRoles`, `defaultOwner`, sections (kind, schema, `writers`). Labels are Paraglide messages keyed by type, step and section, never in the declaration.
- **Stages**: four, forward only. `cancel` from `new` or `in_progress`; `reopen` from `closed` or `cancelled` to `reopenStep`. A closed or cancelled case is frozen except reopen and redact (spec [0004](../0004-permission-model/index.md) adds audience change and sharing).
- **Core actions** take `(state, input, ctx)` with `ctx = { now, actor }` and return `Result<CaseChange, CaseError>`; core never writes. `createCase`, `changeStep`, `cancel`, `reopen`, `changeFields` (a key left out is unchanged, `null` clears), `addNote`, `saveSection`, `addEntry`, `addPerson`, `removePerson`, `redact`. Nothing changed gives an empty change: no write, event or notify.
- **Db helpers** (`packages/db/src/cases.ts`): `createCaseRecord`, `updateCase`, `redactEvent`, `loadCase` (with `lock`), `listCaseEvents` (cursor by event id, max 200), `eventsSince`, `nextCaseNumber`, and internal `applyCaseChange` (a constraint error there is a bug and throws through `mapConstraintError`).
- **Write order**: `updateCase` runs replay check → `loadCase` `for update` → `act(state)` → version compare (`stale` with `eventsSince`) → apply (patch, section, people, events, `pg_notify`). `createCaseRecord` runs read by id → `build()` → `nextCaseNumber` → apply.
- **Conflicts** use `schoolTable`'s `version` per case and per section; the form sends `expectedVersion` and `seenEventId` and keeps its input on `stale`. **Double submits**: the id the edge makes when the form opens is the idempotency key; no token table.
- **Due dates** are Europe/Oslo calendar dates (`due.ts`). **Notify** payload is `{ schoolId, kind: 'case', id }` on `school_events`.
- **`case_link`** was designed here and built by spec [0019](../0019-follow-ups/index.md).
- **Changing a type later**: section schemas change additively only; a step is retired, never removed, while any row uses it; a breaking change needs a data migration in the same change. Anything the inbox, a list or a check filters on goes on the spine through `/architect`, never inside a section.
- **Deletion**: never by the app; a mistaken case is cancelled with a reason, keeping references gapless.

## Rejected options

- **One table per case type**: every cross type read becomes a `UNION`, shared rules drift per table (the F-087 problem), and a timeline keyed by `(type, id)` cannot have a real FK.
- **Spine plus a typed detail table per type**: a hand made migration and join per type, wide optional columns, and no natural home for per section versions or visibility.
- **Event sourcing**: every read needs a projection a solo builder maintains forever, and redaction breaks replay.
- **A `SECURITY DEFINER` redaction function**: binds only callers who use it; the trigger binds every path.
- **A per case event sequence**: a locked counter row on every note.
- **`removed_at` on `case_person`**: pollutes every "cases about me" query.
- **A separate `redacted` event**: puts who, when and why away from where the text was.
- **Locking or last write wins**: strands sections behind closed laptops, or loses text.

## Acceptance criteria

- **AC-1**: A case type is added by one declaration in `packages/core/src/cases/types/` registered in `caseTypes`, plus the migration `pnpm db:generate` makes; no spine code changes. A fixture type goes from create to closed through core in memory, and a raw insert of it fails the type CHECK. `validateCaseType` refuses: an `initialStep` not in `new`, `reporter` missing from `personRoles`, not exactly one `cancelled` step, no `closed` step, a reopen step outside `in_progress`, a move to an unknown step, back a stage, into `cancelled`, or out of a `closed` or `cancelled` step, a duplicate step or section key, or a prefix that is not 2 to 4 capitals (Æ, Ø, Å allowed) or is taken.
- **AC-2**: Creating a case gives the next number for its type in its school, starting at 1 (AVV-1 in every school), never reused; concurrent creates get different numbers and a refused or rolled back create leaves no gap. A refused action writes nothing (no number, row, event or notify): every check runs before the first write, because `withSchool` commits whatever its callback returns.
- **AC-3**: `createCase` writes in one transaction the case in the initial step, the reporter as `case_person` role `reporter` (when a member reports), and a `created` event. Owner: the given owner, else the type default (for `faglig_leder`: the active faglig leder, else the reporter); none of these gives `no_owner`. The reporter is always active (`withSchool` admits only active members). Field rules give `field_required` or `field_not_allowed`.
- **AC-4**: A move the type does not allow returns `invalid_transition`. The database rejects any unlisted `(type, step, stage)` (`23514`, `case_file_type_step`). `closed_at` is set exactly when the stage is `closed` or `cancelled` (CHECK).
- **AC-5**: Moving a set due date, reopening, cancelling, and any move in `reasonRequired` return `reason_required` without a non blank reason. The database rejects a `due_changed`, `reopened` or `cancelled` event with no reason unless redacted.
- **AC-6**: A `closed` or `cancelled` case refuses every change with `case_frozen` except reopen and redact. Reopen needs a reason, goes to the type's reopen step (stage `in_progress`) and clears `closed_at`; both closed and cancelled cases can be reopened.
- **AC-7**: On every role, the owner included, an UPDATE of a `case_event` row that is not exactly a redaction fails (`23514`, `case_event_append_only`). App and platform roles have no DELETE on `case_event`; the owner may delete, for the purge. The catalog guard fails CI when `case_event` loses its trigger or gains a DELETE or wider UPDATE grant for app or platform, and when any school table outside `tablesAppMayDelete` grants DELETE to the app role.
- **AC-8**: Redacting needs a member actor (`actor_required`) and a reason; it sets `redacted_at`, `redacted_by_member_id`, `redaction_reason`, nulls `reason`, and nulls `body` only for `redactableKinds` (other kinds keep `{ from, to }`). The event keeps its place and reads "Innhold fjernet" with who, when and why. Again gives `already_redacted`; no free text gives `not_redactable`. Works on closed and cancelled cases. Text still in a current value is removed by an ordinary save first, then each past event holding it is redacted one by one, never in bulk.
- **AC-9**: Saving a `document` section validates with the type's schema (`invalid_content`), raises its `version` by one and writes `section_saved` with the full content. An `entries` section is never updated: each entry is an `entry_added` event, and a correction's `corrects_event_id` must point at an unredacted entry in the same section and case (`invalid_correction`). An undeclared key gives `unknown_section`; the other kind's action gives `wrong_section_kind`.
- **AC-10**: Spine changes (`changeStep`, `cancel`, `reopen`, `changeFields`) and document saves carry `expectedVersion` (none for a first save); a mismatch returns `stale` with the current case or section and the events after the caller's newest seen event, and writes nothing. Two first saves at once: one wins, one gets `stale`. Notes, entries and people changes carry no version, but every write locks the case row first, so a note racing a close gets `case_frozen`. Saving one section never stales the spine or another section.
- **AC-11**: Repeating a create, note or entry with the same id returns the first result and writes nothing, recognised before any other check (a retried note on a just closed case still answers with the first result). The id reused for another case or kind of write, or already used in another school (hidden by RLS, so the insert hits the primary key, `23505`), returns `id_conflict`.
- **AC-12**: All five tables follow spec 0002: `schoolTable`, forced RLS, open school rules, composite FKs. No case row can reference another school's case or member. Inside school B none of school A's case rows are visible; in a closed school every case write is refused. The platform role has no grant on any case table. The catalog guard passes.
- **AC-13**: The app role has no DELETE on `case_file`, `case_counter`, `case_section` or `case_event`. `case_person` is the only case table it may delete from (in `tablesAppMayDelete`), and each removal writes `person_removed` in the same transaction.
- **AC-14**: Every case write sends `pg_notify('school_events', …)` in the same transaction with the school id, case id and kind `case`, never a title, text or name.
- **AC-15**: `deviation` has prefix `AVV`, steps `reported` (new) → `handling` (in progress) → `closed` (closed) and `cancelled`, with `reported` → `closed` allowed, reopen to `handling`, a `description` section (document) and a `facts` section (entries), severity, class and due date optional, person roles `reporter` and `affected`, and the faglig leder as default owner.
- **AC-16**: A `member` event must have `actor_member_id` and a `system` event must not (CHECK). Core functions take the actor as `{ kind: 'member', memberId } | { kind: 'system' }`.
- **AC-17**: `due_on` is a calendar date. `isOverdue(dueOn, now)` is true from the day after `dueOn` in Europe/Oslo; `daysLeft(dueOn, now)` counts Oslo calendar days (0 on the due day, negative when late).
- **AC-18**: At create and every owner change the owner must be an `active` member (`owner_not_active`). An owner who later leaves stays the owner; nothing moves on its own.
- **AC-19**: Adding a person checks the role against the type (`role_not_allowed`) and the member against active or deactivated members (`member_not_found`); adding the same member and role again is a no op with no row or event. Removing someone not on the case in that role gives `person_not_found`; the `reporter` cannot be removed (`reporter_fixed`).

## Key invariants

- A timeline event is never changed after insert except by one redaction that removes its text, and never deleted except by the purge.
- Moving a set due date, reopening and cancelling always carry a reason, unless the reason was later redacted.
- A document section's history is complete: every save is a snapshot event. An entry is never edited.
- A refused action writes nothing. Writes to one case run one at a time, so per case the timeline order is the commit order.
- Notifications and pino logs carry ids and kinds only, never titles, text or names.

## Gotchas

- `withSchool` commits whatever its callback returns, errors included, so a check after the first write leaves partial data behind. Every helper checks first, then writes.
- The replay check runs before the frozen check, so a retried note on a case closed since answers `replayed`, not `case_frozen`.
- Two identical creates at once: the second insert hits the primary key and its transaction rolls back (counter included); the edge re-reads in a new transaction and answers `replayed`. An id used in another school is invisible under RLS, so the re-read finds nothing and answers `id_conflict`; notes and entries use `insert … on conflict (id) do nothing` and the same re-read.
- A first section save is `insert … on conflict (school_id, case_id, section_key) do nothing returning id`; zero rows means `stale`, and that counts as a check before any other write.
- `case_event.created_at` is `clock_timestamp()` because several events in one transaction must get increasing times; with the case row lock, insert order, commit order and `(created_at, id)` agree.
- The append only trigger binds the owner too, so fixing bad timeline data by hand means disabling it in a reviewed migration. The touch trigger still bumps `updated_at` and `version` on a redaction.
- Text fields reject `\u0000` in Zod (`caseText(max)` in `values.ts`), since `jsonb` and `text` refuse it with `22P05`.
- `due_on` uses Drizzle's `date` in `mode: 'string'` so it never passes through a JS `Date`. `daysLeft` subtracts two calendar dates each read as UTC midnight, never milliseconds divided by a day, so the October clock change does not matter (tested across 25 October).
- Every new type or step is a migration (`pnpm db:generate`), since the CHECKs are generated from the registry.
- `changeFields` puts the reason only on events whose kind needs one (`due_changed`).

## Where it lives

- Core: `packages/core/src/cases/` (`values.ts`, `define.ts` with `defineCaseType`, `registry.ts` with `validateCaseType`, `caseTypes`, `caseTypeSteps`, `caseReference`, `case.ts`, `due.ts`, `types/deviation.ts`); tests in `packages/core/tests/cases/`.
- Db: `packages/db/src/schema/case.ts`, `packages/db/src/cases.ts`, `packages/db/src/catalog.ts` (`tablesAppMayDelete`, the catalog guard); migrations `packages/db/migrations/0009_case_tables.sql` to `0012_case_event_redaction.sql`; tests `packages/db/tests/cases.int.test.ts`, `catalog.int.test.ts`.

## Open

- [ ] #29: flag open cases whose owner has left the school (nothing moves on its own, AC-18).
- [ ] #13 audit log: read events on sensitive cases, and redactions as security events (spec 0016, designed but not built, shows `case_event` rows but not redactions or case reads).
- [ ] #44: whether cases or single events are removed before the school purge, and how.
- [ ] Purge closed schools: delete `case_event`, `case_section`, `case_person`, `case_file`, `case_counter` before `member`, with an integration test on a school holding cases (in the scope's Deferred list).
- [ ] #34 backfill import: imported cases use `actor_kind = 'system'` and may carry a past `created_at` on `created`; decide then whether imported events need their own kind.
