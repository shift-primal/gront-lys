# Grønt Lys

A compliance tool for the *faglig leder* at Norwegian driving schools: the person who answers to the authorities for how the school trains its students. It shows what needs them today, keeps every case and decision in one place, and turns that history into the documentation an inspector asks for.

<p>
  <img src="docs/screenshots/i-dag.png" width="250" alt="I dag: overdue deadlines first, then the next things that need the faglig leder" />
  <img src="docs/screenshots/saker.png" width="250" alt="Saker: every case type in one list, most urgent first" />
  <img src="docs/screenshots/sak-tea.png" width="250" alt="A TEA deviation with its deadline, owner, stage and next action" />
</p>
<p>
  <img src="docs/screenshots/arsplan.png" width="250" alt="Årsplan: the yearly guidance and control plan" />
  <img src="docs/screenshots/godkjenninger.png" width="250" alt="Godkjenninger: which classes each teacher is approved for, and until when" />
  <img src="docs/screenshots/i-dag-dark.png" width="250" alt="I dag in the dark theme" />
</p>

**Status:** built by one developer from September to November 2026 as a SaaS product. It ran in production but never launched to a paying school, and the project has stopped. The repository stays up as a portfolio piece. The app's interface is in Norwegian (bokmål); code and docs are in English.

## The problem

Every Norwegian driving school must have a faglig leder, a qualified driving teacher who is personally responsible for the school following the training regulations. That means a yearly plan for guiding and checking each teacher, a record of what was done, teachers' approvals and further training kept valid, errors in the national student register (TEA) fixed within days, and a log of deviations and how they were handled. When Statens vegvesen comes for an inspection (*tilsyn*), the school has to show all of it.

Most schools run this on paper, Word and Excel, while the faglig leder also teaches full days. Grønt Lys is built around three ideas:

- **One list for today.** Overdue deadlines, expiring approvals, new reports and cases waiting on the faglig leder are ranked in one place, each with its reason and one next action.
- **One case model.** Deviations, TEA errors, follow ups, meetings and observed lessons share one spine and one append only timeline.
- **Evidence by default.** Every step lands in a history that prints as a dated PDF for the inspector.

The rules the product rests on are kept verbatim in [docs/legal](docs/legal/index.md), fetched from Lovdata's open data.

## Engineering

| Area | What it does |
| --- | --- |
| Tenancy | Every school's rows sit in shared tables, and Postgres row level security hides other schools' data. The app connects as a role that cannot turn that off, and each request runs in a transaction that names its school first ([spec 0002](docs/specs/0002-data-model-tenancy/index.md)). |
| Permissions | Which cases a person can see is decided by one SQL function under RLS, so a query that forgets a filter still leaks nothing. What they can do is one pure function, `can`, in the core package ([spec 0004](docs/specs/0004-permission-model/index.md)). A test fails if a server function skips input validation or the permission check. |
| Functional core | Business rules in `packages/core` are pure functions over readonly data, with typed results instead of thrown errors. Time and ids are passed in, so rules like deadlines and retention are tested without mocks. |
| Security | Better Auth with required two factor sign in for leaders and admins, step up before sensitive actions, sign in throttling, a strict Content Security Policy and a CSRF check on server functions. Logs go through a redacting logger, and Sentry receives stack traces only. |
| Privacy | Students appear only as a pseudonymous register id. A nightly job pseudonymises people five years after they leave, and content typed by mistake can be redacted with a reason. There is a GDPR article 30 record in [docs/privacy](docs/privacy/records-of-processing.md), and all data is stored in the EU. |
| Accessibility | WCAG 2.1 AA, checked with axe in the end to end tests. Designed for phones first, since faglige ledere use the app between lessons, with full keyboard use and a dark theme. |
| Operations | Web and worker run as two Docker images on Railway, with Neon Postgres in Frankfurt and Graphile Worker for jobs and email. Backups are encrypted nightly to R2 with an object lock, and there is a restore drill. Secrets come from Bitwarden through varlock, staging sits behind Cloudflare Access, and production is promoted by hand after a staging smoke test. |
| Tests | 176 unit test files, 87 integration test files against a real Postgres, and 40 Playwright specs. |

**Stack:** TypeScript, React 19 and TanStack Start, Drizzle ORM on Postgres, Zod, Better Auth, Graphile Worker, Tailwind v4 with Base UI components, Paraglide for text, React Email with Mailjet, and React PDF. Biome, Oxlint, Vitest and Playwright for tooling. The choices and the rejected alternatives are in [spec 0001](docs/specs/0001-stack-architecture/index.md).

## How it was built

Each feature started as a spec in [docs/specs](docs/specs/), with the decision, the rejected options and numbered acceptance criteria. Code and tests cite those criteria by id. The work was done with Claude Code as a pair programmer, through a fixed set of repo skills in [.claude/skills](.claude/skills/): `/scope` for what to build, `/architect` for the spec, `/develop` and `/test` to build it, `/check` to verify it against the spec and review it, and `/usertest`, where AI personas of driving school staff used the running app and reported where it didn't fit their work. How the work is done in practice was checked with a faglig leder in training.

## Run it locally

You need Node 24, pnpm 12 and Docker. No secrets are needed: the committed `.env.development` only points at the local database.

```sh
pnpm install
docker compose up -d   # Postgres on 127.0.0.1:54329
pnpm db:setup          # migrations and database roles
pnpm db:seed           # a demo year at fictional schools
pnpm dev               # web on http://localhost:3000, plus the worker
```

Sign in as `silje@example.no` (faglig leder at Trafikkskole Nord) with the password `passord-for-utvikling`. The seed prints an `otpauth://` link: add it to any authenticator app for the two factor code. Every other command is listed in [AGENTS.md](AGENTS.md#commands).

## Layout

| Path | Holds |
| --- | --- |
| `apps/web` | TanStack Start app: sign in, the school pages under `/s/<slug>/`, server functions |
| `apps/worker` | Background jobs and crons: email, retention, auth cleanup |
| `packages/core` | Pure business rules: tenancy, cases, permissions, inbox, people, planning |
| `packages/db` | Drizzle schema, migrations, row level security, the demo seed |
| `packages/ui` | Shared components on Base UI and Tailwind v4, with the design tokens |
| `packages/email` | React Email templates |
| `packages/config` | Env schema, redacting logger, Sentry privacy settings |
| `packages/i18n` | Paraglide messages in bokmål |
| `docs` | [Specs](docs/specs/), [scope](docs/scope/index.md), [runbooks](docs/runbooks/), [law](docs/legal/index.md), [domain research](docs/domain-research/index.md), [design](design.md) |

## Licence

Copyright © 2026 Kasper Haugestøl. All rights reserved. The source is public to read as a portfolio piece; no licence to use, copy or redistribute it is granted.
