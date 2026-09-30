# Review, feat/case-model, 2026-09-30

**Reviewed by**: Sonnet 5.5 (author model Opus 5.5)
**Scope**: 43 files, branch vs main (merge base 89bcc03)
**Verdict**: Approve with nits

## Summary
Builds the shared case spine (spec 0003): a pure core in `packages/core/src/cases` (typed case types, actions returning `CaseChange`, `redact`), five tenant tables with forced RLS, grants and an append only trigger narrowed to a redaction, and persistence helpers (`createCaseRecord`, `updateCase`, `redactEvent`) that lock the case row, check first and write after. It follows the spec closely, keeps core pure and keeps personal data out of notifications. No blockers or majors; the findings are small gaps at the edge of core and db, and one drift risk between hand written SQL and a core list.

## Minor
### 🟡 Trigger's redactable kind list can drift from `redactableKinds`, `packages/db/migrations/0012_case_event_redaction.sql:17`
**Problem**: The `case_event_append_only()` function hard codes `('created', 'title_changed', 'note_added', 'entry_added', 'section_saved')`. The `case_event_redaction_complete` CHECK is generated from `redactableKinds`, but the function is hand written SQL, so `pnpm db:generate` will never update it. No test compares the two (`redactableKinds` is not referenced under `packages/*/tests`).
**Why it matters**: When a new free text event kind is added to `redactableKinds`, the CHECK is regenerated but the trigger still demands an unchanged body, so redacting that kind fails at runtime (loud, but only found late).
**Suggested fix**: Add an integration test that redacts one event of every kind in `redactableKinds` and one of a non redactable kind, or a unit test that reads the function source from the catalog and compares its list to `redactableKinds`. The comment in the migration already names the coupling; make CI enforce it.

### 🟡 Stale answer can be silently incomplete, `packages/db/src/cases.ts:134-159`
**Problem**: `eventsSince` reuses `listCaseEvents`, which caps at 200 events with no signal that more exist, and when `seenEventId` matches no row the `(created_at, id) > (select ...)` comparison is NULL and the answer is an empty list. `seenEventId` is also not checked to belong to the case.
**Why it matters**: The "someone changed this" answer (AC-10) may show fewer changes than happened, or none, with no hint to the form.
**Suggested fix**: Have `updateCase` return whether the list was truncated (fetch limit + 1), and treat an unknown or foreign `seenEventId` as "from the start of the case" or as an error at the edge.

### 🟡 Core does not validate free input that the database rejects with a thrown error, `packages/core/src/cases/case.ts:173-223, 364-456`
**Problem**: `createCase` and `changeFields` never apply `caseTitleSchema` (blank or over 200 chars after trim), and take `classCode` and `dueOn` as raw strings. The database then raises `case_file_title_length`, an FK error on `case_file_class_fk` (an unknown class code) or a date cast error.
**Why it matters**: These are expected user mistakes, but they surface as thrown errors (a 500), against the rule that only the unexpected throws. Zod at the server function edge covers format and length, but not "class code exists", and the core is the shared place all future callers (jobs, imports) go through.
**Suggested fix**: Either add `invalid_title` and `unknown_class` results in core (with the edge passing whether the class exists), or state in the spec and AGENTS that the edge schema owns this and add the class existence check to the edge helper when #8 lands.

### 🟡 Create ignores the result of `applyCaseChange`, `packages/db/src/cases.ts:309`
**Problem**: `createCaseRecord` awaits `applyCaseChange(sp, ...)` and discards its `Result`. Today a create carries no section and no event with an id, so `stale` and `id_taken` cannot occur.
**Why it matters**: A future create that adds an initial section or a note would silently skip the failure and return `ok`.
**Suggested fix**: Check the result and throw (or map it) if it is an error, so the assumption is enforced rather than implied.

## Nits
- ⚪ `packages/db/src/cases.ts:85` `caseColumns` turns any `undefined` into `null`, including for non nullable columns (`title`, `stage`, `step`, `ownerMemberId`), which the type of `CasePatch` allows. A DB error would follow; a narrower type for the non nullable keys would stop it at compile time.
- ⚪ `packages/db/src/cases.ts:389` A `changeFields` that produces no events returns `ok` before the version check, so a stale form that changes nothing gets a success rather than `stale`. Harmless, but worth a line in the spec.
- ⚪ `packages/db/src/catalog.ts:75-91` The append only guard only checks the trigger exists, enabled and bound to the function; it does not check `BEFORE`, `UPDATE` and `FOR EACH ROW` (`tgtype`), and `tgenabled <> 'D'` also accepts `R` (replica only).
- ⚪ `packages/core/src/result.ts:1` Dropping `E extends string` loosens the core rule that expected failures are string literal codes, only to carry `StaleAnswer` from db. Keeping `Result` strict in core and widening the type in db would keep the rule.
- ⚪ `packages/db/src/cases.ts:415` `redactEvent` locks only the event row, not the case row; fine now, but say so in a comment if a later redaction ever needs to be ordered against case writes.
- ⚪ `packages/core/src/cases/case.ts:139-141` `typeOf` is a one line alias of `caseTypeOf`; call the latter directly.

## Strengths
- The append only guarantee is enforced in depth: trigger on every role, column level UPDATE grants, no DELETE grants, a generated CHECK, and a catalog guard that fails CI if any of it is lost, with a unit test of the guard itself.
- Concurrency is handled deliberately: per case row lock, savepoint around number allocation so a lost race leaves no gap, replay detection before any other check, and every check runs before the first write since `withSchool` commits errors too.
- Core stays pure: `now`, ids and edge read facts (member status, corrected event) are passed in, types are declared by data and checked by `validateCaseType` at boot, and the value lists generate the CHECKs so both sides cannot disagree.
- Privacy is respected: `pg_notify` carries ids and a kind only, redaction clears text but keeps its place and marker, and the spec ties the design to GDPR articles.

## Test coverage
Strong. Core unit tests cover each action's happy path, refusals, frozen cases, reasons, blank reasons, people rules, all `redact` branches, `validateCaseType` per problem, a fixture type driven from create to closed, due date and Oslo day logic, and value schemas. The integration suite (`packages/db/tests/cases.int.test.ts`, about 30 cases) covers numbering, gaplessness, concurrent creates and first saves, the note vs close lock, replays and cross school id reuse, stale answers, redaction on closed cases, tenancy, closed schools, platform role grants, notify payload and rollback, and timeline order and paging. Catalog and `tupleIn`/`oneOf` have unit tests. Gaps: nothing ties the trigger's kind list to `redactableKinds`, the 200 event cap and unknown `seenEventId` in the stale answer are untested, and `createCase` with a bad title or unknown class code is not covered (see the minors above). I did not run the tests.
