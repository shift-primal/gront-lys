# Sourced by backup.sh and restore.sh. `split_password <var>` moves the password out of the
# connection string in <var> into PGPASSWORD, so it never shows in a client's arguments (ps,
# /proc) while pg_dump or pg_restore runs (issue 161). The rest of the string, its query
# parameters included, stays as it is. A string without a password is left alone.
split_password() {
  local name="$1"
  local url="${!name}"
  if [[ "$url" =~ ^(postgres(ql)?://[^:/@]+):([^@/]*)@(.*)$ ]]; then
    local encoded="${BASH_REMATCH[3]}"
    # The password is percent encoded in the string, and PGPASSWORD takes it plain.
    PGPASSWORD="$(printf '%b' "${encoded//%/\\x}")"
    export PGPASSWORD
    printf -v "$name" '%s@%s' "${BASH_REMATCH[1]}" "${BASH_REMATCH[4]}"
  fi
}
