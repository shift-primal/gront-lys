# 0001. Stack and architecture: a TanStack Start monorepo on Neon Postgres

**Date**: 2026-09-25
**Status**: Done (hosting, CI, environments, secrets and backups replaced by [spec 0012](../0012-local-dev-railway-environments/index.md))

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0001-stack-architecture).

## Summary

This spec picks the technical foundation for Faglig leder: one TypeScript codebase built with TanStack Start, stored in Neon Postgres in Frankfurt, shipped as a web process and a separate worker process for scheduled checks, email and PDFs. Everything that holds personal data stays in the EU, which the GDPR promise in the scope requires. The stack favours few moving parts that one person can run at 2 am: Postgres is the database, the job queue and the live update channel. Each feature installs only the pieces it needs. Where it runs (originally Coolify on a Hetzner VPS) and how secrets reach it are now spec 0012's.

## Decision

- **Shape**: a modular monolith in a pnpm workspace, two processes (web and worker) sharing domain packages. TypeScript strict end to end, Node.js 24 LTS.
- **Framework**: TanStack Start (React, server rendering, server functions), Node server output. TanStack Query with the router for client data (Slice 1 onwards), TanStack Form with Zod schemas, one save per section, the same schema checked again on the server.
- **Database**: Neon Postgres, region `aws-eu-central-1` (Frankfurt), the newest major Neon offers. Drizzle ORM with `drizzle-kit`, driver `pg` over TCP (transactions and LISTEN on a long running server).
- **Validation**: Zod 4, one schema shared by forms, server functions and the env check.
- **Auth**: Better Auth, self hosted, tables in Neon, database sessions in httpOnly cookies; rate limiter on database storage (survives restarts). Two factor and step up are plugins under our control (#12).
- **Jobs**: Graphile Worker in the worker, on Neon's direct connection. Every slow or failing side effect (email, PDF, digests, deadline checks) is a task queued in the same transaction as the change that causes it. Tasks are idempotent, keyed with `jobKey` where a duplicate would be wrong. Each cron task records its last success in the database and checks in with Sentry Crons. Heavy tasks run on named serial queues (`queueName`): PDFs on `pdf`.
- **Live updates** (built by #32, shape fixed now): a write others should see calls `pg_notify('school_events', payload)` inside its transaction; the payload holds only `{ schoolId, kind, entityId }`, never names or text, well under the 8000 byte limit. The web process holds one LISTEN connection and fans events out to the SSE streams (`/api/events`) of users signed in to that school, with a keepalive comment every 25 seconds. On a dropped LISTEN it reconnects with backoff capped at 30 seconds, then sends every stream a "refetch"; down for over 60 seconds reports to Sentry. The browser invalidates the matching TanStack Query keys and refetches through normal permission checked server functions. Events are not stored. The rule is one LISTEN connection per web process.
- **Email**: Mailjet via `node-mailjet`, templates in React Email ([spec 0009](../0009-transactional-email/index.md) replaced Amazon SES). Sent only from worker tasks, never inline in a request. `EMAIL_TRANSPORT` is `mailjet` in production, `outbox` in development and tests ([spec 0006](../0006-sign-in-sessions/index.md), spec 0009).
- **PDFs** (#33): the tilsyn printouts (the annual plan, one case, the approvals matrix) are instead built in the web process with React PDF, one at a time and never stored ([spec 0036](../0036-tilsyn-printouts/index.md)); what follows still holds for the archived PDFs of [#145](https://github.com/shift-primal/gront-lys-app/issues/145). Playwright headless Chromium in the worker renders React print components from `packages/ui` to HTML on the server and calls `page.setContent` then `page.pdf`; it never browses the web app, so no service login. Fonts are self hosted in the worker image. After upload, the file's SHA-256, object key, version id, size and time go to Postgres in the same append only record as the archive event.
- **Evidence storage** (#33): an S3 compatible bucket via `@aws-sdk/client-s3`, created with Object Lock (only possible at creation) and a default retention in **compliance** mode, which nobody can shorten. #33's spec sets the retention period; no real evidence is written before it is in place. App credentials cannot remove Object Lock.
- **UI**: shadcn/ui on Base UI primitives, Tailwind CSS v4 (`packages/ui`, #6). Strings in Paraglide JS, bokmål `nb` only; a missing key fails the build.
- **Dates**: instants as `timestamptz` (UTC), calendar dates as `date`. Every rule about days (the four day rule, deadlines, overdue) is computed in `Europe/Oslo` through one shared date module in `packages/core`.
- **Search**: Postgres full text search (#26). **Usage stats**: Umami, self hosted, cookieless (#36).
- **Errors and logs**: Sentry EU (free tier) in browser, server and worker, plus Sentry Crons and an uptime check; `pino` JSON logs to stdout.
- **API shape**: all app reads and writes are TanStack Start server functions; no public REST or GraphQL. Plain server routes only for `/api/auth/*` (Better Auth), `/api/events` (SSE), `/api/health` (liveness) and provider webhooks (such as `/api/email/events`, spec 0009). Every server function validates its input with Zod and runs the permission check of [spec 0004](../0004-permission-model/index.md) before touching data.
- **Repository layout** (a package is created only when its first feature needs it): `apps/web` (routes, server functions, SSE, the Better Auth handler, public pages), `apps/worker` (runner, tasks, cron, PDFs), `packages/db` (schema, migrations, the pooled and direct clients), `packages/core` (domain rules, no framework imports), `packages/ui` (components and print components), `packages/i18n`, `packages/email`, `packages/config` (tsconfig, env schema).
- **Connections**: the pooled connection (`DATABASE_URL`, PgBouncer) for every normal query; the direct connection (`DATABASE_URL_UNPOOLED`) only for Graphile Worker, the web LISTEN connection, migrations and backups. The pooled `pg` Pool defaults to `max: 10` per process. A failed first connection retries up to 3 times with backoff, for computes that scale to zero. Production compute keeps scale to zero off.
- **Migrations**: `drizzle-kit generate` writes SQL files that are committed and reviewed. Every migration stays compatible with the previous release (expand, then contract a release later), because old containers keep serving briefly after it runs. How and where they run is spec 0012's.
- **Security baseline**: cookies `httpOnly`, `Secure`, `SameSite=Lax`. Headers: HSTS, a strict Content Security Policy allowing only our origin, the Umami host and the Sentry EU ingest host, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `frame-ancestors 'none'`. The CSP script rule uses a fresh nonce per request on TanStack Start's inline scripts, never `unsafe-inline`. No third party scripts, fonts or trackers. Sentry: `sendDefaultPii` off, request bodies and form fields scrubbed, session replay off. Logs never include request bodies or free text fields.
- **Content Security Policy** (#127, decided 2026-10-20): a global request middleware (`features/shell/csp.ts`) makes a fresh 16 byte nonce for every page render and passes it in the Start context; `getRouter` hands it to TanStack Router as `ssr: { nonce }`, which puts it on every inline hydration script, style tag and stylesheet link and renders the `csp-nonce` meta tag the browser reads it back from. Pages send `default-src 'self'; script-src 'self' 'nonce-…'; style-src 'self' 'nonce-…'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' <Sentry DSN origin>; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`. Every other response (server functions, API routes, files) gets the same policy without a nonce from the Nitro plugin, so no inline script runs anywhere. Style attributes stay allowed because the UI kit passes dynamic values as CSS custom properties (`style={{ '--share': … }}`) and an attribute cannot run code. Umami (#136) adds its host to `script-src` and `connect-src` when it lands.
- **Domains**: the landing, privacy and terms pages and the app are all served by `apps/web` (public routes server rendered for SEO). Umami gets its own subdomain.
- **Configuration**: a new variable goes into the Zod env schema in `packages/config` and into `.env.schema` in the same change (secrets per spec 0012 and `docs/runbooks/secrets-manager.md`). Variables land with their feature: Slice 1 `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`; #9 the `EMAIL_*` and `MAILJET_*` set; #33 `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET_EVIDENCE`; #36 `VITE_UMAMI_SRC`, `VITE_UMAMI_WEBSITE_ID`.
- **Implementation skills**: the TanStack, Better Auth and Neon Postgres skills plus the user level `shadcn` skill (listed in root `AGENTS.md`). Where a skill and this spec disagree, this spec wins. Neon's `neon` and `neon-auth` skills were left out on purpose: they steer toward Managed Better Auth and Neon Object Storage.
- **Scope boundaries**: tenancy ([spec 0002](../0002-data-model-tenancy/index.md)), the case model ([spec 0003](../0003-case-model/index.md)), permissions (spec 0004) and the design system ([spec 0005](../0005-design-system-ui-foundation/index.md)) each have their own spec.

## Rejected options

- **Azure Container Apps (Germany West Central) with Neon**: three vendors and no server to patch, but roughly $70 to $130 a month against about €40 to €60, before a school pays.
- **Everything in Azure Norway East with Azure Database for PostgreSQL**: data in Norway is marketing, not compliance (EU residency suffices), and it loses Neon's branching and tooling.
- **Neon as the whole backend (Managed Better Auth, Neon Object Storage, Functions)**: no MFA or custom plugins, and Neon Object Storage stores Object Lock config without enforcing it.
- **Next.js**: weaker end to end type safety; TanStack Start chosen knowingly despite its shorter track record.
- **A single package instead of a pnpm monorepo**: less setup, but no clear boundary between web, worker and shared domain code.
- **Redis or hosted pub/sub for jobs and events**: one more service; the inbox only needs "something changed, refetch".
- **Neon's serverless HTTP driver**: no transactions or LISTEN over HTTP for a long running server.
- **Router loaders with `router.invalidate()` instead of TanStack Query**: live updates need targeted invalidation.
- **The worker browsing an internal print route with a signed token**: needs a service login and ties the worker to web.
- **The Temporal polyfill for dates**: not proven yet; a calendar day rule in `Europe/Oslo` is enough.
- **A hosted log service**: logs stay on stdout and in the EU.
- **Better Auth rate limiting in memory**: lost on restart.
- **Neon region `aws-eu-west-2` (London)**: Frankfurt is the closest EU region Neon offers.
- **A fully strict `style-src` with no style attributes**: would break the UI kit's CSS custom property pattern for dynamic values for little gain, since a style attribute cannot run code.
- **CSP violation reports to Sentry**: reports carry page URLs outside the Sentry scrubber; the e2e check catches violations before release instead.

## Acceptance criteria

This spec had no numbered acceptance criteria; its rules are the Decision above.

## Key invariants

- Every service holding personal data runs in an EU region; each processor is listed in the privacy page and data processing agreement with its transfer basis (several have US parents).
- Events and job payloads carry ids and a kind only, never names or free text.
- A side effect is queued in the same transaction as its change, so no lost or phantom emails and PDFs.
- Permission checks live in server functions only; live events never carry data, so the browser always refetches through them.
- Locked evidence cannot be erased early, even on a deletion request; keeping it rests on GDPR article 17(3)(b), which #44 must say and handle.
- Audit logging is not optional: every write path must be able to feed it (#13, [spec 0016](../0016-audit-log/index.md)).
- Day rules run in `Europe/Oslo`, never in UTC days.
- Never give a query a `name` on the pooled client: named prepared statements and PgBouncer transaction mode do not mix.

## Gotchas

- The `tanstack-start` skill describes the older Vinxi based setup and "RC" status; check its build and config advice against current TanStack docs.
- TanStack Start puts inline hydration scripts in every server rendered page, so the CSP needs the per request nonce; an inline `<script>` or `<style>` written by hand must take it from `useRouter().options.ssr?.nonce`, or the browser blocks it. A JSON data block (`type="application/json"`, like the client config) never runs, so it needs none. Base UI parts that write their own tags (Tabs.Indicator and Slider.Thumb scripts, ScrollArea and Select styles) take the nonce from the `CSPProvider` in the root route. A page response must never be cached or prerendered, or every visitor would share one nonce. HSTS goes out only over https, since a browser would refuse plain http on localhost.
- As built, the worker runs Graphile Worker with `concurrency: 2` on a direct pool of `max: concurrency + 2` (one LISTEN plus one per job), not the planned 5 and 7. Keep total direct connections well under the Neon compute's `max_connections`.
- The `Europe/Oslo` date module is plain `Intl.DateTimeFormat` in `packages/core/src/oslo.ts`; `date-fns` was never needed.
- Chromium makes the worker image heavy (several hundred MB) and PDF renders use memory in bursts (#33).
- Self hosted Better Auth means we own its upgrades and security advisories.

## Where it lives

- `apps/web/src/nitro/security-headers.ts` (the policy), `apps/web/src/features/shell/csp.ts` (the nonce middleware, read by `src/router.tsx`), `apps/web/src/nitro/startup.ts`, `apps/web/src/routes/api/health.ts`
- `apps/worker/src/index.ts` (Graphile Worker setup and pools)
- `packages/db/src/client.ts` (pooled, direct and platform clients, connection retry)
- `packages/db/src/cases.ts` (the first `pg_notify('school_events', …)`)
- `packages/core/src/oslo.ts` (the shared date module)
- `packages/config/src/env.ts`, `.env.schema`

## Open

Open work is tracked in GitHub Issues:
- [Reports and archived PDF](https://github.com/shift-primal/gront-lys-app/issues/145)
- [Build the landing, privacy and terms pages](https://github.com/shift-primal/gront-lys-app/issues/128)
- [Add usage stats and finish error monitoring](https://github.com/shift-primal/gront-lys-app/issues/136)
- [Check Neon keeps 7 days of restore history](https://github.com/shift-primal/gront-lys-app/issues/121)
- [Live inbox updates](https://github.com/shift-primal/gront-lys-app/issues/144)
