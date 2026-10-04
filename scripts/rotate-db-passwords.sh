#!/usr/bin/env bash
# Rotate the gront_lys_app and gront_lys_platform passwords on one Neon branch
# and save all three connection strings in Bitwarden Secrets Manager, then push the copies:
# GitHub for test and prod, Coolify for prod. See docs/runbooks/database-roles.md.
#
#   pnpm db:rotate test|dev|prod
set -euo pipefail

branch="${1:-}"
case "$branch" in
test | dev | prod) ;;
*)
  echo "usage: pnpm db:rotate test|dev|prod" >&2
  exit 1
  ;;
esac

project="gront-lys"
prefix="${branch^^}_"

for tool in bws secret-tool jq psql openssl; do
  command -v "$tool" >/dev/null || { echo "missing: $tool" >&2; exit 1; }
done

export PGSSLROOTCERT=system
query='sslmode=verify-full&channel_binding=require'

BWS_ACCESS_TOKEN="$(secret-tool lookup service bws account gront-lys || true)"
[ -n "$BWS_ACCESS_TOKEN" ] || { echo "No gront-lys token in the keyring; see docs/runbooks/secrets-manager.md" >&2; exit 1; }
export BWS_ACCESS_TOKEN

project_id="$(bws project list -o json | jq -r --arg n "$project" '[.[] | select(.name == $n)] | if length == 1 then .[0].id else empty end')"
[ -n "$project_id" ] || { echo "Need exactly one Secrets Manager project named $project" >&2; exit 1; }
secrets="$(bws secret list "$project_id" -o json)"

secret() { jq -r --arg k "$prefix$1" --arg f "$2" '[.[] | select(.key == $k)] | if length == 1 then .[0][$f] else empty end' <<<"$secrets"; }

# The saved owner string gives the host and database; only passwords change.
owner_saved="$(secret DATABASE_URL_UNPOOLED value)"
if [[ ! "$owner_saved" =~ ^postgres(ql)?://[^:]+:([^@]*)@([^/]+)/([^?]+) ]]; then
  echo "$project / ${prefix}DATABASE_URL_UNPOOLED is not a postgres connection string" >&2
  exit 1
fi
owner_pw_uri="${BASH_REMATCH[2]}" host="${BASH_REMATCH[3]}" db="${BASH_REMATCH[4]}"
pooler_host="${host/./-pooler.}"

read -rsp "New gront_lys_owner password from the Neon console (Enter keeps the saved one): " new_owner_pw
echo
if [ -n "$new_owner_pw" ]; then
  owner_pw_uri="$(P="$new_owner_pw" jq -rn '$ENV.P | @uri')"
fi
owner_pw="$(printf '%b' "${owner_pw_uri//%/\\x}")"
owner_url="postgresql://gront_lys_owner:$owner_pw_uri@$host/$db?$query"

# Passwords reach psql and jq through the environment, never argv, which every local user can read in ps.
as_role() {
  local role="$1" pw="$2" at="$3"
  shift 3
  PGPASSWORD="$pw" psql "postgresql://$role@$at/$db?$query" "$@"
}

if ! as_role gront_lys_owner "$owner_pw" "$host" -Atqc 'select 1' >/dev/null; then
  echo "Cannot log in as gront_lys_owner on $branch. Reset it in the Neon console and run again." >&2
  exit 1
fi

if [ "$branch" = prod ]; then
  echo "The running web and worker keep their open connections but cannot open new ones"
  echo "until Coolify has redeployed with the new strings (a few minutes). Pick a quiet moment."
  read -rp "Rotate prod now? [y/N] " go
  [ "$go" = y ] || { echo "Nothing changed." >&2; exit 1; }
fi

gen() { openssl rand -base64 48 | tr -d '/+=\n' | cut -c1-40; }
app_pw="$(gen)" platform_pw="$(gen)"
app_url="postgresql://gront_lys_app:$app_pw@$pooler_host/$db?$query"
platform_url="postgresql://gront_lys_platform:$platform_pw@$pooler_host/$db?$query"

# Secrets Manager first: if the database step fails, running again fixes both.
# bws only takes a value as an argument, so each string shows in ps for the length of one call.
ids_of() { jq -r --arg k "$prefix$1" '.[] | select(.key == $k) | .id' <<<"$secrets"; }
save() {
  local key="$1" value="$2" id
  id="$(ids_of "$key")"
  if [ -n "$id" ]; then
    bws secret edit "$id" --value "$value" >/dev/null
  else
    bws secret create "$prefix$key" "$value" "$project_id" >/dev/null
  fi
}
# A key held by two secrets stops the run before anything is saved: a save would create a third,
# and .env.schema would keep reading the old one.
for key in DATABASE_URL DATABASE_URL_PLATFORM DATABASE_URL_UNPOOLED; do
  if [ "$(ids_of "$key" | grep -c .)" -gt 1 ]; then
    echo "$project holds more than one secret named $prefix$key; delete the extra one and run again." >&2
    exit 1
  fi
done
save DATABASE_URL "$app_url"
save DATABASE_URL_PLATFORM "$platform_url"
save DATABASE_URL_UNPOOLED "$owner_url"
echo "Saved ${prefix}DATABASE_URL, ${prefix}DATABASE_URL_PLATFORM and ${prefix}DATABASE_URL_UNPOOLED in $project"

APP_PW="$app_pw" PLATFORM_PW="$platform_pw" as_role gront_lys_owner "$owner_pw" "$host" -qv ON_ERROR_STOP=1 <<'SQL'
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
\getenv app APP_PW
\getenv platform PLATFORM_PW
ALTER ROLE gront_lys_app LOGIN PASSWORD :'app';
ALTER ROLE gront_lys_platform LOGIN PASSWORD :'platform';
SQL
echo "Set new passwords on $branch"

# The pooler can take a moment to accept a new password.
for login in "gront_lys_app $app_pw" "gront_lys_platform $platform_pw"; do
  read -r role pw <<<"$login"
  for attempt in 1 2 3 4 5; do
    if who="$(as_role "$role" "$pw" "$pooler_host" -Atqc 'select current_user' 2>/dev/null)"; then
      echo "Logged in as $who"
      break
    fi
    [ "$attempt" = 5 ] && { echo "Could not log in with the new string; run again." >&2; exit 1; }
    sleep 2
  done
done

here="$(dirname "$0")"
if [ "$branch" = prod ]; then
  echo
  bash "$here/coolify-env.sh"
fi
if [ "$branch" != dev ]; then
  echo
  echo "Pushing GitHub's copies"
  (cd "$here/.." && pnpm secrets:github)
fi

# No cacheTtl in either .env.schema, so varlock reads the new strings on the next run.
echo
echo "Done"
