#!/bin/bash
# Nightly backup (spec 0012, AC-27). Dumps the database on the owner connection, encrypts the dump
# to the age public key, and uploads it to the Cloudflare R2 backup bucket, whose lock rule keeps
# every dump for 35 days. Exits non zero on any failure, so Railway marks the cron run failed.
#
# Reads DATABASE_URL_UNPOOLED and BACKUP_* (put there by varlock), and APP_ENV for the key.
# Never prints a connection string or a key.
set -euo pipefail

for name in DATABASE_URL_UNPOOLED BACKUP_AGE_RECIPIENT BACKUP_BUCKET BACKUP_ENDPOINT \
  BACKUP_ACCESS_KEY BACKUP_SECRET_KEY; do
  if [ -z "${!name:-}" ]; then
    echo "backup failed: $name is not set" >&2
    exit 1
  fi
done

source "$(dirname "$0")/connection.sh"
split_password DATABASE_URL_UNPOOLED

# libpq looks for its own root certificate unless told to use the system store, which is what
# sslmode=verify-full means for the Neon strings (AC-15). A local string without it stays as is.
if [[ "$DATABASE_URL_UNPOOLED" == *sslmode=verify-full* ]]; then
  export PGSSLROOTCERT="${PGSSLROOTCERT:-system}"
fi

# rclone takes its remote from the environment: an S3 remote called `bucket`. For R2 its Cloudflare
# provider (region `auto`, no ACL headers); any other endpoint (the stand in bucket in CI) is plain S3.
provider=Other region=us-east-1
if [[ "$BACKUP_ENDPOINT" == *.r2.cloudflarestorage.com* ]]; then
  provider=Cloudflare region=auto
fi
# No config file at all, so rclone doesn't log that it found none.
export RCLONE_CONFIG=/dev/null
export RCLONE_CONFIG_BUCKET_TYPE=s3
export RCLONE_CONFIG_BUCKET_PROVIDER="$provider"
export RCLONE_CONFIG_BUCKET_ENDPOINT="$BACKUP_ENDPOINT"
export RCLONE_CONFIG_BUCKET_REGION="$region"
export RCLONE_CONFIG_BUCKET_ACCESS_KEY_ID="$BACKUP_ACCESS_KEY"
export RCLONE_CONFIG_BUCKET_SECRET_ACCESS_KEY="$BACKUP_SECRET_KEY"
# The token reaches objects only, so rclone must not try to create the bucket. One part up to S3's
# 5 GiB limit keeps each upload a single PUT with its Content-MD5, checked by the bucket.
export RCLONE_S3_NO_CHECK_BUCKET=true
export RCLONE_S3_UPLOAD_CUTOFF=5G

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
key="${APP_ENV:-unknown}/${stamp:0:4}/${stamp:4:2}/gront_lys-$stamp.dump.age"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Custom format: compressed, and pg_restore can pick what to restore. The owner role bypasses row
# level security, so every school's rows are in it. Piped straight into age, so the plain dump
# never touches the disk (issue 164); pipefail fails the run if pg_dump fails mid stream.
pg_dump --format=custom --no-password --dbname="$DATABASE_URL_UNPOOLED" |
  age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$work/db.dump.age"

# One new object per night, never overwritten; rclone checks the upload against its MD5.
rclone copyto --no-check-dest "$work/db.dump.age" "bucket:$BACKUP_BUCKET/$key"
echo "backup uploaded: $key, $(stat -c %s "$work/db.dump.age") bytes"
