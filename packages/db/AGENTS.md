# packages/db (`@gront-lys/db`)

## Overview

The Drizzle schema, SQL migrations, and the two database clients (pooled and direct) for Neon Postgres. Web and worker both import it.

## Stack

Drizzle ORM 0.45 with `drizzle-kit`, `pg` (node-postgres over TCP).

## Key files

| File | Owns |
|---|---|
| `src/client.ts` | `createPooledDb`, `createDirectPool`, `verifyConnection` (retries for scale to zero) |
| `src/schema/index.ts` | Schema entry, exported as `@gront-lys/db/schema` |
| `migrations/` | Generated SQL; commit every file, never edit an applied one |
| `drizzle.config.ts` | Uses `DATABASE_URL_UNPOOLED` (or `TEST_DATABASE_URL_UNPOOLED` with `DB_TARGET=test`), injected by varlock through the root scripts |

## Commands

```bash
pnpm db:generate    # SQL migration from the schema
pnpm db:migrate     # apply on the direct connection (CI runs this before deploy)
pnpm db:ping        # both Neon endpoints answer
```

## Gotchas

- Pooled client (`DATABASE_URL`, Neon PgBouncer in transaction mode): never give a query a `name` or call `.prepare('name')`. Named statements break across connections.
- Direct connection (`DATABASE_URL_UNPOOLED`) is only for Graphile Worker, the web LISTEN connection, migrations, and backups.
- Writes others should see call `pg_notify('school_events', ...)` inside the same transaction, with ids and a kind only, never names or text.
- Tenancy enforcement is decided in spec #3; until then, don't invent one.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
