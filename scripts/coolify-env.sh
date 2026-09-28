#!/usr/bin/env bash
# Sync the production env from Bitwarden into both Coolify apps, then redeploy them.
# Needs the coolify CLI with a default context (docs/runbooks/rebuild-server.md).
#
#   pnpm secrets:coolify
set -euo pipefail

item="gront-lys.neon.prod"
apps=(gront-lys-web gront-lys-worker)

# Coolify key <- Bitwarden field in $item
map=(
  APP_ENV:APP_ENV
  APP_URL:APP_URL
  LOG_LEVEL:LOG_LEVEL
  DATABASE_URL:db.app
  DATABASE_URL_PLATFORM:db.platform
  DATABASE_URL_UNPOOLED:db.owner
  SENTRY_DSN:sentry.dsn
)

for tool in bw jq coolify; do
  command -v "$tool" >/dev/null || { echo "missing: $tool" >&2; exit 1; }
done

if [ -z "${BW_SESSION:-}" ]; then
  BW_SESSION="$(bw unlock --raw)"
  export BW_SESSION
fi
bw sync >/dev/null

id="$(bw list items --search "$item" | jq -r --arg n "$item" '[.[] | select(.name == $n)] | if length == 1 then .[0].id else empty end')"
[ -n "$id" ] || { echo "Need exactly one Bitwarden item named $item" >&2; exit 1; }
fields="$(bw get item "$id" | jq '[.fields[]? | {(.name): .value}] | add // {}')"

env_file=""
for pair in "${map[@]}"; do
  key="${pair%%:*}" field="${pair#*:}"
  value="$(jq -r --arg f "$field" '.[$f] // empty' <<<"$fields")"
  if [ -z "$value" ]; then
    echo "$item has no value in field $field (for $key); nothing synced" >&2
    exit 1
  fi
  # The CLI's parser reads one line per key and strips a leading quote.
  if [[ "$value" == *$'\n'* || "$value" == [\"\']* ]]; then
    echo "$key can't be synced: value spans lines or starts with a quote" >&2
    exit 1
  fi
  env_file+="$key=$value"$'\n'
done

list="$(coolify app list --format json)"
for app in "${apps[@]}"; do
  uuid="$(jq -r --arg n "$app" '.[] | select(.name == $n) | .uuid' <<<"$list")"
  [ -n "$uuid" ] || { echo "No Coolify app named $app" >&2; exit 1; }
  echo "== $app"
  printf '%s' "$env_file" |
    coolify app env sync "$uuid" --file /dev/stdin \
      --runtime=true --build-time=false --is-literal=true --preview=false
  coolify deploy uuid "$uuid"
done

echo
echo "Synced and redeploying. Check: curl https://grontlys.haugestol.com/api/health"
