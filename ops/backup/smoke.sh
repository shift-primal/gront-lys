#!/bin/bash
# A backup and restore round trip against the compose (or CI) Postgres, with rclone's own S3
# server standing in for the R2 bucket (spec 0012, AC-27). Needs the `backup` image
# (docker build -f ops/backup/Dockerfile -t backup .) and a database that db:setup has run on.
# CI runs it in the images job; locally: bash ops/backup/smoke.sh
set -euo pipefail

owner=postgres://gront_lys_owner:owner-dev@127.0.0.1:54329
export PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres PGPASSWORD="${PGPASSWORD:-postgres}"
psql() { docker run --rm -i --network host -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD backup psql -v ON_ERROR_STOP=1 -qAt "$@"; }

work="$(mktemp -d)"
chmod 755 "$work"
cleanup() {
  docker rm -f backup-smoke-s3 >/dev/null 2>&1 || true
  psql -d "$owner/gront_lys" -c 'drop table if exists backup_smoke' >/dev/null 2>&1 || true
  psql -d postgres -c 'drop database if exists gront_lys_restore' >/dev/null 2>&1 || true
  psql -d gront_lys -c 'drop owned by backup_smoke_internal; drop role backup_smoke_internal' >/dev/null 2>&1 || true
  # rclone's server wrote the bucket as root, so root removes it.
  docker run --rm --user 0 -v "$work:/work" backup rm -rf /work/s3 >/dev/null 2>&1 || true
  rm -rf "$work" || true
}
trap cleanup EXIT

# A row the restore must bring back, in a table the owner owns, as the app's tables are.
psql -d "$owner/gront_lys" -c "create table backup_smoke (note text); insert into backup_smoke values ('smoke')"
# Neon keeps default privileges for its internal cloud_admin role in every database, which the owner
# may not set again on restore; a stand in role does the same here.
psql -d gront_lys -c "create role backup_smoke_internal; alter default privileges for role backup_smoke_internal in schema public grant all on sequences to backup_smoke_internal"

# The bucket: a folder under rclone's S3 server.
mkdir -p "$work/s3/backups"
docker run -d --name backup-smoke-s3 --network host -v "$work/s3:/data" rclone/rclone:1.71 \
  serve s3 --addr 127.0.0.1:9000 --auth-key smoke-access-key,smoke-secret-key /data >/dev/null
for _ in $(seq 1 30); do
  curl -s -o /dev/null http://127.0.0.1:9000 && break
  sleep 1
done

docker run --rm backup age-keygen > "$work/key.txt" 2>/dev/null
recipient="$(docker run --rm -i backup age-keygen -y < "$work/key.txt")"

docker run --rm --network host --env-file .env.development -e APP_ENV=development \
  -e BACKUP_AGE_RECIPIENT="$recipient" -e BACKUP_BUCKET=backups \
  -e BACKUP_ENDPOINT=http://127.0.0.1:9000 -e BACKUP_ACCESS_KEY=smoke-access-key -e BACKUP_SECRET_KEY=smoke-secret-key \
  backup

dump="$(cd "$work/s3/backups" && find development -name '*.dump.age')"
echo "found $dump"
if [ "$(printf '%s\n' "$dump" | wc -l)" -ne 1 ] || [ -z "$dump" ]; then
  echo "expected one dump in the bucket" >&2
  exit 1
fi
# The upload is encrypted: no pg_dump header in it.
if head -c 5 "$work/s3/backups/$dump" | grep -q PGDMP; then
  echo "the dump in the bucket is not encrypted" >&2
  exit 1
fi

psql -d postgres -c 'create database gront_lys_restore owner gront_lys_owner'
docker run --rm --network host -v "$work:/work" -e RESTORE_DATABASE_URL="$owner/gront_lys_restore" \
  backup /restore.sh "/work/s3/backups/$dump" /work/key.txt

psql -d gront_lys < ops/backup/counts.sql > "$work/source.txt"
psql -d gront_lys_restore < ops/backup/counts.sql > "$work/restored.txt"
if ! diff "$work/source.txt" "$work/restored.txt"; then
  echo "the restored rows differ from the source" >&2
  exit 1
fi
[ "$(psql -d gront_lys_restore -c 'select note from backup_smoke')" = smoke ]
echo "backup smoke passed: $(wc -l < "$work/source.txt") tables match"
