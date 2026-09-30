# Verify: One case model · spec 0003 · updated 2026-09-30
_Steps derived from spec 0003 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones. There is no UI yet (#8 builds the first screen), so every step is a command or a query on the Neon `test` branch._

## Commands
- [ ] `pnpm typecheck && pnpm lint` → clean → all
- [ ] `pnpm test` → unit and integration projects pass, none skipped → all
- [ ] `pnpm db:migrate:test` → nothing left to apply (0009 to 0012 are live) → AC-12

## Database (owner connection on the `test` branch)
- [ ] `case_file`, `case_counter`, `case_event`, `case_section`, `case_person` exist with forced RLS, a touch trigger and the four app policies each → AC-12
- [ ] `case_event` has the `case_event_append_only` trigger, and the owner's `update case_event set body = '{}'` fails with `23514` → AC-7
- [ ] The app role's table grants match spec 0003's Grants table exactly; the platform role gets `42501` on each case table → AC-7, AC-12, AC-13
- [ ] Insert a `case_file` row with type `inspection` → `23514` (`case_file_type_valid`); one with `('deviation', 'handling', 'new')` → `23514` (`case_file_type_step`); stage `closed` without `closed_at` → `23514` → AC-1, AC-4
- [ ] Insert a `cancelled`, `reopened` or `due_changed` event with no reason → `23514`; a system event with a member id, or a member event without one → `23514` → AC-5, AC-16
- [ ] Set only `redacted_at` on an event → `23514` (trigger, then `case_event_redaction_complete`) → AC-8

## Behaviour (through `withSchool` and the `@gront-lys/db` helpers)
- [ ] In a fresh school, the first deviation is AVV-1 with the reporter as `case_person` and one `created` event; a second school's first deviation is also AVV-1 → AC-2, AC-3, AC-15
- [ ] Two identical creates at once give one case and one number (one answers `replayed: true`); the next create gets the next number → AC-2, AC-11
- [ ] A create refused with `owner_not_active` takes no number → AC-2, AC-18
- [ ] `reported` → `handling` → `closed`, then any change but reopen and redact returns `case_frozen`; reopen with a reason goes to `handling` and clears `closed_at` → AC-4, AC-6
- [ ] Moving or clearing a set due date without a reason returns `reason_required`; setting a first due date writes `due_set` with no reason → AC-5
- [ ] Saving `description` twice with the same expected version: the second gets `stale` with the first's `section_saved` in `events`; a note in between conflicts with nothing; a spine change is not made stale → AC-9, AC-10
- [ ] A note sent while another transaction closes the case waits, then gets `case_frozen` → AC-10
- [ ] The same note id twice gives one event; the same id on another case gives `id_conflict`; a case id taken in another school gives `id_conflict` → AC-11
- [ ] A correction pointing at a `created` event returns `invalid_correction`; `nope` returns `unknown_section`; an entry in `description` returns `wrong_section_kind` → AC-9
- [ ] Adding the same person twice writes one row and one event; removing the reporter returns `reporter_fixed` → AC-13, AC-19
- [ ] Redacting a note clears its body, sets who, when and why, keeps its place; again returns `already_redacted`; a `closed` event returns `not_redactable`; a system actor returns `actor_required`; a `cancelled` event keeps its `{ from, to }` and loses only its reason → AC-8
- [ ] A listener on `school_events` gets exactly `{ schoolId, kind: 'case', id }` for a write, and nothing for a rolled back one → AC-14
- [ ] Inside a closed school every case write fails with `25006` → AC-12
- [ ] A case whose owner is another school's member fails with `23503` → AC-12

## Value sourcing (one step per row)
- [ ] case `id`: the create keeps the id the caller passed, and a repeat with it replays → create id
- [ ] `number` and reference: `caseReference('deviation', n)` is `AVV-n`, n from `case_counter` in the same transaction → number
- [ ] initial `step` and `stage`: a new deviation is `reported` / `new` → initial step
- [ ] `reporterMemberId`: the reporter is `scope.memberId`; a system create has no reporter row → reporter
- [ ] reporter's status: the fallback owner is the reporter only when there is no active leader, with no status read → reporter status
- [ ] owner: given owner wins, else the active faglig leder, else the reporter, else `no_owner` → owner
- [ ] owner's status: a deactivated or missing owner gives `owner_not_active` at create and at change → owner status
- [ ] `now`: `closed_at` equals the `now` passed in, never the database clock → now
- [ ] actor: a member write stores `actor_member_id`; a `withSchoolJob` write with `{ kind: 'system' }` stores none → actor
- [ ] event `created_at`: two events in one transaction get increasing `created_at` (`clock_timestamp()`) → created_at
- [ ] timeline order: `listCaseEvents` returns `(created_at, id)` order and pages after an event id → ordering
- [ ] allowed targets and reasons: `reported` → `cancelled` through `changeStep` is `invalid_transition` → step change
- [ ] `closed_at` on close and cancel: set to `now`; cleared by reopen → close, cancel
- [ ] reopen target: always the type's `reopenStep` (`handling`) → reopen
- [ ] due change reason: set before gives `due_changed` (reason), empty before gives `due_set` → due change
- [ ] overdue and days left: `isOverdue('2026-10-25', 2026-10-25T22:59Z)` is false and `…T23:30Z` is true; `daysLeft` is whole across the 25 October clock change → today in Europe/Oslo
- [ ] section content: content that fails the type's schema gives `invalid_content` → section validity
- [ ] section expected version: a save with an old section version gives `stale` → section version
- [ ] spine expected version: a spine change with an old case version gives `stale` → spine version
- [ ] stale answer: `events` holds exactly the events after `seenEventId` → what changed
- [ ] replay check: a repeated note on a case closed since answers `replayed: true` before `case_frozen` → replay
- [ ] event body shape: `applyCaseChange` throws on a body that fails `caseEventBodySchema` → body shape
- [ ] corrected event: a correction of a redacted entry gives `invalid_correction` → correction
- [ ] add person status: a member with no status given gives `member_not_found` → member status
- [ ] redactor: `redacted_by_member_id` is `scope.memberId` → redactor
- [ ] redaction marker: a redacted event reads back with `redaction: { at, byMemberId, reason }` and no text (the "Innhold fjernet" label comes with #8) → marker
- [ ] notify payload: ids and kind only, no title or text → notify
- [ ] CHECK lists: adding a type to `caseTypes` and running `pnpm db:generate` changes only the generated CHECKs → CHECK lists

## Acceptance-criteria coverage
- AC-1: Database insert of `inspection`, value sourcing "CHECK lists", `packages/core/tests/cases/registry.test.ts`
- AC-2: first deviation, identical creates, refused create
- AC-3: first deviation, value sourcing owner rows
- AC-4: Database type step insert, freeze step
- AC-5: Database reason insert, due date step
- AC-6: freeze and reopen step
- AC-7: trigger step, grants step
- AC-8: redaction steps (database and behaviour)
- AC-9: section save step, correction step
- AC-10: section save step, lock wait step
- AC-11: identical creates, note id step
- AC-12: tables step, grants step, closed school step, foreign key step
- AC-13: grants step, people step
- AC-14: listener step
- AC-15: first deviation step
- AC-16: Database actor insert
- AC-17: value sourcing "today in Europe/Oslo"
- AC-18: refused create step, value sourcing owner status
- AC-19: people step, value sourcing member status
