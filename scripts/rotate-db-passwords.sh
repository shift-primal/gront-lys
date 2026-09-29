#!/usr/bin/env bash
# Rotate the gront_lys_app and gront_lys_platform passwords on one Neon branch
# and save all three connection strings in Bitwarden, then push the copies:
# GitHub for test and prod, Coolify for prod. See docs/runbooks/database-roles.md.
#
#   pnpm db:rotate test|dev|prod
set -euo pipefail

branch="${1:-}"
case "$branch" in
test | dev)
  item="gront-lys.neon.$branch"
  f_app=app f_platform=platform f_owner=owner
  ;;
prod)
  item="gront-lys.neon.prod"
  f_app=db.app f_platform=db.platform f_owner=db.owner
  ;;
*)
  echo "usage: pnpm db:rotate test|dev|prod" >&2
  exit 1
  ;;
esac

for tool in bw bw-session jq psql openssl; do
  command -v "$tool" >/dev/null || { echo "missing: $tool" >&2; exit 1; }
done

export PGSSLROOTCERT=system
query='sslmode=verify-full&channel_binding=require'

BW_SESSION="$(bw-session)"
export BW_SESSION
bw sync >/dev/null

id="$(bw list items --search "$item" | jq -r --arg n "$item" '[.[] | select(.name == $n)] | if length == 1 then .[0].id else empty end')"
[ -n "$id" ] || { echo "Need exactly one Bitwarden item named $item" >&2; exit 1; }

field() { bw get item "$id" | jq -r --arg f "$1" '.fields[]? | select(.name == $f) | .value'; }

# The saved owner string gives the host and database; only passwords change.
owner_saved="$(field "$f_owner")"
if [[ ! "$owner_saved" =~ ^postgres(ql)?://[^:]+:([^@]*)@([^/]+)/([^?]+) ]]; then
  echo "$item / $f_owner is not a postgres connection string" >&2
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

# Vault first: if the database step fails, running again fixes both.
bw get item "$id" |
  V_APP="$app_url" V_PLATFORM="$platform_url" V_OWNER="$owner_url" \
    jq --arg fa "$f_app" --arg fp "$f_platform" --arg fo "$f_owner" '
    reduce ([$fa, $ENV.V_APP], [$fp, $ENV.V_PLATFORM], [$fo, $ENV.V_OWNER]) as [$name, $value] (.;
      if any(.fields[]?; .name == $name)
      then .fields |= map(if .name == $name then .value = $value else . end)
      else .fields += [{name: $name, value: $value, type: 1}]
      end)' |
  bw encode | bw edit item "$id" >/dev/null
echo "Saved $f_app, $f_platform and $f_owner in $item"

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
  echo "Pushing GitHub's copies (asks for the master password again)"
  (cd "$here/.." && pnpm secrets:github)
fi

echo
echo "Done. Next: pnpm exec varlock load --clear-cache, so local runs pick up the new strings"
