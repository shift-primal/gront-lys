#!/usr/bin/env bash
# Set an account's password from the terminal (spec 0006, AC-9), on the app role connection of
# the chosen branch. It asks for the password without echoing it, ends every session of the
# account and records password_set. Until #9 adds email in production, this is how a
# production password is set.
#
#   pnpm auth:set-password <email> [--env dev|test|prod]     (dev is the default)
#
# dev and test come through varlock (.env.schema); prod reads PROD_DATABASE_URL from Secrets
# Manager by key, as `pnpm secrets:coolify` does, since .env.schema holds no prod values.
set -euo pipefail

email="${1:-}"
target="dev"
if [ "${2:-}" = "--env" ]; then target="${3:-}"; fi
if [ -z "$email" ] || [[ "$email" == -* ]]; then
  echo "Usage: pnpm auth:set-password <email> [--env dev|test|prod]" >&2
  exit 2
fi

case "$target" in
  dev)
    exec pnpm exec varlock run -- pnpm --filter web auth:set-password "$email"
    ;;
  test)
    exec pnpm exec varlock run -- sh -c \
      'DATABASE_URL="$TEST_DATABASE_URL" exec pnpm --filter web auth:set-password "$1"' _ "$email"
    ;;
  prod)
    for tool in bws secret-tool jq; do
      command -v "$tool" >/dev/null || { echo "missing: $tool" >&2; exit 1; }
    done
    BWS_ACCESS_TOKEN="$(secret-tool lookup service bws account gront-lys || true)"
    [ -n "$BWS_ACCESS_TOKEN" ] || { echo "No gront-lys token in the keyring; see docs/runbooks/secrets-manager.md" >&2; exit 1; }
    export BWS_ACCESS_TOKEN
    project_id="$(bws project list -o json | jq -r '[.[] | select(.name == "gront-lys")] | if length == 1 then .[0].id else empty end')"
    [ -n "$project_id" ] || { echo "Need exactly one Secrets Manager project named gront-lys" >&2; exit 1; }
    url="$(bws secret list "$project_id" -o json | jq -r '[.[] | select(.key == "PROD_DATABASE_URL")] | if length == 1 then .[0].value else empty end')"
    [ -n "$url" ] || { echo "Need exactly one secret PROD_DATABASE_URL" >&2; exit 1; }
    read -r -p "Set the password of $email in PRODUCTION? [y/N] " answer
    [ "$answer" = "y" ] || { echo "Nothing changed."; exit 1; }
    DATABASE_URL="$url" exec pnpm --filter web auth:set-password "$email"
    ;;
  *)
    echo "--env must be dev, test or prod" >&2
    exit 2
    ;;
esac
