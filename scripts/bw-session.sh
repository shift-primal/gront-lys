#!/usr/bin/env bash
# Prints a live Bitwarden CLI session, kept in the login keyring and shared by
# every tool, since each `bw unlock` kills all earlier sessions.
# Unlocks with the master password from the keyring when one is stored
# (secret-tool store --label='Bitwarden master password' service bw-master),
# otherwise asks once.
#
# Installed as `bw-session` on PATH: install -m755 scripts/bw-session.sh ~/.local/bin/bw-session
set -euo pipefail

session_attr=(service bw-cli-session)
master_attr=(service bw-master)

token="$(secret-tool lookup "${session_attr[@]}" 2>/dev/null || true)"
if [ -z "$token" ] || ! BW_SESSION="$token" command bw unlock --check >/dev/null 2>&1; then
  if BW_MASTER="$(secret-tool lookup "${master_attr[@]}" 2>/dev/null)" && [ -n "$BW_MASTER" ]; then
    export BW_MASTER
    token="$(command bw unlock --raw --passwordenv BW_MASTER)"
  else
    # /dev/tty so the prompt shows when stdout is captured (varlock's exec(), $(...))
    token="$(command bw unlock --raw </dev/tty 2>/dev/tty)"
  fi
  printf '%s' "$token" | secret-tool store --label='Bitwarden CLI session' "${session_attr[@]}"
fi

if [ -t 1 ]; then
  echo "Bitwarden session ready"
else
  printf '%s' "$token"
fi
