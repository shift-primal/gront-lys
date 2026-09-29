# Verify: data model & tenancy · spec 0002 · updated 2026-09-28
_Steps derived from spec 0002 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Before you start: follow [the database roles runbook](../../runbooks/database-roles.md) (passwords on `production` and `dev`, the schema only `test` branch, the Bitwarden items `gront-lys.neon.dev` and `gront-lys.neon.test`). Until then the integration tests skip and web and worker refuse to boot.

## Commands
- [x] `pnpm db:ping` → app, platform and direct connections answer, and neither app role can bypass RLS → AC-9
- [x] `pnpm db:migrate:test` then `pnpm test` → the integration project runs (not "Skipping integration tests") and all 18 files pass → AC-1 to AC-14
- [x] `pnpm dev:worker` with `DATABASE_URL` pointed at the owner role → exits with `EnvError: app database connection uses role gront_lys_owner, which can bypass RLS and owns the tables` → AC-9
- [x] `pnpm build`, then `node apps/web/.output/server/index.mjs` with the same owner URL → logs `database roles check failed, refusing to boot` and exits 1 (`pnpm dev:web` only logs it in a loop, because the dev server restarts its runner) → AC-9
- [x] `pnpm dev` with the dev secrets in Bitwarden → logs `web ready` and `worker ready` → AC-9
- [x] `pnpm db:seed` on dev, then `APP_ENV=production pnpm db:seed` → the first seeds 3 schools, 2 accounts, 5 members (a second run says "already seeded"); the second refuses → AC-1, AC-5, AC-7
- [x] Push the branch → the `check` workflow migrates the `test` branch and runs the integration tests green → AC-10

## Database (Neon SQL editor on `dev`, role `gront_lys_owner`)
- [x] `select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in ('school', 'member')` → both true, true → AC-2, AC-10
- [x] `select count(*) from licence_class` → 19 → AC-13
- [x] Insert a school with org number `910000005` → rejected by `school_org_number_valid`; with slug `Bad Slug` → rejected by `school_slug_format` → AC-12
- [x] Two sessions: promote two members of one school to `faglig_leder` → the second fails on `member_one_faglig_leder`; demote then promote in one transaction commits → AC-6
- [x] Insert a `no_login` member with a `user_id` → rejected by `member_login_matches_status`; a second member for the same account in one school → rejected by `member_one_per_account` → AC-7

## Value sourcing (vary the tenant and check the output)
- [x] `withSchool` `userId`: same slug, two accounts (one member, one not) → the member gets its scope, the other `not_found` → AC-5
- [x] `withSchool` `slug`: account with members in A and B → slug A gives A's member id and role, slug B gives B's → AC-1
- [x] `withSchool` school id and status: suspend school A (owner) → `paused`; close it → `not_found` → AC-5
- [x] `withSchool` member id, role, status: set the member to `invited`, `deactivated`, anonymised in turn → `not_found` each time → AC-5
- [x] `withSchool` result: inside A, `select * from member` has no row from B, not even your own → AC-2
- [x] `withSchoolJob` `schoolId`: job for A sees only A's members; job for a closed school id → `not_found` → AC-14
- [x] `listSchoolIds` status: `suspended` lists the suspended school and not the active ones → AC-9
- [x] `landingTarget` last school: `user.last_school_id` set to B (still active) → lands on B; set it to a suspended school → falls back to the only active one, or the picker with two → AC-8
- [x] `landingTarget` candidates: an account whose only membership is `invited` → `no_school` → AC-8
- [x] `rememberLastSchool`: call with B → `user.last_school_id` is B; call again with B → no second write (`updated_at` unchanged) → AC-8
- [x] `listMySchools`: rows show the school's slug and display name and the member's own role per school → AC-1
- [x] Member display name: an anonymised member has no names in the database (the "Slettet bruker" label arrives with #16's UI) → AC-7
- [x] `version`, `updated_at`: any update that sets neither still bumps both, on `member` and on `school` as the app role → AC-11
- [x] `anonymised_at`: `memberTransition(..., { kind: 'anonymise' }, now)` returns exactly the `now` passed in → AC-7
- [x] Provisioning validators: `isValidSlug('Bad Slug')` and `isValidOrgNumber('910000005')` are false, `isValidOrgNumber('910000004')` is true → AC-12
- [x] Boot check sources: `assertRlsBound` reads `rolbypassrls`, `rolsuper` and the owner of `school` → owner URL refused, app and platform URLs pass → AC-9

## Platform role (Neon SQL editor, logged in as `gront_lys_platform`, or the integration test)
- [x] `select * from member` and `select given_name from member` → permission denied; `select * from platform_member` → no name columns → AC-9
- [x] Insert a member with names `returning id` → succeeds; `update school set slug = ...` → permission denied → AC-9, AC-12
- [x] `insert into licence_class ...` → permission denied (also on `gront_lys_app`) → AC-13

## Acceptance-criteria coverage
- AC-1: `tenancy.int.test.ts` (opens each school), seed, value sourcing slug and listMySchools
- AC-2: `tenancy.int.test.ts` (leak, update, insert), value sourcing result
- AC-3: `tenancy.int.test.ts` (no context, account context)
- AC-4: `schema/member.int.test.ts` (composite key probe)
- AC-5: `tenancy.int.test.ts` (resolution), `core/tests/tenancy/access.test.ts`, value sourcing
- AC-6: `schema/member.int.test.ts` (race and handover), SQL editor step
- AC-7: `schema/member.int.test.ts` (constraints), `core/tests/tenancy/member.test.ts`, SQL editor step
- AC-8: `tenancy.int.test.ts` (landing), `core/tests/tenancy/landing.test.ts`, value sourcing
- AC-9: `client.int.test.ts`, `platform.int.test.ts`, `client.test.ts`, boot commands
- AC-10: `catalog.test.ts` (fixture list), `catalog.int.test.ts` (real catalog), CI
- AC-11: `tenancy.int.test.ts` (member and school as app role)
- AC-12: `schema/school.int.test.ts`, `tenancy.int.test.ts` (slug on app role), `core/tests/tenancy/validate.test.ts`
- AC-13: `schema/reference.int.test.ts`, SQL editor step
- AC-14: `tenancy.int.test.ts` (worker jobs)
