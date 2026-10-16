# Review, feat/nightly-backups, 2026-10-16

**Reviewed by**: Sonnet 5.5 (author on unknown)
**Scope**: 9 files, branch vs main
**Verdict**: Changes requested

## Summary
Adds the `backup` image (pg_dump, age, rclone, varlock), nightly script, restore script, a CI round trip and a runbook. The design is sound and the scripts are tidy (strict mode, no secret printing, temp dir cleanup). The headline risks are things the CI round trip cannot see: the restore has never run against Neon (non-superuser owner, extensions, roles, `--exit-on-error`), and Object Lock upload requirements are only assumed.

## Major
### 🟠 Restore is untested against Neon, and `--exit-on-error` can make it all-or-nothing failure, `ops/backup/restore.sh:30`
**Problem**: `pg_restore --exit-on-error --single-transaction` runs as `gront_lys_owner`, a non-superuser. The dump (no `--no-owner`/`--no-acl`) carries `CREATE EXTENSION`/`COMMENT ON EXTENSION` for whatever extensions the Neon database has (owned by Neon's admin role), `ALTER ... OWNER TO` and `GRANT`/policies naming the app and worker roles. Any one of these that the owner may not do aborts the whole restore. The local smoke passes on a plain Postgres where these cases do not arise. The runbook's drill table is empty, so AC-27's "tested restore into a scratch Neon branch" is not yet met. The "database is really lost" path restores into a fresh Neon branch before the roles exist (the roles runbook is only pointed to afterwards), so the GRANTs to missing roles would abort it.
**Why it matters**: A backup that cannot be restored in the disaster is no backup, and the failure shows only when it is needed.
**Suggested fix**: Run the drill once against a real Neon branch before merge and record it. Add what it shows (for example excluding extensions already present, or dropping `--exit-on-error` and checking the error list). Put role creation before restore in the disaster steps.

### 🟠 Object Lock upload requirements are only assumed, `ops/backup/backup.sh:41-43,55`
**Problem**: The comment says Object Lock wants a Content-MD5 "which rclone sends". Whether rclone (1.71, AWS SDK v2) sends Content-MD5 on a single-part PutObject to Hetzner, or relies on a default flexible checksum Hetzner may reject, is not established. `rclone serve s3` enforces neither, so the CI test cannot catch it. Multipart (above rclone's 200 MiB cutoff, reachable as data grows) behaves differently again.
**Why it matters**: If the first real upload is refused, there are no backups. It fails loudly, but only at the first production run.
**Suggested fix**: Verify against a real Object Lock bucket (the first run in the runbook doubles as that), and say in the runbook that this is the check. If needed set the rclone S3 checksum options explicitly, or pin Content-MD5 via `--header-upload`-style options.

## Minor
### 🟡 Backup keys reach web and worker too, `.env.schema:77-88`
The schema is shared, so production's web and worker resolve `BACKUP_ACCESS_KEY` and `BACKUP_SECRET_KEY` from Bitwarden into their environment. Hetzner keys cover the whole project's buckets and can write junk that the compliance lock keeps, and bills, for 35 days. The runbook's "a key that reaches only this bucket" and the AC-10 "two variables" framing do not cover this. Consider keeping these only in the backup service's resolution path, or state the exposure in the runbook.

### 🟡 No alert if a night never runs, `docs/runbooks/backups.md:84`
Railway marks failed runs, but a skipped, mis-scheduled or paused cron produces no failure. The runbook defers to F-018. Acceptable short term; also add a monthly look at the newest object's date.

### 🟡 Smoke leaves lock, region and path style unexercised, `ops/backup/smoke.sh:30-37`
Region derivation for `*.your-objectstorage.com` and the Hetzner signing region have no test (the stand-in uses the default region). A small unit-like check of the derivation, or a note, would help.

### 🟡 Restore drill wording, `docs/runbooks/backups.md:112-114`
Step 3 restores into database `restore_drill`, step 6 queries database `gront_lys` on the same branch. That one is the branch's copy of production, so it works as the source side, but the text never says which side is which. Say "run it on `restore_drill` too and compare with `gront_lys`".

### 🟡 Unpinned `postgres:18` base, `ops/backup/Dockerfile:22`
Floats on the 18 line (fine for pg_dump matching, but a trixie to next-Debian change would also move node's glibc compatibility). rclone is pinned to a minor only. Pin by digest or patch, or accept and note.

## Nits
- ⚪ `ops/backup/backup.sh:44-45`, `date -u` is called twice for the stamp and the path prefix, so a run across a month boundary could disagree; derive both from one value.
- ⚪ `ops/backup/backup.sh:51`, the connection string goes to `pg_dump` as an argument, visible in the container's process list; `PG*` variables or a service file would avoid it (single tenant container, low risk).
- ⚪ `ops/backup/Dockerfile:22`, the base image declares a `VOLUME` for the data dir; harmless but each run creates an anonymous volume locally.

## Strengths
- Scripts fail fast (`set -euo pipefail`, required-variable loop with messages that never echo values), clean up the plaintext dump and temp dir, and delete the plaintext before upload.
- `PGSSLROOTCERT=system` handling for verify-full is correct for PG18 and scoped to the verify-full case only.
- The CI round trip checks the upload is encrypted, restores into a fresh DB as the owner role, and diffs per-table counts plus a canary row.
- The runbook is thorough: separate Hetzner project, key custody, retention commands, compliance-mode cost stated, GDPR record entry.

## Test coverage
Configured (Vitest), but this change's test is the CI round trip in `smoke.sh`. It covers dump, encryption, upload through rclone, decrypt and restore on plain Postgres. It does not cover Object Lock, Hetzner signing or Neon restore semantics (see the two majors). The shell scripts' failure paths (missing variable, bad key) are untested.
