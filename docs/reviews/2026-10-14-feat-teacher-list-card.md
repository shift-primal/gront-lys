# Review, feat/teacher-list-card, 2026-10-14

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 141 files, branch vs main (merge base d5f5dd7). Skipped migration snapshots and routeTree.gen.ts. The branch also carries spec 0011 (school information) and 0012 (Railway environments) work; I reviewed those only where they touch the teacher card.
**Verdict**: Approve with nits

## Summary
Spec 0013's teacher list and card: three new RLS tables (`teacher_profile`, `teacher_health`, `teacher_competence`), a guard trigger and an office-role trigger in hand-written SQL, a core module of pure rules, db helpers that lock the school then read, check and write on a version, and thin server functions behind `schoolHandler`. The security-critical parts hold up. A teacher can read and write only their own profile row, can change only `mobile`, and only while the switch is on. No other teacher's card or health date is reachable by any path I could find. The findings are all Minor or Nit.

Focus areas, answered:
- **RLS and 0021 SQL**: SELECT is leader or own person; INSERT/DELETE and UPDATE on health and competence are leader only. The profile UPDATE policy admits self, and `teacher_profile_app_guard` narrows it. The guard's column list covers every column except `mobile`, `version` and `updated_at`, and it runs before `app_touch_row` (names sort). FORCE RLS, the open-school restrictive policies and the touch triggers are present on all three tables. Grants go to the app role only, none to platform. The `member_event` ALTER POLICY is correct. The office trigger covers INSERT and UPDATE on every role.
- **leave()**: health delete, invite withdraw (to `no_login`), then deactivate all run inside a savepoint together with the profile write. A refused or failed step rolls the whole savepoint back and returns `not_allowed`. The version and `deputy_areas_open` checks run before any write, and `withSchool` committing the callback's result cannot persist a half leave. Events written inside the savepoint roll back with it.
- **Optimistic version**: the school lock serialises writers. The profile, health and competence updates all carry `where version = row.version`, so the extra check is belt and braces. A first-save race returns `stale`.
- **Permission keys**: `teacher.editOwnContact` is `roles: []` with `self: ['teacher','deputy_lead']` and `write: true`. Self-only is enforced in `can` through `targetMemberId`, and again by RLS and the guard.

## Minor
### 🟡 A health date can be orphaned on an office member, `packages/db/src/people-admin.ts:687`
**Problem**: `changeMemberRole` to `office` is refused only when a `teacher_profile` row exists with status other than `left`. The health row is created independently of the profile row, and a member deactivated on the people page keeps it (AC-4). A leader can set a health date without ever saving a profile section, then change the role to office. The row stays.
**Why it matters**: the member's card now answers not found (AC-1), so the leader has no way to delete the date. That is retained health-related data on a person with no teacher role, in conflict with the "share the least" intent behind AC-7 and AC-9.
**Suggested fix**: also refuse the role change while a `teacher_health` row exists, or delete the health row inside the role change to office. Add a test for the no-profile-row case.

### 🟡 Route loader turns every server error into "not found", `apps/web/src/routes/s/$schoolSlug/laerere/$memberId.tsx:11`
**Problem**: `getTeacherCard(...).catch(() => undefined)` then `throw notFound()`. A 500, a dropped connection or a timeout shows the 404 page. The list and "Mitt lærerkort" loaders do not swallow errors, so the three routes disagree.
**Why it matters**: users see "does not exist" for a transient fault, and the error never reaches Sentry's route error handling.
**Suggested fix**: let thrown errors propagate and use `notFound()` only for `!answer.ok`, as the sibling routes do.

### 🟡 DELETE granted on `teacher_profile` though nothing deletes it, `packages/db/migrations/0021_teacher_card.sql` (grants), `packages/db/src/catalog.ts:68`
**Problem**: the migration comment says "a profile is never deleted by the app", yet the app role holds DELETE, the leader DELETE policy exists, and `teacher_profile` is added to `tablesAppMayDelete`.
**Why it matters**: it widens the guard's allowlist for no use, and a future bug or injection by the leader context could erase a teacher's employment history.
**Suggested fix**: drop the DELETE grant, policy and allowlist entry for `teacher_profile` (keep them for health and competence).

### 🟡 Self-read policies ignore member status and role, `packages/db/src/schema/teacher.ts:25`
**Problem**: `leaderOrSelf` matches on `m.user_id = app_user_id()` only. A deactivated member, or one whose role later became office, still passes the policy for their old rows.
**Why it matters**: low today, because the app role only gets a school context for an active member and the card route hides office. But AC-15 describes the policy as the backstop, and the backstop is looser than the app code.
**Suggested fix**: add `m.status = 'active' and m.role in ('teacher','deputy_lead')` to the self branch, or document why it is deliberately open.

### 🟡 No cap on competences per member, `packages/db/src/teachers.ts:664`
**Problem**: `addTeacherCompetence` inserts without a count limit, and `readTeacherCard` and the list approval query load every row.
**Why it matters**: leader-only, so low risk, but spec 0010 caps similar rows (`too_many_invites`) and the card renders all rows.
**Suggested fix**: add a sane per-member limit (for example 100) under the school lock, or note the decision in the spec.

## Nits
- ⚪ `packages/db/migrations/0021_teacher_card.sql` (member_event policy): the self branch lets a teacher insert any number of `contact_changed` events about themself without a change. Via the app role only, but the log can be padded. Fine to accept; worth one line in the spec.
- ⚪ `apps/web/src/features/shell/nav.ts:25`: the header comment still lists "Lærere" for the faglig medansvarlig, while AC-1 makes the list leader only and they get "Mitt lærerkort".
- ⚪ `packages/db/src/teachers.ts:381`: a second private `Refused` class duplicates the one in `people-admin.ts`; the `leave` failure loses the underlying reason (`invalid_transition`) and reports `not_allowed`. Acceptable, but a log line by id would help debugging.
- ⚪ No anonymisation or purge path yet clears `teacher_profile.mobile` or health rows (FK is `restrict`). Not in scope for 0013, but the future anonymise feature must handle all three tables.
- ⚪ The branch mixes specs 0011, 0012 and 0013; a PR split would ease review.

## Strengths
- Defence in depth on the self path: `can` (self via `targetMemberId`), core `canSaveOwnContact`, the RLS update policy, and the guard trigger each refuse independently, and `teachers.int.test.ts` hits the database directly to prove the last two ("refuses a teacher every other column in the database").
- The leave flow reuses spec 0010's own `withdrawMemberInvite` and `deactivateMember`, so no second deactivation path exists, and the savepoint makes it all or nothing.
- Pure rules in core (`profileChanges`, `employmentChange`, `healthWarning`, `editableSections`) with a `today` passed in, clean `Result` types, and every Zod schema free of words.
- Equal-value saves write nothing and a first default save writes no row, exactly as AC-5 and AC-12 require; races on first save resolve to `stale` by the unique index and the lock.
- Health date isolated in its own table so the policies hide it whole; the list and card only fetch it when `teacher.viewHealth` passes.

## Test coverage
Strong. Core unit tests cover warnings, month clamping, competence sorting, form schemas, `employmentChange` and `profileChanges`. `packages/db/tests/teachers.int.test.ts` covers first-save, stale, races, office refusal, the self RLS and guard behaviour, own `contact_changed`, health set/change/remove, leaving (active, invited, no_login, leader, deputy areas, deactivated), the role-change refusal, competences, and the list. `apps/web/tests/features/teachers/actions.int.test.ts` covers access by role and a closed school. Playwright `teachers.spec.ts` covers the UI. Gaps: the orphaned health row on a role change to office (Minor above), the competence count cap, and the paused-school page for the three new routes.

## Resolution
- Fixed: a role change to office is now also refused while a health date exists with no profile row (`changeMemberRole`), with an integration test.
- Fixed: the card route no longer turns a server error into not found; errors reach the error page as on "Mitt lærerkort".
- Fixed: the nav header comment now lists "Mitt lærerkort" for the faglig medansvarlig and the trafikklærer.
- Kept: the DELETE grant on `teacher_profile`, which AC-15 specifies (leader only, through the guard) and the closed school purge will use.
- Kept: the self read policy without a member status check; a deactivated member cannot open the school, so no path reaches it.
- Kept: no cap on competences, the self `contact_changed` padding, and the second `Refused` class; small, and outside what spec 0013 asks.
- Not this branch: the mix of specs 0011 and 0012 came from a stale local `main`; against `origin/main` the branch carries spec 0013 only.
