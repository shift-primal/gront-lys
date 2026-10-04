# Review, feat/provisioning-running-schools, 2026-10-04

**Reviewed by**: Sonnet 5.5 (author on same family; fresh reviewer context)
**Scope**: 33 files, branch vs origin/main
**Verdict**: Approve with nits

## Summary
Adds rename, pause, resume and close (typed slug) for schools, one platform_event per write, an admin landing target and an "Administrasjon" menu link. Logic is pure in core with a thin db layer, all checks run before the first write, and the DB backstops (restrictive RLS policy, `school_closed_is_final` trigger, column grants) match the code. No blockers or majors; a few race-path error messages and small cleanups.

## Minor
### 🟡 Lost status race reports `school_closed` for a paused/resumed school, `packages/db/src/provisioning.ts:773` (and `:806`)
**Problem**: `setSchoolStatus` and `closeSchool` update `where status = found.status` and map zero rows to `school_closed`. If another admin pauses or resumes between the read and the update, the school is not closed, yet the answer is "Skolen er avsluttet".
**Why it matters**: Misleading message in a rare race; no data harm.
**Suggested fix**: On zero rows, re-read or map to `invalid_transition` (the "last siden på nytt" text), and keep `school_closed` only when the re-read shows closed.

### 🟡 Rename of a school closed in between answers `stale`, `packages/db/src/provisioning.ts:736`
**Problem**: The restrictive `school_platform_open_update` policy filters the row, so zero rows return `stale` rather than `school_closed`.
**Why it matters**: Slightly wrong message; the reload shows the right state anyway.
**Suggested fix**: Re-read status on zero rows, or accept and document.

### 🟡 No-op rename writes an event and bumps the version, `packages/db/src/provisioning.ts:736`
**Problem**: Saving an unchanged name still updates the row and records `school_renamed`.
**Why it matters**: Noise in the audit trail (AC-15 says one event per write, but nothing changed) and needless version bump that stales other open tabs.
**Suggested fix**: Return ok without writing when the name equals the stored one (select display_name is not needed by the platform role? check the column grant first), or disable the submit button while the value is unchanged.

### 🟡 Admin-check server call on every page load for every user, `apps/web/src/features/shell/account-menu.tsx:15`
**Problem**: Each signed in page load calls `amISystemAdmin` (a DB query on the platform connection) just to decide on a menu item, including for the vast majority of non admins.
**Why it matters**: Small steady load; a platform connection outage degrades to "no link" silently (fine) but still costs a request.
**Suggested fix**: Acceptable now; consider carrying the flag in the existing session/account loader later.

## Nits
- ⚪ `apps/web/src/features/admin/words.ts:68`, `invalid_transition` reuses `dpa_stale`; the key name reads oddly for a status step. A neutral shared key (e.g. `stale`) would be clearer.
- ⚪ `apps/web/src/features/account/landing.ts:8`, comment line exceeds the surrounding wrap width; reflow.
- ⚪ `apps/web/src/features/admin/school-running.tsx`, the dialog can be dismissed while a close request is in flight; harmless but consider ignoring `onOpenChange` while `busy`.

## Strengths
- Core rules (`schoolStatusChange`, `canCloseSchool`) are pure, return typed Results, and are checked server side again, not only in the dialog.
- Every check precedes the first write, so `runPlatformAction` committing the callback result never persists a half-done refusal; event written in the same transaction as each change.
- Deliberate `pauseSchool`/`resumeSchool` split gives each its own logged action, and the deviation is explained in a comment.
- Defence in depth: column grants, restrictive RLS policy and final-status trigger back the application checks; `amISystemAdmin` moved out of admin code so the shell carries none.

## Test coverage
Good: core unit tests for status rules and landing, db integration tests for rename/stale, pause/resume, close with slug and finality, not_found with nothing written, one event per write, action level integration tests, guard and words tests. Gaps: the concurrent status race paths and the no-op rename are untested; UI components (rename form, close dialog, menu link) have no component or e2e tests, which milestone 4's Playwright and axe sweep is expected to cover.

## Addressed before the PR
- A status update or rename that matches no row now re-reads the school: closed answers `school_closed`, anything else `invalid_transition` (pause, resume, close) or `stale` (rename).
- Saving the same name again writes nothing and logs nothing (test added).
- The close dialog stays open while the close is in flight.
- Kept as is: the menu's admin check per page load (one small query, cached for the page), and `invalid_transition` sharing the `dpa_stale` words, which already read as "the school changed since you opened the page".
