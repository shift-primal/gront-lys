# Review, feat/two-factor-prove-it (spec 0014, #12), 2026-10-16

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 141 files, 98cf78c..HEAD (5833fae), whole feature as one change, spec 0016 and snapshots excluded
**Verdict**: Changes requested

## Summary

Two factor setup, the code step, remembered browsers, step up, the leader and support resets, password change and the two link email change. The design is careful: the late hook plugin order, per session step up throttle, the per account password check count, definer functions that read only the caller's own account, hashed link tokens, row locks on the email link, and the server forced `revokeOtherSessions`. I found no bypass of step up or of the two factor requirement and no secret or token leak. The headline issue is support's leader reset, which can leave a leader with no password, no 2FA and no reset email while support is told it worked. The rest are minors.

## Major

### 🟠 Support's leader reset can silently send no reset email, `apps/web/src/features/admin/actions.ts:227`
**Problem**: `resetLeaderTwoFactorAction` removes the leader's password and two factor, then calls `auth.api.requestPasswordReset` and returns `ok()`. That call goes through the `/request-password-reset` before hook, which answers the fake "sent" body when the per account cap (3 per hour, `auth.ts:304`) is already used. The email is also queued through `later()` (`auth.ts:704`), so a queue failure only reaches Sentry. Anyone can burn the cap by posting the leader's public email address three times. The comment on `resetLeaderTwoFactor` (`packages/db/src/provisioning.ts:942` area) and the runbook say the email is sent "after the commit", but the call runs inside the platform transaction.
**Why it matters**: The leader ends up with no password, no 2FA and no sessions, and no way back in for up to an hour. Support sees success and tells them to check their inbox. It is a lockout an outsider can set up in advance.
**Suggested fix**: Have the reset path queue the email itself (queueEmail with a token made on the server, or a Better Auth call that bypasses the cap and runs in the foreground), report a failed or capped send to the admin, and either run it after commit or make the comments and runbook say it runs inside the transaction.

## Minor

### 🟡 A pending email change survives resets and recovery, `packages/db/src/auth.ts` (`resetTwoFactor`), `packages/db/src/email-change.ts:204`
**Problem**: `resetTwoFactor`, password reset (`onPasswordReset`) and `/change-password` do not delete the account's `email_change` row. For an account whose email was never verified (for example one made with `admin-create`), the first link goes straight to the new address, so someone who had a stepped up session can start a change, the owner recovers the account, and the link still works for up to an hour, changing the email and ending every session. For a verified account the old address must approve, so the exposure is small.
**Suggested fix**: Delete the `email_change` row in `resetTwoFactor`, `onPasswordReset` and after `/change-password`.

### 🟡 Anyone holding the password can lock the owner's code step, `apps/web/src/features/auth/auth.ts:786`
**Problem**: The plugin's `accountLockout` (10 failures, 15 minutes) is per account and blocks correct codes too. With only the password, an attacker repeats sign in plus 5 wrong codes twice and keeps the owner locked out, except in a remembered browser. The same shape exists for `password_check` (`auth.ts:366`): a stolen session on an account without 2FA can use up the 5 counts so the owner cannot change the password or turn 2FA on for 15 minutes.
**Why it matters**: The 2FA gate is exactly what a password leak should not turn into a denial of service. This is a known tradeoff of the spec (AC-3), so I rate it Minor.
**Suggested fix**: Accept and document it, or scope the lock to the code step's own challenge plus an IP key, and tell the owner by email when their code step locks.

### 🟡 Enabling 2FA leaves every other session alive, `apps/web/src/features/auth/auth.ts:544`
**Problem**: The setup's first code swaps only the current session. Sessions made before 2FA was on stay valid with full access (only the step up actions then ask for a code). For a required leader this is the moment the account is meant to become safe.
**Suggested fix**: End all other sessions when the first code passes (spec change, one line in the after hook), or note it in Consequences.

### 🟡 No cap on email change requests, `packages/db/src/email-change.ts:63`
**Problem**: One step up covers 10 minutes of unlimited `requestEmailChange` calls. For an account with an unverified email each call sends a confirmation email to an arbitrary address; a verified account can spam its own inbox.
**Suggested fix**: Count requests per account (for example 3 per hour) with `countThrottle`, as `member_reset` does.

### 🟡 `UPDATE (password)` on `auth_credential` for the platform role, `packages/db/migrations/0022_two_factor.sql:82`
**Problem**: Support only needs to null the password, but the column grant lets the platform connection write any hash for any account. Before this change that role could not touch credentials. A bug or leaked platform URL becomes account takeover, including of system admins.
**Suggested fix**: Do the nulling through a small definer function limited to a school's active leader that is not a system admin, and grant EXECUTE instead of the column.

### 🟡 No tests for the races the code is built to survive, `apps/web/tests/features/account/step-up.int.test.ts`, `packages/db/tests/email-change.int.test.ts`
**Problem**: Nothing runs two requests at once: the same recovery code at step up (`replaceBackupCodes`), the same email link twice (`for('update')`), or two accounts changing to one address (`user_email_lower_unique`). Also untested: the plugin's `disableSession` body flag on the code paths (it validates and spends a code without making a session; the after hook ignores it), and the throttled-reset case of the major finding.
**Suggested fix**: Add concurrent integration tests with `Promise.all` for the three, and one for `disableSession`.

## Nits

- ⚪ `apps/web/src/features/account/step-up-action.ts:117`, `codes.includes(code)` is not constant time; the plugin's own check has the same shape. The TOTP code is not replay protected inside its window (same as the plugin).
- ⚪ `apps/web/src/features/account/confirm-email-page.tsx:44`, the link is used on page load, so a mail scanner that runs scripts can spend the link; a button would be safer.
- ⚪ `packages/db/src/email-change.ts:191`, a savepoint around one UPDATE is only there to map the unique error; fine, but add a short why comment on the nested transaction.
- ⚪ `packages/ui` / `nb.json:344`, the teacher's link reads "Sett opp to-trinns innlogging" where AC-5 says "Slå på" (`two_factor_turn_on` exists); align the spec or the string. The "Bekreft hvem personen er på telefon" note sits in the dialog, next to the decision, which is arguably better than the leader row; update AC-12 rather than the UI.
- ⚪ `packages/db/src/auth.ts` (`trustedBrowserRows`), `like 'trust-device-%'` on `verification` has no matching index, so each `/konto` load scans the table; fine now, watch as it grows.

## Strengths

- Step up is enforced server side in all three wrappers after the permission check (so the question never reveals the action), the AC-8 list is pinned by the guard test, and the browser retry just replays the same call.
- Throttles are counted before the answer is checked, keyed with HKDF derived hashes, cleared only on success, and the step up count is per session so a stolen session cannot lock the owner out.
- The email change is well built: token stored as SHA-256, `FOR UPDATE` on the row, unique index as the backstop with `email_taken` mapped, session kept only if it is the same account's, and links never create a session.
- Definer functions read only `app_user_id()` or answer a narrow question, with `search_path` pinned and EXECUTE revoked from PUBLIC; the reset rules live in a pure `canResetTwoFactor`.
- Remembered browser check is bound to the account being attempted, so a cookie for one account cannot lift the email wide throttle for another.

## Test coverage

Strong: 1963 unit and integration tests and 313 e2e (axe included) cover setup, the code step, lockout, remembered browsers, step up, both resets, protected accounts, password and email change, and the late hook order. Gaps are the concurrency and `disableSession` cases above and the capped reset email case.

## Follow up

- The major is fixed in PR #52: support's reset clears the leader's reset email cap first, so the email always goes out, and the comment now says the call runs inside the transaction. An e2e test covers a spent cap.
- Three minors are fixed in the follow up PR: a pending email change ends on a password change, a password reset and a two factor reset; email change requests are capped at 3 an hour per account; and the platform role may only set a password to null (a trigger in migration 0025, kept simpler than a definer function, since the column grant stays narrow).
- The last three are fixed in the review follow ups PR (spec 0014, milestone 5): Better Auth's account lockout is off and the code step counts per account and IP (10 in 15 minutes) and per account (20 an hour), with an email to the owner the first time the account count refuses; turning two factor on ends every other session; and integration tests now cover the three races and `disableSession`, which is refused on both code paths. The nits are left for later.
