#!/usr/bin/env bash
# Sync the production env from Bitwarden Secrets Manager into both Coolify apps, then redeploy them.
# Needs bws, and the coolify CLI with a default context (docs/runbooks/rebuild-server.md).
#
#   pnpm secrets:coolify
set -euo pipefail

project="gront-lys"
apps=(gront-lys-web gront-lys-worker)
# Each Coolify key KEY comes from the secret PROD_KEY.
keys=(APP_ENV APP_URL LOG_LEVEL DATABASE_URL DATABASE_URL_PLATFORM DATABASE_URL_UNPOOLED SENTRY_DSN BETTER_AUTH_SECRET BETTER_AUTH_URL EMAIL_TRANSPORT)

for tool in bws secret-tool jq coolify; do
  command -v "$tool" >/dev/null || { echo "missing: $tool" >&2; exit 1; }
done

BWS_ACCESS_TOKEN="$(secret-tool lookup service bws account gront-lys || true)"
[ -n "$BWS_ACCESS_TOKEN" ] || { echo "No gront-lys token in the keyring; see docs/runbooks/secrets-manager.md" >&2; exit 1; }
export BWS_ACCESS_TOKEN

project_id="$(bws project list -o json | jq -r --arg n "$project" '[.[] | select(.name == $n)] | if length == 1 then .[0].id else empty end')"
[ -n "$project_id" ] || { echo "Need exactly one Secrets Manager project named $project" >&2; exit 1; }
secrets="$(bws secret list "$project_id" -o json)"

env_file=""
for key in "${keys[@]}"; do
  value="$(jq -r --arg k "PROD_$key" '[.[] | select(.key == $k)] | if length == 1 then .[0].value else empty end' <<<"$secrets")"
  if [ -z "$value" ]; then
    echo "$project needs exactly one secret PROD_$key with a value; nothing synced" >&2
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
