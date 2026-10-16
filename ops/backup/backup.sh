#!/bin/bash
# Nightly backup (spec 0012, AC-27). Dumps the database on the owner connection, encrypts the dump
# to the age public key, and uploads it to the backup bucket, whose Object Lock keeps every dump
# for 35 days. Exits non zero on any failure, so Railway marks the cron run failed.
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

# libpq looks for its own root certificate unless told to use the system store, which is what
# sslmode=verify-full means for the Neon strings (AC-15). A local string without it stays as is.
if [[ "$DATABASE_URL_UNPOOLED" == *sslmode=verify-full* ]]; then
  export PGSSLROOTCERT="${PGSSLROOTCERT:-system}"
fi

# rclone takes its remote from the environment: an S3 remote called `bucket`. Hetzner signs with
# its location (fsn1 in fsn1.your-objectstorage.com) as the region; other endpoints take the default.
host="${BACKUP_ENDPOINT#*://}"
region=us-east-1
if [[ "$host" == *.your-objectstorage.com* ]]; then
  region="${host%%.*}"
fi
export RCLONE_CONFIG_BUCKET_TYPE=s3
export RCLONE_CONFIG_BUCKET_PROVIDER=Other
export RCLONE_CONFIG_BUCKET_ENDPOINT="$BACKUP_ENDPOINT"
export RCLONE_CONFIG_BUCKET_REGION="$region"
export RCLONE_CONFIG_BUCKET_ACCESS_KEY_ID="$BACKUP_ACCESS_KEY"
export RCLONE_CONFIG_BUCKET_SECRET_ACCESS_KEY="$BACKUP_SECRET_KEY"
# The key cannot create buckets. Object Lock refuses an upload without a Content-MD5; rclone sends
# one on a single part upload (checked with --dump headers), so every dump below S3's 5 GiB single
# upload limit goes up in one part.
export RCLONE_S3_NO_CHECK_BUCKET=true
export RCLONE_S3_UPLOAD_CUTOFF=5G

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
key="${APP_ENV:-unknown}/${stamp:0:4}/${stamp:4:2}/gront_lys-$stamp.dump.age"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Custom format: compressed, and pg_restore can pick what to restore. The owner role bypasses row
# level security, so every school's rows are in it.
pg_dump --format=custom --no-password --dbname="$DATABASE_URL_UNPOOLED" --file="$work/db.dump"
echo "backup dumped: $(stat -c %s "$work/db.dump") bytes"

age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$work/db.dump.age" "$work/db.dump"
rm "$work/db.dump"

# One new object per night, never overwritten; rclone checks the upload against its MD5.
rclone copyto --no-check-dest "$work/db.dump.age" "bucket:$BACKUP_BUCKET/$key"
echo "backup uploaded: $key, $(stat -c %s "$work/db.dump.age") bytes"
