# Review, feat/school-information, 2026-10-14

**Reviewed by**: Sonnet 5.5 (author on unknown)
**Scope**: 39 files, branch vs origin/main
**Verdict**: Approve with nits

## Summary
Adds the leader-only "Skolen" page (spec 0011): five sections saving independently with optimistic versioning, `class_offered` and an append-only `school_event` log, a `school_app_guard` trigger and RLS policies as the database backstop. Design follows the spec closely and the layering rules (pure rules in core, locking and writes in db, thin server functions with `hideForbidden`). No blockers or majors found; a few minors around input validation and unbuilt purge path.

## Minor
### 🟡 Calendar-invalid days pass validation and reach Postgres, `packages/core/src/tenancy/school-info.ts:131`
**Problem**: `day` is checked with `Date.parse(`${value}T00:00:00Z`)`. V8 rolls over impossible dates (verified: `2026-02-31` parses), so `2026-02-31` passes Zod, then Postgres rejects the `date` cast.
**Why it matters**: A direct server function call (the date input cannot produce it) returns a 500 and a Sentry error instead of a validation failure.
**Suggested fix**: Round-trip the parsed date (`toISOString().slice(0,10) === value`) in the refine.

### 🟡 `app.purge` path is documented but nothing sets it, `packages/db/migrations/0020_school_information.sql` (school_event_append_only)
**Problem**: The trigger and `school_event_school_fk ... ON DELETE restrict` rely on a closed-school purge that sets `app.purge`; no purge code exists in `packages/db/src` yet, and `class_offered` has no such exception (its FK is also restrict).
**Why it matters**: When the purge is built it must delete `school_event` and `class_offered` before `school`/`member`, or it will be blocked. Easy to forget.
**Suggested fix**: Note it in the purge spec/scope item, or add a catalog/integration test asserting the purge order once it exists.

### 🟡 Equal-values save succeeds even on a stale version, `packages/db/src/school-info.ts:104`
**Problem**: The no-change check runs before the version check, so a stale form whose values equal the stored ones returns `ok` with the current version.
**Why it matters**: Harmless and matches AC-2 ("equal values write nothing"), but it differs from AC-9's wording; the user is told "saved" while someone else changed other fields. Low risk because sections own disjoint columns.
**Suggested fix**: Keep, but state the precedence in the spec or a test comment.

## Nits
- ⚪ `apps/web/src/features/school-info/school-sections.tsx:95`, `value` (unparsed) is sent rather than `parsed`; harmless since the server reparses, but sending `parsed` would match what the confirm dialog showed.
- ⚪ `apps/web/src/features/school-info/class-dialogs.tsx:39`, a `stale` refusal leaves the dialog open without a reload affordance beyond the message text; matches AC-14 but a "Last inn på nytt" action would be kinder.

## Strengths
- Defence in depth: server function permission key, `hideForbidden`, RLS leader policies, column-level UPDATE grants, restrictive "current rows only" policy, and a trigger rather than a policy on `school` with a clear comment on why (FOR NO KEY UPDATE visibility).
- Core rules (`canAddClass`, `canRemoveClass`, `reportableChanges`) are pure, typed `Result`s, and well covered; `school_event` writes happen in the same transaction as the school update under the school lock.

## Test coverage
Strong: core unit tests (`school-info.test.ts`), db integration (`school-info.int.test.ts`, catalog, tenancy), web action integration, and an e2e spec with axe. Not covered: the impossible-calendar-date input (finding above) and the purge exception in `school_event_append_only` (no purge code yet).
