#!/usr/bin/env bash
# Make an account a system admin from the terminal (spec 0008, AC-1), on the owner connection of
# the chosen branch, the only role that writes system_admin. It creates the account when no
# account has that email (asking for the name), asks for the password without echoing it, ends
# every session of the account, and records password_set and admin_created.
#
#   pnpm admin:create <email> [--env dev|test|prod]     (dev is the default)
#
# dev and test come through varlock (.env.schema); prod reads PROD_DATABASE_URL_UNPOOLED from
# Secrets Manager by key, as auth:set-password reads PROD_DATABASE_URL.
set -euo pipefail

email="${1:-}"
target="dev"
if [ "${2:-}" = "--env" ]; then target="${3:-}"; fi
if [ -z "$email" ] || [[ "$email" == -* ]]; then
  echo "Usage: pnpm admin:create <email> [--env dev|test|prod]" >&2
  exit 2
fi

case "$target" in
  dev)
    exec pnpm exec varlock run -- pnpm --filter web admin:create "$email"
    ;;
  test)
    exec pnpm exec varlock run -- sh -c \
      'DATABASE_URL_UNPOOLED="$TEST_DATABASE_URL_UNPOOLED" exec pnpm --filter web admin:create "$1"' _ "$email"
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
    url="$(bws secret list "$project_id" -o json | jq -r '[.[] | select(.key == "PROD_DATABASE_URL_UNPOOLED")] | if length == 1 then .[0].value else empty end')"
    [ -n "$url" ] || { echo "Need exactly one secret PROD_DATABASE_URL_UNPOOLED" >&2; exit 1; }
    read -r -p "Make $email a system admin in PRODUCTION? [y/N] " answer
    [ "$answer" = "y" ] || { echo "Nothing changed."; exit 1; }
    DATABASE_URL_UNPOOLED="$url" exec pnpm --filter web admin:create "$email"
    ;;
  *)
    echo "--env must be dev, test or prod" >&2
    exit 2
    ;;
esac
