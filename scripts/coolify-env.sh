#!/usr/bin/env bash
# Sync the production env from Bitwarden Secrets Manager into both Coolify apps, then redeploy them.
# Needs bws, and the coolify CLI with a default context (docs/runbooks/rebuild-server.md).
#
#   pnpm secrets:coolify
set -euo pipefail

project="gront-lys"
# Each Coolify key KEY comes from the secret PROD_KEY. Each app gets only the keys it reads: the
# session signing secret stays out of the worker, which will run a browser for PDFs (#33).
shared=(APP_ENV APP_URL LOG_LEVEL DATABASE_URL DATABASE_URL_PLATFORM DATABASE_URL_UNPOOLED SENTRY_DSN)
web_keys=("${shared[@]}" BETTER_AUTH_SECRET BETTER_AUTH_URL EMAIL_TRANSPORT)
worker_keys=("${shared[@]}" EMAIL_TRANSPORT)

for tool in bws secret-tool jq coolify; do
  command -v "$tool" >/dev/null || { echo "missing: $tool" >&2; exit 1; }
done

BWS_ACCESS_TOKEN="$(secret-tool lookup service bws account gront-lys || true)"
[ -n "$BWS_ACCESS_TOKEN" ] || { echo "No gront-lys token in the keyring; see docs/runbooks/secrets-manager.md" >&2; exit 1; }
export BWS_ACCESS_TOKEN

project_id="$(bws project list -o json | jq -r --arg n "$project" '[.[] | select(.name == $n)] | if length == 1 then .[0].id else empty end')"
[ -n "$project_id" ] || { echo "Need exactly one Secrets Manager project named $project" >&2; exit 1; }
secrets="$(bws secret list "$project_id" -o json)"

# KEY=value lines for the given keys; exits before anything is synced if one is missing or bad.
env_file_for() {
  local key value out=""
  for key in "$@"; do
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
    out+="$key=$value"$'\n'
  done
  printf '%s' "$out"
}

# Mailjet (spec 0009): the worker sends with the API pair, the web app takes events with the
# webhook secret. Only when PROD_EMAIL_TRANSPORT is mailjet; until then none of them need to exist.
transport="$(jq -r '[.[] | select(.key == "PROD_EMAIL_TRANSPORT")] | if length == 1 then .[0].value else empty end' <<<"$secrets")"
if [ "$transport" = mailjet ]; then
  web_keys+=(MAILJET_WEBHOOK_SECRET)
  worker_keys+=(EMAIL_FROM MAILJET_API_KEY MAILJET_API_SECRET)
fi

web_env="$(env_file_for "${web_keys[@]}")"
worker_env="$(env_file_for "${worker_keys[@]}")"

list="$(coolify app list --format json)"
for app in gront-lys-web gront-lys-worker; do
  uuid="$(jq -r --arg n "$app" '.[] | select(.name == $n) | .uuid' <<<"$list")"
  [ -n "$uuid" ] || { echo "No Coolify app named $app" >&2; exit 1; }
  echo "== $app"
  if [ "$app" = gront-lys-web ]; then env_file="$web_env"; else env_file="$worker_env"; fi
  printf '%s\n' "$env_file" |
    coolify app env sync "$uuid" --file /dev/stdin \
      --runtime=true --build-time=false --is-literal=true --preview=false
  coolify deploy uuid "$uuid"
done

echo
echo "Synced and redeploying. Check: curl https://grontlys.haugestol.com/api/health"
