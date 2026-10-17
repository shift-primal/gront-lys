# Runbook: nightly backups and the restore drill

Every night at 02:00 UTC a `backup` cron service in Railway's `production` environment dumps the Neon `production` branch with `pg_dump` on the owner connection, encrypts the dump with `age` to a public key, and uploads it to a Cloudflare R2 bucket in the EU whose lock rule keeps every object for 35 days ([spec 0012](../specs/0012-local-dev-railway-environments/index.md), AC-27, as amended 2026-10-16). The private key that opens the dumps never touches Railway, Bitwarden Secrets Manager or the repo. So a copy of the data lives outside both Railway and Neon, and a leaked Railway or Bitwarden token can neither read a dump nor delete one. The lock rule itself can be removed by someone with bucket settings rights in your Cloudflare account, so keep that account on two factor sign in and to yourself.

Neon's own point in time restore stays the first answer to "undo the last hour". These dumps are for when Neon itself is gone or wrong for longer than its history window.

Staging has no backup: it holds only demo data.

The image is `ops/backup/Dockerfile`: `postgres:18` (so `pg_dump` matches the server's major), `age`, `rclone` and varlock. `backup.sh` runs nightly; `restore.sh` and `counts.sql` are for the drill below, on your own machine.

## Set it up (once)

### 1. The bucket

1. In the Cloudflare dashboard, R2 Object Storage. The first time, Cloudflare asks you to turn R2 on with a payment method; the free tier (10 GB of storage a month, no egress fees) covers these dumps for a long while.
2. Create bucket: a name such as `gront-lys-backups`, location **Specify jurisdiction, European Union (EU)**, default storage class **Standard** (the free tier covers Standard only). The jurisdiction can only be set when the bucket is made, and it keeps the data in the EU.
3. Copy the bucket's S3 API endpoint from its Settings. For an EU bucket it looks like `https://<account id>.eu.r2.cloudflarestorage.com`.

### 2. The lock, the expiry and the token

In the bucket's Settings:

1. **Bucket lock rules**, Add rule: name `keep-35-days`, no prefix (the whole bucket), retain for **35 days**. While it holds, nobody can delete or overwrite a dump through the API, the backup's token included.
2. **Object lifecycle rules**, Add rule: name `expire-dumps`, no prefix, delete objects **35 days** after upload. A lock always wins over lifecycle, so nothing goes before its 35 days are up.

Then R2 Object Storage, **Manage API tokens**, Create API token:

- Permissions: **Object Read & Write**, applied to **this bucket only**. It cannot change bucket settings, so it cannot remove the lock.
- TTL: forever. Copy the **Access Key ID** and the **Secret Access Key**; the secret is shown once.

### 3. The age key pair

On your own machine (`brew install age`, or `apt install age`):

```bash
age-keygen -o gront-lys-backup.key   # prints "Public key: age1…"
```

- The **private key** (the whole file) goes into your Bitwarden **vault** (Password Manager, a secure note), not Secrets Manager, plus one offline copy (printed, or on a USB stick in a drawer). Then delete the file. Without it no dump can be opened, and nobody else can make it again.
- The **public key** (`age1…`) is not a secret. It goes into `.env.production` in step 5.

### 4. The secrets

In the `production-gront-lys` Bitwarden project, create two secrets, `BACKUP_ACCESS_KEY` and `BACKUP_SECRET_KEY`, with the token's keys from step 2, and copy each one's id ([secrets runbook](secrets-manager.md)). The web and worker services read the same project and `.env.production`, so they resolve these two as well, though nothing in them uses them. That is why the token reaches this one bucket and its objects only: at worst a leaked token could add objects there, never open a dump (that needs your private key) or delete one (the lock).

### 5. The pull request with the values

One small change to `.env.production`:

```bash
BACKUP_AGE_RECIPIENT=age1…
BACKUP_BUCKET=gront-lys-backups
BACKUP_ENDPOINT=https://<account id>.eu.r2.cloudflarestorage.com
BACKUP_ACCESS_KEY=bitwarden("<id>")
BACKUP_SECRET_KEY=bitwarden("<id>")
```

Merge it, then release it to production with the Promote workflow, as for any release ([bootstrap runbook](bootstrap-environment.md)).

### 6. The Railway service

In the `gront-lys` project, `production` environment only, add a service `backup` from the GitHub repo, following the `production` branch with automatic deploys on and Wait for CI off, like web and worker (Promote has already checked CI):

| Setting | Value |
|---|---|
| Dockerfile path (Build) | `ops/backup/Dockerfile` (root directory empty) |
| Cron schedule (Deploy) | `0 2 * * *` (UTC) |
| Restart policy | Never (a failed night shows as a failed run; the next night tries again) |
| Region, replicas | EU West, 1 |
| Networking | no public domain |
| Variables | `APP_ENV` = `production`, `BWS_ACCESS_TOKEN` = production's token |

The start command is the image's own (`varlock run -- /backup.sh`). Deploy it. A cron service has nothing to watch until its time comes, so for the first run set the schedule to a few minutes from now, watch the run, then set it back to `0 2 * * *`.

This first run is also the first real upload to R2 (CI uses a stand in bucket), so watch it. A good run logs two lines and exits 0:

```
backup dumped: 123456 bytes
backup uploaded: production/2026/10/gront_lys-20261017T020000Z.dump.age, 98765 bytes
```

A missing variable, a wrong key or an unreachable bucket logs `backup failed: …` or the tool's own error and exits non zero, and Railway marks that run failed. Check that your Railway notification settings email you about failed runs, so a failed night reaches you; until the monthly backup check arrives in the inbox (F-018), look once a month that the newest object in the bucket is from last night, since a cron that never starts reports no failure.

### 7. The record of processing

The dump is a processing activity of its own. Until Grønt Lys has its records of processing (GDPR art. 30), this is the entry to carry into them:

| Field | Entry |
|---|---|
| Activity | Nightly encrypted backup of the production database |
| Purpose | Restoring the service and its data after loss or damage (art. 32 (1) (c)) |
| Data | Everything in the production database: the schools' and their people's data |
| Where | Cloudflare, Inc., R2 bucket in the EU jurisdiction; stored in the EU. Cloudflare is a US company, so its processing agreement relies on the EU US Data Privacy Framework or standard contractual clauses, as with Railway |
| Kept | 35 days, then deleted by the bucket's expiry rule |
| Security | Encrypted with age before it leaves Railway; only the product owner holds the private key; a 35 day bucket lock against deletion and overwrite; a token that reaches only this bucket's objects |

Cloudflare joins the processor list in the privacy page and the processing agreement, next to Railway and Neon.

## The restore drill

Run it once after setup, then every quarter (spec 0001), and after any change to `ops/backup/`. It proves the private key still opens the dumps and that a dump restores whole. Personal data goes into a scratch Neon branch and nowhere else; your machine only passes the encrypted file through.

1. **The dump**: make an empty folder outside the repo (`mkdir ~/gront-lys-backup`), so git never sees the key or the dump and `docker build` never copies them. In the Cloudflare dashboard, open the bucket and download last night's `.dump.age` from `production/<year>/<month>/` into it. The download is named after the whole path, `production_<year>_<month>_gront_lys-<stamp>.dump.age`.
2. **The key**: from your vault, save the private key to `gront-lys-backup.key` next to it. The `AGE-SECRET-KEY-1…` line alone is enough. Once the image is built (step 4), `docker run --rm -i backup age-keygen -y < gront-lys-backup.key` must print the `BACKUP_AGE_RECIPIENT` in `.env.production`.
3. **The target**: in Neon, create a branch `restore-drill` from `production`. On it, Databases, New database `restore_drill`, owner `gront_lys_owner`. Reset `gront_lys_owner`'s password on `restore-drill` (this changes only that branch), and copy its connection string for the `restore_drill` database (pooling off), ending in `sslmode=verify-full`.
4. **Build the image** from the repo root, on an up to date `main`: `docker build -f ops/backup/Dockerfile -t backup .`
5. **Restore**, in the folder that holds the two files. Run the two commands one at a time: `read` waits for you to paste the connection string and shows nothing while you do, which keeps it out of your history and out of any file:
   ```bash
   read -rs RESTORE_DATABASE_URL; export RESTORE_DATABASE_URL
   docker run --rm -v "$PWD:/work" -e RESTORE_DATABASE_URL backup /restore.sh \
     /work/production_<year>_<month>_gront_lys-<stamp>.dump.age /work/gront-lys-backup.key
   ```
   It decrypts, restores in one transaction (all or nothing), and prints the rows per table. It skips the default privileges Neon keeps for its own internal role (`cloud_admin`), which only a superuser may set and which the new database already has; it says how many it skipped.
6. **Compare**: in Neon's SQL editor on `restore-drill`, role `gront_lys_owner`, run [`ops/backup/counts.sql`](../../ops/backup/counts.sql) on database `gront_lys` (the branch's copy of production, the source side). The counts should match what the restore printed for `restore_drill`, give or take the rows written since 02:00.
   If the restore stops on an error (it runs as `gront_lys_owner`, not a superuser, so an extension or grant Neon keeps for itself can do that), nothing is half restored: note the statement, and fix `restore.sh` before calling the drill passed.
7. **Clean up**: delete the `restore-drill` branch in Neon, delete the key file and the dump from your machine (`rm`, then empty the trash), `unset RESTORE_DATABASE_URL`. Note the date and the result below.

If the database is ever really lost, restore into a fresh, empty `gront_lys` database the same way, but create the roles first: the dump grants to `gront_lys_app` and `gront_lys_platform`, and a restore that names a missing role stops. On a Neon branch made from a surviving branch they already exist; on a new project, create them in Neon (Roles, New role) before step 5. Then point the three connection strings in Bitwarden at the new database and redeploy; `db-setup` sets the role passwords ([database roles runbook](database-roles.md)).

| Drill | Dump | Result |
|---|---|---|
| 2026-10-17, first | `production/2026/10/gront_lys-20261017T085812Z.dump.age` (223 KB) | Passed after `restore.sh` learned to skip Neon's `cloud_admin` default privileges. The key opened the dump, 25 tables restored, every count equal to the source. The source had 4 more tables (`class_authorisation`, `class_authorisation_check`, `email_change`, `two_factor`, all empty): migrations the first production deploy after this dump added, since Railway's automatic deploys for production had been off until then. |

## Check it worked

| Check | How | Criteria |
|---|---|---|
| The service runs nightly in production only | Railway: `backup` exists only in `production`, cron `0 2 * * *`, a successful run each morning | AC-27 |
| Railway holds two variables | `backup`'s Variables tab lists only `APP_ENV` and `BWS_ACCESS_TOKEN` | AC-10 |
| The dump is encrypted | A downloaded `.dump.age` starts with `age-encryption.org/v1`, not `PGDMP` | AC-27 |
| The lock holds | Delete last night's dump in the dashboard: R2 refuses while the rule holds | AC-27 |
| Expiry | The bucket shows the 35 day lifecycle rule; after day 36 the oldest dumps are gone | AC-27 |
| A dump restores | The restore drill above, counts match | AC-27 |
