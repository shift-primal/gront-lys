# Review, feat/school-provisioning, 2026-10-04

**Reviewed by**: Claude Sonnet 5.5 (author on unknown)
**Scope**: 95 files (docs and generated files excluded from the read), branch vs origin/main (merge base 02920db)
**Verdict**: Approve with nits

## Summary
Milestone 1 of spec 0008: school and DPA creation, the first faglig leder invite, the invite page with password accept, `admin:create`, a `platform` handler pair and an `invite` handler pair, migration 0016 and its RLS. The security design holds up under a close read: the token is 256 bit, only its SHA-256 is stored, it travels in the URL fragment and POST bodies, the accept is serialised under the school lock and deleted-then-checked, and the platform role is capped by column grants and policies. I found no blockers or majors; the findings are minor hardening points and nits. All 597 relevant Vitest tests pass locally (including the db integration suite) and Biome is clean.

## Minor
### 🟡 Throttle shares one bucket for every request without a usable IP, `apps/web/src/features/auth/throttle-keys.ts:36`
**Problem**: `inviteThrottleKey` hashes `ip ?? 'unknown'`. `getIP` returns nothing when `x-forwarded-for` is absent or holds more than one value, so all such callers share one 10 per minute bucket on the invite page.
**Why it matters**: Anyone who can send `X-Forwarded-For: a, b` (or any client when the proxy does not set the header) lands in the shared bucket and can lock the others in it out of the invite page for a minute at a time. It cannot guess a token (256 bit), so this is availability only. It also means a spoofed single value gives a fresh bucket each time if Traefik does not overwrite the header; that is the same trust assumption sign in already makes.
**Suggested fix**: Confirm the Coolify/Traefik proxy overwrites or sanitises `x-forwarded-for`, and note it in the runbook. Optionally fall back to a separate, larger bucket for the unknown case so it cannot starve normal use.

### 🟡 `platform_event` insert is `WITH CHECK (true)`, so the actor is not bound to the caller, `packages/db/migrations/0016_school_provisioning.sql` (policy `platform_event_platform_insert`)
**Problem**: The platform role may insert any `actor_user_id`, `kind`, `school_id`. Nothing ties the actor to the session, and `platformHandler` does not set `app.user_id` on the transaction.
**Why it matters**: The audit trail is only as honest as the handler code. A bug (or a future handler) could attribute an action to another admin. Append only triggers protect history, not authorship.
**Suggested fix**: Have `platformHandler` set a transaction local `app.user_id` and make the policy check `actor_user_id = app_user_id()` (or equivalent), as the school side does for its events.

### 🟡 Platform role can read every `token_hash` and the app role the whole table, `packages/db/migrations/0016_school_provisioning.sql` (`GRANT SELECT, INSERT ON member_invite`)
**Problem**: Table level SELECT includes `token_hash`. The admin code only needs `member_id` and `expires_at`.
**Why it matters**: Hashes of 256 bit tokens are not usable, so this is defence in depth only, but a leaked read primitive on the platform connection would still expose the live link set for brute force comparison against nothing useful; the real cost is the principle of least privilege that the spec leans on.
**Suggested fix**: Grant column level SELECT (`school_id, member_id, expires_at, email, ...`) to the platform role, leaving `token_hash` out. Optional; the lookup function already covers the one legitimate hash read.

## Nits
- ⚪ `packages/db/src/admin.ts` (`inviteLeader`), the `onConflictDoUpdate` on `memberInvite.memberId` can never fire: the member row was inserted a line earlier with a fresh id. Remove it, or add a comment if it is there for the resend work in milestone 2.
- ⚪ `apps/web/src/features/invite/token.ts:21`, `new URL('/invitasjon', baseURL)` drops any path prefix on `BETTER_AUTH_URL`. Fine for the current deployment; worth a comment.
- ⚪ `apps/web/src/features/invite/actions.ts` `readInviteAction`, a link in a closed school still reads as "ready" and only fails on the button (accept answers `invalid`, test at provisioning.int.test.ts:647). Only a wording/UX point; consider showing the invalid state on read.
- ⚪ `apps/web/AGENTS.md`, `packages/db/AGENTS.md`, `packages/core/AGENTS.md` are not touched, though they now lack the platform and invite pairs, `withInvite`, `platform_event` and the tenancy/platform modules. Leave for `/sync`.

## Strengths
- Token handling is right end to end: 32 random bytes, SHA-256 only in the db (CHECK on hash format, unique partial index), fragment never reaches a server, cleared with `replaceState`, `no-referrer`, `no-store`, POST only, and the scrubber now redacts `#t=` for logs and Sentry. The raw token exists only in the one server answer to the admin.
- The accept is race safe and ordered well: school lock (`no key update`) first, then `DELETE ... RETURNING` guarded by `expires_at > now`, then member and transition re-checked, password insert with `onConflictDoNothing`, all rolled back on any refusal. The parallel-accept test proves one winner.
- Least privilege on the new platform role: column level UPDATE grants, no DELETE, policies that re-state the "waiting leader, open school, no active leader, DPA recorded" rule, and `platform_event` append only for every role including the owner via trigger, with the catalog test extended to enforce it.
- `member_invite_lookup` is a narrow SECURITY DEFINER: pinned `search_path`, EXECUTE revoked from PUBLIC and granted to the app role only, exact non-null hash, `limit 1`, treated as a hint that the accept re-verifies.
- Every server function uses one of the four pairs; the guard test was extended to include the platform and invite pairs and to confine the invite pair to `features/invite/`. Non-admins and signed-out callers get the same `not_found`.
- Throttle runs before any token work and before the expensive hash; a throttled answer keeps the stored token.

## Test coverage
Strong. Core rules (invite state, leader state, `canInviteLeader`, slug, forms, DPA date) have unit tests; the db integration suite covers the migration constraints, RLS and grants (platform vs app role, append only, lookup), school and invite creation, refusals, the parallel accept, expiry rollback, never overwriting an existing password, paused and closed schools, and `admin:create`. The web layer has integration tests for the admin actions and invite actions (including the throttle), token and stored-token unit tests, the guard test, and e2e plus axe coverage. Not covered that I could find: the unknown-IP throttle bucket behaviour, and the Sentry/log redaction of an actual `#t=` event end to end (only the unit scrub test).
