# Review, feat/provisioning-running-schools, 2026-10-04 (second pass)

**Reviewed by**: Sonnet (author model: Opus)
**Scope**: 44 files (docs/reviews excluded), branch vs main
**Verdict**: Approve with nits

## Summary
This branch finishes spec 0008: resend, withdraw and re invite, accepting while signed in, rename, pause, resume and close, the admin landing and menu link, an e2e and axe sweep, and the production runbook. The code follows the spec closely. Every check runs before the first write, the school lock is taken before leader changes, and the database policies back up the application rules. I found no blockers or majors. The earlier review's race findings were fixed in commit b03dd97 as claimed, but the fix itself has no test.

## Minor
### 🟡 The lost race path has no test, `packages/db/src/provisioning.ts:733`
**Problem**: `lostRace` and the three callers (rename, pause or resume, close) handle a zero row update by re reading the status. The tests cover the normal refusals but never force the zero row case, for example by changing the status between the read and the update.
**Why it matters**: This code was added to fix the earlier review. It has branching (closed gives `school_closed`, else the fallback error) and nothing proves it works or keeps working.
**Suggested fix**: Add one integration test per caller that moves the school (pause or close, or bump the version) on a second connection after the first read, or call the update path with a stale status. Assert the answer and that no `platform_event` row was written.

### 🟡 The page does not refresh after a stale or invalid_transition answer, `apps/web/src/features/admin/school-running.tsx:44` (also `:112`)
**Problem**: On `stale` or `invalid_transition` the form shows "Last siden på nytt og prøv igjen", but the component keeps the old `version` and `status` props and the typed name. The person has to reload by hand.
**Why it matters**: Small friction in a rare case. A call to `router.invalidate()` would load the new version and status for them, and the rename form would then work on a second try.
**Suggested fix**: Call `router.invalidate()` after a refusal that means "changed since you looked" (`stale`, `invalid_transition`, `school_closed`), keeping the message.

### 🟡 The catalog guard checks that the open school policies exist, not their WITH CHECK, `packages/db/src/catalog.ts:144`
**Problem**: `verify.md` records that the dev branch had `school_platform_open_update` without `WITH CHECK (true)`, and every close failed with "Noe gikk galt" until it was fixed by hand. The migration is correct, but nothing in the guard would catch a drifted or hand edited database.
**Why it matters**: Closing a school is the one admin action that depends on that clause. A drifted branch (test or prod) fails at the worst moment. The runbook only has the check as a manual verify step.
**Suggested fix**: Have the catalog test also assert `with_check` for the two restrictive `school` policies, or add the query to the production runbook next to the migration step.

## Nits
- ⚪ `packages/db/src/provisioning.ts:569`, a reused row always returns `keptOldName: true`, so "Navnet fra forrige invitasjon beholdes" shows even when the names typed are the same. AC-8 says it shows when they differ. The comment explains why (the platform cannot read names), so this is a conscious tradeoff; consider saying so in the spec.
- ⚪ `apps/web/src/features/admin/school-page.tsx:342`, the withdraw dialog can be dismissed while the request is in flight (`onOpenChange={setConfirming}`). The earlier nit was applied to the close dialog only; apply the same `busy` guard here.
- ⚪ `apps/web/src/features/account/landing.ts:8`, the comment is still one very long line (flagged last time). Reflow it.
- ⚪ `apps/web/src/features/account/landing.ts:20`, if the platform connection fails, a signed in person with no school gets an error instead of `/ingen-skole`. Consider treating a failed admin read as "not admin" here, as the menu already does.
- ⚪ `apps/web/src/features/shell/account-menu.tsx:13`, an `unauthenticated` answer is cached as `false` for the whole page life (only a thrown error resets it). Harmless today because the menu only mounts when signed in, but a short comment or a reset on `!answer.ok` would make it safe against a later change.
- ⚪ `docs/specs/0008-school-provisioning/verify.md`, the production step "Sign in ... lands on /admin" is still unchecked while `docs/scope/access.md` marks the build as done. Fine to leave, but tick it before the PR.

## Strengths
- Locking is correct: `lockLeaderContext` runs before every leader change, and a close racing an invite is serialised by the `for no key update` lock, with the policy as backstop. Resend and withdraw check that the member is the waiting invite before touching anything.
- Core rules (`schoolStatusChange`, `canCloseSchool`, `leaderState`) are pure, return typed results, and are re checked on the server rather than trusted from the dialog.
- The accept path for an existing account never touches the password, rejects another account before any write, and the page clears the stored token on every refusal except a throttle.
- Good test depth for the new logic: integration tests for resend, withdraw, re invite reuse, cleanup after 30 days, stale accepts, rename stale, finality of a closed school, and exactly one `platform_event` per write; five e2e flows with axe at 390px.
- The runbook is concrete and safe: it prints key names only, asks for a typed `y` in prod, and runs the owed live checks.

## Test coverage
Covered well: core status and landing rules, db integration for every new write (rename, pause, resume, close, resend, withdraw, re invite, signed in accept, cleanup), action level tests with the one event per write rule, guard and words tests, and e2e plus axe for the new pages and dialogs. Gaps: the `lostRace` zero row branches (see the first minor), the menu's admin cache, and the "other account" page state has no component test (it is covered by manual verify only).
