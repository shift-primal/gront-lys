# Grønt Lys (Faglig leder)

Compliance cockpit for the faglig leder at Norwegian driving schools, sold as SaaS. Bokmål UI, WCAG 2.1 AA, GDPR by design.

## Stack

Decided in [spec 0001](docs/specs/0001-stack-architecture/index.md); it wins over any skill's advice.

- **Language / Runtime**: TypeScript (strict), Node 24 LTS
- **Framework**: TanStack Start (React 19, server functions, Nitro node output), plus a separate worker process
- **Key dependencies**: Drizzle ORM + `pg` on Neon Postgres (Frankfurt), Zod 4, Paraglide JS (`nb`), Sentry (EU), pino, shadcn style components on Base UI with Tailwind v4 (`packages/ui`), Better Auth, Graphile Worker, TanStack Form, Mailjet (`node-mailjet`) with React Email templates ([spec 0009](docs/specs/0009-transactional-email/index.md)), React PDF (`@react-pdf/renderer`) for the tilsyn printouts ([spec 0036](docs/specs/0036-tilsyn-printouts/index.md)). Later: TanStack Query
- **Package manager**: pnpm 12 workspaces (no task runner; root scripts use `--filter`)
- **Hosting**: two Docker images (web, worker) on Railway (EU West), plus a nightly `backup` cron image in production ([runbook](docs/runbooks/backups.md)), `staging` and `production` environments, on Neon Postgres, with secrets in Bitwarden Secrets Manager ([spec 0012](docs/specs/0012-local-dev-railway-environments/index.md))

## Build approach

**Tracer Bullet**: one thin, real thread through every layer first, then thicken it one strand at a time.

## Commands

```bash
pnpm install                     # install
docker compose up -d             # local Postgres for dev and tests (down -v wipes it)
pnpm dev                         # web on :3000 plus the worker (compiles i18n first)
pnpm build                       # production build of web and worker
pnpm typecheck                   # strict typecheck of every package
pnpm db:generate && pnpm db:setup     # new migration from the Drizzle schema, then apply it and set role passwords
pnpm lint                        # Biome check, Oxlint for @shadcn/lint, then the doc link check (lint:fix and format write Biome fixes)
pnpm test                        # Vitest once, compiling i18n first (test:watch to keep it running)
pnpm e2e                         # Playwright and axe against the dev server (Chromium)
pnpm legal:refresh               # rebuild the Lovdata law text in docs/legal/
pnpm email:preview               # React Email preview of every template on :3002
pnpm email:colors                # regenerate email colours from the UI tokens
pnpm admin:create <email>        # make a system admin locally, creating the account if needed (staging and production: bin/admin-create.mjs in the container)
pnpm usertest:browse start <session> <email> phone   # the browser /usertest personas drive (local dev, demo seed)
```

## Specs

Stored in `docs/specs/`. Format: `docs/specs/NNNN-title/index.md`. Scope lives in `docs/scope/`. Ops runbooks (bootstrapping a Railway environment, secrets, database roles, the first admin, Mailjet, backups and the restore drill) live in `docs/runbooks/`. The GDPR art. 30 record lives in `docs/privacy/records-of-processing.md`.

Tasks live in [GitHub Issues](https://github.com/shift-primal/gront-lys-app/issues), labelled `launch` (titles numbered in order, the top one is next) or `after launch`; docs hold no to-do lists, and a spec's Open section only links issues.

Doc conventions, so the docs stay small enough to read:
- A finished spec is condensed to one `index.md` with Summary, Decision, Rejected options, Acceptance criteria, Key invariants, Gotchas, Where it lives and Open; every AC id the code cites keeps its line, and the full original (build plan, rationale, verify plan) stays a git permalink at its top. A spec still being built keeps the `/architect` shape (`index.md`, `rationale.md`, `verify.md`).
- In the scope, a finished feature is one line with its spec link; an open feature links its issue instead of a checklist.
- `/check` reports in `docs/reviews/` are not committed (`.gitignore`); a finding left open becomes a GitHub issue.
- `pnpm docs:links` (part of `pnpm lint`, and the first step of CI) fails on a link to a missing file.

## Rules

- Functional core: business rules live in `packages/core` as pure functions over immutable data (`readonly`, no in place mutation, no classes where a function works). No framework, db, or I/O imports there.
- Side effects (db, email, jobs, time, randomness) stay at the edges: server functions and worker tasks. Pass `now` and ids in, don't read them inside core.
- Errors: expected failures in core return a typed result (`{ ok: true, value } | { ok: false, error }`); only the unexpected throws. Server functions map results to user facing responses at the edge. Boot errors (bad env) throw and stop the process.
- Every server function validates input with a Zod schema and runs the permission check before touching data: `.validator(schoolInput(…))` and `.handler(schoolHandler(…))` ([spec 0004](docs/specs/0004-permission-model/index.md)), or outside a school `.validator(accountInput(…))` and `.handler(accountHandler(…))` ([spec 0006](docs/specs/0006-sign-in-sessions/index.md)), or the admin and invite pairs of [spec 0008](docs/specs/0008-school-provisioning/index.md), or the email link pair of [spec 0014](docs/specs/0014-two-factor-step-up-account/index.md); a CI test enforces it. Env is validated at boot via `@gront-lys/config/env`.
- Env comes through varlock: `.env.schema` declares every variable, and `APP_ENV` picks `.env.development`, `.env.staging` or `.env.production`. Local dev and CI read the committed `.env.development`, which holds no secrets; root scripts wrap `varlock run --`. Staging and production read the `bitwarden()` references in their file through `BWS_ACCESS_TOKEN`, set in Railway next to `APP_ENV` and nowhere else ([runbook](docs/runbooks/bootstrap-environment.md), [secrets](docs/runbooks/secrets-manager.md)).
- Folder by feature: group by domain (cases, people, planning, quality, evidence), not by layer.
- Named exports only. Default exports only where a tool demands one (route files, `*.config.ts`, `server.ts`, Nitro plugins).
- Prefer `undefined` over `null` in app code; `null` stays at the database boundary.
- Design system: build all UI to `design.md` (art direction and the build mandate); token values live in `packages/ui/src/styles/tokens.css`.
- Every UI string is a Paraglide message in `packages/i18n/messages/nb.json`; no hardcoded text in components.
- All UI meets WCAG 2.1 AA: full keyboard use, visible focus, labelled controls, works at 390px wide.
- Never log or send personal data: logs go through the redacting pino logger, Sentry sends stack traces only. The one exception is a problem report a person writes and sends themselves, to Sentry User Feedback ([spec 0031](docs/specs/0031-report-a-problem/index.md)).
- Conventional commits: `feat(inbox): ...`, `fix(db): ...`.

## Tooling

Chosen by /audit; `/develop tooling` installs exactly this.

- **Lint + format**: Biome, one root `biome.json`. Match the scaffold style: single quotes, no semicolons, 2 space indent.
- **Design system lint**: [`@shadcn/lint`](https://github.com/shadcn-ui/lint) through Oxlint, root `.oxlintrc.json`. Oxlint's own rules are off (Biome lints); it only runs the `shadcn/*` rules, with components recognized from `@gront-lys/ui`. On: `no-raw-colors`, `no-unknown-classes`, `require-static-classes`, `no-inline-styles` and `no-arbitrary-values` (the last two off for `packages/email`, since mail apps need inline styles and pixel values). A dynamic value goes through a CSS custom property: `style={{ '--share': … }}` with `w-(--share)`. `no-restyle` gives each component a contract: `Panel` may arrange its content (layout, `gap-*`, `max-w-*`), `Field` and `InlineStatus` may cap their width, `Skeleton` may set its size, `Button` may take `w-full` and margin; everything else (padding, colour, shape, type) belongs in `packages/ui` as a variant ([rules](https://github.com/shadcn-ui/lint/blob/main/README.md#rules)). After UI changes, run `pnpm lint` and fix every error.
- **Pre-commit** (Lefthook): Biome and Oxlint on staged files, then `pnpm typecheck`.
- **Tests**: Vitest for unit and integration (integration hits Postgres in Docker), Playwright for a few end to end flows. Mirrored layout: `<pkg>/tests/` mirrors `<pkg>/src/`, e.g. `packages/core/tests/cases/deadline.test.ts` for `src/cases/deadline.ts`.
- **Integration tests**: named `*.int.test.ts`, run in their own Vitest project against the `gront_lys_test` database in the compose Postgres (`docker compose up -d`; `TEST_DATABASE_URL*` in `.env.development`), one file at a time. Their setup runs `db:setup` on that database first, so new migrations apply on their own. Skipped with a warning locally when those vars are unset, failing in CI.
- **CI**: one `check` workflow on every PR and every push to `main` and `production` (slim for now, to save billed minutes: a PR or push runs only Biome, Oxlint, typecheck and the doc link check; the build, the tests, e2e, and the web, worker and backup images built and started with a backup and restore round trip run only on a manual run), on GitHub's runners with a Postgres 18 service container and `.env.development`: no secrets. Its `check` job is the one required check. A change touching only docs (`docs/`, `.md` but `design.md`, `.claude/`, `.agents/`, `dependabot.yml`) skips the rest. A draft PR runs nothing (its skipped `check` reads as passed, and drafts cannot merge); marking it ready for review runs the check, as does every push while it stays ready. Since CI runs no tests, run `pnpm test`, and `pnpm e2e` for UI changes, locally before marking a PR ready; a manual run of `Check` before a release runs everything. Railway deploys staging from `main` once `Check` passes (Wait for CI); then `Staging smoke` runs a short signed out Playwright pass against it, started by Railway's commit status for web (its only secrets: a Cloudflare Access service token for staging); production deploys by hand from the `production` branch through the `Promote` workflow, which requires `main`'s own push run of `Check` and `Staging smoke` to have passed on the commit.
- **Dependency updates**: Dependabot (`.github/dependabot.yml`), paused since 2026-11-17 (`open-pull-requests-limit: 0`; the file says how to resume). When on, Mondays: one grouped PR for npm minor and patch, one for npm majors, one for GitHub Actions, skipping releases under 3 days old. Docker base images stay on their major tags by hand.

## Git

- integration: on
- branch prefix: feat/
- commit: per-milestone
- pull requests: CI minutes are billed, so keep PRs few and whole, still one per milestone. Open it as a draft and keep it a draft while working; fold the milestone's docs, review fixes and its `/sync` into the same PR instead of separate ones. Mark it ready for review exactly once, when it is done and lint, typecheck and the tests pass locally (`pnpm test`, plus `pnpm e2e` for UI changes). After that, batch any fixes into one push.

## Agent skills

Project skills live in `.claude/skills/` (locked in `skills-lock.json`).
- [tanstack-start](.claude/skills/tanstack-start/): `tanstack-skills/tanstack-skills`, server functions and SSR (describes the old Vinxi setup; check against current docs)
- [tanstack-router](.claude/skills/tanstack-router/): `tanstack-skills/tanstack-skills`, file routes, loaders, search params
- [tanstack-query](.claude/skills/tanstack-query/): `tanstack-skills/tanstack-skills`, query keys, invalidation, router integration
- [tanstack-form](.claude/skills/tanstack-form/): `tanstack-skills/tanstack-skills`, forms with Zod schemas
- [better-auth-best-practices](.claude/skills/better-auth-best-practices/): `better-auth/skills`, server and client setup, adapters, sessions
- [better-auth-security-best-practices](.claude/skills/better-auth-security-best-practices/): `better-auth/skills`, rate limits, cookies, CSRF, audit logging
- [email-and-password-best-practices](.claude/skills/email-and-password-best-practices/): `better-auth/skills`, sign up, verification, password reset
- [organization-best-practices](.claude/skills/organization-best-practices/): `better-auth/skills`, orgs, members, roles (spec 0002 declined the plugin, so it does not apply for now)
- [two-factor-authentication-best-practices](.claude/skills/two-factor-authentication-best-practices/): `better-auth/skills`, TOTP, backup codes, step up
- [neon-postgres](.claude/skills/neon-postgres/): `neondatabase/agent-skills`, connections, pooled vs direct, migrations
- [neon-postgres-branches](.claude/skills/neon-postgres-branches/): `neondatabase/agent-skills`, dev, test, and preview branches
- [vitest](.claude/skills/vitest/): `antfu/skills`, Vitest config, mocking, coverage
- [varlock](.claude/skills/varlock/): `dmno-dev/varlock`, `.env.schema` decorators, the CLI, plugins, keeping secrets out of agent context
- [shadcn](~/.agents/skills/shadcn/): user level skill, shadcn/ui components (Base UI flavor)
- [react-email](.claude/skills/react-email/): `resend/react-email`, React Email components, styling and rendering (`packages/email`)
- [email-best-practices](.claude/skills/email-best-practices/): `resend/email-best-practices`, deliverability, SPF, DKIM and DMARC, webhooks, retries, accessible email
- [migrate-oxlint](.claude/skills/migrate-oxlint/): `oxc-project/oxc`, Oxlint config and moving rules from ESLint (here Oxlint only runs the `shadcn/*` rules)

Project agents live in `.claude/agents/`: `faglig-leder` answers legal questions from `docs/legal/`; `faglig-leder-silje`, `faglig-leder-erik`, `trafikklaerer-anders`, `medansvarlig-kristian` (the MC medansvarlig) and `kontor-line` (the office) are usability test personas that `/usertest` runs against the local app, and `tilsyn-svv` is the Statens vegvesen inspector who judges what the faglig leder shows in its "tilsynet kommer" run. In a cloud thread they may not load as agent types: start a general purpose agent told to read the persona file first.

Declined: Sentry, SES, and Playwright ops skills; community Drizzle, Zod, Tailwind, Base UI, Coolify, Hetzner, Umami, and Paraglide skills; Neon's `neon` and `neon-auth` skills; Lefthook skills. No skill exists for Graphile Worker or Mailjet; use their docs.
MCP servers: Neon (connected), Sentry, Playwright, GitHub, Better Auth, Varlock Docs, Mailjet (`mailgun/mailjet-mcp-server`, read only) (recommended)

## Context files

- [apps/web/AGENTS.md](apps/web/AGENTS.md) (TanStack Start app: routes, sign in and sessions, server functions and their `schoolHandler` and `accountHandler` wrappers, boot and env)
- [apps/worker/AGENTS.md](apps/worker/AGENTS.md) (background runner: jobs, cron, PDFs later)
- [packages/core/AGENTS.md](packages/core/AGENTS.md) (pure business rules: tenancy, cases, access (permissions), auth, inbox, people (the teacher card) and planning (the annual plan) so far, and the `Result` type)
- [packages/db/AGENTS.md](packages/db/AGENTS.md) (Drizzle schema, migrations, pooled vs direct clients)
- [packages/config/AGENTS.md](packages/config/AGENTS.md) (env schema, redacting logger, Sentry privacy, base tsconfig)
- [packages/i18n/AGENTS.md](packages/i18n/AGENTS.md) (Paraglide messages, bokmål)
- [packages/ui/AGENTS.md](packages/ui/AGENTS.md) (shared UI kit: tokens, components, the no text and no literals rules)
- [packages/email/AGENTS.md](packages/email/AGENTS.md) (React Email templates, their colours from the UI tokens, and `renderEmail` for the worker)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
