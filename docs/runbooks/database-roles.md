# Runbook: database roles and the test branch

Grønt Lys talks to Postgres as three roles. Migrations create the two app roles without a login, so their passwords live only here, never in the repo. Decided in [spec 0002](../specs/0002-data-model-tenancy/index.md).

| Role | Env var | Connection | Used for |
|---|---|---|---|
| `gront_lys_app` | `DATABASE_URL` | pooled (`-pooler` host) | all school work, under row level security |
| `gront_lys_platform` | `DATABASE_URL_PLATFORM` | pooled | the admin area and worker school lists; never reads names |
| `gront_lys_owner` | `DATABASE_URL_UNPOOLED` | direct | migrations, Graphile Worker, the seed, dev tools |

Web and worker refuse to boot if `DATABASE_URL` or `DATABASE_URL_PLATFORM` points at a role that can bypass row level security or owns the tables, or if the two strings are swapped. That is the check telling you a step below was missed.

Roles live per Neon branch. A branch created from another copies its roles and passwords at that moment; later changes do not flow across. So you set passwords once on each long lived branch (`prod`, `dev`) and create `test` after `prod` has them.

## Rotating passwords

Reset `gront_lys_owner` in the Neon console (branch, Roles & Databases, Reset password), then:

```bash
pnpm db:rotate test   # or dev, prod
```

It asks for the new owner password, generates new app and platform passwords, saves all three strings in Secrets Manager (keys prefixed with the branch, such as `TEST_DATABASE_URL`) and sets the passwords on the branch. For `test` and `prod` it then pushes GitHub's copies (`pnpm secrets:github`), and for `prod` it also syncs Coolify and redeploys (`pnpm secrets:coolify`). Needs `bws` with the token in your keyring ([the Secrets Manager runbook](secrets-manager.md)), `jq` and `psql`. Steps 1 to 4 below are the same thing by hand.

On `prod` there is a short gap. The new passwords take effect the moment they are set, but the running web and worker still hold the old strings until Coolify has redeployed them. Their open connections keep working; new ones fail, so some requests error for a few minutes. The script asks before it touches `prod`. Run it at a quiet time, and check both apps log `ready` after the redeploy.

## 1. Make a password per role and branch

A strong random value, safe in a URL:

```bash
openssl rand -base64 36 | tr -d '/+=' | cut -c1-40
```

Keep each in your password manager, labelled with role and branch.

## 2. Set the passwords (Neon SQL editor, role `gront_lys_owner`)

Pick the branch in the SQL editor, then run this. It creates the role if the migration has not run yet on that branch, and is safe to run again:

```sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gront_lys_app') THEN
    CREATE ROLE gront_lys_app NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gront_lys_platform') THEN
    CREATE ROLE gront_lys_platform NOBYPASSRLS;
  END IF;
END
$$;
ALTER ROLE gront_lys_app LOGIN PASSWORD '<app password>';
ALTER ROLE gront_lys_platform LOGIN PASSWORD '<platform password>';
```

Do this on `prod` first (before the first deploy that carries spec 0002, see step 6), then on `dev`.

Never create these roles in the Neon console: console roles get `BYPASSRLS`, and boot will refuse them.

## 3. Build the connection strings

Copy the owner's connection strings from the Neon console (Connect, branch, role `gront_lys_owner`, pooled and direct) and swap user and password:

```
postgresql://gront_lys_app:<app password>@ep-xxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full
postgresql://gront_lys_platform:<platform password>@ep-xxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full
```

The app and platform roles always use the `-pooler` host.

## 4. Local secrets (dev branch)

In Secrets Manager, the project `gront-lys` holds three dev secrets: `DEV_DATABASE_URL` (the app string), `DEV_DATABASE_URL_PLATFORM` and `DEV_DATABASE_URL_UNPOOLED` (the owner's direct string). `.env.schema` reads them through varlock. Then check all three:

```bash
pnpm db:ping      # app, platform and direct answer, and the two app roles stay under RLS
pnpm db:seed      # optional: dev schools and members
```

If `db:ping` fails to authenticate on the pooled host while the same role works on the direct host, stop: Neon's pooler is not accepting the SQL created role, and spec 0002 needs a new decision (`/architect data model & tenancy`).

## 5. The `test` branch for integration tests

1. Neon console, Branches, **Create branch**: name `test`, parent `prod`, **Schema only** (so no production data ever lands in it). Create it after step 2 ran on `prod`, so it copies the passwords.
2. Build its three connection strings as in step 3 and store them in `gront-lys` as `TEST_DATABASE_URL`, `TEST_DATABASE_URL_PLATFORM` and `TEST_DATABASE_URL_UNPOOLED`.
3. Migrate it and run the tests:

```bash
pnpm db:migrate:test
pnpm test         # the integration project now runs instead of skipping
```

4. GitHub secrets, so the `check` workflow migrates and tests the same branch:

```bash
pnpm secrets:github   # pushes every GitHub secret from Secrets Manager, the test ones included
```

Run it again after any rotation, once Secrets Manager holds the new strings.

## 6. Production (Coolify)

Do this before you merge the first change that carries spec 0002, because the new images refuse to boot on the owner role:

1. Step 2 on `prod`.
2. In both Coolify apps (`gront-lys-web`, `gront-lys-worker`): set `DATABASE_URL` to the app string, add `DATABASE_URL_PLATFORM`. Leave `DATABASE_URL_UNPOOLED` on the owner.
3. Merge. The deploy workflow migrates with the owner (the GitHub `DATABASE_URL_UNPOOLED` secret stays as it is), then redeploys.

A new branch (a preview, say) created from `prod` inherits the roles and passwords, so only its hostnames change.
