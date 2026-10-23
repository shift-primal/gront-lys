# Grønt Lys

Compliance cockpit for the faglig leder at Norwegian driving schools. Stack and runtime shape: [spec 0001](docs/specs/0001-stack-architecture/index.md). Scope: [docs/scope](docs/scope/index.md).

## Run it locally

You need Node 24+, pnpm 12 and Docker. No secrets: [varlock](https://varlock.dev) reads the committed `.env.development`, which only works against the local Postgres, and `.env.schema` lists every variable.

```sh
pnpm install
docker compose up -d   # local Postgres on 127.0.0.1:54329
pnpm dev               # migrations and role passwords, then web on http://localhost:3000 plus the worker
```

Every other command (tests, lint, e2e, migrations, the first admin) is listed in [AGENTS.md](./AGENTS.md#commands).

## Layout

| Path              | Holds                                                                              |
| ----------------- | ---------------------------------------------------------------------------------- |
| `apps/web`        | TanStack Start app: sign in, the school pages under `/s/<slug>/`, server functions |
| `apps/worker`     | Background runner: Graphile Worker jobs and crons (email, auth cleanup)            |
| `packages/core`   | Pure business rules: tenancy, cases, permissions, auth, inbox                      |
| `packages/db`     | Drizzle schema, migrations, row level security, pooled and direct clients          |
| `packages/ui`     | Shared UI kit on Base UI and Tailwind v4, with the design tokens                   |
| `packages/config` | Env schema, logger, shared tsconfig, Sentry privacy settings                       |
| `packages/i18n`   | Paraglide messages, bokmål (`messages/nb.json`)                                    |

## Docs

| Path                                                          | Holds                                                                                          |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [docs/scope](docs/scope/index.md)                             | What to build, in which slice, and the backlog                                                 |
| [docs/specs](docs/specs/)                                     | One spec per feature: decisions, acceptance criteria, verify steps                             |
| [design.md](design.md), [docs/design](docs/design/screens.md) | The design system rules, and the screens from the 2026-10 design                               |
| [docs/runbooks](docs/runbooks/)                               | Setting up staging or production on Railway, secrets, database roles, the first admin, Mailjet |
| [docs/legal](docs/legal/index.md)                             | The law the product rests on, copied from Lovdata (`pnpm legal:refresh`)                       |
| [docs/domain-research](docs/domain-research/index.md)         | The research the scope was planned from (feature ids like F-085)                               |

Docker images build from the repo root: `docker build -f apps/web/Dockerfile .` (same for `apps/worker`).
