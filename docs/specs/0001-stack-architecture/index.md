# 0001. Stack and architecture for Faglig leder

**Date**: 2026-09-25
**Status**: Accepted (hosting, CI, environments and secrets replaced by [spec 0012](../0012-local-dev-railway-environments/index.md))

## Summary

This spec picks the whole technical foundation for the new Faglig leder: a TypeScript app built with TanStack Start, stored in Neon Postgres in Frankfurt, and run with Coolify on one Hetzner server in Germany, with a separate worker process for scheduled checks, email and PDFs. Everything that holds personal data stays in the EU, which the GDPR promise in the scope requires, and the whole setup costs roughly €40 to €60 a month. The stack favors few moving parts that one person can run, with the database doing double duty as the job queue and the live update channel. When you build, you install only what Slice 1 needs; each later feature adds its own pieces from the table below.

## Decision

**Chosen option**: Option 1: TanStack Start monorepo on Coolify and Hetzner, with Neon Postgres

One TypeScript codebase in a pnpm workspace, shipped as two containers (web and worker) on a Coolify managed Hetzner VPS in Germany, backed by Neon Postgres in Frankfurt, with self hosted Better Auth, Graphile Worker, Server Sent Events over Postgres LISTEN/NOTIFY, Mailjet for email (spec 0009 replaced Amazon SES), Playwright PDFs, and Hetzner Object Storage with Object Lock for evidence.

**Implementation skills**: `tanstack-start`, `tanstack-router`, `tanstack-query`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `better-auth-best-practices`, `better-auth-security-best-practices`, `email-and-password-best-practices`, `organization-best-practices`, `two-factor-authentication-best-practices` (`better-auth/skills`, `.claude/skills/`) · `neon-postgres`, `neon-postgres-branches` (`neondatabase/agent-skills`, `.claude/skills/`) · `shadcn` (user level skill)

Where a skill and this spec disagree, this spec wins for the choices it records. Known conflicts: the `tanstack-start` skill describes the older Vinxi based setup and "RC" status, so check its build and config advice against current TanStack docs. The Neon skills are only for Postgres and branching; Neon's own `neon` and `neon-auth` skills were left out on purpose because they steer toward Managed Better Auth and Neon Object Storage, which this spec rejects.

Scope boundaries: the data model and tenancy (spec for scope feature #3), the permission model (#5), the case model (#4) and the design system (#6) each get their own spec. This spec fixes only the tools and the runtime shape they build on.

## Proposed stack

"Installed" says when the piece enters the codebase: **scaffold** (feature #1), **Slice 1** (features #7, #8), or the named later feature. Nothing is installed before the feature that needs it.

| Layer | Choice | Reason | Installed |
|---|---|---|---|
| Architecture | Modular monolith: one web app plus one worker process, sharing domain packages | One person can build, debug and deploy it; modules keep cases, people and planning apart without network hops | scaffold |
| Language | TypeScript (strict), end to end | One language for UI, server, jobs and shared validation | scaffold |
| Runtime | Node.js 24 LTS | Most compatible with Chromium, Graphile Worker and Drizzle; the current long term support line | scaffold |
| Package manager | pnpm workspaces | Strict dependency isolation, and workspaces fit the monorepo | scaffold |
| Framework | TanStack Start (React, server rendering, server functions), Node server output | Type safe routes and server functions end to end; pairs with TanStack Form and Query | scaffold |
| Data fetching and cache | TanStack Query, integrated with the router | Lets a live update event invalidate exactly the inbox or case it touches | Slice 1 |
| Primary database | Neon Postgres, region `aws-eu-central-1` (Frankfurt), newest Postgres major Neon offers at project creation | Relational data with strict constraints, point in time restore, and a branch per preview | scaffold |
| ORM and migrations | Drizzle ORM with `drizzle-kit`, driver `pg` (node-postgres over TCP) | SQL shaped queries, easy raw SQL where tenancy or reports need it; TCP suits a long running server | scaffold |
| Validation | Zod 4 | One schema shared by forms, server functions and the env check | scaffold |
| Auth | Better Auth library, self hosted, tables in Neon; database sessions in httpOnly cookies | EU residency, TOTP two factor and step up available as plugins you control | Slice 1 (#7); two factor #12 |
| Background jobs and schedules | Graphile Worker in the worker process, on Neon's direct connection | Jobs are queued in the same transaction as the change; cron built in; no extra service | Slice 1 (#7) |
| Live updates | Server Sent Events from the web process, fed by Postgres LISTEN/NOTIFY | Server to browser push with no extra service; the browser refetches, so permission checks stay in one place | #32 |
| Email | Mailjet (EU company and data) via `node-mailjet`; templates in React Email. Replaced Amazon SES, see [spec 0009](../0009-transactional-email/index.md) | One EU vendor and no AWS account just for email | #9 |
| PDF generation | Playwright headless Chromium in the worker | Reuses React print components and self hosted fonts; correct æ, ø, å | #33 |
| Evidence and file storage | Hetzner Object Storage (same German location as the VPS), via `@aws-sdk/client-s3`; evidence bucket with Object Lock in compliance mode; SHA-256 of every archived file stored in Postgres | Nobody, including you, can change or delete an archived file before its retention date; the hash proves it is untouched | #33 |
| UI components | shadcn/ui on Base UI primitives, Tailwind CSS v4 | Accessible primitives you own in the repo; keyboard and focus behavior support WCAG 2.1 AA | #6 |
| Forms | TanStack Form with Zod schemas | Type safe, one save per section, same schema validated again on the server | Slice 1 |
| UI strings | Paraglide JS (inlang), bokmål `nb` only for now | Every string is a typed message; a missing key fails the build | scaffold |
| Dates and time zones | `date-fns` v4 with `@date-fns/tz`; business rules in `Europe/Oslo` | The four day rule and deadlines are Norwegian calendar days, not UTC days | Slice 1 |
| Search | Postgres full text search | No search engine to run until the database cannot keep up | #26 |
| Error monitoring | Sentry, EU data region, free tier, in web (browser and server) and worker; Sentry Crons and an uptime check | Catches errors in all three places; keeps watching when the VPS itself is down | scaffold (DSN optional locally) |
| Logging | `pino` JSON logs to stdout, collected by Coolify | Structured, cheap, no extra service | scaffold |
| Usage stats | Umami, self hosted on Coolify with its own Postgres container | Cookieless, so no banner; stats never touch the customer database | #36 |
| Hosting | **Replaced by [spec 0012](../0012-local-dev-railway-environments/index.md).** Coolify (self hosted on the same VPS) on one Hetzner VPS in Nuremberg or Falkenstein, about 4 vCPU and 8 GB RAM | A few milliseconds from Neon Frankfurt; one bill; Coolify handles TLS, env vars and deploys | scaffold |
| Code and CI | **Replaced by [spec 0012](../0012-local-dev-railway-environments/index.md).** GitHub, GitHub Actions; images pushed to GHCR (GitHub's container registry) | Production runs the exact image CI tested; builds do not load the live server | scaffold |
| Environments | **Replaced by [spec 0012](../0012-local-dev-railway-environments/index.md).** Local (your own Neon branch), a preview per pull request (its own Neon branch from a fake data base branch), production | Every change meets a real database before production, without real personal data outside production | scaffold (local, prod); previews after #2 |
| Secrets | **Replaced by [spec 0012](../0012-local-dev-railway-environments/index.md).** Bitwarden Secrets Manager is the one home for every secret: Varlock reads it locally (a committed `.env.schema` names every variable and fetches the secret ones when a command starts), and scripts push copies into Coolify env vars (production, and previews once they exist) and GitHub Actions secrets (CI); validated by a Zod schema at startup | No secret sits in a plain file on your disk, no master password prompt blocks hooks or scripts, and the schema documents every variable in one place; a missing variable still stops the process at boot, not at first use | scaffold; Varlock during #3; Secrets Manager on 2026-09-30 |
| Backups | Neon point in time restore plus a nightly `pg_dump`, encrypted with `age`, stored in a separate Hetzner bucket with a 35 day Object Lock | A copy you control even if Neon itself fails; the server holds only the public key | before real school data |

## Runtime shape

What `/develop` builds against. Each item is a rule the scaffold and later features keep.

**Repository layout** (pnpm workspace; create a package only when its first feature needs it):

| Path | Holds | Created |
|---|---|---|
| `apps/web` | TanStack Start app: routes, server functions, the SSE endpoint, the Better Auth handler, public pages | scaffold |
| `apps/worker` | Graphile Worker runner, task files, cron list, PDF rendering | scaffold (empty runner that boots) |
| `packages/db` | Drizzle schema, SQL migrations, the two database clients (pooled and direct) | scaffold |
| `packages/core` | Domain modules (cases, people, planning, quality, evidence) with business rules; no framework imports | Slice 1 |
| `packages/ui` | shadcn/ui components, print components shared with the PDF renderer | #6 |
| `packages/i18n` | Paraglide project and `nb` messages | scaffold |
| `packages/email` | React Email templates | #9 |
| `packages/config` | Shared `tsconfig`, env schema helpers | scaffold |

**Processes and connections**:
- **web** and **worker** are two containers built from the same repo. Both import `packages/core` and `packages/db`.
- **Pooled connection** (`DATABASE_URL`, Neon's PgBouncer endpoint): every normal query from web and worker.
- **Direct connection** (`DATABASE_URL_UNPOOLED`): Graphile Worker, the web process's single LISTEN connection, migrations and backups. Never used for ordinary queries.
- The pooled client (`pg` Pool) uses `max: 10` per process. Never give queries a `name` on the pooled client (named prepared statements and PgBouncer transaction mode do not mix).
- Graphile Worker runs with `concurrency: 5` and its own direct pool of `maxPoolSize: 7`. Direct connections in total (worker 7, web LISTEN 1, migrations 1, backup 1) stay well under the `max_connections` of the Neon compute size; check that number when picking the plan.
- Production Neon compute has scale to zero turned off (the worker keeps it awake anyway, and it avoids cold starts). Preview and dev branches may scale to zero, so `packages/db` retries a failed first connection up to 3 times with backoff (a growing pause between tries).

**API shape**:
- All app reads and writes are TanStack Start server functions. There is no public REST or GraphQL API.
- Plain server routes exist only for: `/api/auth/*` (Better Auth), `/api/events` (SSE), `/api/health` (liveness for Coolify and the Sentry uptime check), and later provider webhooks (for example Mailjet events at `/api/email/events` in #9).
- Every server function validates its input with a Zod schema and runs the permission check defined by spec #5 before touching data.

**Live updates** (feature #32 builds this; the shape is fixed now):
- A write that other people should see calls `pg_notify('school_events', payload)` inside the same transaction, so the event is sent only if the write commits.
- The payload carries only IDs and a kind (`{ schoolId, kind, entityId }`), never names or text, and stays well under Postgres's 8000 byte limit.
- The web process holds one LISTEN connection, fans events out in memory to the SSE streams of users signed in to that school, and sends a keepalive comment every 25 seconds.
- If the LISTEN connection drops, it reconnects with backoff (capped at 30 seconds), then sends every open stream a "refetch" event so no change is missed. If it stays down for more than 60 seconds, it reports an error to Sentry.
- The browser reacts by invalidating the matching TanStack Query keys and refetching through normal permission checked server functions. Events are not stored; on reconnect the browser refetches its open views.
- This works because there is exactly one web process. Running a second web instance later still works (each instance listens), but the rule "one LISTEN connection per web process" stays.

**Jobs and schedules**:
- Every side effect that can fail or is slow (email, PDF rendering, digests, deadline checks, backups) runs as a Graphile Worker task, queued in the same transaction as the change that causes it.
- Tasks are idempotent (safe to run twice) and keyed with Graphile's `jobKey` where a duplicate would be wrong.
- Each cron task records its last successful run in the database (so the app can show "last checked", an open question in the domain research) and reports a Sentry Crons check in.
- Heavy tasks run on named serial queues (Graphile's `queueName`, one job at a time) so they never crowd out deadline checks and email: PDF renders on `pdf`, the nightly dump on `backup` with low priority and a 30 minute timeout.

**PDF rendering** (feature #33):
- The worker renders React print components from `packages/ui` to HTML on the server, loads it with `page.setContent`, and calls `page.pdf`. It does not browse to the web app, so no service login is needed.
- Fonts are self hosted files bundled into the worker image.
- After upload, the SHA-256 of the file, its object key, version ID, size and time are written to Postgres in the same append only record as the archive event.

**Evidence storage** (feature #33):
- The evidence bucket is created with Object Lock enabled (it can only be turned on when the bucket is created) and a default retention in **compliance** mode, which nobody can shorten or remove early.
- The retention period is set by #33's spec. No real school evidence is written before that default retention is in place.
- The backup bucket is a separate bucket, also created with Object Lock, with a 35 day compliance retention and a lifecycle rule that deletes dumps after they expire.

**Email** (feature #9):
- Sent only from worker tasks, never inline in a request.
- `EMAIL_TRANSPORT=mailjet` in production once the sending domain exists; `outbox` in dev and test, `disabled` in previews (spec 0006 and spec 0009).

**Dates**:
- The database stores instants as `timestamptz` (UTC) and calendar dates as `date`.
- Any rule about days (the four day rule, deadlines, "overdue") is computed in `Europe/Oslo` through one shared date module in `packages/core`.

**Migrations and deploys**:
- `drizzle-kit generate` writes SQL migration files that are committed and reviewed.
- **Replaced by [spec 0012](../0012-local-dev-railway-environments/index.md).** Deploy order in the GitHub Actions workflow on `main`: build and push the web and worker images to GHCR, run migrations against `DATABASE_URL_UNPOOLED`, then call Coolify's deploy webhook for both apps.
- **Replaced by [spec 0012](../0012-local-dev-railway-environments/index.md).** Each step fails fast: if the image build or the migration exits with an error, the workflow stops and neither Coolify webhook is called.
- Migrations must be backward compatible with the previous release (expand, then contract in a later release), because the old containers keep serving for a few seconds after the migration.
- **Replaced by [spec 0012](../0012-local-dev-railway-environments/index.md).** Previews use Coolify's pull request previews, built on the VPS from the branch, against a Neon branch created by a GitHub Action from a `preview-base` branch that holds schema plus fake data only. At most two previews run at once. A second workflow deletes the PR's Neon branch when the PR is closed or merged.
- **Replaced by [spec 0012](../0012-local-dev-railway-environments/index.md).** Coolify memory limits: web 1 GB, worker 2 GB (Chromium), each preview 768 MB.

**Security baseline**:
- Sessions: Better Auth database sessions, cookies `httpOnly`, `Secure`, `SameSite=Lax`. Better Auth's built in rate limiter uses database storage.
- Headers: HSTS, a strict Content Security Policy that allows only your own origin, the Umami host and the Sentry EU ingest host, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `frame-ancestors 'none'`.
- CSP nonce: TanStack Start puts small inline scripts in each server rendered page. A fresh random nonce is made per request and written both into the `script-src 'nonce-…'` header and onto those inline scripts. No `unsafe-inline`.
- Server: a Hetzner Cloud Firewall allows only ports 22, 80 and 443; SSH accepts keys only, with root password login off; `unattended-upgrades` applies security patches; Coolify is updated monthly.
- Storage keys: separate Hetzner Object Storage credentials for the app (evidence bucket, read and write) and for backups; neither can remove Object Lock.
- Backup key: the `age` private key lives in your password manager (the Bitwarden vault, not Secrets Manager) plus one offline copy (printed or on a USB stick). Only you hold it, and the quarterly restore test proves it still works.
- No third party scripts, fonts or trackers load from anywhere else.
- Sentry: `sendDefaultPii` off, request bodies and form fields scrubbed before sending, session replay off.
- Logs never include request bodies or free text fields.

**Domains** (names to be picked, see Follow-up): the landing, privacy and terms pages and the app are served by the same `apps/web` (public routes are server rendered for SEO; everything else sits behind sign in). Umami gets its own subdomain.

**Secrets** (Varlock + Bitwarden Secrets Manager, setup in [the runbook](../../runbooks/secrets-manager.md)). **Replaced by [spec 0012](../0012-local-dev-railway-environments/index.md).** The layout, the keyring token, the copies in CI and Coolify, and `db:rotate` below are history:
- Layout: one Secrets Manager project, `gront-lys`, read and written by one machine account (a non human login with its own access token), also `gront-lys`. Each key is the env var name with the environment as a prefix: `DEV_`, `TEST_` or `PROD_` (so `DEV_DATABASE_URL` becomes `DATABASE_URL` locally). Deploy keys (`COOLIFY_TOKEN`, `COOLIFY_WEBHOOK_WEB`, `COOLIFY_WEBHOOK_WORKER`, `COOLIFY_CLI_TOKEN`) carry no prefix.
- One time setup per machine: install the `bws` CLI and store the machine account's access token in the login keyring under `service bws account gront-lys`. Nothing else asks for a password, so Git hooks, editor test runners and scripts run without a prompt.
- The committed `.env.schema` lists every variable. It loads `@varlock/bitwarden-plugin` with the token from `secret-tool lookup service bws account gront-lys`, and each secret value is `bitwarden("<secret id>")` with its key in a comment above it (the plugin looks secrets up by id only). No `.env` or `.env.example` files.
- Every root script that needs env runs through `varlock run -- <cmd>` (`dev`, `dev:web`, `dev:worker`, `test`, `test:watch`, and every `db:` script). Package scripts read plain `process.env`.
- CI and Coolify do not use Varlock. They hold copies, and the two sets differ. `pnpm secrets:github` pushes the keys listed in `scripts/github-secrets/.env.schema` to GitHub Actions secrets: the three `TEST_DATABASE_URL*` keys, the three Coolify deploy keys, and two `PROD_` keys renamed (`PROD_DATABASE_URL_UNPOOLED` as `DATABASE_URL_UNPOOLED`, `PROD_SENTRY_DSN` as `VITE_SENTRY_DSN`). `pnpm secrets:coolify` writes the `PROD_` keys named in `scripts/coolify-env.sh` (without the prefix) into both Coolify apps and redeploys them. The `check` and `deploy` workflows call `vitest` and the `@gront-lys/db` package scripts directly, skipping the Varlock wrapped root scripts.
- `pnpm db:rotate test|dev|prod` finds secrets by key, saves the new connection strings in Secrets Manager first, then updates the database, so running it again fixes a half finished rotation. What it pushes depends on the branch: `dev` pushes nothing, `test` pushes GitHub's copies, and `prod` runs the Coolify sync (a redeploy) and then GitHub's. If a key has no secret yet, it creates one, and a new secret has a new id: update that id in `.env.schema` (or the GitHub schema) before the next run.
- A new variable goes into the Zod env schema in `packages/config` and into `.env.schema` in the same change. For a secret: create it in `gront-lys` with the right prefix, mark it `@sensitive` in `.env.schema` and point it at the secret's id. Then add it to whichever copy needs it (the GitHub schema, or the key list in `scripts/coolify-env.sh`) and run the matching push.

**Configuration required** (the Zod env schema in `packages/config` and the committed `.env.schema` grow together as each feature lands; the scaffold needs only the first block):
- Scaffold: `APP_ENV` (`local` | `preview` | `production`), `APP_URL`, `LOG_LEVEL`, `DATABASE_URL`, `DATABASE_URL_PLATFORM` (added by spec 0002), `DATABASE_URL_UNPOOLED`, `SENTRY_DSN` (optional locally), `VITE_SENTRY_DSN`
- Slice 1: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`
- #9: `EMAIL_TRANSPORT`, `EMAIL_FROM`, `MAILJET_API_KEY`, `MAILJET_API_SECRET`, `MAILJET_WEBHOOK_SECRET` (spec 0009; the SES variables are never added)
- #33: `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET_EVIDENCE`
- Backups: `S3_BUCKET_BACKUPS`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_AGE_RECIPIENT` (public key only)
- #36: `VITE_UMAMI_SRC`, `VITE_UMAMI_WEBSITE_ID`
- CI only: `NEON_API_KEY`, `NEON_PROJECT_ID`, `COOLIFY_WEBHOOK_WEB`, `COOLIFY_WEBHOOK_WORKER`, `COOLIFY_TOKEN`, `SENTRY_AUTH_TOKEN`

## Consequences

**Positive**:
- Every service that holds personal data runs in an EU region (Neon Frankfurt, Hetzner Germany, Mailjet EU, Sentry EU), which gives the GDPR data residency answer the scope asks for.
- Low running cost: roughly €10 to €15 for the VPS, about €5 for object storage, cents for email, Sentry and Umami free, plus Neon's paid plan (about $20 to $40) once real schools arrive. About €40 to €60 a month in total; check current prices.
- Object Lock in compliance mode makes archived evidence tamper proof, not just tamper detectable.
- Postgres is the database, the job queue and the live update channel, so there is one thing to back up, monitor and reason about.
- Jobs queued in the same transaction as the change mean no lost or phantom emails and PDFs.
- One language and one validation library across browser, server and worker.

**Negative / tradeoffs**:
- **One VPS is a single point of failure** for web, worker, Coolify itself, Umami and previews. If it dies, the app is down until you rebuild it. Data is safe (Neon and object storage live elsewhere), and prebuilt GHCR images make a rebuild fast, but you are the on call person.
- **You operate the server**: OS patches, firewall, SSH, and Coolify updates are yours (see the security baseline).
- **Coolify self hosted on the same box** shares CPU and memory with production. A Coolify outage blocks deploys, not the running app.
- **Previews build on the production VPS.** A heavy preview build can slow production for a minute; the two preview cap and memory limits contain this.
- **TanStack Start is younger** than Next.js or React Router. Fewer examples, and APIs may still shift; pin versions and read release notes before upgrades.
- **Five vendors** (GitHub, Hetzner, Neon, AWS for SES, Sentry); spec 0009 swaps AWS for Mailjet, an EU company with an EU parent. Several have US parent companies (Neon via Databricks, AWS, Sentry, GitHub for code only). Data stays in EU regions, but your data processing agreement and privacy page must list them and rely on the EU US Data Privacy Framework or standard contractual clauses.
- Self hosted Better Auth means you own its upgrades and security advisories, instead of a vendor.
- The Secrets Manager token on your machine can read and write production secrets, as your vault could before. Fine while you are the only builder; a second person or machine is the trigger to split the `PROD_` and Coolify keys into their own project with their own machine account. Give each machine its own access token, so a lost machine means revoking just that token in Secrets Manager.
- Local setup assumes Linux with an unlocked login keyring (`secret-tool`). A headless or SSH session cannot read the token, so run secret commands from your desktop session.
- Chromium makes the worker image heavy (several hundred MB) and PDF renders use memory in bursts.

**Neutral**:
- GDPR applies throughout (students pseudonymous, health data guarded, you as data processor). Audit logging is not optional for this product; it is scope feature #13 and every write path must be able to feed it.
- Locked evidence cannot be erased early, even on a deletion request. Keeping it rests on the legal obligation exception to erasure (GDPR article 17(3)(b)); feature #44 (personal data access and deletion) must say so and handle it.
- Tenancy enforcement (row level security or an application layer filter) is deliberately left to spec #3; Drizzle and Neon support both.
- Whether schools map to Better Auth's organization plugin or to your own membership tables is decided in spec #3.
- New patterns to learn: TanStack Start server functions, Graphile Worker tasks, Paraglide messages, Base UI flavored shadcn components.

## Follow-up

- [ ] Decide evidence retention periods (how many years archived PDFs and logs are kept) in feature #33's spec; create the evidence bucket with Object Lock and that default compliance retention before any real evidence is written.
- [x] Check TanStack Start's current release status and pin exact versions at scaffold time (the web check could only confirm a release candidate page).
- [ ] Pick the product domain name, then set the app, landing and Umami hostnames.
- [x] ~~Request SES production access and set up SPF, DKIM and DMARC before feature #9.~~ Replaced by spec 0009: the Mailjet domain setup lives in its Follow-up and runbook.
- [ ] Choose a Neon plan whose restore history window is at least 7 days before the first real school, and turn off scale to zero on the production compute.
- [ ] Turn on Hetzner's automatic server backups (they cover Coolify's own config and Umami's database) and write a one page runbook: how to rebuild the VPS from scratch.
- [ ] Test a restore of the nightly encrypted dump once, then every quarter.
- [ ] List every processor (Neon, Hetzner, AWS, Sentry, GitHub) with region and transfer basis in the privacy page and data processing agreement (features #35 and onboarding of the first school).
- [x] Lint, format, type strictness, pre commit hooks and the test framework are set by feature #2 (`/audit`) once the scaffold exists.
- [ ] On the first deploy, confirm that `/api/events` streams through Coolify's proxy without buffering and stays open past several keepalives.
- [x] Record in root `AGENTS.md` (owned by `/audit` and `/sync`): the 11 project skills above (in `.claude/skills/`) plus the user level `shadcn` skill; the MCP servers you chose (Sentry, Playwright, GitHub, Better Auth) once connected; and the ones offered but not taken (the official ops skills for Sentry, SES and Playwright, the community Drizzle, Zod, Tailwind, Base UI, Coolify, Hetzner, Umami and Paraglide skills, and Neon's `neon` and `neon-auth` skills), so they are not offered again.
- [x] No agent skill or MCP server exists for Graphile Worker; rely on its official docs (recorded in root `AGENTS.md`).
- [x] Move the remaining local `.env` readers to Varlock: `pnpm dev` (the worker's `--env-file-if-exists`), the web `start` script (`--env-file-if-exists`), `db:migrate`, `db:ping`, `db:seed`, `apps/web/vite.config.ts` and `packages/db/drizzle.config.ts` (the `.env` and `.env.test` loading). Update the README and `docs/runbooks/database-roles.md` to match.

## Rationale

Reasoning, options compared, and sources: see [rationale.md](rationale.md).
