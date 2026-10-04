# Review, feat/provisioning-invites, 2026-10-04

**Reviewed by**: Claude Sonnet 5.5 (fresh review pass; author model not recorded)
**Scope**: 26 files, branch vs origin/main
**Verdict**: Approve with nits

## Summary
Milestone 2 of spec 0008: resend and withdraw of a waiting leader invite, re-invite reuse of a withdrawn member row, signed-in accept for an account that already has a password, stale and concurrent accept handling, and `auth_cleanup` nulling of links expired over 30 days. The logic sits correctly at the edges (db functions under the school lock, pure state in core), grants and policies line up with the code paths, and no personal data reaches events or logs. No blockers or majors. The known deviation (the "Navnet fra forrige invitasjon beholdes" note shown on every reuse) is acceptable given the platform role cannot read names; it is a wording and expectation gap only.

## Minor
### 🟡 Kept-name note shows even when the typed name equals the old one, `packages/db/src/provisioning.ts:566`
**Problem**: `keptOldName` is `reuse !== undefined`, so the admin sees "Navnet fra forrige invitasjon beholdes" on every reuse, including when the names typed are identical. The `user.name` created for a brand new account in `accountForEmail` also uses the typed name, so the account name and the member's names can silently diverge on a reuse.
**Why it matters**: A mildly misleading message, and a possible name mismatch between account and member row. Not a data or security issue; the deviation is forced by the platform role not reading names.
**Suggested fix**: Keep as is, but record the deviation in spec 0008 AC-8 (or the verify file) so the next reader does not take it for a bug. Optionally soften the Bokmål text to say the earlier name may be kept, which is true in both cases.

### 🟡 `auth_cleanup` cannot clear links in closed schools, `packages/db/src/auth.ts:244`
**Problem**: The cleanup update runs on the platform role, whose `member_invite` UPDATE policy requires a `faglig_leder` member in `invited` or `no_login`, no active leader, and a school that is not closed. Rows failing that (a closed school with an old waiting link) are silently skipped by RLS, so the hash stays forever. The test only covers open schools and uses `toBeGreaterThanOrEqual(1)`, so the gap is invisible.
**Why it matters**: Expired token hashes linger in closed schools, which is against the spirit of AC-8's 30 day rule and the retention intent. The links cannot be accepted (closed schools refuse), so impact is hygiene only.
**Suggested fix**: Either state in the spec that closed schools are out of scope for this cleanup (and note it in the function comment), or give the cleanup a path that is not filtered by the closed-school clause (retention is owned by #13). Add a closed-school case to the test either way.

### 🟡 Hash-change re-read has no automated test, `apps/web/src/features/invite/invite-page.tsx:78`
**Problem**: The new `hashchange` listener and `visit` counter (a second link opened in the same tab) is only covered by a manual verify line. No Playwright step opens a second fragment in one tab.
**Why it matters**: This is the kind of effect that regresses quietly (stale answer shown for the wrong token, which could present the wrong school name).
**Suggested fix**: Add a short e2e step: load link A (refused, replaced), then change the hash to link B in the same page and assert the new answer.

## Nits
- ⚪ `apps/web/src/features/admin/school-page.tsx:28`, the doc comment line is now far past the line width; wrap it.
- ⚪ `apps/web/e2e/provisioning.spec.ts:10`, `waitForTimeout(200)` in `noAxeViolations` is a fixed sleep; prefer waiting on the dialog's settled state if the UI kit exposes one.
- ⚪ `packages/db/tests/provisioning.int.test.ts:625`, `invitesCleared` asserted with `>= 1` on a shared test branch; the row assertions below carry the real check, so fine, but say why in a comment.

## Strengths
- Every refusal path in resend, withdraw and accept runs after `lockLeaderContext`, so parallel accept, resend and withdraw serialise on the school row; the withdraw order (token first, then member) respects the policy that needs the member still `invited`.
- Grants are minimal (column level UPDATE, no platform DELETE, append only events) and each is exercised by an integration test; the platform never reads names and events carry ids only.
- Signed-in accept is hardened: session must match the link's account, the password is never touched, and the throttle and refusal answers reuse the AC-10 shapes. `signOut(to)` only takes literals from our own code, so no open redirect.
- Good integration coverage of stale links (replaced, withdrawn, active leader), parallel accepts, paused and closed schools, plus an e2e with axe on the new admin and accept states.

## Test coverage
Configured (Vitest unit and integration, Playwright with axe). New db logic (resend, withdraw, reuse, cleanup, signed-in accept, stale and parallel accept) and the web actions are covered by integration tests, core's `leaderState` change by a unit test, and the full flow by an e2e. Gaps are the three minors above: closed-school cleanup, the same-tab hash change, and the exactness of the cleanup count assertion.
