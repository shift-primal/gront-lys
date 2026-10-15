# Runbook: Bitwarden Secrets Manager

Staging and production read their secrets from Bitwarden Secrets Manager through varlock's Bitwarden plugin ([spec 0012](../specs/0012-local-dev-railway-environments/index.md)). Development has no secrets: `.env.development` is committed and only works against the compose Postgres on your own machine. Nothing in the repo copies, pushes or rotates a secret.

## Layout

One Bitwarden project and one machine account per environment, both named `<env>-gront-lys`:

| Project | Machine account | Its token lives in |
|---|---|---|
| `staging-gront-lys` | `staging-gront-lys`, read only, this project only | Railway, `staging` environment, `BWS_ACCESS_TOKEN` on `web` and `worker` |
| `production-gront-lys` | `production-gront-lys`, read only, this project only | Railway, `production` environment, `BWS_ACCESS_TOKEN` on `web` and `worker` |

The token lives in Railway and nowhere else: not on your machine, not in GitHub. Railway sets only `APP_ENV` and `BWS_ACCESS_TOKEN` on each service; every other value comes from `.env.<env>` in the repo.

`.env.staging` and `.env.production` hold the public values in plain text and point at each secret by id with `bitwarden("<id>")`, since the plugin reads nothing else. A comment above each names what it is.

| Secret | Staging | Production |
|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_PLATFORM`, `DATABASE_URL_UNPOOLED` | x | x |
| `BETTER_AUTH_SECRET` | x | x |
| `SENTRY_DSN` | x | x |
| `DEMO_PASSWORD` | x | |
| `MAILJET_API_KEY`, `MAILJET_API_SECRET`, `MAILJET_WEBHOOK_SECRET` | | once email is on ([Mailjet runbook](email-mailjet.md)) |

Setting up a project, its machine account and its token from nothing is step 2 of the [bootstrap runbook](bootstrap-environment.md).

## Add a secret

1. Declare the variable in the Zod env schema in `packages/config` and in `.env.schema`, marked `@sensitive`, in the same change.
2. Create the secret in `<env>-gront-lys`, keyed by its env var name.
3. Copy its id (the secret's menu, Copy secret UUID).
4. Point `.env.<env>` at it with `bitwarden("<id>")`, merge, and deploy.

## Change a secret

Edit its value in Bitwarden and redeploy the environment in Railway. The id stays the same, so the repo does not change. For the database passwords, see the [database roles runbook](database-roles.md).

## Replace a token

Machine accounts, `<env>-gront-lys`, Access tokens: make a new one (no expiry, shown once), paste it into `BWS_ACCESS_TOKEN` on both services in that Railway environment, deploy, then revoke the old one. A wrong token stops boot with a message naming Bitwarden.
