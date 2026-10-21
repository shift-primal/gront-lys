#!/bin/bash
# Restores one backup into an empty database (spec 0012, AC-27), on your own machine, never in
# Railway: the age private key must not leave your hands. docs/runbooks/backups.md runs it as
#
#   docker run --rm -v "$PWD:/work" -e RESTORE_DATABASE_URL backup /restore.sh \
#     /work/<file>.dump.age /work/<private key file>
#
# RESTORE_DATABASE_URL is the owner connection to the empty target database. Prints the rows per
# table afterwards, to compare with the same query on the source.
set -euo pipefail

if [ $# -ne 2 ]; then
  echo "usage: restore.sh <file>.dump.age <age private key file>" >&2
  exit 2
fi
if [ -z "${RESTORE_DATABASE_URL:-}" ]; then
  echo "restore failed: RESTORE_DATABASE_URL is not set" >&2
  exit 1
fi
source "$(dirname "$0")/connection.sh"
split_password RESTORE_DATABASE_URL
if [[ "$RESTORE_DATABASE_URL" == *sslmode=verify-full* ]]; then
  export PGSSLROOTCERT="${PGSSLROOTCERT:-system}"
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

age --decrypt --identity "$2" --output "$work/db.dump" "$1"

# Neon keeps default privileges for its own internal roles (cloud_admin) in every database, so the
# dump carries them, and only a superuser may set them for another role. Skip every default
# privilege entry that belongs to a role other than the one restoring; the rest restores as is.
restorer="$(psql --no-password --no-psqlrc -Atc 'select current_user' --dbname="$RESTORE_DATABASE_URL")"
pg_restore --list "$work/db.dump" \
  | awk -v me="$restorer" '!($4 == "DEFAULT" && $5 == "ACL" && $NF != me)' > "$work/db.list"
skipped="$(pg_restore --list "$work/db.dump" | grep -c ' DEFAULT ACL ' || true)"
kept="$(grep -c ' DEFAULT ACL ' "$work/db.list" || true)"
if [ "$skipped" != "$kept" ]; then
  echo "skipping $((skipped - kept)) default privilege entries of other roles (Neon's own)"
fi

# All or nothing: one transaction, stopping at the first error.
pg_restore --no-password --exit-on-error --single-transaction --use-list="$work/db.list" \
  --dbname="$RESTORE_DATABASE_URL" "$work/db.dump"
echo "restore done; rows per table:"
psql --no-password --no-psqlrc --quiet --dbname="$RESTORE_DATABASE_URL" -f /counts.sql
