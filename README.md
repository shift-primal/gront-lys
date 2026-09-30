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

| Command | What it does |
|---|---|
| `pnpm build` | Production build of web (`apps/web/.output`) and worker (`apps/worker/dist`) |
| `pnpm typecheck` | Strict typecheck of every package |
| `pnpm db:generate` | Writes a SQL migration from the Drizzle schema |
| `pnpm db:migrate` | Applies migrations on the direct connection |

## Layout

| Path | Holds |
|---|---|
| `apps/web` | TanStack Start app, `/api/health` |
| `apps/worker` | Background runner (Graphile Worker arrives with feature #8) |
| `packages/db` | Drizzle schema, migrations, pooled and direct clients |
| `packages/config` | Env schema, logger, shared tsconfig, Sentry privacy settings |
| `packages/i18n` | Paraglide messages, bokmål (`messages/nb.json`) |

Docker images build from the repo root: `docker build -f apps/web/Dockerfile .` (same for `apps/worker`).
