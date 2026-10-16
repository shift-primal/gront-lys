# Runbook: nightly backups and the restore drill

Every night at 02:00 UTC a `backup` cron service in Railway's `production` environment dumps the Neon `production` branch with `pg_dump` on the owner connection, encrypts the dump with `age` to a public key, and uploads it to a Hetzner Object Storage bucket that keeps every object for 35 days and cannot be emptied sooner, not even by you ([spec 0012](../specs/0012-local-dev-railway-environments/index.md), AC-27). The private key that opens the dumps never touches Railway, Bitwarden Secrets Manager or the repo. So a copy of the data lives outside both Railway and Neon, and a leaked Railway or Bitwarden token cannot read or delete it.

Neon's own point in time restore stays the first answer to "undo the last hour". These dumps are for when Neon itself is gone or wrong for longer than its history window.

Staging has no backup: it holds only demo data.

The image is `ops/backup/Dockerfile`: `postgres:18` (so `pg_dump` matches the server's major), `age`, `rclone` and varlock. `backup.sh` runs nightly; `restore.sh` and `counts.sql` are for the drill below, on your own machine.

## Set it up (once)

### 1. The bucket

1. In the Hetzner Console, make a project of its own for this, for example `gront-lys`. Hetzner's S3 keys reach every bucket in their project, so a separate project keeps the backup key away from anything else you run there.
2. Object Storage, Create Bucket: location Falkenstein (`fsn1`) or Nuremberg (`nbg1`), a name such as `gront-lys-backups`, visibility **private**, and **Object Lock on**. Object Lock can only be turned on when the bucket is made.
3. Security, S3 credentials, Generate: copy the access key and the secret key. The secret is shown once.

### 2. Retention and expiry

The console makes the bucket; its default retention and its expiry rule are set over the S3 API. With Docker and the two keys from step 1 (typed into your shell, so they stay out of your history):

```bash
read -r AWS_ACCESS_KEY_ID; read -rs AWS_SECRET_ACCESS_KEY; export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
B=gront-lys-backups; E=https://fsn1.your-objectstorage.com   # your bucket and location
aws() { docker run --rm -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION=fsn1 amazon/aws-cli --endpoint-url "$E" "$@"; }

# Every new object is locked for 35 days in compliance mode: nobody can delete it sooner.
aws s3api put-object-lock-configuration --bucket "$B" --object-lock-configuration \
  '{"ObjectLockEnabled":"Enabled","Rule":{"DefaultRetention":{"Mode":"COMPLIANCE","Days":35}}}'

# After 35 days a dump expires, and its locked version is removed a day after the lock ends.
aws s3api put-bucket-lifecycle-configuration --bucket "$B" --lifecycle-configuration \
  '{"Rules":[{"ID":"expire-dumps","Status":"Enabled","Filter":{"Prefix":""},
    "Expiration":{"Days":35},"NoncurrentVersionExpiration":{"NoncurrentDays":1},
    "AbortIncompleteMultipartUpload":{"DaysAfterInitiation":1}}]}'

aws s3api get-object-lock-configuration --bucket "$B"     # shows COMPLIANCE, 35
aws s3api get-bucket-lifecycle-configuration --bucket "$B"
```

Compliance mode is the point and the cost: a dump cannot be removed for 35 days by anyone, including you, so a wrong upload also stays (and is billed) until then.

### 3. The age key pair

On your own machine (`brew install age`, or `apt install age`):

```bash
age-keygen -o gront-lys-backup.key   # prints "Public key: age1…"
```

- The **private key** (the whole file) goes into your Bitwarden **vault** (Password Manager, a secure note), not Secrets Manager, plus one offline copy (printed, or on a USB stick in a drawer). Then delete the file. Without it no dump can be opened, and nobody else can make it again.
- The **public key** (`age1…`) is not a secret. It goes into `.env.production` in step 5.

### 4. The secrets

In the `production-gront-lys` Bitwarden project, create two secrets, `BACKUP_ACCESS_KEY` and `BACKUP_SECRET_KEY`, with the keys from step 1, and copy each one's id ([secrets runbook](secrets-manager.md)). The web and worker services read the same project and `.env.production`, so they resolve these two as well, though nothing in them uses them. That is why the key's Hetzner project holds this bucket only: at worst a leaked key could add objects there, never read a dump (they need your private key) or delete one (the lock).

### 5. The pull request with the values

One small change to `.env.production`:

```bash
BACKUP_AGE_RECIPIENT=age1…
BACKUP_BUCKET=gront-lys-backups
BACKUP_ENDPOINT=https://fsn1.your-objectstorage.com
BACKUP_ACCESS_KEY=bitwarden("<id>")
BACKUP_SECRET_KEY=bitwarden("<id>")
```

Merge it, then move the `production` branch to it as for any release.

### 6. The Railway service

In the `gront-lys` project, `production` environment only, add a service `backup` from the GitHub repo, following the `production` branch with automatic deploys off, like web and worker:

| Setting | Value |
|---|---|
| Dockerfile path (Build) | `ops/backup/Dockerfile` (root directory empty) |
| Cron schedule (Deploy) | `0 2 * * *` (UTC) |
| Restart policy | Never (a failed night shows as a failed run; the next night tries again) |
| Region, replicas | EU West, 1 |
| Networking | no public domain |
| Variables | `APP_ENV` = `production`, `BWS_ACCESS_TOKEN` = production's token |

The start command is the image's own (`varlock run -- /backup.sh`). Deploy it. A cron service has nothing to watch until its time comes, so for the first run set the schedule to a few minutes from now, watch the run, then set it back to `0 2 * * *`.

This first run is also the check that the bucket accepts the upload: Object Lock refuses one without a Content-MD5, which rclone sends but the stand in bucket in CI does not ask for. A good run logs two lines and exits 0:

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
| Where | Hetzner Online GmbH, Object Storage in Germany (EU); no transfer outside the EEA |
| Kept | 35 days, then deleted by the bucket's expiry rule |
| Security | Encrypted with age before it leaves Railway; only the product owner holds the private key; Object Lock in compliance mode against deletion; an S3 key whose Hetzner project holds only this bucket |

Hetzner joins the processor list in the privacy page and the processing agreement, next to Railway and Neon.

## The restore drill

Run it once after setup, then every quarter (spec 0001), and after any change to `ops/backup/`. It proves the private key still opens the dumps and that a dump restores whole. Personal data goes into a scratch Neon branch and nowhere else; your machine only passes the encrypted file through.

1. **The dump**: in the Hetzner Console, open the bucket and download last night's `.dump.age` from `production/<year>/<month>/`.
2. **The key**: from your vault, save the private key to `gront-lys-backup.key` next to it.
3. **The target**: in Neon, create a branch `restore-drill` from `production`. On it, Databases, New database `restore_drill`, owner `gront_lys_owner`. Reset `gront_lys_owner`'s password on `restore-drill` (this changes only that branch), and copy its connection string for the `restore_drill` database (pooling off), ending in `sslmode=verify-full`.
4. **Build the image** from the repo root: `docker build -f ops/backup/Dockerfile -t backup .`
5. **Restore**, in the folder that holds the two files, pasting the connection string at the prompt so it stays out of your history:
   ```bash
   read -rs RESTORE_DATABASE_URL; export RESTORE_DATABASE_URL
   docker run --rm -v "$PWD:/work" -e RESTORE_DATABASE_URL backup /restore.sh \
     /work/gront_lys-<stamp>.dump.age /work/gront-lys-backup.key
   ```
   It decrypts, restores in one transaction (all or nothing), and prints the rows per table.
6. **Compare**: in Neon's SQL editor on `restore-drill`, role `gront_lys_owner`, run [`ops/backup/counts.sql`](../../ops/backup/counts.sql) on database `gront_lys` (the branch's copy of production, the source side). The counts should match what the restore printed for `restore_drill`, give or take the rows written since 02:00.
   If the restore stops on an error (it runs as `gront_lys_owner`, not a superuser, so an extension or grant Neon keeps for itself can do that), nothing is half restored: note the statement, and fix `restore.sh` before calling the drill passed.
7. **Clean up**: delete the `restore-drill` branch in Neon, delete the key file and the dump from your machine (`rm`, then empty the trash), `unset RESTORE_DATABASE_URL`. Note the date and the result below.

If the database is ever really lost, restore into a fresh, empty `gront_lys` database the same way, but create the roles first: the dump grants to `gront_lys_app` and `gront_lys_platform`, and a restore that names a missing role stops. On a Neon branch made from a surviving branch they already exist; on a new project, create them in Neon (Roles, New role) before step 5. Then point the three connection strings in Bitwarden at the new database and redeploy; `db-setup` sets the role passwords ([database roles runbook](database-roles.md)).

| Drill | Dump | Result |
|---|---|---|
| | | |

## Check it worked

| Check | How | Criteria |
|---|---|---|
| The service runs nightly in production only | Railway: `backup` exists only in `production`, cron `0 2 * * *`, a successful run each morning | AC-27 |
| Railway holds two variables | `backup`'s Variables tab lists only `APP_ENV` and `BWS_ACCESS_TOKEN` | AC-10 |
| The dump is encrypted | A downloaded `.dump.age` starts with `age-encryption.org/v1`, not `PGDMP` | AC-27 |
| The lock holds | Delete last night's dump in the console: Hetzner refuses | AC-27 |
| Expiry | `get-bucket-lifecycle-configuration` shows the 35 day rule; after day 36 the oldest dumps are gone | AC-27 |
| A dump restores | The restore drill above, counts match | AC-27 |
