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
| `MAILJET_API_KEY`, `MAILJET_API_SECRET`, `MAILJET_WEBHOOK_SECRET` | x | x ([Mailjet runbook](email-mailjet.md)) |
| `BACKUP_ACCESS_KEY`, `BACKUP_SECRET_KEY` | | x ([backups runbook](backups.md)) |

Setting up a project, its machine account and its token from nothing is step 2 of the [bootstrap runbook](bootstrap-environment.md).

## Add a secret

1. Declare the variable in the Zod env schema in `packages/config` and in `.env.schema`, marked `@sensitive`, in the same change.
2. Create the secret in `<env>-gront-lys`, keyed by its env var name.
3. Copy its id (the secret's menu, Copy secret UUID).
4. Point `.env.<env>` at it with `bitwarden("<id>")`, merge, and deploy.

## Change a secret

Edit its value in Bitwarden and redeploy the environment in Railway. The id stays the same, so the repo does not change. For the database passwords, see the [database roles runbook](database-roles.md).

A new `BETTER_AUTH_SECRET` signs everyone out, forgets remembered browsers, and makes every two factor setup unreadable: Better Auth encrypts each authenticator key and its recovery codes with it. Reset two factor for everyone before the deploy (the SQL in [Rotate everything after a leak](#rotate-everything-after-a-leak), step 6); each person sets it up again at their next sign in.

## Replace a token

Machine accounts, `<env>-gront-lys`, Access tokens: make a new one (no expiry, shown once), paste it into `BWS_ACCESS_TOKEN` on both services in that Railway environment, deploy, then revoke the old one. A wrong token stops boot with a message naming Bitwarden.

## Rotate everything after a leak

When a `BWS_ACCESS_TOKEN` may have leaked (Railway's env var breach of 21 October 2026 was one), treat every secret in that environment's project as leaked too. Production first, then staging. Do the steps in this order; the running services keep what they read at boot, so the app stays up until step 5.

1. **Check for misuse first**, since step 6 deletes the session rows. In the Neon SQL editor on the environment's branch: `pg_roles` lists only Neon's own roles (`cloud_admin`, `neon_service`, `neon_superuser`) and our three; `system_admin`, recent rows in `"user"`, `session` and `account_event` (with their IP addresses) hold nothing you do not know. Then the branch's Monitoring graphs, the Railway deployments and logs, the R2 bucket's objects and the Cloudflare audit log, and Mailjet's statistics for sends you did not cause.
2. **The token** ([Replace a token](#replace-a-token)): a new one, revoke every older one at once, and keep the new one out of Railway until you can deploy straight after (in your vault until then, deleted after).
3. **New values in Bitwarden**: `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), `MAILJET_WEBHOOK_SECRET` (`openssl rand -hex 32`), the passwords inside `DATABASE_URL` and `DATABASE_URL_PLATFORM` (`openssl rand -base64 32 | tr -d '/+='`, a different one each), and on staging `DEMO_PASSWORD`.
4. **New keys at the providers**: Mailjet's Regenerate secret key into `MAILJET_API_SECRET` (the environment's own Mailjet account); on production a new R2 token for the backup bucket into `BACKUP_ACCESS_KEY` and `BACKUP_SECRET_KEY`, then delete the old token. Email stops until the deploy.
5. **The owner password** ([database roles runbook](database-roles.md#rotate-the-owner-password)) into `DATABASE_URL_UNPOOLED`, right before the deploy: the worker's new connections fail from here.
6. **Two factor**, in the SQL editor on the branch:
   ```sql
   begin;
   insert into account_event (user_id, kind) select user_id, 'two_factor_reset' from two_factor;
   update "user" set two_factor_enabled = false where two_factor_enabled;
   delete from two_factor;
   delete from verification where identifier like 'trust-device-%' or identifier like '2fa-%';
   delete from session;
   commit;
   ```
7. **Deploy**: the new token on every service of the environment (`backup` too on production), then redeploy, web first. Web's pre deploy log shows `role passwords set`. A `Secret "<id>" not found` for every secret, even untouched ones, means the token's machine account cannot see the project.
8. **After**: point Mailjet's four callbacks at the new webhook secret ([Mailjet runbook](email-mailjet.md#5-the-event-callback)), sign in and set up two factor again, and on staging run the demo seed again for the new demo password and key.

No action for `SENTRY_DSN` (public by design, the browser gets it), `MAILJET_API_KEY` (the public half), the Cloudflare Access service token (a GitHub secret) or the age private key (offline).
