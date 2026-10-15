# 0012. Rationale: local only development, and Railway staging and production

The decision record behind [index.md](index.md). `/develop` reads `index.md`; this file is for people.

## Context

Spec 0001 set up three environments: local runs against your own Neon `dev` branch, production runs as two containers on Coolify on one Hetzner server, and a preview per pull request was planned on the same server. Secrets live in one Bitwarden Secrets Manager project, `gront-lys`, with `DEV_`, `TEST_` and `PROD_` prefixes, read by varlock through a token in your login keyring, and copied by scripts into GitHub Actions secrets and Coolify. CI runs on your self hosted runner `kasper-pc` when it is online, against one shared Neon `test` branch.

That setup works, but it costs you in four places. Every local command and test run needs the keyring token and a network database that scales to zero, so a cloud session or a fresh machine cannot run the integration tests at all without extra setup. CI runs queue behind each other on the one `test` branch, a newer run cancels a waiting one, and GitHub's own runners are slow and flaky against Frankfurt, which is why the self hosted runner exists. Production depends on a server you patch, firewall and rebuild yourself, and Coolify shares that box. And there is no staging: nothing runs the real image on a real host between a merge and production; the planned previews were never built.

You run another project (Office & Off) on a model that avoids these: development on your machine only, and Railway staging and production, each with its own data and its own secrets, read at runtime from Bitwarden. You asked to move Grønt Lys to that model, adapted to this stack. Production holds no real schools yet, so the move carries no data risk today; it gets harder once schools sign up.

Two constraints from the project stay fixed. GDPR by design: no real personal data outside production, every service that holds or processes it in the EU. And the database's three roles with row level security, which keep one school's data invisible to another; they are a security boundary, not a hosting detail.

## Options considered

### Option 1: Keep Coolify, fix development and CI only

Leave production on Coolify and Hetzner. Move development and CI to a Docker Postgres, as in the chosen option, and keep the current deploy workflow.

**Pros**:
- The cheapest to run: one server at a fixed price.
- Fixes the two biggest daily pains (secrets in development, the CI queue) with the least change.

**Cons**:
- Still no staging; adding one means a second app pair on the same box, sharing CPU with production.
- You still operate the server: patches, firewall, Coolify updates, rebuilds.
- Secrets still get copied into Coolify and GitHub by scripts, so two copies can drift.

### Option 2: Railway, but keep Neon for development and the shared CI branch

Move staging and production to Railway, but keep the Neon `dev` branch for local work and the Neon `test` branch for CI.

**Pros**:
- Development runs against real Neon, so Neon specific behaviour shows up early.
- Less change to tests and CI.

**Cons**:
- Keeps every development and CI pain: the keyring token, scale to zero waits, the queue, the flaky GitHub runners.
- Integration tests still cannot run in a cloud session without secrets.

### Option 3: Local development on Docker Postgres, Railway staging and production, Bitwarden per environment

The model you asked for, adapted: development and CI on Postgres 18 in Docker with committed, harmless values; staging and production as two Railway environments built from the same Dockerfile and commit; one Bitwarden project and read only machine account per deployed environment; no Turborepo.

**Pros**:
- No secrets in development or CI; a fresh clone works with Docker alone.
- A real staging that runs the same commit, Dockerfile and secrets path production will run.
- No server to operate.
- Each environment's secrets are separate, read at runtime, never copied.

**Cons**:
- Usage billing, higher than one Hetzner box.
- A new US parent vendor on the processing list.
- Local Postgres hides Neon specific behaviour until staging.

### Option 4: Option 3 plus Turborepo

The same, plus Turborepo as the task runner.

**Pros**:
- Cached builds and tests, mostly useful in CI.
- Matches the other project's layout.

**Cons**:
- The repo is already a pnpm workspace monorepo with `apps/` and `packages/`; Turborepo would add a config and a tool for two apps and six packages, where `pnpm --filter` already orders the work.
- Spec 0001 chose "no task runner" on purpose.

## Rationale

Option 3 is the only one that fixes all four costs in Context at once. Option 1 fixes development and CI but leaves you running a server and without staging, which matters more as schools arrive. Option 2 moves the hosting but keeps every daily development pain. Option 4 adds a tool without a problem it solves at this size; you chose to leave it out, and that matches spec 0001.

Several parts of your model did not fit this project as written, and the spec adapts them:

1. **Staging as a child of production** would copy production rows, which breaks "no real personal data outside production" once schools exist. A schema only child avoids that but carries no migration history (Drizzle and Graphile Worker record applied migrations as rows), so the first deploy would try to create every table again. Since `production` holds no personal data today, staging is created once now as a normal child, with any copied rows deleted before the demo seed. A later rebuild uses a schema only child plus a copy of just the two history tables. A Neon child also copies the parent's role passwords, so staging gets its own right after it is created, and `db:setup` sets the app and platform ones from staging's own secrets.

   The cross check also showed that **Railway cannot promote one image** from staging to production: each environment builds from git, and "Deploy latest commit" would build whatever `main` is at that moment. Production therefore follows a `production` branch that you move to a commit staging already runs. The runner up was building once in GitHub Actions and pulling that image in both environments; it is truer to "one image", but Railway would then need a registry credential, a second secret outside Bitwarden.
2. **Direct connections only** is fine at this scale, but the three roles stay. All three use direct strings with small pools. The variable names stay (`DATABASE_URL_UNPOOLED` is still true, and renaming would touch many files for no gain).
3. **Builds need no secrets**: the browser's Sentry DSN was baked into the bundle at build time. It now comes from the server at runtime, so the build is the same for both environments.
4. **Health checks on every public service**: only web is public. The worker has no port, so it gets a restart policy instead of a health check.
5. **A base seed identical in staging and production** would be empty here: reference data is in migrations and the first admin comes from `admin:create`. The spec says so instead of inventing one.
6. **`.env.local` for personal overrides**: varlock loads `.env.<env>` after `.env.local`, so `.env.local` cannot override `.env.development`. Personal overrides go in `.env.development.local` (`.env.local` stays git ignored for anything that applies to every environment).
7. **Cloudflare Access on staging** needs a domain behind Cloudflare, which does not exist yet. Staging stays open on its Railway name (it holds only demo data) and gets Access, with a bypass for the Mailjet webhook and the health check, once the domain exists. The web app is also the API host, so the bypass is by path, not by host.
8. **Railway's private network and binding to `::`** are not needed: web and worker talk only through Postgres.
9. **One token per service**: each environment has one machine account, so every service in an environment holds the same token. A per service account would add three machine accounts for no gain in isolation, since every service reads the database secret anyway.
10. **Helper scripts go.** The repo grew shell and Node scripts that rotate passwords, push secrets to GitHub and Coolify, and pick an environment by `--env` flag with your personal token. You asked for none of that: values live in varlock files and Railway, and Bitwarden holds the secrets. The one setup command (`db:setup`) sets the app and platform role passwords from each environment's own connection strings, so rotating them is "change it in Bitwarden, redeploy"; only the owner password is reset in the Neon console. `admin-create` stays as one bundled command inside the image, because production has no other way to get its first system admin while email is off (spec 0008); `auth:set-password` goes, since the reset flow covers it. The runner up was keeping a personal write token on your machine for these scripts; you chose to keep production secrets off it.

**A simpler alternative** was Railway's own per environment variables: put every value straight into Railway, with Bitwarden as a copy kept outside the runtime path. It drops varlock and the plugin from the image and makes Bitwarden's uptime irrelevant at runtime. It loses the property you asked for: one source of truth that nothing copies. Two copies drift, a rotation becomes two edits, and Railway would hold every secret instead of one token. Bitwarden at runtime keeps one home per value, and AC-6 makes a Bitwarden failure loud.

The other choices follow from your answers: Amsterdam is the Railway region closest to Neon Frankfurt and keeps compute in the EU; CI on a Postgres container ends the shared test branch, and with it the reason for `kasper-pc`; staging email stays `disabled` until the sending domain exists; admin scripts run inside the container with `railway ssh`; previews are dropped in favour of staging; the nightly backup becomes a small Railway cron service that writes to a Hetzner bucket, so the copy still lives outside both Railway and Neon; the Hetzner server is shut down once production on Railway passes its checks.

The migration follows the strangler pattern: staging comes up beside the running Coolify production, production moves after staging passes, and the old setup goes last. Data never moves, because Neon `production` stays the production database throughout.
