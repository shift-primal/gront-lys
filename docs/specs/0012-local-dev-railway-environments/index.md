# 0012. Local only development, and Railway staging and production, each with its own data and secrets

**Date**: 2026-10-14
**Status**: Proposed

## Summary

Grønt Lys moves to three environments that never share data or secrets. Development runs only on your machine, against Postgres 18 in Docker, and needs no secrets at all. Staging and production run on Railway in Amsterdam (EU West): staging deploys `main` by itself once CI is green, against a schema only Neon branch filled with demo data, and production deploys only when you press the button, against the Neon `prod` branch. Every deployed secret lives in Bitwarden Secrets Manager, one project and one read only machine account per environment, and the only secret Railway holds is that account's token. CI runs on GitHub's runners against a Postgres container, so it needs no database secrets and no longer queues on the shared Neon `test` branch. Coolify, the Hetzner server, the self hosted runner and the per PR previews go away.

This spec replaces the Hosting, Code and CI, Environments, Secrets and Backups rows of [spec 0001](../0001-stack-architecture/index.md) and the deploy notes under them. Everything else in spec 0001 still holds.

## Requirements

**User stories**:
- As the developer, I want to clone the repo, start Docker and run one command, so that I can work without any secret, network database or keyring.
- As the developer, I want every merge to `main` to land on staging by itself once CI passes, so that I can try the real build on a real host before production.
- As the developer, I want production to change only when I deploy it by hand, from the same image staging already ran, so that nothing reaches schools by accident.
- As the owner of the product, I want real personal data only in production and every secret only in Bitwarden, so that the GDPR promise holds and a leaked repo or Railway account leaks nothing.

**Acceptance criteria**:

Development
- **AC-1** (one command dev): on a clean clone with only Docker running, `docker compose up -d`, `pnpm install` and `pnpm dev` start the web app on `http://localhost:3000` and the worker. `pnpm dev` first compiles i18n, migrates the local database, installs the worker schema and gives the `gront_lys_app` and `gront_lys_platform` roles their local passwords. No Bitwarden token, keyring entry or network database is needed. Running it again changes nothing.
- **AC-2** (local Postgres): `docker-compose.yml` runs `postgres:18` (the major Neon `prod` uses, needed for `uuidv7()`), bound to `127.0.0.1:54329` only, with a named volume. An init script creates the role `gront_lys_owner` (LOGIN, CREATEROLE, BYPASSRLS, not a superuser, like Neon's owner) and the databases `gront_lys` and `gront_lys_test`, both owned by it.
- **AC-3** (local env files): `.env.development` is committed and holds only values safe to publish: the local connection strings, a development only `BETTER_AUTH_SECRET` (labelled as such), `EMAIL_TRANSPORT=outbox` and the rest. `.env.development.local` and `.env.local` are git ignored and hold personal overrides. `.env.schema` has `@currentEnv=$APP_ENV` and `APP_ENV` defaults to `development`.
- **AC-4** (local tests): `pnpm test` runs every unit and integration test, and `pnpm e2e` every end to end test, against `gront_lys_test` on the compose Postgres, with no secret. Integration tests no longer skip locally.

Variables and boot
- **AC-5** (every variable declared): every variable the code reads from `process.env` or `import.meta.env` is declared in `.env.schema` with its type, whether it is required, and whether it is sensitive. A Vitest test lists the keys each Zod env schema in `@gront-lys/config/env` reads, plus the direct `process.env.X` reads in `apps` and `packages`, and fails on any key the schema does not declare. Platform keys (`NODE_ENV`, `PORT`, `CI`, `RAILWAY_*`) are on a short allow list in that test.
- **AC-6** (missing secret stops boot): starting web or worker with a required secret missing exits non zero before serving anything, and the error names the variable (varlock's check, then the existing Zod check).
- **AC-7** (`APP_ENV` values): `APP_ENV` is one of `development`, `staging`, `production`, replacing `local` and `preview` everywhere (Zod schema, `.env.schema`, CI, tests, the seed guard). The "Sentry required outside development" rule keeps working.

Images and deploys
- **AC-8** (one image, no build secrets): each app's Dockerfile builds from the repo root with no build arguments and no secrets. The same image runs in staging and production. The runtime image contains varlock, `.env.schema`, `.env.staging` and `.env.production`, and its start command is `varlock run -- node …`. `APP_ENV` (set in Railway) chooses which file loads.
- **AC-9** (Sentry at runtime): the browser bundle no longer reads `VITE_SENTRY_DSN` or `VITE_SENTRY_RELEASE`. The server hands the browser its DSN, environment and release in the first HTML response. The release comes from `RAILWAY_GIT_COMMIT_SHA` at runtime. `GIT_SHA` and `VITE_SENTRY_DSN` build args are gone.
- **AC-10** (Railway holds one secret): in each Railway environment, every service has exactly two variables set by hand: `APP_ENV` and `BWS_ACCESS_TOKEN` (that environment's read only machine account). Everything else comes from the committed env file or from Bitwarden.
- **AC-11** (migrations in one place): the web service's Railway pre deploy command runs the bundled migrate script (Drizzle's `migrate()` on the owner connection, then Graphile Worker's schema). The worker never migrates. If the migration fails, the deploy stops and the previous version keeps serving.
- **AC-12** (same commit everywhere): web and worker build from the same commit with no watch paths, so one merge redeploys both. Service settings live in committed `apps/web/railway.json` and `apps/worker/railway.json`.
- **AC-13** (health): the web service's Railway health check is `/api/health`; a new deploy that fails it never takes traffic. The worker has no health check and restarts on failure (`restartPolicyType` `ON_FAILURE`).
- **AC-14** (staging deploys itself, production does not): the Railway `staging` environment is connected to `main` with "Wait for CI" on, so it deploys only after the `check` job passes on that commit. The `production` environment is connected to `main` with automatic deploys off; you deploy by hand.

Data
- **AC-15** (database connections): every connection string is Neon's direct endpoint (no `-pooler` host) with `sslmode=require`. The three roles stay: `DATABASE_URL` (`gront_lys_app`), `DATABASE_URL_PLATFORM` (`gront_lys_platform`) and `DATABASE_URL_UNPOOLED` (`gront_lys_owner`). Pools: web app 5, web platform 2, worker owner 2, scripts 1.
- **AC-16** (staging data): Neon branch `staging` is a schema only child of `prod`, with its own passwords for all three roles, set right after it is created. It never holds a copy of production rows.
- **AC-17** (seeds): there is no base seed; migrations carry all reference data, and the first admin comes from `admin:create`. The demo seed (`db:seed`) stays idempotent, refuses `APP_ENV=production` with a clear message, and takes the demo accounts' password from `DEMO_PASSWORD` (`passord-for-utvikling` in `.env.development`, a Bitwarden secret in staging).
- **AC-18** (no helper scripts): nothing in the repo copies, pushes or rotates secrets, and no command takes an `--env` flag. Every environment's values are set in exactly two places: the committed varlock files, and Railway's two variables per service (Bitwarden holds the secrets the files point to). `scripts/` keeps only `legal-library.py` (it builds docs, not environments). The web image carries three bundled commands, `migrate`, `seed` and `admin-create`, that read the environment they run in. You run `admin-create` (the first system admin, spec 0008 AC-1) and the staging seed inside the Railway container with `railway ssh`. `auth:set-password` is removed: a person who forgets a password uses the reset flow, and until email is on, `admin-create` already replaces an existing admin's password. No staging or production secret is needed on your machine.

CI
- **AC-19** (one required check): `check.yml` runs on every pull request and every push to `main` on `ubuntu-latest`, with a `postgres:18` service on `127.0.0.1:54329` set up like compose. It runs Biome, Oxlint, typecheck, both web and worker builds, Vitest (unit and integration) and the e2e suite, using the committed `.env.development`. The repo has no GitHub Actions secrets or variables at all. A final job named `check` always runs and passes only if every job it needs passed or was skipped for a docs only change; branch protection on `main` requires that one job. A docs only change reports `check` as green.
- **AC-20** (no shared CI database): CI no longer touches the Neon `test` branch, the `neon-test-branch` concurrency group and the runner choice step are gone, and runs of different branches no longer wait on each other.

Network, email and security
- **AC-21** (region): both Railway environments run in EU West (Amsterdam). Every service that holds or processes personal data stays in the EU.
- **AC-22** (domains): until the product domain exists, staging and production use Railway's generated `*.up.railway.app` names, written into `.env.staging` and `.env.production` as `APP_URL` and `BETTER_AUTH_URL`. When the domain exists, production gets the bare names and staging gets `staging.` names, added in Railway and then Cloudflare as described in the runbook.
- **AC-23** (staging access): staging stays open while it is on a Railway name and holds only demo data. Once it is behind Cloudflare, it sits behind Cloudflare Access with a bypass for `/api/health` and `/api/email/events`.
- **AC-24** (email): staging runs `EMAIL_TRANSPORT=disabled`. Production follows spec 0009: `disabled` until the sending domain exists, then `mailjet`.
- **AC-25** (client IP): behind Railway's proxy, a request with a spoofed `x-forwarded-for` does not change the IP Better Auth rate limits on (the spec 0006 live check, now against Railway). The trusted header is set from what Railway's edge actually sends, checked on staging before production.

Operations
- **AC-26** (runbook): `docs/runbooks/bootstrap-environment.md` lists the exact one time steps per environment (Neon branch and role passwords, the Bitwarden project and machine account, the secrets table, the Railway services with their variables and settings, domains, first deploy, seed, first admin) and ends with a "check it worked" table that maps to these criteria. Someone can rebuild staging or production from it alone.
- **AC-27** (backups): before real school data, a `backup` Railway cron service in production runs nightly: `pg_dump` of `prod` on the owner connection, encrypted with `age` to a public key, uploaded to a separate Hetzner Object Storage bucket with a 35 day Object Lock. The runbook has a tested restore into a scratch Neon branch.
- **AC-28** (old setup retired): `deploy.yml`, `scripts/coolify-env.sh`, `scripts/github-secrets/`, `scripts/rotate-db-passwords.sh`, `scripts/admin-create.sh`, `scripts/set-password.sh`, `apps/web/scripts/set-password.ts` and the root scripts `db:rotate`, `secrets:github`, `secrets:coolify` and `auth:set-password` are removed; `admin:create` loses its `--env` flag and its wrapper; `rebuild-server.md` and `ci-runner.md` are removed; `secrets-manager.md` and `database-roles.md` describe the new layout. Spec 0001's replaced rows link here.

## Decision

**Chosen option**: Option 3: local development on Docker Postgres, and Railway staging and production built from the same image, with one Bitwarden project per deployed environment.

Development needs no secrets, CI needs no database secrets, and staging and production are two Railway environments of one project that differ only in `APP_ENV`, one token and their Neon branch.

**Implementation skills**: `varlock` (`dmno-dev/varlock`, `.claude/skills/varlock/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `neon-postgres-branches` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres-branches/`) · `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`) · `better-auth-security-best-practices` (`better-auth/skills`, `.claude/skills/better-auth-security-best-practices/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Environment design

**Environments**

| | development | staging | production |
|---|---|---|---|
| Runs on | your machine | Railway `staging`, EU West | Railway `production`, EU West |
| Database | compose `postgres:18`, `gront_lys` (tests: `gront_lys_test`) | Neon branch `staging`, schema only child of `prod`, demo data | Neon branch `prod` (the default branch) |
| Secrets from | none (`.env.development` is committed) | Bitwarden project `gront-lys-staging` | Bitwarden project `gront-lys-production` |
| Deploys | `pnpm dev` | by itself after `check` passes on `main` | by hand ("Deploy latest commit") |
| Email | `outbox` | `disabled` | `disabled`, then `mailjet` (spec 0009) |
| Sentry | off | on, environment `staging` | on, environment `production` |

**Railway services** (one project `gront-lys`, the same three services in each environment except `backup`)

| Service | Built from | Start command | Pre deploy | Public | Health check | Replicas |
|---|---|---|---|---|---|---|
| web | `apps/web/Dockerfile`, repo root | `varlock run -- node --enable-source-maps .output/server/index.mjs` | `varlock run -- node scripts/migrate.mjs` | yes | `/api/health` | 1 |
| worker | `apps/worker/Dockerfile`, repo root | `varlock run -- node --enable-source-maps dist/index.js` | none | no | none, restarts on failure | 1 |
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
| `DEMO_PASSWORD` | x (seed script) | | | yes | Bitwarden, staging only |
| `BACKUP_AGE_RECIPIENT`, `BACKUP_BUCKET`, `BACKUP_ENDPOINT` | | | x | no | `.env.production` |
| `BACKUP_ACCESS_KEY`, `BACKUP_SECRET_KEY` | | | x | yes | Bitwarden, production only |
| `TEST_DATABASE_URL`, `TEST_DATABASE_URL_PLATFORM`, `TEST_DATABASE_URL_UNPOOLED` | | | | no | `.env.development` only (local and CI tests) |

`OUTBOX_DIR` stays a development default. `RAILWAY_GIT_COMMIT_SHA` is Railway's own and feeds the Sentry release.

**Env file loading** (varlock, `@currentEnv=$APP_ENV`): `.env.schema` < `.env.local` < `.env.<APP_ENV>` < `.env.<APP_ENV>.local` < real environment. `.env.schema` declares every key with no value for anything that differs per environment, and `@initBitwarden(accessToken=$BWS_ACCESS_TOKEN)` with `BWS_ACCESS_TOKEN` required only when `APP_ENV` is `staging` or `production`. `.env.staging` and `.env.production` hold public values plus `bitwarden("<uuid>")` references; you create the secrets and hand back the ids.

**Value sourcing**

| Action | Value | Source |
|---|---|---|
| Any boot | which env file loads | `APP_ENV`, set in Railway (default `development`) |
| Any deployed boot | every secret | Bitwarden, via the uuid in `.env.<env>` and `BWS_ACCESS_TOKEN` |
| Local role passwords | `gront_lys_app`, `gront_lys_platform` passwords | the passwords inside `DATABASE_URL` and `DATABASE_URL_PLATFORM` in `.env.development`, parsed by the local setup step |
| Browser Sentry | DSN, environment, release | `SENTRY_DSN`, `APP_ENV`, `RAILWAY_GIT_COMMIT_SHA`, rendered by the server |
| Pre deploy migrate | owner connection | `DATABASE_URL_UNPOOLED` |
| Demo seed | demo account password | `DEMO_PASSWORD` |
| Staging deploy gate | CI result | the `check` job on that commit (Railway "Wait for CI") |
| Better Auth rate limit | client IP | the header Railway's edge sets, confirmed on staging (AC-25) |
| Backup | target, key, schedule | `BACKUP_*` variables, the `age` public key, the service's cron |

**Key invariants**
- No secret is ever committed. `.env.development` holds only values that work on `127.0.0.1` and nowhere else.
- No production row ever lands outside the `prod` branch (staging is schema only, CI and dev are local).
- Migrations run in exactly one place per deploy: web's pre deploy.
- A build never needs a secret; an image never knows its environment until it starts.
- Every variable the code reads is declared in `.env.schema` (AC-5's test).

**Security model**
- GDPR: personal data lives only in Neon Frankfurt (`prod`) and passes through Railway's EU West compute and Mailjet EU. Logs stay redacted by the pino logger, so Railway's log store holds no personal data. Railway joins the vendor list in the processing agreement and privacy page.
- Each environment's machine account can read only its own Bitwarden project. Your own machine holds no staging or production secret; admin work happens inside the container (AC-18).
- The three database roles and row level security are unchanged; only the connection endpoint changes.
- Staging carries only demo accounts, with a demo password that is not the public development one.

**Configuration required**
- `APP_ENV`: now `development`, `staging` or `production`.
- `BWS_ACCESS_TOKEN`: the environment's read only machine account token, set only in Railway.
- `DEMO_PASSWORD`: the demo accounts' password for `db:seed`.
- `BACKUP_*`: the backup target and its keys (AC-27).
- `TEST_DATABASE_URL*`: now plain local values in `.env.development`, not secrets.
- Retired: `VITE_SENTRY_DSN`, `GIT_SHA`, the `DEV_`, `TEST_` and `PROD_` keys in the old `gront-lys` Bitwarden project, every GitHub Actions secret and variable (including `RUNNER_STATUS_TOKEN` and `DEPLOY_ENABLED`), and the Coolify keys.

**Critical test scenarios**
- Fresh clone, Docker only, `pnpm dev`, sign in as a seeded account: verifies **AC-1**, **AC-2**, **AC-3**.
- `pnpm test` with the compose database runs the integration project instead of skipping it: verifies **AC-4**.
- Add `process.env.NEW_THING` without declaring it: the env test fails: verifies **AC-5**.
- Boot web on staging with one Bitwarden secret deleted: the deploy fails and the log names it: verifies **AC-6**, **AC-10**.
- Push a migration that fails on staging: pre deploy stops, the old version keeps serving: verifies **AC-11**.
- Merge to `main` with `check` red: staging does not deploy; with it green, staging deploys and production does not: verifies **AC-14**.
- Docs only pull request: `check` reports green: verifies **AC-19**.
- Spoofed `x-forwarded-for` against the staging sign in throttle: still throttled: verifies **AC-25**.
- Restore last night's backup into a scratch branch: verifies **AC-27**.

## Build plan

The project builds by Tracer Bullet. The thin thread here is "a commit goes from a laptop through CI to a running staging", so the first two milestones make that path real and the later ones thicken it. One pull request per milestone.

**Milestone 1: local development and CI (one PR)**
1. `docker-compose.yml` with `postgres:18` on `127.0.0.1:54329` and the init script for the owner role and both databases, satisfies **AC-2**
2. `.env.schema` gains `@currentEnv=$APP_ENV`; `APP_ENV` becomes `development | staging | production` everywhere; add `.env.development`; git ignore `.env.local` and `.env.*.local`; the Bitwarden plugin needs a token only outside development, satisfies **AC-3**, **AC-7**
3. A `db:setup` step (`packages/db/src/scripts/local-roles.ts`) that, only when `APP_ENV=development`, sets the app and platform role passwords from their connection strings, for both databases; `pnpm dev` runs i18n compile, migrate, worker schema and this step before starting web and worker, satisfies **AC-1**
4. Point `TEST_DATABASE_URL*` at `gront_lys_test`, add `pnpm db:migrate:test` to the test path, drop the uuidv7 shim notes, satisfies **AC-4**
5. The env declaration test, satisfies **AC-5**, **AC-6**
6. Rewrite `check.yml`: `ubuntu-latest`, the Postgres service (a step runs the same init SQL as compose, since a service container starts before checkout), no secrets, builds of web and worker, e2e, and the final `check` job; remove the runner choice and the Neon queue, satisfies **AC-19**, **AC-20**

**Milestone 2: images that run anywhere (one PR)**
7. Runtime Sentry config for the browser from the server, release from `RAILWAY_GIT_COMMIT_SHA`; drop the build args, satisfies **AC-9**
8. Bundle `migrate`, `seed` and `admin-create` into the web image (esbuild, as the worker's `build.mjs` does); migrate uses Drizzle's `migrate()` plus the worker schema; seed reads `DEMO_PASSWORD`, satisfies **AC-11**, **AC-17**, **AC-18**
9. Dockerfiles: varlock and the env files in the runtime stage, `varlock run --` start commands, no build args; `apps/web/railway.json` and `apps/worker/railway.json` (Dockerfile path, pre deploy, health check, restart policy, no watch paths), satisfies **AC-8**, **AC-12**, **AC-13**
10. Pool sizes to AC-15's numbers; direct endpoints documented; `.env.staging` and `.env.production` with public values and placeholder `bitwarden("…")` references, satisfies **AC-15**, **AC-10**
11. `docs/runbooks/bootstrap-environment.md` with the per environment steps and the check table, satisfies **AC-26**

**Milestone 3: staging up (runbook run, small PR for the real uuids and hostnames)**
12. Neon `staging` branch (schema only from `prod`), its role passwords; Bitwarden `gront-lys-staging` project and read only machine account; you create the secrets and send back the ids; Railway project, `staging` environment in EU West, web and worker with `APP_ENV` and `BWS_ACCESS_TOKEN`, "Wait for CI" on; first deploy; demo seed through `railway ssh`, satisfies **AC-14**, **AC-16**, **AC-21**, **AC-22**, **AC-23**, **AC-24**
13. Set Better Auth's trusted IP header from what Railway sends and run the spoof check, satisfies **AC-25**
14. Walk the check table on staging and fix the runbook to match what happened, satisfies **AC-26**

**Milestone 4: production up and the old setup retired (one PR, plus your clicks)**
15. Bitwarden `gront-lys-production`, rotate the `prod` role passwords into it, Railway `production` environment with automatic deploys off, first manual deploy, `admin:create` through `railway ssh`, check table, satisfies **AC-10**, **AC-14**, **AC-18**
16. Remove `deploy.yml`, every script AC-18 and AC-28 name and their root scripts (update spec 0006 AC-9 and spec 0008 AC-1 to match), `rebuild-server.md`, `ci-runner.md`; rewrite `secrets-manager.md` and `database-roles.md`; mark spec 0001's replaced rows; you turn on branch protection, shut down Coolify and the Hetzner server, and retire the old Bitwarden project, the Neon `dev` and `test` branches and the GitHub secrets yourself, satisfies **AC-28**

**Milestone 5: backups (before real school data)**
17. `ops/backup/Dockerfile` and `backup.sh`, the Hetzner bucket with Object Lock (your clicks), the `backup` cron service in production, a restore drill written into the runbook, satisfies **AC-27**

## Migration plan

**Strategy**: strangler. Staging comes up on Railway beside the running Coolify production, production moves only after staging passes its check table, and the old setup is removed only after production on Railway passes its own.
**Phases**:
1. Milestones 1 and 2 merge while Coolify keeps running; `deploy.yml` stays (and `DEPLOY_ENABLED` decides, as today).
2. Staging on Railway, checked.
3. Production on Railway against the same Neon `prod` branch with fresh role passwords; Coolify's copy stops working the moment the passwords rotate, which is fine because production holds no schools yet.
4. Retire the old setup.
**Rollback**: until phase 4, setting the old passwords back in Coolify and redeploying returns production to Hetzner. Data never moves (it stays in Neon `prod`), so no rollback touches data.
**Risks**: the Bitwarden plugin may insist on a token in development (then the token item gets a dev default of empty and the plugin init moves behind the environment check); Railway's edge header for the client IP may differ from what Better Auth reads (AC-25 catches it on staging).

## Consequences

**Positive**:
- Development and CI need no secrets, no keyring and no network database; a fresh clone works with Docker alone.
- CI runs stop queueing on one shared Neon branch and stop cancelling each other; the self hosted runner is no longer needed.
- No server to patch, firewall or rebuild; Railway runs the containers, restarts them and keeps the previous version serving when a deploy fails.
- Staging is a real rehearsal: the same image, the same Neon setup, the same secrets path as production.
- A leaked Railway account exposes one token per environment, which you revoke in Bitwarden.

**Negative / tradeoffs**:
- Railway bills by use. Two environments with web and worker cost more than one Hetzner box with Coolify, and the bill moves with load.
- Railway (a US company) joins the vendor list. Compute stays in EU West, but the processing agreement and privacy page must name it and rely on standard contractual clauses or the EU US Data Privacy Framework.
- Local Postgres is not Neon: no pooler, no scale to zero, no branching. A Neon specific problem now shows up first on staging.
- No per PR previews; staging is the one shared place to try a change, so two branches cannot be tried on a real host at once.
- Admin work in staging and production happens through `railway ssh`, which needs the Railway CLI and an account with access.
- Password rotation and secret syncing lose their scripts: rotation becomes a runbook step (reset in Neon, update the Bitwarden secret, redeploy), and there is nothing to sync any more.
- `auth:set-password` goes away, so a forgotten password needs the reset email; while email is off, only an admin's password can be reset (through `admin-create`).

**Neutral**:
- Spec 0001's Hosting, Code and CI, Environments, Secrets and Backups rows are replaced; the evidence storage row (Hetzner Object Storage) and the Umami row stay as written, decided again only if their features need it.
- The connection variable names stay the same even though nothing is pooled any more, to avoid churn across code, tests and scripts.
- `AGENTS.md` (Commands, Rules on env, Tooling CI line) and the nested `apps/web` and `packages/db` context files change; `/sync` owns those edits.

## Follow-up

- [ ] Kasper: create the Bitwarden projects, machine accounts and secrets (Milestones 3 and 4) and send back the uuids.
- [ ] Kasper: buy the product domain; then add Cloudflare, the `staging.` names and Cloudflare Access (AC-22, AC-23).
- [ ] Update the privacy page and processing agreement vendor list: Railway in, Hetzner compute out.
- [ ] Decide Umami's home when #36 comes up (it was planned on Coolify).
- [ ] Spec 0006's owed live checks run against Railway now (AC-25 covers the spoofed header one).
- [ ] Add a scope row for this work so `/develop` can track the milestones (offered after confirmation).
