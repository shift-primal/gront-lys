# apps/worker

## Overview

The background process. For now an empty runner that boots, checks the database, and waits; Graphile Worker tasks, cron, and Playwright PDF rendering arrive with features #8 and #33. Shipped as the `worker` Docker image.

## Stack

Node 24, bundled with esbuild (`build.mjs`) to `dist/`, run in dev with `tsx --watch`. `@sentry/node`. Later: Graphile Worker, Playwright Chromium.

## Key files

| File | Owns |
|---|---|
| `src/instrument.ts` | Parses env and inits Sentry; must stay the first import in `index.ts` |
| `src/index.ts` | Boot, connection and RLS role checks, graceful shutdown on SIGTERM/SIGINT |
| `build.mjs` | esbuild bundle |

## Commands

```bash
pnpm dev:worker                      # from root
pnpm --filter worker build
```

## Conventions

- The worker uses the direct connection (`DATABASE_URL_UNPOOLED`) only for Graphile Worker; ordinary queries use the pooled client.
- Tasks are idempotent and use Graphile's `jobKey` where a duplicate would be wrong. Heavy tasks run on named serial queues (`pdf`, `backup`).
- Every cron task records its last successful run in the database and sends a Sentry Crons check in.
- A school job carries its `schoolId` in the payload and runs through `withSchoolJob`. A cron that touches every school lists ids with `listSchoolIds` on the platform db, then queues one job per school.

## Gotchas

- `src/index.ts` opts out of Biome's import sorting (the `biome-ignore-all` line) so `instrument.ts` stays first. Keep that line.
- Keep shutdown graceful: close pools and flush Sentry before exiting, or Coolify restarts lose in flight work.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
