# Runbook: database roles

Grønt Lys talks to Postgres as three roles ([spec 0002](../specs/0002-data-model-tenancy/index.md)). Every environment uses direct connections (no `-pooler` host) with `sslmode=require` in staging and production ([spec 0012](../specs/0012-local-dev-railway-environments/index.md), AC-15).

| Role | Env var | Used for |
|---|---|---|
| `gront_lys_app` | `DATABASE_URL` | all school work, under row level security |
| `gront_lys_platform` | `DATABASE_URL_PLATFORM` | the admin area and worker school lists; never reads names |
| `gront_lys_owner` | `DATABASE_URL_UNPOOLED` | migrations, Graphile Worker, `db-setup`, the seed, `admin-create` |

Web and worker refuse to boot if `DATABASE_URL` or `DATABASE_URL_PLATFORM` points at a role that can bypass row level security or owns the tables, or is a member of a role that can (or of the other app role), or if the two strings are swapped.

## Where the passwords live

Each password lives in exactly one place: inside its connection string. In development that is the committed `.env.development` (the owner's also sits in `ops/postgres/init.sql`); in staging and production it is the environment's Bitwarden project ([Secrets Manager runbook](secrets-manager.md)).

Migrations create `gront_lys_app` and `gront_lys_platform`. You never set their passwords by hand: `db-setup` (`packages/db/src/setup.ts`) runs on the owner connection in `pnpm dev`, the integration tests, CI and every deploy's pre deploy step. It applies the migrations, then gives each of the two roles the password inside its own connection string. Running it again changes nothing. It refuses a string for the wrong role, so a mixed up variable never resets the wrong password.

The owner role is Neon's own (locally, the compose init script's). Its password is set in Neon, and `db-setup` only uses it.

Never create the app or platform role in the Neon console: console roles get `BYPASSRLS`, and boot will refuse them.

## Rotate the app or platform password

1. Make a new password: `openssl rand -base64 32 | tr -d '/+='`.
2. In the environment's Bitwarden project, put it into the `DATABASE_URL` (or `DATABASE_URL_PLATFORM`) string in place of the old one.
3. Redeploy in Railway. Web's pre deploy log shows `role passwords set`, then both services start with the new string.

Between the pre deploy and the new services going live, the old services still hold the old string. Their open connections keep working; new ones fail, so a few requests may error. Do it at a quiet time.

## Rotate the owner password

1. In the Neon console, the environment's branch, Roles, `gront_lys_owner`, Reset password.
2. Put the new password into the `DATABASE_URL_UNPOOLED` string in Bitwarden.
3. Redeploy in Railway. The pre deploy fails until step 2 is done, and nothing else changes.

## Development

`docker compose down -v` wipes the local database; `docker compose up -d` and `pnpm dev` (or `pnpm db:setup`) build it again with the passwords in `.env.development`. To check all three roles answer and the two app roles stay under row level security:

```bash
pnpm db:ping
```
