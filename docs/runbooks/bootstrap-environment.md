# Runbook: bootstrap staging or production

This runbook sets up a Railway environment from nothing: the Neon branch, the Bitwarden project and machine account, the secrets, the Railway services, the domain, the first deploy, and then the demo data (staging) or the first admin (production). It ends with a table that checks the result against [spec 0012](../specs/0012-local-dev-railway-environments/index.md). You can rebuild either environment from this page alone.

Everything here is a one time setup. After it, staging deploys itself from `main` once `Check` passes, and production deploys only when you run the Promote workflow.

`<env>` below is `staging` or `production`. Production is the same as staging except where a step says otherwise.

## 0. What you need

- The Neon project (Frankfurt) with its default branch `production` (renamed from `prod`; a rename keeps the host, so connection strings do not change).
- A Bitwarden account with Secrets Manager. Note which region it lives in (bitwarden.com or bitwarden.eu): the plugin talks to bitwarden.com unless told otherwise, see step 2.
- A Railway account with two factor sign in on. Anyone who can open a Railway environment can read its `BWS_ACCESS_TOKEN`, and with it every secret of that environment, so keep the team to yourself.
- The Railway CLI on your machine (`railway login`), only for `railway ssh` in step 7.

## 1. The Neon branch

**Staging**, the first time (while `production` holds no personal data):

1. In the Neon console, create a branch `staging` from `production` with **Branch data and schema** (so it carries the migration history) and **Auto-delete: Never** (the form defaults to deleting it after a day).
2. Empty it on the owner connection in the SQL editor of `staging` (check the branch picker says `staging`). This truncates every table `production` had, whatever its migration level, and keeps the `licence_class` reference rows and the migration history (the `drizzle` schema); `truncate` passes the append only guards:
   ```sql
   do $$
   declare t text;
   begin
     select string_agg(format('%I.%I', schemaname, tablename), ', ') into t
     from pg_tables
     where (schemaname = 'public' and tablename <> 'licence_class')
        or (schemaname = 'graphile_worker' and tablename in ('_private_jobs', '_private_job_queues'));
     execute 'truncate ' || t || ' cascade';
   end $$;

   select (select count(*) from school) as schools, (select count(*) from "user") as users;
   ```
   Both counts must be 0.
3. Reset the owner role's password on `staging` (Roles, `gront_lys_owner`, Reset password). Then copy the whole owner string from **Connect** (role `gront_lys_owner`, database `gront_lys`, pooling off) for step 3, and change its `sslmode=require&channel_binding=require` ending to `sslmode=verify-full`; a password typed or copied before a second reset fails with `password authentication failed for user 'gront_lys_owner'`.
4. Compute: suspend after 5 minutes idle (AC-15a).

**Staging, rebuilt once `production` holds real data** (never copy personal data, AC-16): create a schema only child of `production`, then copy only the two migration history tables, `drizzle.__drizzle_migrations` and `graphile_worker.migrations`, with `pg_dump --data-only --table` from `production` into it on the owner connections. They hold no personal data.

**Production**: the Neon branch `production` already exists. Reset the owner role's password on it (step 1.3) and check that scale to zero is off (AC-15a): the worker's LISTEN connection needs a compute that stays up.

## 2. The Bitwarden project and machine account

1. Secrets Manager, Projects, New project: `<env>-gront-lys`.
2. Machine accounts, New machine account: `<env>-gront-lys`. On its **Projects** tab, add `<env>-gront-lys` with **Can read**, and nothing else. Without it, every secret fails with `Secret "<id>" not found` (Bitwarden answers 404, not 403, for a secret the account cannot see).
3. Access tokens, New access token, no expiry. Copy it now; it is shown once. It goes into Railway in step 4, the same value on both services, and nowhere else.
4. If the account lives on bitwarden.eu, tell the plugin in `.env.schema` (a pull request):
   ```
   # @initBitwarden(accessToken=$BWS_ACCESS_TOKEN, apiUrl="https://api.bitwarden.eu", identityUrl="https://identity.bitwarden.eu")
   ```

## 3. The secrets

Build the three connection strings from the Neon branch's **direct** host (no `-pooler`), each with `?sslmode=verify-full` (AC-15):

```
postgres://gront_lys_app:<app password>@<direct host>/gront_lys?sslmode=verify-full
postgres://gront_lys_platform:<platform password>@<direct host>/gront_lys?sslmode=verify-full
postgres://gront_lys_owner:<owner password from step 1>@<direct host>/gront_lys?sslmode=verify-full
```

Make the app and platform passwords up yourself, long and random (`openssl rand -base64 32 | tr -d '/+='`). You never set them in Neon: `db-setup` gives the roles the passwords in their strings on every deploy (AC-11a).

Add each secret to the `<env>-gront-lys` project, then send Claude the ids (never the values):

| Key | Staging | Production | Value |
|---|---|---|---|
| `DATABASE_URL` | x | x | the `gront_lys_app` string |
| `DATABASE_URL_PLATFORM` | x | x | the `gront_lys_platform` string |
| `DATABASE_URL_UNPOOLED` | x | x | the `gront_lys_owner` string |
| `BETTER_AUTH_SECRET` | x | x | `openssl rand -base64 32` |
| `DEMO_PASSWORD` | x | | 12 characters or more, not the public development one |
| `MAILJET_API_KEY`, `MAILJET_API_SECRET`, `MAILJET_WEBHOOK_SECRET` | | once email is on | spec 0009 |

The ids go into `.env.<env>` as `bitwarden("<id>")`, replacing the zero placeholders, in the same pull request as the domain (step 5) and the Sentry DSN (the web project's DSN from Sentry, Settings, Client Keys; staging and production share it).

## 4. The Railway services

1. Project `gront-lys` (create it once). Add the environment `<env>` in **EU West** (AC-21).
2. Two services from the GitHub repo, `web` and `worker`. Railway's Config as Code (`railway.json`) is deprecated and new services cannot use it, so set these in each service's Settings and press **Deploy** on the banner to apply them:

   | Setting | `web` | `worker` |
   |---|---|---|
   | Dockerfile path (Build) | `apps/web/Dockerfile` | `apps/worker/Dockerfile` |
   | Pre deploy command (Deploy) | `varlock run -- node bin/db-setup.mjs` | none |
   | Health check path, timeout | `/api/health`, 120 | none |
   | Restart policy | On failure, 5 retries | On failure, 5 retries |
   | Region, replicas | EU West, 1 | EU West, 1 |

   - Root directory: empty (the Dockerfiles build from the repo root). Watch paths: none, so one commit deploys both (AC-12).
   - Duplicating `staging` into `production` copies these settings as they are, so check the pre deploy command is not still the one off seed line from step 7 (production has no `DEMO_PASSWORD`, so that deploy fails).
   - Source branch: `main` with **Wait for CI** on (staging), or `production` with automatic deploys **on** and Wait for CI **off** (production) (AC-14). Production's push comes from the Promote workflow, which already checked CI, and a push by the Actions token starts no workflow for Railway to wait for.
3. Variables, exactly two per service (AC-10):
   - `APP_ENV` = `<env>`
   - `BWS_ACCESS_TOKEN` = the token from step 2
4. Networking, web only: Generate Domain. Copy the `*.up.railway.app` name **before the first deploy**; it becomes `APP_URL` and `BETTER_AUTH_URL` in step 5. The worker has no public domain.

## 5. The pull request with the real values

One small pull request changes `.env.<env>`: `APP_URL` and `BETTER_AUTH_URL` (the generated domain), `SENTRY_DSN`, and each `bitwarden("<id>")`. Merge it. Staging deploys it once `Check` passes.

**Production only**: create the `production` branch from a commit staging already runs. From then on a release is one step:

GitHub, Actions, **Promote**, Run workflow (from `main`). Leave the commit empty to release the head of `main`, or give the sha of an earlier commit on `main`. It moves `production` forward to that commit only if the commit is on `main`, is ahead of `production`, and every workflow in its `REQUIRED_WORKFLOWS` (today `check.yml:push` and `staging-smoke.yml`) has a passing run on it: `Check` on `main`'s own push run, the only one that runs e2e (pull requests skip it), and staging must have deployed and smoke tested the commit. Otherwise it fails and says which rule stopped it. Its summary lists the commits released, and Railway deploys the moved branch.

Staging deploys every green commit on `main`, so a green commit on `main` is one staging already runs (or ran, for an earlier one). The run uses only its own Actions token; the repo still holds no secrets. By hand, `git push origin <sha>:production` does the same move without the checks, and deploys too, so use the workflow.

The ruleset `protect main and production` (Settings, Rules; it needs GitHub Pro on a private repo) blocks deletion and force pushes on both branches and requires the `check` status check. Do not add "Require a pull request" to `production`: the Promote push would be refused. A fast forward to a commit whose `check` passed needs no bypass entry.

## 6. First deploy

Deploy (staging does this itself after the merge). Watch, in order:

1. Web's pre deploy log: `migrations applied`, `graphile worker schema ready`, `role passwords set`. If it fails, the deploy stops and nothing else changes.
2. Web: `web ready`, then the health check passes and the deploy goes live.
3. Worker: `worker ready`. A worker that logs `newest migration not applied yet, waiting` is waiting for web's pre deploy and recovers on its own.

A missing secret or a wrong token stops boot with a message naming the variable or Bitwarden, and Railway stops retrying after 5 restarts.

## 7. Demo data (staging) or first admin (production)

Both run inside the web container, so no staging or production secret ever touches your machine (AC-18).

**Staging**: run the demo seed ([spec 0017](../specs/0017-demo-seed.md)) in a terminal in the web container, set up as in the production steps below (`railway ssh`), but with `--environment staging`:

```bash
railway ssh --environment staging --service web
varlock run -- node bin/seed.mjs
```

It fills in the demo: six schools (Nord, Sør and Midt filled in, Fjord waiting for its leader, Vest paused, Øst closed), the admins `admin@example.no` and `drift@example.no`, the faglige ledere `silje@`, `ola@`, `erik@` and `kari@`, teachers, office staff, teacher cards and deviation cases, all on `@example.no` with `DEMO_PASSWORD`. The admins and leaders get two factor with one demo key, and the seed prints its `otpauth://` link in the terminal: add it to your authenticator app once (paste it, or type the `secret` part). It refuses production and any database that already holds schools it did not create. Run it again whenever you like: it adds only what is missing and sets the demo passwords again, and leaves what you changed while demoing alone.

Without a terminal, the one off pre deploy works too: set web's pre deploy command to `sh -c "varlock run -- node bin/db-setup.mjs && varlock run -- node bin/seed.mjs"`, press Deploy, wait until web is online, then set it back to `varlock run -- node bin/db-setup.mjs` and Deploy again. The key is then not printed, since it would land in the deploy log; run the seed once from a terminal later to see it (that run changes nothing else). Leave the seed out of the standing pre deploy command: a school made by hand on staging would make every deploy fail on the guard.

**Production** needs a terminal, since it asks for a password. Railway ties each SSH key to one Railway account, and `railway ssh` lands in whichever account the key belongs to (the title bar shows it). So:

1. `railway whoami` must show this Railway account. If it shows another, `railway logout`, then `railway login --browserless` and open the link in a browser signed in to this account.
2. Make a key that no other Railway account has seen, and register it while logged in here:
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/railway_gront_lys_<you> -C gront-lys-railway
   railway ssh keys add --key ~/.ssh/railway_gront_lys_<you>.pub
   ```
3. `railway link` (project `gront-lys`, environment `production`, service `web`), then connect with only that key, keeping the SSH agent's other keys out:
   ```bash
   SSH_AUTH_SOCK= railway ssh -i ~/.ssh/railway_gront_lys_<you>
   ```

Inside the container:

```bash
varlock run -- node bin/admin-create.mjs you@example.no
```

It asks for your name and a password without echo (spec 0008, AC-1). It refuses an account that already is a system admin and changes nothing. A Neon branch carried over from an earlier setup may already hold your admin; then just sign in with its old password. Until email is on, a forgotten admin password has no reset path of its own, so keep it in your password manager. If it is lost anyway, take the admin flag off on the owner connection, `delete from system_admin where user_id = (select id from "user" where lower(email) = '<email>');`, then run `admin-create` again: it asks to replace the password, sets the new one, and makes the account an admin again in one transaction.

## 8. Domains

Today production runs on `grontlys.haugestol.com` and staging on `staging-grontlys.haugestol.com` (AC-22). The domain lives in only two places: `APP_URL` and `BETTER_AUTH_URL` in `.env.<env>` (plus `EMAIL_FROM` and Mailjet's callback once email is on, [email runbook](email-mailjet.md)), and the records below. Moving to another domain later is these same steps with the new names.

Production's record is **DNS only** (not proxied by Cloudflare), so its client IP stays Railway's `x-real-ip`. Staging's record is **proxied**, so it can sit behind Cloudflare Access (AC-23), and `.env.staging` sets `CLIENT_IP_HEADER=cf-connecting-ip` (AC-25): behind the proxy, `x-real-ip` is Cloudflare's own address. Production stays unproxied on purpose. Railway cannot limit its edge to Cloudflare, so anyone can reach a proxied service straight through Railway's edge and set their own `cf-connecting-ip`, which would let them dodge the sign in throttle. Staging accepts that gap because it holds demo data only (AC-16).

Staging's name is one level under the zone (`staging-grontlys`, not `staging.grontlys`) on purpose: Cloudflare's free certificate covers `*.haugestol.com` only one level deep, so a proxied two level name would fail TLS. Proxying staging needs the whole `haugestol.com` zone on Cloudflare (the free plan cannot proxy a single subdomain whose zone lives elsewhere). If the zone is elsewhere and you would rather not move it, add staging's records as plain DNS too, set `CLIENT_IP_HEADER` back to `x-real-ip` in `.env.staging`, and skip steps 6 and 7 below: staging then stays open, as it was on its Railway name.

Do staging first, then production. For each environment:

1. **Railway.** On the web service: Settings, Networking, **Custom Domain**, enter the name (`grontlys.haugestol.com` or `staging-grontlys.haugestol.com`) and keep the port Railway suggests (the one the service listens on). Railway shows a `CNAME` record (the name pointing at a `*.up.railway.app` target) and may show a `TXT` record named `_railway-verify.<name>`.
2. **DNS.** Add exactly those records in the `haugestol.com` zone:

   | Type | Name (in the `haugestol.com` zone) | Value | Cloudflare proxy |
   |---|---|---|---|
   | `CNAME` | `grontlys` | the target Railway shows for production | off (DNS only, grey cloud) |
   | `CNAME` | `staging-grontlys` | the target Railway shows for staging | on (proxied, orange cloud) |
   | `TXT` | `_railway-verify.grontlys` (and `_railway-verify.staging-grontlys`) | the value Railway shows, if it shows one | n/a |

   With the proxy on, Cloudflare's SSL/TLS mode must be **Full** (Flexible loops redirects against Railway's https). If other sites in the zone need another mode, set Full for `staging-grontlys.haugestol.com` alone with a Configuration Rule.
3. **Wait for the certificate.** Railway shows the domain as verified with a certificate (a few minutes, sometimes up to an hour). Then `curl -s -o /dev/null -w '%{http_code}\n' https://<name>/api/health` answers `200`.
4. **Switch the env file and release.** One pull request sets `APP_URL` and `BETTER_AUTH_URL` in `.env.<env>` (and `CLIENT_IP_HEADER` for a proxied environment). Merge it only once step 3 passes for staging: staging deploys it after `Check`, and from then on its Railway name fails Better Auth's origin check, on purpose. Production changes only when you release it ([step 5](#5-the-pull-request-with-the-real-values): run the Promote workflow), so do steps 1 to 3 for production before the next release.
5. **Remove the Railway name.** On the web service, delete the generated `*.up.railway.app` domain. On staging do it right away, or the Railway name skips Cloudflare Access. On production, once the new name has worked for a day; nothing links to the old name, and it can no longer sign anyone in.
6. **Cloudflare Access (staging only, AC-23).** In Cloudflare Zero Trust (the free plan covers 50 people): Access, Applications, **Add an application**, Self hosted:
   - Application `Grønt Lys staging`, domain `staging-grontlys.haugestol.com`, a policy **Allow** with **Emails** set to you and your testers, login method one time PIN.
   - A second application, `Grønt Lys staging bypass`, with two domains, `staging-grontlys.haugestol.com/api/health` and `staging-grontlys.haugestol.com/api/email/events`, and one policy with action **Bypass** and **Everyone**. The more specific path wins, so health checks and Mailjet's callback get through.
   - The staging smoke run (`.github/workflows/staging-smoke.yml`) reads its URL from `APP_URL` in `.env.staging` and visits signed out pages and `/api/auth`, so it needs a way through Access: create a service token (Access, Service credentials, Service Tokens) named `github-staging-smoke`, add a policy with action **Service Auth** that includes that token to the `Grønt Lys staging` application, and store its Client ID and Client Secret as the GitHub repository secrets `STAGING_ACCESS_CLIENT_ID` and `STAGING_ACCESS_CLIENT_SECRET`. These two are the repo's only GitHub secrets, scoped to staging (Kasper, 2026-10-16). Rotate them in both places together.
   - Check: `curl -s -o /dev/null -w '%{http_code}\n' https://staging-grontlys.haugestol.com/` answers `302` (to `cloudflareaccess.com`), and `/api/health` answers `200`.
7. **The client IP check again (AC-25).** Run the spoof check from the table below against the new name. On staging, add `cf-connecting-ip` to the headers you vary (Cloudflare overwrites it, so the 6th try must still be throttled), and get through Access with the `github-staging-smoke` service token from step 6, sending its `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers.

## Check it worked

| Check | How | Criteria |
|---|---|---|
| The deploy ran `db-setup` once, in web's pre deploy | Web's deploy log shows the three `db-setup` lines; the worker's shows none | AC-11, AC-11a |
| Health check gates traffic | Railway shows the web deploy healthy on `/api/health` | AC-13 |
| Railway holds two variables per service | Each service's Variables tab lists only `APP_ENV` and `BWS_ACCESS_TOKEN` | AC-10 |
| A bad secret stops boot | Delete one secret's value in Bitwarden, redeploy: the deploy fails naming it; put it back, redeploy | AC-6 |
| A wrong token stops boot | Set `BWS_ACCESS_TOKEN` to a wrong value, redeploy: fails naming Bitwarden, stops after 5 restarts; set it back | AC-6 |
| Role passwords come from Bitwarden | Change the app password inside `DATABASE_URL` in Bitwarden, redeploy: the app still connects | AC-11a |
| Region | Both services and the environment show EU West | AC-21 |
| Staging follows `main` after CI | A merge with `Check` red does not deploy; green does | AC-14 |
| Staging smoke runs after each deploy | Actions shows a green `Staging smoke <sha>` run for the commit staging just deployed; a manual run (Run workflow on `main`) does the same | |
| Production deploys by hand only | A merge to `main` leaves production alone; running Promote releases that commit | AC-14 |
| The client IP cannot be spoofed | Sign in wrongly 6 times with a different `x-forwarded-for` and `x-real-ip` (and on staging `cf-connecting-ip`) on each try: the 6th is still throttled | AC-25 |
| Staging sits behind Access | `/` redirects to Cloudflare Access; `/api/health` answers 200; the Railway name is gone | AC-22, AC-23 |
| Sentry sees both sides | Throw a test error on the server and in the browser: both arrive tagged with `<env>` and the commit | AC-9 |
| Staging has demo data only | `select email from "user";` on `staging` lists only the demo accounts | AC-16, AC-17 |
| Email | Both run `EMAIL_TRANSPORT=mailjet`, each with its own Mailjet account and sender ([email runbook](email-mailjet.md)) | AC-24 |
