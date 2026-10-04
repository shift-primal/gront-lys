# Grønt Lys

Compliance cockpit for the faglig leder at Norwegian driving schools. Stack and runtime shape: [spec 0001](docs/specs/0001-stack-architecture/index.md). Scope: [docs/scope](docs/scope/index.md).

## Run it locally

You need Node 24+, pnpm 12, and the Bitwarden Secrets Manager CLI (`bws`) with a machine account token, set up once as in [the Secrets Manager runbook](docs/runbooks/secrets-manager.md). Secrets come from Secrets Manager through [varlock](https://varlock.dev): `.env.schema` lists every variable.

```sh
pnpm install
pnpm db:ping           # both Neon endpoints answer
pnpm db:migrate
pnpm dev               # web on http://localhost:3000 plus the worker
```

Every other command (tests, lint, e2e, secrets, migrations) is listed in [AGENTS.md](AGENTS.md#commands).

## Layout

| Path | Holds |
|---|---|
| `apps/web` | TanStack Start app: sign in, the school pages under `/s/<slug>/`, server functions |
| `apps/worker` | Background runner: Graphile Worker jobs and crons (email, auth cleanup) |
| `packages/core` | Pure business rules: tenancy, cases, permissions, auth, inbox |
| `packages/db` | Drizzle schema, migrations, row level security, pooled and direct clients |
| `packages/ui` | Shared UI kit on Base UI and Tailwind v4, with the design tokens |
| `packages/config` | Env schema, logger, shared tsconfig, Sentry privacy settings |
| `packages/i18n` | Paraglide messages, bokmål (`messages/nb.json`) |

## Docs

| Path | Holds |
|---|---|
| [docs/scope](docs/scope/index.md) | What to build, in which slice, and the backlog |
| [docs/specs](docs/specs/) | One spec per feature: decisions, acceptance criteria, verify steps |
| [design.md](design.md), [docs/design](docs/design/screens.md) | The design system rules, and the screens from the 2026-10 design |
| [docs/runbooks](docs/runbooks/) | Server rebuild, Coolify, database roles, secrets, the CI runner |
| [docs/legal](docs/legal/index.md) | The law the product rests on, copied from Lovdata (`pnpm legal:refresh`) |
| [docs/domain-research](docs/domain-research/index.md) | The research the scope was planned from (feature ids like F-085) |
| [docs/reviews](docs/reviews/) | Code and legal reviews, one file per review |

Docker images build from the repo root: `docker build -f apps/web/Dockerfile .` (same for `apps/worker`).
