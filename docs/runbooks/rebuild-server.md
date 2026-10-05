# Runbook: rebuild the production server

How to get Grønt Lys running again on a fresh Hetzner VPS. Data is safe while the server is gone (Postgres lives in Neon, images in GHCR), so this is only about the runtime. Decided in [spec 0001](../specs/0001-stack-architecture/index.md).

## 1. Server

1. Hetzner Cloud, Nuremberg or Falkenstein, about 4 vCPU and 8 GB RAM, Ubuntu LTS. Turn on Hetzner's automatic backups.
2. Cloud Firewall: allow only 22, 80 and 443.
3. SSH: keys only, root password login off. Install `unattended-upgrades`.
4. Install Coolify (see coolify.io docs). Reboot when the login banner says `System restart required`.

## 2. Coolify settings

- **Settings → API access: Enabled.** Allowed API IPs stays empty (GitHub runners use changing addresses; the token is the protection).
- **Keys & Tokens → API tokens:** create `github-actions-deploy` with the **deploy** permission only.

## 3. Registry login (on the server, as root)

The repo is private, so its GHCR images are too. Create a **classic** GitHub token with only `read:packages`, then:

```bash
docker login ghcr.io -u shift-primal     # paste the token as password
docker pull ghcr.io/shift-primal/gront-lys-app/web:latest   # proves it works
```

## 4. Two apps in project `grontlys`, environment `production`

Both: **New Resource → Docker Image**, tag `latest`.

| Setting | `gront-lys-web` | `gront-lys-worker` |
|---|---|---|
| Image | `ghcr.io/shift-primal/gront-lys-app/web` | `ghcr.io/shift-primal/gront-lys-app/worker` |
| Domain | `https://grontlys.haugestol.com` (no port suffix, no sslip domain) | none |
| Ports exposes | `3000` | empty |
| Port mappings | empty | empty |
| Health check | path `/api/health`, port `3000` | off |
| Memory limit | `1g` | `2g` |

Environment variables, the same in both, Production only (delete any Preview copies). Build time off, runtime on, literal on for the URLs and DSN:

```
APP_ENV=production
APP_URL=https://grontlys.haugestol.com
DATABASE_URL=<Neon branch `prod`, pooled (-pooler host), role gront_lys_app>?sslmode=verify-full
DATABASE_URL_PLATFORM=<Neon branch `prod`, pooled (-pooler host), role gront_lys_platform>?sslmode=verify-full
DATABASE_URL_UNPOOLED=<Neon branch `prod`, direct, role gront_lys_owner>?sslmode=verify-full
SENTRY_DSN=<Sentry EU DSN, ingest.de.sentry.io>
LOG_LEVEL=info
```

Keep these in the Secrets Manager project `gront-lys`, each key prefixed `PROD_` ([the Secrets Manager runbook](secrets-manager.md)), and push them with the Coolify CLI instead of typing them in. One time: install `coolify`, make an API token (Keys & Tokens, permissions read, read:sensitive, write, deploy), store it in `gront-lys` as `COOLIFY_CLI_TOKEN`, then:

```bash
coolify context add -d gront-lys https://admin.haugestol.com "$(BWS_ACCESS_TOKEN="$(secret-tool lookup service bws account gront-lys)" bws secret list -o json | jq -r '.[] | select(.key=="COOLIFY_CLI_TOKEN") | .value')"
pnpm secrets:coolify   # syncs both apps from Secrets Manager and redeploys them
```

`coolify context add` takes the token as an argument, so it shows in `ps` for that one call, the same trade off `db:rotate` makes with `bws` (each new string is an argument for one call). Fine on a machine only you use; run both somewhere else only if nobody else is logged in.

The sync sends each app only the keys it reads (the lists are at the top of `scripts/coolify-env.sh`); the Mailjet keys join once email goes live ([Mailjet runbook](email-mailjet.md)).

A missing or wrong value stops the app at boot with `Invalid environment:` in its log. The two app role passwords come from [the database roles runbook](database-roles.md).

## 5. GitHub Actions secrets

Store the values in the Secrets Manager project `gront-lys` first: the deploy token from step 2 as `COOLIFY_TOKEN`, each app's Webhooks → deploy URL as `COOLIFY_WEBHOOK_WEB` and `COOLIFY_WEBHOOK_WORKER`. Then push all secrets from Secrets Manager (the map is `scripts/github-secrets/.env.schema`):

```bash
pnpm secrets:github
```

The webhook is called with `POST`; the Coolify address in it must be reachable from the internet.

## 6. Deploy and check

Rerun the latest `Deploy` workflow (or push to `main`). It builds both images, runs migrations, then calls both webhooks. Then:

- `curl https://grontlys.haugestol.com/api/health` returns `{"status":"ok"}`.
- Web log shows `web ready`; worker log shows `worker ready`.
- Traefik must replace `x-forwarded-for`, never pass a client value through or append to it: the sign in throttle and the session list trust that header (spec 0006). Sign in with a made up header (`curl -H 'x-forwarded-for: 203.0.113.77' -H 'origin: https://grontlys.haugestol.com' -H 'content-type: application/json' -d '{"email":"…","password":"…"}' https://grontlys.haugestol.com/api/auth/sign-in/email`), then check that the newest `session.ip_address` is your own public address, not `203.0.113.77` and not empty. Run this again whenever Traefik or Coolify changes, and before putting a CDN such as Cloudflare in front: a CDN adds its own hop, and the header rule then has to be revisited.

On a fresh production database (no accounts yet), go on to [first admin and first school](first-admin-and-school.md).
