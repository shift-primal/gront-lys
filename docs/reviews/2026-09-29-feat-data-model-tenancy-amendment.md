# Review, feat/data-model-tenancy-amendment, 2026-09-29

**Reviewed by**: Sonnet 5.5 (author on Opus 5.5)
**Scope**: 29 files, branch vs main
**Verdict**: Approve with nits
**Outcome**: both nits fixed in 337d923. Both minors accepted as known limits in spec 0002 (Consequences and Follow-up).

## Summary
This change amends spec 0002. The platform role now reads accounts only through `platform_user` and can only create or withdraw a first faglig leder invite. Members get leaver dates and a successor invite. A closed school opens read only for its faglig leder. Core gains `handover`, the retention rules and the last leader rule. The migrations, policies and pure core logic hold up, and the tests probe the refusals well. I found no blockers or majors. The two minors below are hardening points, not bugs you can hit today.

## Minor
### 🟡 The platform can invite a leader into a closed school, `packages/db/src/schema/member.ts:20`
**Problem**: `platformMayWrite` checks the role, the status, `invited_by_member_id` and that no leader is active. It never checks the school's status. A closed school with no active leader passes, so an operator could create an account, invite it as faglig leader of that closed school, and read its records once the invite is accepted.
**Why it matters**: The amendment is about keeping the operator away from personal data. A closed school holds up to five years of records. The scope note on an "Owner role" says this door is meant to be designed later, so today it is open by accident.
**Suggested fix**: Add a school status condition to the insert and update policies (the platform can already read `school`), or write in the spec that this is accepted until the owner role exists. Add one integration test either way.

### 🟡 `school_has_active_faglig_leder` fails open if the owner does not bypass RLS, `packages/db/migrations/0006_member_leader_rules.sql:11`
**Problem**: The function is `SECURITY DEFINER` and reads `member`, which has `FORCE ROW LEVEL SECURITY`. It only sees rows because the owner role has BYPASSRLS (the comment in 0003 says so). On a database where the owner lacks it, the function returns false for every school, so the "no active leader" check passes everywhere.
**Why it matters**: A wrong answer here loosens the platform write limit instead of tightening it. Neon's owner has BYPASSRLS, so it works now. Local Postgres, a restore or a role change could break it without any error.
**Suggested fix**: Check the owner's `rolbypassrls` in the catalog guard or in a boot check, and keep the integration test that inserts a second invite into a school with a leader, so a broken bypass fails CI.

## Nits
- ⚪ `packages/db/migrations/0006_member_leader_rules.sql:64`, `DROP POLICY ... CASCADE` is unneeded, since nothing depends on the policy. Drop the `CASCADE` so a surprise dependency fails loudly.
- ⚪ `packages/core/src/tenancy/member.ts:81`, the accept rule trusts `activeLeaderId` and `activeFagligLeders` to agree. A one line comment saying both come from the same locked read would help the next reader.

## Strengths
- The migration is safe to run on live data. It backfills `deactivated_at` before the new check, and it turns off `member_touch` for that one statement so `version` and `updated_at` stay as they were.
- `school_has_active_faglig_leder` pins `search_path`, revokes `PUBLIC` execute and grants only the platform role. `school_closed_is_final` protects a closed school even from the owner.
- Retention counts in Europe/Oslo with a string date compare, and tests cover the New Year and UTC edges.
- Core stays pure: `now` and the leader context come in, results are typed, and `handover` returns two changes in a documented write order.
- `withSchool` sets the read only transaction after the context is set, so a closed school is refused at the database on every table (25006), not only in app code.

## Test coverage
Good. Core tests cover `memberTransition`, `handover`, `schoolAccess`, `landingTarget` and retention, including the error paths. Integration tests cover each platform refusal and allowance, the leader and invite indexes, the closed school read then failed write, the landing fallback and the seed. Missing: a platform invite into a closed school (see the first minor) and a check that the owner bypasses RLS (second minor).
