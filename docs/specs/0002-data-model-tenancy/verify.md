# Verify: data model & tenancy · spec 0002 · updated 2026-10-04
_Steps derived from spec 0002 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Before you start: follow [the database roles runbook](../../runbooks/database-roles.md) (passwords on `production` and `dev`, the schema only `test` branch, the Bitwarden items `gront-lys.neon.dev` and `gront-lys.neon.test`). Until then the integration tests skip and web and worker refuse to boot.

## Commands
- [x] `pnpm db:ping` → app, platform and direct connections answer, and neither app role can bypass RLS → AC-9
- [x] `pnpm db:migrate:test` then `pnpm test` → the integration project runs (not "Skipping integration tests") and all 21 files pass → AC-1 to AC-14
- [x] `pnpm dev:worker` with `DATABASE_URL` pointed at the owner role → exits with `EnvError: app database connection uses role gront_lys_owner, which is not gront_lys_app, can bypass RLS and owns the tables` → AC-9
- [x] `DATABASE_URL` and `DATABASE_URL_PLATFORM` swapped: the built web logs `which is not gront_lys_app`, then `database roles check failed, refusing to boot`, and exits 1; `pnpm dev:worker` exits with `EnvError: app database connection uses role gront_lys_platform, which is not gront_lys_app` → AC-9
- [x] `pnpm build`, then run the web output with `DATABASE_URL` on a host that never answers (`10.255.255.1`), and `curl localhost:$PORT/api/health` → the request connects but gets no answer while the check retries, never a 200 → AC-9
- [x] `pnpm build`, then `node apps/web/.output/server/index.mjs` with the same owner URL → logs `database roles check failed, refusing to boot` and exits 1 (`pnpm dev:web` only logs it in a loop, because the dev server restarts its runner) → AC-9
- [x] `pnpm dev` with the dev secrets in Bitwarden → logs `web ready` and `worker ready` → AC-9
- [x] `pnpm db:seed` on dev, then `APP_ENV=production pnpm db:seed` → the first seeds 3 schools, 2 accounts, 5 members (a second run says "already seeded"); the second refuses → AC-1, AC-5, AC-7
- [x] `pnpm db:seed` with `DATABASE_URL_UNPOOLED` on a branch that holds schools the seed did not create → logs `db:seed refuses a database that already holds schools it did not create` and exits 1, writing nothing → AC-1, AC-5, AC-7
- [x] Push the branch → the `check` workflow migrates the `test` branch and runs the integration tests green ([run 36423683656](https://github.com/shift-primal/gront-lys/actions/runs/36423683656) on `7b36369`: 18 files, 142 tests, the integration project included) → AC-10

## Ops scripts (no AC; from the 2026-09-29 review)
- [x] `pnpm db:rotate test` while `watch -n0.2 "ps -eo args | grep -E 'psql|jq'"` runs in a second terminal → no password or full connection string shows up in any argument list
- [x] `pnpm db:rotate prod` → explains the connection gap and asks first; any answer but `y` exits with "Nothing changed." and Bitwarden and the database stay as they were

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
- AC-9: `client.int.test.ts` (owner and swapped roles), `platform.int.test.ts`, `client.test.ts`, `catalog.int.test.ts` (the app role's exact privilege map), `apps/web/tests/nitro/startup.test.ts` (requests wait for the check), boot commands
- AC-10: `catalog.test.ts` (fixture list), `catalog.int.test.ts` (real catalog, plus probes for loose RLS and an always true app policy), CI
- AC-11: `tenancy.int.test.ts` (member and school as app role)
- AC-12: `schema/school.int.test.ts`, `tenancy.int.test.ts` (slug on app role), `core/tests/tenancy/validate.test.ts`
- AC-13: `schema/reference.int.test.ts`, SQL editor step
- AC-14: `tenancy.int.test.ts` (worker jobs)

## Amendment 2026-09-29 (build tasks 10 to 13)
_Added by /develop after the amendment build. Run the SQL steps on the `test` branch, each inside `begin; ... rollback;`. Connect as the role each step names (`TEST_DATABASE_URL_PLATFORM` for `gront_lys_platform`, `TEST_DATABASE_URL` for `gront_lys_app`, `TEST_DATABASE_URL_UNPOOLED` for the owner); `set local role` does not work, because `gront_lys_owner` is not a member of the other roles. Rows a step needs on another role are set up as the owner first and deleted afterwards._

### Commands
- [x] `pnpm db:migrate:test` then `pnpm test` → 22 files and 287 tests pass, the integration project included → AC-5 to AC-9, AC-15 to AC-18
- [x] `pnpm db:generate` → "No schema changes, nothing to migrate" (the hand added function, trigger and backfill in `0006` cause no drift) → AC-6, AC-7, AC-17
- [x] `TZ=Pacific/Auckland pnpm exec vitest run packages/core/tests/tenancy/retention.test.ts` and again with `TZ=America/Los_Angeles` → the same dates pass in both, since the rule reads the Oslo calendar and never the runtime zone → AC-16
- [x] Push the branch → the `check` workflow applies `0005` and `0006` to the `test` branch and runs green ([run 36564363754](https://github.com/shift-primal/gront-lys/actions/runs/36564363754) on `a2ca37e`: 22 files, 287 tests, the integration project included) → all
- [x] Before the deploy migrates production: `select count(*) from member where status = 'deactivated'` on production → 0 is expected (no provisioning yet); any other number is fine too, the backfill covers it, but note it → migration plan

### SQL editor probes
- [x] As `gront_lys_platform`: `select name from "user"`, `select image from "user"` and `update "user" set email = 'x@example.no'` → each `42501`; `select email from platform_user limit 1` → returns an email, and the view has no `name` column → AC-9, AC-17
- [x] As `gront_lys_platform`: insert a `teacher` member, then an `invited` `faglig_leder` into a school that has an active leader → both `42501`; insert an `invited` `faglig_leder` into a fresh school with no leader → succeeds; `update member set status = 'active'` on it → `42501` → AC-17
- [x] As `gront_lys_app`: `select school_has_active_faglig_leder(gen_random_uuid())` → permission denied → AC-17
- [x] As the owner: `update school set status = 'active', closed_at = null where status = 'closed'` → `check_violation` naming `school_closed_is_final` → AC-18
- [x] As the owner: insert two `invited` `faglig_leder` members in one school → the second hits `member_one_faglig_leder_invite`; one `invited` beside one `active` → accepted → AC-6
- [x] As the owner: insert a `deactivated` member with no `deactivated_at` → `member_deactivated_at_matches_status`; a `deactivated` member with no `user_id` and no `anonymised_at` → accepted → AC-7

### Value sourcing
- [x] Backfill: on dev, `select deactivated_at = updated_at, version from member where status = 'deactivated'` → true, and `version` unchanged from before the migration (the trigger was off) → `deactivated_at` backfill row
- [x] `invitedByMemberId`: an invite written with `scope.memberId` stores it, and accept or revoke clears it (`schema/member.int.test.ts`, "invites a no_login member …") → invite row
- [x] `activeFagligLeders` and `activeLeaderId`: read after `select … for no key update` on the school row; the accept of a successor the active leader invited returns `handover_required` and ends with the old leader as `teacher` and the successor as active `faglig_leder`; a platform made invite returns `invalid_transition` and changes nothing → member transitions row
- [x] `noSuccessor`: deactivating the only active faglig leder without it returns `last_faglig_leder`; with `noSuccessor: true` it is written → deactivate row
- [x] Retention end: a member who left on 14.03.2026 is kept until `2031-12-31`; anonymise is refused at 2031-12-31T22:59Z and allowed at 23:00Z (1 January in Oslo) → anonymise row
- [x] `access` in `listMySchools` and `withSchool`: on a freshly seeded branch, Kari (left Nord, active faglig leder of the closed Øst) lists Øst as `read_only` and lands on it; Ola lands on the picker or his last school; a teacher of a closed school gets `not_found` → `access` and landing rows
- [x] Read only transaction: inside `withSchool` for a closed school, `show transaction_read_only` is `on`, any insert or update fails with `25006`, and the next transaction on the same pool is read write again → AC-18

### Acceptance-criteria coverage (amendment)
- AC-5: `core/tests/tenancy/access.test.ts` (closed school per role), `tenancy.int.test.ts` (resolution, closed school for a teacher)
- AC-6: `core/tests/tenancy/member.test.ts` (handover, handover_required, faglig_leder_taken), `schema/member.int.test.ts` (successor index, accept as handover, platform invite refused), SQL editor step
- AC-7: `schema/member.int.test.ts` (deactivated without login, deactivated_at check, inviter composite key), SQL editor step
- AC-8: `core/tests/tenancy/landing.test.ts` (fallback), `tenancy.int.test.ts` (landing when no school is open in full), value sourcing
- AC-9: `platform.int.test.ts` (names and images refused, platform_user, privilege map), SQL editor step
- AC-15: `core/tests/tenancy/member.test.ts` (the last faglig leder), `schema/member.int.test.ts` (refused, then noSuccessor)
- AC-16: `core/tests/tenancy/retention.test.ts`, `core/tests/tenancy/member.test.ts` (anonymise), `schema/member.int.test.ts` (anonymise once past), the TZ command
- AC-17: `platform.int.test.ts` (member writes: only a first faglig leder invite), `schema/member.int.test.ts` (app role cannot run the function), SQL editor steps
- AC-18: `core/tests/tenancy/access.test.ts`, `tenancy.int.test.ts` (a closed school for its active faglig leder), `schema/school.int.test.ts` (a closed school keeps its status), `core/tests/tenancy/retention.test.ts` (`retainedUntil`)

## Second amendment 2026-09-29 (build tasks 14 to 17)
_Verified 2026-10-04 in the cleanup before slice 2, against a local Postgres 16 migrated from scratch (`uuidv7()` shimmed, the owner given `BYPASSRLS` as on Neon) and then by CI on the Neon `test` branch. SQL steps ran inside `begin; ... rollback;` or cleaned up after._

### Commands
- [x] `pnpm db:migrate:test` from an empty database, then `vitest run --project integration` → 16 files and 238 tests pass → AC-10, AC-17, AC-19 to AC-22
- [x] `pnpm db:generate` → "No schema changes, nothing to migrate" (the hand written policies in `0008` cause no drift) → AC-10, AC-22

### SQL probes (a closed school with its active faglig leder)
- [x] As `gront_lys_app`, context set by hand with `set_config` (no `withSchool`, no read only switch): `select count(*) from member` → 1; an insert into `member` → `member_app_open_insert` refuses it; `update member` and `update school` → 0 rows each → AC-22
- [x] As `gront_lys_platform`: a first `faglig_leder` invite into the closed school → refused by RLS; renaming the school → 0 rows → AC-17, AC-22
- [x] As the owner: an update of the closed school's member → succeeds, so the purge is not blocked → AC-22

### Acceptance-criteria coverage (second amendment)
- AC-10: `catalog.test.ts` (a school table without each open school policy), `catalog.int.test.ts` (the real catalog)
- AC-17: `platform.int.test.ts` (member writes, and a closed school with no leader), SQL probe
- AC-19: `core/tests/tenancy/member.test.ts` (handover revokes the waiting invite, refuses another invited member), `schema/member.int.test.ts` (the new leader can invite their own successor)
- AC-20: `platform.int.test.ts` (withdraw, relink, never set an inviter), `schema/member.int.test.ts` (the successor accepts after the leader left)
- AC-21: `core/tests/tenancy/member.test.ts` (beside a waiting invite), `schema/member.int.test.ts` (reactivate, `faglig_leder_taken` first, `lockLeaderContext` on a closed school)
- AC-22: `schema/school.int.test.ts` (the open school rule: read, insert, update, delete on `case_person`, the platform role, the owner), SQL probes
