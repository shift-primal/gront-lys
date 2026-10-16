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
if [[ "$RESTORE_DATABASE_URL" == *sslmode=verify-full* ]]; then
  export PGSSLROOTCERT="${PGSSLROOTCERT:-system}"
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

age --decrypt --identity "$2" --output "$work/db.dump" "$1"
# All or nothing: one transaction, stopping at the first error.
pg_restore --no-password --exit-on-error --single-transaction --dbname="$RESTORE_DATABASE_URL" \
  "$work/db.dump"
echo "restore done; rows per table:"
psql --no-password --no-psqlrc --quiet --dbname="$RESTORE_DATABASE_URL" -f /counts.sql
