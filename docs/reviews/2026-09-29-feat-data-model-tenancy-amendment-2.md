# Review, feat/data-model-tenancy-amendment-2, 2026-09-29

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 19 files reviewed in full (plus the generated 0008 snapshot and journal, skimmed), branch vs main, one commit (bdc21ef)
**Verdict**: Approve with nits

## Summary
This commit closes the four gaps the PR #2 review found, and it does what it says. A closed school is now read only in the database itself through restrictive policies on every school table. The platform can no longer invite into a closed school, and it can withdraw or relink a leader invite once its leader has left. Core gains `pendingLeaderInviteId`, a `faglig_leder_invite_pending` refusal on reactivate, and a `revoke` result from `handover`. `lockLeaderContext` gives the edge one place that locks the school and reads the leader state. I traced each of AC-19 to AC-22 against the code and the tests and found no blockers or majors. What is left is one stale doc line and a few hardening nits.

I ran `pnpm typecheck`, `pnpm lint` and the unit project (202 tests, all pass). I did not run the integration tests, since they need the Neon test branch secrets, so the policy behaviour below is judged from reading the SQL and the tests, not from a live run.

## Did the commit close the gaps it claims to?
- **Stale successor invite (AC-19)**: yes. `handover` returns `revoke` when an active teacher or deputy takes over while an invite waits, and it refuses an invited `incoming` whose id is not the waiting invite, so the two inputs cannot disagree. Unit and integration tests cover the revoke, the no revoke case and the mismatch.
- **Invite nobody can withdraw once its leader left (AC-20)**: yes. `using` on `member_platform_update` no longer requires `invited_by_member_id is null`, while `with check` still does, so the platform can withdraw or relink but never keep or set an inviter. The integration tests probe all three.
- **Reactivate beside an invite (AC-21)**: yes. The order of checks is right: `faglig_leder_taken` first, then `faglig_leder_invite_pending`, and other roles ignore the invite. I could not find a core transition that leaves a waiting invite that can be neither accepted nor withdrawn.
- **Read only enforced only in `withSchool` (AC-22)**: yes. The three restrictive app policies on every school table, the two on `school`, and the platform member checks all read as intended. `select ... for no key update` on a closed school returns no row because the restrictive UPDATE policy applies to it, so `lockLeaderContext` returns `not_found` instead of an empty read that looks like "no leader". The tests assert this on both roles.

## Minor
### 🟡 `packages/db/AGENTS.md` now says the opposite of the code, `packages/db/AGENTS.md:43`
**Problem**: The gotcha still says "The app write policies do not check for closed schools, so no other path may set `app.school_id` for one." This commit adds exactly that check. The Key files table also has no entry for `lockLeaderContext` in `src/member.ts` (it lists only `memberColumns`) and none for `readDefinerFunctions` and `definerFunctionProblems` in `src/catalog.ts`.
**Why it matters**: AGENTS.md is what every later session reads first. A wrong line about closed schools could lead someone to add app side checks the database already does, or to skip the catalog guard's new rules.
**Suggested fix**: Rewrite the gotcha to say the restrictive open school policies are the backstop and `withSchool`'s read only switch is the loud first line. Add the two missing entries to the Key files table. This is the kind of edit `/sync` would make, so it may be fine to leave for that step, but it is not done in this commit.

## Nits
- ⚪ `packages/db/src/catalog.ts:39`, the guard recognises the open school policies by `like '%NOT app_school_is_closed()%'` on the deparsed expression. It relies on Postgres printing `NOT` in capitals and cannot tell `not app_school_is_closed() or true` from the real rule. It is fine for catching a forgotten policy, which is its job; a short comment saying it is a presence check, not a proof, would help.
- ⚪ `packages/db/migrations/0008_open_school_rule.sql:17`, `app_school_is_closed()` is `SECURITY DEFINER`, so Postgres cannot inline it and it runs a subquery once per row, twice on an update (`using` and `with check`). It is a primary key lookup, so it is cheap today, but a bulk update on a big table would pay it per row. If it ever shows up in a plan, wrap the call as `(select app_school_is_closed())` in the policy so it runs once per statement.
- ⚪ `packages/db/src/catalog.ts:66`, `requiredRestrictivePolicies` checks the two `school` policies by name only. A policy with the right name and a loosened condition passes. Same presence check limit as above, and acceptable for the same reason.

## Strengths
- The design fixes the real cause: a rule on every school table in the database that any path setting the context must obey, instead of trusting that each caller goes through `withSchool`. `schoolTable` adds it also when `appPolicies` replaces the default, so a future table cannot opt out by accident.
- The catalog guard grew with the rule. It counts permissive and restrictive policies apart, requires the three commands, checks the `school` policies by name, and now also checks every `SECURITY DEFINER` function for an owner that bypasses RLS, a pinned `search_path` and no PUBLIC execute. That closes the second minor from the earlier amendment review.
- The core changes stay pure and small. `handover` takes the waiting invite as a required argument, so no caller can forget it, and the write order (revoke, outgoing, incoming) is documented next to the code.
- The tests probe refusals rather than only the happy path: a closed school with the context set by hand (no `withSchool`), the owner still free to write for the purge, the app role kept away from `app_school_is_closed`, and a real probe function and probe tables inside rolled back transactions to prove the guard catches what it claims to.
- The earlier amendment review's minor about the platform inviting into a closed school is now closed in the database and in the spec text.

## Test coverage
Good. New core logic is covered branch by branch: `faglig_leder_invite_pending`, its precedence under `faglig_leder_taken`, other roles ignoring the invite, revoking the waiting invite, `handover` with and without `revoke`, and the mismatched invite. The catalog unit tests use fixtures for each new problem, and the integration tests cover AC-19 to AC-22 end to end, including `lockLeaderContext` returning `not_found` for a closed and a missing school. Not verified by me: the integration run (needs secrets), and that `drizzle-kit generate` reports no drift against the hand written 0008 migration. CI should show both.
