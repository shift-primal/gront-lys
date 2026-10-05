# Review, feat/member-running (whole spec 0010 feature), 2026-10-05

**Reviewed by**: Sonnet 5.5 (author model not stated)
**Scope**: about 69 files (72 in the diff incl. migration snapshots), branch vs main, reviewed from merge base 4627def (milestones 1 and 2 already merged as PR #21 and #22, milestone 3 is the current branch)
**Verdict**: Changes requested

## Summary

The change adds the people page, school invites on the leader invite machinery, deactivate, reactivate, role change, leader triggered password reset, an append only `member_event` log, and a database backstop (`member_app_guard`, narrowed `member_invite` policies, leader only `email_delivery` and `member_event` policies). The design is sound: every write is under the school lock, the guard and policies match the spec, the cross school invariants hold (reset only reaches the account's own mailbox, joining needs that school's token), and the integration tests for the guard and policies are thorough. I found no blocker. The headline issues are missing tests for several scenarios the spec names as critical (concurrency, the cross school takeover story, reset completion setting `email_verified`, pagination), and a few correctness and resilience weaknesses around the reset path.

## Major

### 🟠 Spec critical scenarios have no test (concurrency, cross school, reset completion), `apps/web/tests/features/people/actions.int.test.ts`, `packages/db/tests/member-guard.int.test.ts`
**Problem**: The spec's "Critical test scenarios" list a concurrency test (two withdraws, or withdraw plus accept, under the school lock; two schools inviting one new email at once both linking the same account), a cross school test (leader A creates an account by copied link, school B invites the same email, no access to B without B's token, completed reset ends A's sessions and verifies the mailbox), and a reset completion test. None exist: there is no `Promise.all` in the people or invite tests, and no test asserts that `onPasswordReset` now calls `markEmailVerified` (`apps/web/src/features/auth/auth.ts` hook). Pagination is also untested (a page past the end, more than 50 rows; the only page assertion is `page: 1, pageCount: 1` at `actions.int.test.ts:481`). `reset.ts` (`countEmail`, the real key hashing and window logic) is covered only through an injected stub.
**Why it matters**: These are the security relevant and branching paths: the `user_email_lower_unique` retry in `accountForEmail`, the lock ordering, and the `email_verified` side effect (which is what makes the recovery story of the cross school invariant true). A regression in any of them would be silent.
**Suggested fix**: Add the three scenarios as integration tests as the spec lists them, a test that a completed reset sets `email_verified`, a pagination test (51 rows, page past the end), and a unit test of `resetDeps().countEmail` against real `rate_limit` rows (inside the window, at the limit, after the window).

## Minor

### 🟡 Reset: school lock and a pool connection are held across Better Auth's own I/O, `packages/db/src/people-admin.ts:724`, `apps/web/src/features/people/reset.ts:358`
**Problem**: `send` runs `auth.api.requestPasswordReset` (on the pooled `deps.db`, max 10 connections) while the leader's transaction already holds one connection and the `school` row lock (`FOR NO KEY UPDATE`).
**Why it matters**: The lock blocks every other write in that school (invite accepts, other leader actions) for the duration of the call, and if about ten resets run at once across schools, each holds one connection and waits for a second, which starves the pool until a timeout. Unlikely, but it is a classic self deadlock shape.
**Suggested fix**: Do the checks and throttle counts in the transaction, commit, then call `send`, then record the event in a short second transaction (or run `send` after the lock is released). Keep the per member count in the first transaction.

### 🟡 `password_reset_sent` can be recorded when nothing was queued, `packages/db/src/people-admin.ts:723-730`, `apps/web/src/features/auth/auth.ts` (`sendResetPassword`, `before` hook)
**Problem**: AC-12 says the event is recorded only when the email queued. But `countEmail` is a read then Better Auth's `before` hook counts again, so two resets for one address landing together (another school's leader, or the person's own "Glemt passord") can pass the read and have the hook answer the generic success silently. Also `sendResetPassword` queues inside `later(...)`, off the response path, so a failed queue never reaches the caller. The leader sees "E-posten er lagt i kø" and the audit log says it was sent.
**Why it matters**: The audit trail (the point of AC-15) can claim a reset that never went out, and the leader is told to wait for a mail that will not come.
**Suggested fix**: Accept and document the weaker guarantee in the spec (the event records the leader's action, not delivery), or have the leader path count and queue through one function that returns whether it queued. Rename the event or wording accordingly if kept.

### 🟡 Per member reset count is consumed even when the per email check then refuses, `packages/db/src/people-admin.ts:715-723`
**Problem**: `countThrottle` for `member_reset` increments before `countEmail` is checked, and the refusal path commits the count.
**Why it matters**: When the person's own reset budget is full, the leader is also locked out for 15 minutes for nothing sent, and the message is the same.
**Suggested fix**: Check the per email limit first (read only), then count the per member key, or roll the count back on the refusal.

### 🟡 Family name order uses the database collation, `packages/db/src/people-admin.ts:99`
**Problem**: AC-1 orders by family name, but `asc(member.familyName)` uses the column's default collation. On a `C` or `C.UTF-8` database this sorts uppercase before lowercase and puts Å before Æ and Ø after all of A to Z (not Æ, Ø, Å as `nb-NO` expects, and not case insensitive). I could not confirm the Neon collation from the repo.
**Why it matters**: A leader scanning an alphabetical list can miss a person, and paging makes it worse.
**Suggested fix**: Order by an explicit `nb-NO` collation (or `lower(...)` with a collation) and add a test with Å, Ø and mixed case names. Check the database collation first.

### 🟡 Accounts created for invitees are never cleaned up, `packages/db/src/people-admin.ts:226-256`, `packages/db/src/auth.ts` (`cleanupAuth`)
**Problem**: `accountForEmail` creates a `user` row (typed name, typed email) for every new invitee. If the invite is withdrawn, expires, or the member is deactivated as `no_login`, the `user` row stays forever with a name and email of a person who never accepted. Copied link invites are not rate limited, so a leader can also create many such rows for arbitrary third party addresses.
**Why it matters**: Data minimisation (GDPR art. 5 (1) c, storage limitation) for people who never consented, and a small abuse surface for filling `user`.
**Suggested fix**: Have `auth_cleanup` delete `user` rows with no credential, no member and no session older than a retention period, and consider a (higher) cap on link invites per school per day.

### 🟡 Leader of any shared school can drain a person's reset budget, `packages/db/src/people-admin.ts:715`, `apps/web/src/features/people/reset.ts:345`
**Problem**: The per email reset limit (3 an hour) is global to the account, so a leader can use it up (3 presses at 15 minute spacing) and the person's own "Glemt passord" is throttled for the rest of the window. This matters most in the documented cross school case, where the recovery path for a leader known password is exactly "Glemt passord".
**Why it matters**: It weakens the recovery guarantee the spec relies on. It is not a hard lock (the window resets after an hour), so it is a nuisance rather than a takeover.
**Suggested fix**: Say it in the spec's consequences, or give leader initiated resets their own per email budget (for example 1 an hour) so they can never consume the person's own three.

### 🟡 Same role change answers "someone changed this person", `packages/db/src/people-admin.ts:675-684`, `packages/core/src/tenancy/member.ts` (`changeRole`)
**Problem**: `changeRole` to the member's current role returns `invalid_transition`, shown as "Noen har endret denne personen. Last siden på nytt."
**Why it matters**: Misleading for a double submit or a stale dialog; the page reload loop does not explain anything.
**Suggested fix**: Treat a change to the same role as a no op success (no event), or disable the same role in the dialog and validate it.

## Nits

- ⚪ `packages/db/src/auth.ts:281-284`, the new `markEmailVerified` and its comment were inserted between `replacePassword`'s doc comment and the function, so `replacePassword` now reads as if it were documented by the reset comment. Move `markEmailVerified` above that comment block.
- ⚪ `packages/db/src/people-admin.ts:413-426`, `Target.role` is typed `SchoolRole` but is filled from a row that may be `faglig_leder` (it is filtered just before). A comment or a narrowing would make that safe to read.
- ⚪ `packages/core/src/tenancy/people.ts:75-95`, `memberActions` has fewer inputs than the spec's signature (no `now`, no invite expiry or delivery); update the spec text or the signature so they agree.
- ⚪ `apps/web/src/features/people/server.ts:232-238`, `env()` and `baseURL()` do a dynamic import per call; fine, but a shared helper in the invite feature (the admin invite repeats it) would remove the duplication.

## Strengths

- The database backstop is complete and matches the spec exactly: `member_app_guard` (including the narrow accept path, any role), the four narrower `member_invite` policies (with invite writes limited to non leader, `invited` or `no_login` members), the leader only `email_delivery` and `member_event` policies, and the append only trigger with the `app.purge` exception. `member-guard.int.test.ts` proves each grant and policy for a teacher, the leader, the invitee, the platform and owner roles.
- Every write takes the school lock first, reads the target under it, re-checks `memberActions`, and records its `member_event` in the same transaction; invites use savepoints so a refused (limit) or conflicting invite rolls back its own count and writes, and `accountForEmail` handles the `user_email_lower_unique` race with one re-read.
- Token handling is careful: only hashes are stored, the raw token appears only in the one time answer, the email path leaves the token to the worker and `member_invite_issue_for_email` refuses it when the delivery id no longer matches (withdraw, copied link, accept), and the leader never sees an address or reset link.
- `hideForbidden` gives the required not found answer for every non leader, while the log still says `forbidden`; no personal data in logs or events (ids and roles only).
- The AC-16 limit lives in `rate_limit` with an atomic upsert and the keep alive window was widened, with unit tests for the new throttle kinds.

## Test coverage

Covered well: the school action table and `memberActions`/`canInviteMember`/`personState` (unit), the member guard, invite policies, email delivery policy and `member_event` rules (integration), every server function body for the happy path and the main refusals (closed school, own row, leader row, wrong status), the 50 a day limit, withdraw and reuse, deactivate and reactivate, role change with deputy area, the reset throttles with injected deps, the invite page role line and `invite_accepted`, the email template and contrast, and a Playwright flow with axe.
Not covered: concurrency (spec lists three scenarios), the cross school takeover scenario, `email_verified` on reset completion, pagination, the real `countEmail` key and window logic in `reset.ts`, and Norwegian collation ordering. See the Major finding.
