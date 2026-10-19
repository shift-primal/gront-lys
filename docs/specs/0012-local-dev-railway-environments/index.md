# 0012. Local only development, and Railway staging and production, each with its own data and secrets

**Date**: 2026-10-14
**Status**: In Progress

## Summary

Grønt Lys moves to three environments that never share data or secrets. Development runs only on your machine, against Postgres 18 in Docker, and needs no secrets at all. Staging and production run on Railway in Amsterdam (EU West): staging deploys `main` by itself once CI is green, against its own Neon branch filled with demo data, and production deploys only when you move the `production` branch to a commit staging already ran and press deploy, against the Neon `production` branch. Every deployed secret lives in Bitwarden Secrets Manager, one project and one read only machine account per environment, and the only secret Railway holds is that account's token. CI runs on GitHub's runners against a Postgres container, with no secrets at all. Coolify, the Hetzner server, the self hosted runner, the per PR previews and the helper scripts that copied or rotated secrets go away.

This spec replaces the Hosting, Code and CI, Environments, Secrets and Backups rows of [spec 0001](../0001-stack-architecture/index.md) and the deploy notes under them. Everything else in spec 0001 still holds.

## Requirements

**User stories**:
- As the developer, I want to clone the repo, start Docker and run one command, so that I can work without any secret, network database or keyring.
- As the developer, I want every merge to `main` to land on staging by itself once CI passes, so that I can try the real build on a real host before production.
- As the developer, I want production to change only when I deploy it by hand, and only to a commit staging already ran, so that nothing reaches schools by accident.
- As the owner of the product, I want real personal data only in production and every secret only in Bitwarden, set in one place with no scripts copying it around, so that the GDPR promise holds and a leaked repo leaks nothing.

**Acceptance criteria**:

Development
- **AC-1** (one command dev): on a clean clone with only Docker running, `docker compose up -d`, `pnpm install` and `pnpm dev` start the web app on `http://localhost:3000` and the worker. `pnpm dev` first compiles i18n and runs `db:setup` (AC-11a). No Bitwarden token, keyring entry or network database is needed. Running it again changes nothing.
- **AC-2** (local Postgres): `docker-compose.yml` runs `postgres:18` (the major Neon `production` uses, needed for `uuidv7()`), bound to `127.0.0.1:54329` only, with a named volume mounted at `/var/lib/postgresql` (the Postgres 18 image's data root). An init script creates the role `gront_lys_owner` (LOGIN, CREATEROLE, BYPASSRLS, not a superuser, like Neon's owner) and the databases `gront_lys` and `gront_lys_test`, both owned by it. The init script runs only on an empty volume; `docker compose down -v` starts over.
- **AC-3** (local env files): `.env.development` is committed and holds only values safe to publish, each usable only on `127.0.0.1`: the local connection strings (the one place the local passwords live; the init script's owner password matches it, and AC-5's test checks that), a development only `BETTER_AUTH_SECRET` (labelled as such), `DEMO_PASSWORD`, `EMAIL_TRANSPORT=outbox`, `E2E_PORT` and `E2E_PROD_PORT`, and the rest. `.env.development.local` and `.env.local` are git ignored and hold personal overrides (varlock loads `.env.development` after `.env.local`, so overrides of development values go in `.env.development.local`). `.env.schema` has `@currentEnv=$APP_ENV`, and `APP_ENV` defaults to `development`.
- **AC-4** (local tests): `pnpm test` runs every unit and integration test, and `pnpm e2e` every end to end test, against `gront_lys_test` on the compose Postgres, with no secret. `pnpm test` runs `db:setup` against `gront_lys_test` first. Integration tests no longer skip locally.

Variables and boot
- **AC-5** (every variable declared): every variable the code reads from `process.env` or `import.meta.env` is declared in `.env.schema` with its type, whether it is required, and whether it is sensitive. A Vitest test collects the keys of each env schema in `@gront-lys/config/env` (walking objects, unions, discriminated unions and refinements) and of the inline Zod env schemas in scripts, plus the direct `process.env.X` reads in `apps` and `packages`, and fails on any key `.env.schema` does not declare. Test and e2e keys (`E2E_PORT`, `E2E_PROD_PORT`, `E2E_PROD`, `ERROR_OVERLAY`, `TEST_WORKER_INDEX`) are declared, not exempted. Only platform keys (`NODE_ENV`, `PORT`, `CI`, `RAILWAY_*`) and Vite's built ins (`import.meta.env.DEV`, `MODE`) are on the allow list.
- **AC-6** (bad config stops boot): starting web or worker with a required secret missing exits non zero before serving anything, and the error names the variable (varlock's check, then the existing Zod check). A wrong token or Bitwarden being unreachable also exits non zero with a message naming Bitwarden. Railway's restart policy caps retries (`ON_FAILURE`, 5 retries), so a bad token does not crash loop against Bitwarden's rate limit.
- **AC-7** (`APP_ENV` values): `APP_ENV` is one of `development`, `staging`, `production`, replacing `local` and `preview` everywhere (Zod schemas, `.env.schema`, CI, tests, the seed guard, comments in `db/client.ts` and the email schemas). The "Sentry required outside development" rule keeps working. `outbox` is refused when `APP_ENV=production` (today the rule keys on `NODE_ENV`). The `DATABASE_URL` vs `DATABASE_URL_UNPOOLED` refinement stays (they are different roles) but its message no longer says "pooled endpoint".
- **AC-7a** (no silent development fallback): the images set `NODE_ENV=production`, and `.env.schema` refuses `APP_ENV=development` when `NODE_ENV=production`. A Railway service with `APP_ENV` missing fails to boot instead of loading the public development values.

Images and deploys
- **AC-8** (one Dockerfile, no build secrets): each app's Dockerfile builds from the repo root with no build arguments and no secrets, and the result does not depend on the environment. Railway builds it per environment from the commit being deployed. The runtime stage installs `varlock` and `@varlock/bitwarden-plugin` at the versions pinned in the lockfile (a small `package.json` in the runtime stage, installed with the lockfile's versions), and puts `.env.schema`, `.env.staging` and `.env.production` in `/app`, the working directory. `.dockerignore` keeps `.env.local` and `.env.*.local` out. The start command is `exec varlock run -- node …`, so `SIGTERM` reaches node and the worker shuts down cleanly. The Dockerfile `HEALTHCHECK` and the fixed `PORT` go (Railway sets both).
- **AC-9** (Sentry at runtime): the browser bundle no longer reads `VITE_SENTRY_DSN` or `VITE_SENTRY_RELEASE`. The root route renders a small JSON script tag (escaped, read by the client before `Sentry.init`) with the DSN, the environment (`APP_ENV`) and the release (`RAILWAY_GIT_COMMIT_SHA`). One Sentry project and DSN per app serves both environments, told apart by the environment tag. The `GIT_SHA` and `VITE_SENTRY_DSN` build args are gone.
- **AC-10** (Railway holds one secret): in each Railway environment, every service has exactly two variables set by hand: `APP_ENV` and `BWS_ACCESS_TOKEN` (that environment's read only machine account). Everything else comes from the committed env file or from Bitwarden.
- **AC-11** (migrations in one place): the web service's Railway pre deploy command runs `db:setup` (AC-11a). The worker never migrates. If it fails, the deploy stops and the previous version keeps serving. Because web and worker deploy together and Railway overlaps old and new instances, every migration stays compatible with the previous release (add first, remove a release later). The worker checks at boot that the newest migration it was built with is applied, and exits (Railway restarts it) until it is.
- **AC-11a** (`db:setup`, one setup path everywhere): one bundled command, run by `pnpm dev`, `pnpm test` (against the test database), CI and the web pre deploy. It applies Drizzle migrations with `migrate()` on the owner connection (`DATABASE_URL_UNPOOLED`, the migrations folder shipped in the image), installs Graphile Worker's schema, then sets the `gront_lys_app` and `gront_lys_platform` passwords to the ones inside `DATABASE_URL` and `DATABASE_URL_PLATFORM` and gives them LOGIN. The owner may do that because it created those roles in migration 0001. It is idempotent. `drizzle-kit migrate` and `DB_TARGET` are no longer used to apply migrations (`drizzle-kit generate` still writes them). Changing a role password is: change it in Bitwarden, redeploy.
- **AC-12** (same commit everywhere): web and worker build from the same commit with no watch paths, so one deploy updates both. Service settings live in committed `apps/web/railway.json` and `apps/worker/railway.json`; each service's config file path in Railway points at its file. *Note (2026-10-15):* Railway's Config as Code is deprecated and new services refuse it, so both `railway.json` files were removed during the staging setup. The same settings (Dockerfile path, pre deploy, health check, restart policy, no watch paths) are set by hand on each service, as step 4 of `docs/runbooks/bootstrap-environment.md` lists.
- **AC-13** (health): the web service's Railway health check is `/api/health` (it checks no host header); a new deploy that fails it never takes traffic. The worker has no health check and restarts on failure (AC-6's policy).
- **AC-14** (staging deploys itself, production does not): the Railway `staging` environment follows `main` with "Wait for CI" on, so it deploys only after the `Check` workflow passes on that commit. The `production` environment follows the `production` branch with automatic deploys off. To release, you move `production` to a commit that is green and already running on staging (`git push origin <sha>:production`, fast forward only) and press "Deploy" in Railway. Branch protection on `production` allows only fast forwards. *Note:* the `Promote` workflow (`.github/workflows/promote.yml`, run by hand) now does the move: it fast forwards `production` to a commit on `main` whose `Check` passed, with only its own Actions token, so the repo still has no secrets (AC-19). Since then (Kasper, 2026-10-16) production's automatic deploys are on, with Wait for CI off, so the move is the release and there is no Deploy button to press. Rulesets need GitHub Pro on a private repo; the repo moved to Pro on 2026-10-16 so the ruleset is enforced.

Data
- **AC-15** (database connections): every connection string is Neon's direct endpoint (no `-pooler` host) with `sslmode=require`. The three roles stay: `DATABASE_URL` (`gront_lys_app`), `DATABASE_URL_PLATFORM` (`gront_lys_platform`) and `DATABASE_URL_UNPOOLED` (`gront_lys_owner`). Pool size becomes a parameter of `createPooledDb`. Pools: web app 5, web platform 2; worker owner `concurrency + 2` (4, one LISTEN connection plus one per running job), worker app 3; commands 1. Budget per environment: about 15 in steady state, 30 while old and new instances overlap during a deploy, well under the smallest Neon compute's limit.
- **AC-15a** (Neon compute): `production` has scale to zero off (spec 0001, and the worker's LISTEN connection needs it). `staging` suspends after 5 minutes idle; the worker's connection retry (`verifyConnection`) covers the wake up.
- **AC-16** (staging data): Neon branch `staging` is created once, now, as a normal child of `production` (so it carries the migration history), while `production` holds no personal data. Any rows it copied from `production` (accounts, sessions, events) are deleted right after, before the demo seed. Its owner password is reset in the Neon console, and `db:setup` sets the other two from staging's Bitwarden secrets. Once `production` holds real data, a rebuild of staging uses a schema only child plus a copy of just the two migration history tables (`drizzle.__drizzle_migrations` and Graphile Worker's), which hold no personal data; the runbook gives the exact commands.
- **AC-17** (seeds): there is no base seed; migrations carry all reference data, and the first admin comes from `admin-create`. The demo seed stays idempotent, refuses `APP_ENV=production` with a clear message, says "demo" (not "dev") in its agreement fields, and takes the demo accounts' password from `DEMO_PASSWORD` (at least 12 characters: `passord-for-utvikling` in `.env.development`, a Bitwarden secret in staging).
- **AC-18** (no helper scripts): nothing in the repo copies, pushes or rotates secrets, and no command takes an `--env` flag. Every environment's values are set in exactly two places: the committed varlock files, and Railway's two variables per service (Bitwarden holds the secrets the files point to). `scripts/` keeps only `legal-library.py` (it builds docs, not environments). The web image carries three bundled commands in `/app/bin`: `db-setup.mjs`, `seed.mjs` and `admin-create.mjs`, each reading the environment it runs in. You run `admin-create` (the first system admin, spec 0008 AC-1) and the staging seed inside the container: `railway ssh --environment staging --service web`, then `varlock run -- node bin/admin-create.mjs <email>` (the session has a terminal, so the password prompt works). `auth:set-password` is removed: a person who forgets a password uses the reset flow, and until email is on, `admin-create` replaces an existing admin's password. *Note (2026-10-15):* what shipped follows spec 0008 AC-1 instead: `admin-create` replaces the password of an existing account that is not yet an admin (after a typed `y`) and makes it one, and it refuses an account that already is a system admin. So until email is on, a forgotten admin password has no reset path of its own. No staging or production secret is needed on your machine.

CI
- **AC-19** (one required check): `check.yml` runs on every pull request and every push to `main` and `production` on `ubuntu-latest`, with a `postgres:18` service on `127.0.0.1:54329`. A first step runs the compose init script with `psql` as the service's superuser (its password is a CI only value written in the workflow, like the development values). Jobs: `changes` (the docs only skip, as today), `verify` (Biome, Oxlint, typecheck, web and worker builds, `db:setup`, Vitest unit and integration), `e2e` (through varlock with `APP_ENV=development`, skipped for drafts as today), `images` (`docker build` of both Dockerfiles, then the web image booted against the service Postgres with `NODE_ENV=development APP_ENV=development` until `/api/health` answers), and `check`, which runs `if: always()` and fails when any job it needs failed or was cancelled; a skip is a pass. Branch protection on `main` requires `check`. A docs only change reports `check` as green. The repo has no GitHub Actions secrets or variables at all. *Note* (Kasper, 2026-10-16, to save billed minutes): pull requests no longer run `e2e`; it runs on the push to `main` and on a manual run, so a red e2e blocks staging (Wait for CI) and `Promote` (which requires `check.yml`'s push run on the commit), not the merge.
- **AC-20** (no shared CI database): CI no longer touches the Neon `test` branch, the `neon-test-branch` concurrency group and the runner choice step are gone, and runs of different branches no longer wait on each other.

Network, email and security
- **AC-21** (region): both Railway environments run in EU West (Amsterdam). Every service that holds or processes personal data stays in the EU.
- **AC-22** (domains): until the product domain exists, staging and production use Railway's generated `*.up.railway.app` names. Each is generated in Railway before that environment's first deploy and committed into `.env.staging` or `.env.production` as `APP_URL` and `BETTER_AUTH_URL`. Since 2026-10-17 production is `grontlys.haugestol.com` and staging `staging-grontlys.haugestol.com`, added in Railway and then Cloudflare as the runbook describes, and the env files use them (the Railway names fail Better Auth's origin check, on purpose).
- **AC-23** (staging access): staging stays open while it is on a Railway name and holds only demo data. Once it is behind Cloudflare, it sits behind Cloudflare Access with a bypass for `/api/health` and `/api/email/events`.
- **AC-24** (email): staging runs `EMAIL_TRANSPORT=disabled`. Production follows spec 0009: `disabled` until the sending domain exists, then `mailjet`.
- **AC-25** (client IP): Better Auth reads the client IP from `x-real-ip`, which Railway's edge sets (the leftmost `x-forwarded-for` entry can be spoofed). On staging, a request with a spoofed `x-forwarded-for` or `x-real-ip` does not change the IP the sign in throttle counts (the spec 0006 live check, now against Railway). When Cloudflare goes in front, the header becomes `cf-connecting-ip` and the check runs again. *Note (2026-10-16):* the product domain is `grontlys.haugestol.com` (staging `staging-grontlys.haugestol.com`). Only staging is proxied by Cloudflare: Railway cannot limit its edge to Cloudflare, so a proxied service can be reached directly with a forged `cf-connecting-ip`. Production stays DNS only on `x-real-ip`. `CLIENT_IP_HEADER` (default `x-real-ip`, `cf-connecting-ip` in `.env.staging`) picks the header per environment.

Operations
- **AC-26** (runbook): `docs/runbooks/bootstrap-environment.md` lists the exact one time steps per environment (Neon branch, owner password and compute settings, the Bitwarden project and machine account, the secrets table, the Railway services with their variables and settings, domains, first deploy, seed, first admin) and ends with a "check it worked" table that maps to these criteria. Someone can rebuild staging or production from it alone.
- **AC-27** (backups): before real school data, a `backup` Railway cron service in production runs nightly: `pg_dump` (from a `postgres:18` based image) of `production` on the owner connection, encrypted with `age` to a public key, uploaded to a separate Hetzner Object Storage bucket with a 35 day Object Lock and a matching expiry rule. The `age` private key lives only with you, offline. The runbook has a tested restore into a scratch Neon branch, and the dump is listed as a processing activity in the GDPR records. *Note (2026-10-16):* you chose Cloudflare R2 instead of Hetzner, on cost: R2 is free at this size. The bucket is created in R2's EU jurisdiction. Its 35 day retention is an R2 bucket lock rule, not S3 Object Lock in compliance mode, so it blocks deletes and overwrites from the backup's own token (object read and write on this bucket only) but someone with bucket settings rights in your Cloudflare account can remove it. A lifecycle rule deletes dumps after 35 days. The copy still lives outside both Railway and Neon. Steps are in `docs/runbooks/backups.md`.
- **AC-28** (old setup retired): `deploy.yml`, `scripts/coolify-env.sh`, `scripts/github-secrets/`, `scripts/rotate-db-passwords.sh`, `scripts/admin-create.sh`, `scripts/set-password.sh`, `apps/web/scripts/set-password.ts` and the root scripts `db:rotate`, `db:migrate:test`, `secrets:github`, `secrets:coolify` and `auth:set-password` are removed; `admin:create` loses its `--env` flag and its wrapper; `rebuild-server.md` and `ci-runner.md` are removed; `secrets-manager.md` and `database-roles.md` describe the new layout; specs 0006 (AC-9) and 0008 (AC-1) are updated to match. Spec 0001's replaced rows link here.

## Decision

**Chosen option**: Option 3: local development on Docker Postgres, and Railway staging and production built from the same Dockerfile and commit, with one Bitwarden project per deployed environment and no helper scripts.

Development and CI need no secrets, and staging and production are two Railway environments of one project that differ only in `APP_ENV`, one token, their branch and their Neon branch.

**Implementation skills**: `varlock` (`dmno-dev/varlock`, `.claude/skills/varlock/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `neon-postgres-branches` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres-branches/`) · `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`) · `better-auth-security-best-practices` (`better-auth/skills`, `.claude/skills/better-auth-security-best-practices/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Environment design

**Environments**

| | development | staging | production |
|---|---|---|---|
| Runs on | your machine | Railway `staging`, EU West | Railway `production`, EU West |
| Database | compose `postgres:18`, `gront_lys` (tests: `gront_lys_test`) | Neon branch `staging`, demo data, suspends when idle | Neon branch `production` (the default branch), always on |
| Secrets from | none (`.env.development` is committed) | Bitwarden project `gront-lys-staging` | Bitwarden project `gront-lys-production` |
| Follows | your working tree | `main`, deploys after `Check` passes | `production` branch, deploys by hand |
| Email | `outbox` | `disabled` | `disabled`, then `mailjet` (spec 0009) |
| Sentry | off | on, environment `staging` | on, environment `production` |

**Railway services** (one project `gront-lys`; `backup` only in production)

| Service | Built from | Start command | Pre deploy | Public | Health check | Replicas |
|---|---|---|---|---|---|---|
| web | `apps/web/Dockerfile`, repo root | `exec varlock run -- node --enable-source-maps .output/server/index.mjs` | `varlock run -- node bin/db-setup.mjs` | yes | `/api/health` | 1 |
| worker | `apps/worker/Dockerfile`, repo root | `exec varlock run -- node --enable-source-maps dist/index.js` | none | no | none, restarts on failure | 1 |
| backup | `ops/backup/Dockerfile`, repo root | `varlock run -- /backup.sh`, cron `0 2 * * *` (UTC) | none | no | none | production only |

Web and worker talk only through Postgres (the Graphile Worker queue), so nothing uses Railway's private network.

**Variables per app**

| Variable | web | worker | backup | Sensitive | Where its value lives |
|---|---|---|---|---|---|
| `APP_ENV` | x | x | x | no | Railway, per service |
| `BWS_ACCESS_TOKEN` | x | x | x | yes | Railway, per service (one machine account per environment) |
| `APP_URL`, `BETTER_AUTH_URL` | x | x | | no | `.env.<env>` |
| `LOG_LEVEL`, `EMAIL_TRANSPORT`, `EMAIL_FROM`, `SENTRY_DSN` | x | x | | no | `.env.<env>` |
| `DATABASE_URL`, `DATABASE_URL_PLATFORM` | x | x | | yes | Bitwarden |
| `DATABASE_URL_UNPOOLED` | x | x | x | yes | Bitwarden |
| `BETTER_AUTH_SECRET` | x | | | yes | Bitwarden |
| `MAILJET_WEBHOOK_SECRET` | x | | | yes | Bitwarden, once Mailjet is on |
| `MAILJET_API_KEY`, `MAILJET_API_SECRET` | | x | | yes | Bitwarden, once Mailjet is on |
| `DEMO_PASSWORD` | x (seed command) | | | yes | Bitwarden, staging only |
| `BACKUP_AGE_RECIPIENT`, `BACKUP_BUCKET`, `BACKUP_ENDPOINT` | | | x | no | `.env.production` |
| `BACKUP_ACCESS_KEY`, `BACKUP_SECRET_KEY` | | | x | yes | Bitwarden, production only |
| `TEST_DATABASE_URL`, `TEST_DATABASE_URL_PLATFORM`, `TEST_DATABASE_URL_UNPOOLED` | | | | no | `.env.development` only (local and CI tests) |
| `E2E_PORT`, `E2E_PROD_PORT`, `E2E_PROD`, `ERROR_OVERLAY`, `TEST_WORKER_INDEX` | | | | no | `.env.development` or set by the test runner |

`OUTBOX_DIR` stays a development default. `RAILWAY_GIT_COMMIT_SHA` is Railway's own and feeds the Sentry release.

**Env file loading** (varlock, `@currentEnv=$APP_ENV`): `.env.schema` < `.env.local` < `.env.<APP_ENV>` < `.env.<APP_ENV>.local` < real environment. `.env.schema` declares every key, with no value for anything that differs per environment. `BWS_ACCESS_TOKEN` is required only when `APP_ENV` is `staging` or `production`, and the Bitwarden plugin is initialised with it and with the API and identity URLs of the region your Bitwarden account lives in. `.env.staging` and `.env.production` hold public values plus `bitwarden("<uuid>")` references; you create the secrets and hand back the ids. Milestone 1 starts by proving development boots with no token at all (step 0).

**Value sourcing**

| Action | Value | Source |
|---|---|---|
| Any boot | which env file loads | `APP_ENV`, set in Railway (default `development`, refused when `NODE_ENV=production`) |
| Any deployed boot | every secret | Bitwarden, via the uuid in `.env.<env>` and `BWS_ACCESS_TOKEN` |
| `db:setup` | app and platform role passwords | the passwords inside `DATABASE_URL` and `DATABASE_URL_PLATFORM` of the environment it runs in |
| `db:setup` | migrations to apply | the `migrations/` folder in the image (or the repo), checked against `drizzle.__drizzle_migrations` |
| Worker boot | newest migration it needs | the migration journal bundled into the worker build |
| Browser Sentry | DSN, environment, release | `SENTRY_DSN`, `APP_ENV`, `RAILWAY_GIT_COMMIT_SHA`, rendered by the root route |
| Demo seed | demo account password | `DEMO_PASSWORD` |
| Staging deploy gate | CI result | the `Check` workflow on that commit (Railway "Wait for CI") |
| Production deploy | which commit | the `production` branch, moved by you to a commit staging runs |
| Better Auth rate limit | client IP | `x-real-ip` from Railway's edge (later `cf-connecting-ip`) |
| Backup | target, key, schedule | `BACKUP_*` variables, the `age` public key, the service's cron |

**Key invariants**
- No secret is ever committed. `.env.development` holds only values that work on `127.0.0.1` and nowhere else.
- No real personal data ever lands outside the `production` branch: staging is branched from `production` only while it holds none, and any later rebuild is schema only.
- Migrations run in exactly one place per deploy: web's pre deploy, through `db:setup`, the same command development and CI use.
- Every migration works with the previous release's code.
- A build never needs a secret; an image never knows its environment until it starts.
- Every variable the code reads is declared in `.env.schema` (AC-5's test).
- Production only ever runs a commit staging already ran.

**Security model**
- GDPR: personal data lives only in Neon Frankfurt (`production`) and passes through Railway's EU West compute and Mailjet EU. Logs stay redacted by the pino logger, so Railway's log store holds no personal data. Railway joins the vendor list in the processing agreement and privacy page. The encrypted nightly dump is a processing activity in the records.
- Each environment's machine account can read only its own Bitwarden project. Your own machine holds no staging or production secret; admin work happens inside the container (AC-18).
- Anyone with access to a Railway environment can read its `BWS_ACCESS_TOKEN` and so every secret in that environment's Bitwarden project. Railway access is therefore as sensitive as the secrets themselves: keep the Railway team to you, with two factor sign in.
- The three database roles and row level security are unchanged; only the connection endpoint changes.
- Staging carries only demo accounts, with a demo password that is not the public development one.

**Configuration required**
- `APP_ENV`: now `development`, `staging` or `production`.
- `BWS_ACCESS_TOKEN`: the environment's read only machine account token, set only in Railway.
- `DEMO_PASSWORD`: the demo accounts' password for the seed.
- `BACKUP_*`: the backup target and its keys (AC-27).
- `TEST_DATABASE_URL*` and the e2e keys: plain local values in `.env.development`, not secrets.
- Retired: `VITE_SENTRY_DSN`, `GIT_SHA`, `DB_TARGET`, the `DEV_`, `TEST_` and `PROD_` keys in the old `gront-lys` Bitwarden project, every GitHub Actions secret and variable (including `RUNNER_STATUS_TOKEN` and `DEPLOY_ENABLED`), and the Coolify keys.

**Critical test scenarios**
- Fresh clone, Docker only, `pnpm dev`, sign in as a seeded account: verifies **AC-1**, **AC-2**, **AC-3**, **AC-11a**.
- `pnpm test` with the compose database runs the integration project instead of skipping it: verifies **AC-4**.
- Add `process.env.NEW_THING` without declaring it: the env test fails: verifies **AC-5**.
- Boot web on staging with one Bitwarden secret deleted, then with a wrong token: the deploy fails, the log names the cause, and restarts stop after five: verifies **AC-6**, **AC-10**.
- Boot the image with `APP_ENV` unset: it refuses to start: verifies **AC-7a**.
- Push a migration that fails on staging: pre deploy stops, the old version keeps serving: verifies **AC-11**.
- Start a worker built from a newer commit against an unmigrated database: it exits until `db:setup` runs: verifies **AC-11**.
- Change the app role password in staging's Bitwarden and redeploy: the app connects with the new one: verifies **AC-11a**.
- Merge to `main` with `check` red: staging does not deploy; with it green, staging deploys and production does not; moving `production` and pressing deploy releases exactly that commit: verifies **AC-14**.
- A pull request that breaks a Dockerfile: the `images` job fails: verifies **AC-19**.
- Docs only pull request: `check` reports green: verifies **AC-19**.
- Spoofed `x-forwarded-for` and `x-real-ip` against the staging sign in throttle: still throttled: verifies **AC-25**.
- Restore last night's backup into a scratch branch: verifies **AC-27**.

## Build plan

The project builds by Tracer Bullet. The thin thread here is "a commit goes from a laptop through CI to a running staging", so the first two milestones make that path real and the later ones thicken it. One pull request per milestone.

**Milestone 1: local development and CI, Coolify frozen (one PR)**
0. Spike: `.env.schema` with `@currentEnv`, `BWS_ACCESS_TOKEN` required only for staging and production, and the Bitwarden plugin never evaluated in development; prove `varlock run` works with no token and with a token. Record the result in the PR, satisfies **AC-3**, **AC-6**
1. `docker-compose.yml` with `postgres:18` on `127.0.0.1:54329`, the volume at `/var/lib/postgresql`, and the init script for the owner role and both databases, satisfies **AC-2**
2. `APP_ENV` becomes `development | staging | production` everywhere, with the refusal of `development` under `NODE_ENV=production`; add `.env.development`; git ignore `.env.local` and `.env.*.local`; tidy the env schema rules and comments, satisfies **AC-3**, **AC-7**, **AC-7a**
3. `db:setup` in `packages/db` (migrate, worker schema, role passwords), used by `pnpm dev`, `pnpm test` and CI; remove `db:migrate:test` and `DB_TARGET`, satisfies **AC-1**, **AC-4**, **AC-11a**
4. Point `TEST_DATABASE_URL*` at `gront_lys_test`; move the e2e ports into `.env.development`, satisfies **AC-4**
5. The env declaration test, satisfies **AC-5**
6. Rewrite `check.yml` to AC-19's shape, satisfies **AC-19**, **AC-20**
7. Delete `deploy.yml`: Coolify keeps running its last image until it is shut down, and the repo needs no GitHub secrets from here on, satisfies **AC-19**, **AC-28**

**Milestone 2: images that run anywhere (one PR)**
8. Runtime Sentry config for the browser from the root route, release from `RAILWAY_GIT_COMMIT_SHA`; drop the build args, satisfies **AC-9**
9. Bundle `db-setup`, `seed` and `admin-create` into `/app/bin` of the web image (esbuild, as the worker's `build.mjs` does), with the migrations folder; seed reads `DEMO_PASSWORD` and says "demo"; the worker's boot check for the newest migration, satisfies **AC-11**, **AC-11a**, **AC-17**, **AC-18**
10. Dockerfiles: varlock and the plugin in the runtime stage, env files in `/app`, `NODE_ENV=production`, `exec varlock run --` start commands, no build args, no `HEALTHCHECK`; `.dockerignore`; `apps/web/railway.json` and `apps/worker/railway.json` (Dockerfile path, pre deploy, health check, restart policy with 5 retries, no watch paths; *Note:* removed in milestone 3, see AC-12); the `images` CI job, satisfies **AC-8**, **AC-12**, **AC-13**, **AC-19**
11. Pool size as a parameter and AC-15's numbers; `.env.staging` and `.env.production` with public values and placeholder `bitwarden("…")` references; Better Auth reads `x-real-ip`, satisfies **AC-15**, **AC-10**, **AC-25**
12. `docs/runbooks/bootstrap-environment.md` with the per environment steps and the check table, satisfies **AC-26**

**Milestone 3: staging up (runbook run, small PR for the real uuids and hostnames)**
13. Neon `staging` branch (a normal child of `production`, copied rows deleted, owner password reset, 5 minute suspend); Bitwarden `gront-lys-staging` project and read only machine account; you create the secrets and send back the ids; Railway project, `staging` environment in EU West, domain generated first, web and worker with `APP_ENV` and `BWS_ACCESS_TOKEN`, "Wait for CI" on; first deploy; demo seed through `railway ssh`, satisfies **AC-14**, **AC-15a**, **AC-16**, **AC-21**, **AC-22**, **AC-23**, **AC-24**
14. Run the spoof check, satisfies **AC-25**
15. Walk the check table on staging and fix the runbook to match what happened, satisfies **AC-26**

**Milestone 4: production up and the old setup retired (one PR, plus your clicks)**
16. Bitwarden `gront-lys-production` with fresh role passwords on Neon `production` (owner reset in Neon, the other two set by the first `db:setup`); the `production` branch and its protection; Railway `production` environment following it with automatic deploys off; domain generated first; first deploy; `admin-create` through `railway ssh`; check table, satisfies **AC-10**, **AC-14**, **AC-15a**, **AC-18**
17. Remove every script AC-18 and AC-28 name and their root scripts; update specs 0006 and 0008; remove `rebuild-server.md` and `ci-runner.md`; rewrite `secrets-manager.md` and `database-roles.md`; mark spec 0001's replaced rows. You turn on branch protection for `main`, shut down Coolify and the Hetzner server, and retire the old Bitwarden project, the Neon `dev` and `test` branches, the self hosted runner and the GitHub secrets yourself, satisfies **AC-28**

**Milestone 5: backups (before real school data)**
18. `ops/backup/Dockerfile` (`postgres:18` base, `age`, an S3 client) and `backup.sh`, the Hetzner bucket with Object Lock and expiry (your clicks; *Note (2026-10-16):* an R2 bucket with a lock rule and a lifecycle rule instead, see AC-27), the `backup` cron service in production, a restore drill written into the runbook, satisfies **AC-27**

## Migration plan

**Strategy**: strangler. Staging comes up on Railway while the old Coolify production keeps running its last image; production moves only after staging passes its check table, and the old setup is removed only after production on Railway passes its own.
**Phases**:
1. Milestone 1 deletes `deploy.yml`: Coolify stops receiving deploys and keeps serving its last image. Production holds no schools, so nothing waits on it.
2. Milestone 2 makes images that run on Railway; staging comes up and is checked (Milestone 3).
3. Production on Railway against the same Neon `production` branch with fresh role passwords. Coolify's copy stops connecting the moment the passwords change, which is fine because production holds no schools yet. The session secret is new too, so any session on the old production ends.
4. Retire the old setup.
**Rollback**: data never moves (it stays in Neon `production`), so no rollback touches data. Before phase 4, going back to Coolify means resetting the `production` passwords again and putting them into Coolify by hand; after phase 4 there is nothing to go back to, which is why phase 4 waits for production's check table.
**Risks**: the Bitwarden plugin's behaviour with no token decides how `.env.schema` is written (Milestone 1 step 0 settles it before anything else); Bitwarden being down blocks restarts and new deploys (running instances keep their values).

## Consequences

**Positive**:
- Development and CI need no secrets, no keyring and no network database; a fresh clone works with Docker alone.
- CI runs stop queueing on one shared Neon branch and stop cancelling each other; the self hosted runner is no longer needed.
- No server to patch, firewall or rebuild; Railway runs the containers, restarts them and keeps the previous version serving when a deploy fails.
- Staging is a real rehearsal: the same Dockerfile and commit, the same Neon setup, the same secrets path as production.
- Every value has one home: a committed env file, Railway's two variables, or Bitwarden. Nothing copies secrets around, and rotating a database password is "change it in Bitwarden, redeploy".
- A leaked token exposes one environment, and you revoke it in Bitwarden.

**Negative / tradeoffs**:
- Railway bills by use. Two environments with web and worker cost more than one Hetzner box with Coolify, and the bill moves with load.
- Railway (a US company) joins the vendor list. Compute stays in EU West, but the processing agreement and privacy page must name it and rely on standard contractual clauses or the EU US Data Privacy Framework.
- Railway builds each environment separately, so production runs a rebuild of the commit staging ran, not the very same image. The lockfile and the Dockerfile keep the two builds the same in practice.
- Releasing takes two steps: move the `production` branch, then press deploy.
- Local Postgres is not Neon: no pooler, no scale to zero, no branching. A Neon specific problem now shows up first on staging.
- No per PR previews; staging is the one shared place to try a change, so two branches cannot be tried on a real host at once.
- Every migration must work with the previous release's code, which turns a rename or a drop into two releases.
- Bitwarden becomes a runtime dependency: if it is down, a crashed service cannot restart and nothing can deploy.
- Admin work in staging and production happens through `railway ssh`, which needs the Railway CLI and access to the environment.
- `auth:set-password` goes away, so a forgotten password needs the reset email; while email is off, only an admin's password can be reset (through `admin-create`). (*Note (2026-10-15):* as built, `admin-create` sets the password of an account that is not yet an admin and refuses an existing admin, see AC-18.)

**Neutral**:
- Spec 0001's Hosting, Code and CI, Environments, Secrets and Backups rows are replaced; the evidence storage row (Hetzner Object Storage) and the Umami row stay as written, decided again only if their features need it.
- The connection variable names stay the same even though nothing is pooled any more, to avoid churn across code, tests and scripts.
- `AGENTS.md` (Commands, Rules on env, Tooling CI line) and the nested `apps/web` and `packages/db` context files change; `/sync` owns those edits.

## Follow-up

- [ ] Kasper: create the Bitwarden projects, machine accounts and secrets (Milestones 3 and 4) and send back the uuids.
- [x] Client IP check (AC-25) repeated on the product domain, 2026-10-19: on `grontlys.haugestol.com` and `staging-grontlys.haugestol.com` six wrong sign ins with a different `x-forwarded-for` and `x-real-ip` each gave five 401s and then 429. On staging, Cloudflare refuses a request carrying its own `cf-connecting-ip` with 403 before it reaches the app.
- [ ] Update the privacy page and processing agreement vendor list: Railway in, Hetzner compute out.
- [ ] Upload browser source maps to Sentry per release, so browser stack traces map back to the source.
- [ ] Decide Umami's home when #36 comes up (it was planned on Coolify).
- [ ] Spec 0006's other owed live checks run against Railway now.
- [ ] Kasper: once staging is behind Cloudflare Access, create the `github-staging-smoke` service token and its two GitHub secrets ([runbook](../../runbooks/bootstrap-environment.md#8-domains-later)). This is a deliberate exception to "no GitHub secrets" (2026-10-16): the token only reaches staging's demo data.
