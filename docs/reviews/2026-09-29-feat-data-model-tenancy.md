# Review, feat/data-model-tenancy, 2026-09-29

**Reviewed by**: Sonnet 5.5 (author on Opus, reviewed on a different model)
**Scope**: 84 files, branch vs main (plus uncommitted test edits and 3 untracked test files)
**Verdict**: Changes requested

## Summary
You built a solid tenancy spine. The RLS policies, forced RLS, explicit column grants, transaction local context and the fail closed defaults all hold up when I trace them by hand, and the tests prove isolation with real rows in a second school. The headline problem is that neither pg pool has an error listener, so an idle connection dropped by Neon can crash the web or worker process. The rest are hardening items: the boot guard cannot tell the app role from the platform role, and the ops scripts put the owner password on a command line.

## Major
### 🟠 No error listener on the pg pools, `packages/db/src/client.ts:12`
**Problem**: `createPooledDb` and `createDirectPool` (line 23) create a `pg.Pool` and never attach `pool.on('error', ...)`. Nothing else in `apps/` or `packages/` does either.
**Why it matters**: When an idle pooled client loses its socket (Neon scales a compute to zero, the pooler restarts, a network blip), pg emits `error` on the pool. An `error` event with no listener is thrown as an uncaught exception and kills the process. The web app and the worker would exit at random, off hours, after being idle. The single LISTEN connection Graphile Worker needs later is the same shape.
**Suggested fix**: Attach an error handler to every pool you create that logs through the redacting logger (message only, no connection string) and lets the pool drop the dead client. Add a unit test that emitting `error` on the pool does not throw.

## Minor
### 🟡 The boot guard accepts the wrong role in the wrong slot, `packages/db/src/client.ts:52`
**Problem**: `assertRlsBound` only checks bypassrls, superuser and table ownership. It never checks that the connected role is the one expected for the label. `packages/config/src/env.ts:36` only compares the URL strings, so two URLs that differ in host or query string but use the same role pass.
**Why it matters**: If `DATABASE_URL` is set to the `gront_lys_platform` string by mistake, boot passes. Then `withSchool` runs as the platform role, whose policies are `USING (true)` on `school` and `member`, so every school is visible and the school context does nothing. That is a full cross tenant read from one typo, and the guard exists to stop exactly this.
**Suggested fix**: Pass the expected role name (`gront_lys_app` or `gront_lys_platform`) and fail when `current_user` differs. Extend `client.test.ts` for both swapped cases.

### 🟡 The app role can read, update and delete every login, `packages/db/migrations/0003_rls_grants_seed.sql:24`
**Problem**: `user` has no RLS and the app role gets full `SELECT, INSERT, UPDATE, DELETE`. The spec allows it (only Better Auth code should touch it), but inside school A any query can join `member.user_id` to `user` and read the name and email of accounts from every school.
**Why it matters**: One missing filter or injection in a school query leaks other schools' logins, which RLS was meant to prevent. Nothing in the tests asserts what the app role can reach on `user`.
**Suggested fix**: Before #7 ships, narrow the grants (probably no `DELETE`, column grants on `UPDATE`) or add an RLS policy Better Auth can live with. Add a catalog style test that pins the app role's privileges on `user`, as you already did for the platform role.

### 🟡 Owner password appears in the psql command line, `scripts/rotate-db-passwords.sh:57`
**Problem**: `psql "$owner_url"` (also line 76) puts the full owner connection string, password included, in argv.
**Why it matters**: On a shared machine any local user can read it from `/proc/<pid>/cmdline` or `ps` while the script runs. The app and platform passwords correctly go through `\getenv`, so this is the inconsistent part.
**Suggested fix**: Pass the owner URL through `PGPASSWORD` plus host and user flags, or use a `PGSERVICE` style setup, so argv holds no password. Do the same for the login checks on lines 88 to 92.

### 🟡 Prod rotation has a connection gap, `scripts/rotate-db-passwords.sh:76`
**Problem**: `ALTER ROLE ... PASSWORD` runs on prod first, then `coolify-env.sh` syncs and redeploys.
**Why it matters**: Between those two steps the running containers still hold the old password and cannot open new connections, so requests fail until the redeploy finishes.
**Suggested fix**: Note it in `docs/runbooks/database-roles.md`, or run the rotation in a quiet window. A stricter fix is to rotate one role at a time with a redeploy between them.

### 🟡 The web app serves requests before the role check finishes, `apps/web/src/nitro/startup.ts:47`
**Problem**: `checkDatabaseRoles(env)` is not awaited (Nitro plugins are synchronous), so the listener is already up while the check runs, and the check can take several seconds with retries.
**Why it matters**: A misconfigured role serves traffic for that window before `process.exit(1)`. It is short, but it is the case the guard is for.
**Suggested fix**: Either make the health route report not ready until the check passes, or find Nitro's async plugin hook and await there.

### 🟡 The catalog guard is shallow for tables without `school_id`, `packages/db/src/catalog.ts:49`
**Problem**: For tables without `school_id` the guard only needs RLS enabled, not forced and not a policy. It also never looks at what a policy says or which commands it covers.
**Why it matters**: A future account table with RLS enabled and a `USING (true)` policy, or a school table whose policy skips `WITH CHECK` on insert, passes AC-10 while leaking.
**Suggested fix**: Require force and at least one policy for the no `school_id` branch, and consider flagging `USING (true)` on the app role.

### 🟡 The docs disagree about what is done, `docs/scope/foundations.md:31`
**Problem**: The catalog guard, remaining integration tests and seed line is still `[ ]` while the `verify` and `test` lines below it are ticked and `verify.md` shows every step done.
**Why it matters**: The next person cannot tell whether the branch is finished. `verify.md` also ticks "the check workflow runs green on push", which I could not confirm from the repo.
**Suggested fix**: Tick or untick to match reality, and link the green CI run in `verify.md`.

## Nits
- ⚪ `packages/db/src/tenancy.ts:51`, `withSchool` sends two `set_config` statements and a lookup before your callback runs, about six round trips with BEGIN and COMMIT on a pooled Neon connection. Merging the two `set_config` calls in `setContext` already helps; the first call could also be folded into the lookup later if latency shows up.
- ⚪ `packages/db/tests/catalog.int.test.ts:33`, `readCatalog(client as unknown as pg.Pool)` is a cast to fit a type. Let `readCatalog` accept anything with a `query` method.
- ⚪ Commit `7b36369` ("added new scripts for personal use") does not follow the conventional commit rule in AGENTS.md, for example `chore(scripts): ...`.
- ⚪ `packages/db/src/scripts/seed.ts:14`, the seed only refuses `APP_ENV=production`, but it writes to whatever `DATABASE_URL_UNPOOLED` points at. A local shell pointed at prod would seed prod.
- ⚪ `packages/core/src/tenancy/member.ts:42`, `deactivate` only allows `active`, so a `no_login` teacher who leaves can only be anonymised. Check that this is what the spec means.

## Strengths
- The policies fail closed: no context gives zero rows, an account context sees only its own members and active schools, and the school policy of `member` only reads own rows while no school is set.
- Grants are explicit and column level (slug and status cannot be changed by the app, the platform role never gets name columns), and the platform test asserts the exact privilege map for the role.
- `context lifetime` tests in `packages/db/tests/tenancy.int.test.ts` use one connection to prove the GUCs do not survive the transaction, including when the callback throws. That is the test most teams forget.
- The `catalog.int` tests build a real bare table and a real full table in a rolled back transaction, so the guard is proved to catch what it claims to.
- Secrets handling in the scripts is mostly careful: app and platform passwords go through `\getenv`, Coolify gets values on stdin, `gh secret set` reads stdin, and `bw-session` never prints the token on a terminal.
- Core stays pure: `now` is passed in, results are typed, and the transition table has an exhaustive test.

## Test coverage
Core rules (`schoolAccess`, `landingTarget`, `memberTransition`, validators, `Result`) are well covered, including the uncommitted additions for full width digits, newlines and the exact transition table. The integration tests cover AC-1 to AC-14 with a second tenant present: cross school reads, updates, inserts and moves, no context, account only context, hard delete refusal, roll back on throw and the constraint mapping. Gaps: no test for the pool error path (the Major above), no test that a swapped app and platform URL is refused, and no test that pins the app role's privileges on `user`. The integration tests need Neon secrets, so I did not run them, and I did not run typecheck or lint.
