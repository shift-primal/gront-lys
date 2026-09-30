# Review, feat/secrets-manager, 2026-09-30

**Reviewed by**: Sonnet 5.5 review agent (author on a different model)
**Scope**: 14 files, branch vs main (PR #4)
**Verdict**: Approve with nits

## Summary
You moved local secrets from the Bitwarden vault (`bw` plus a shared session helper) to Bitwarden Secrets Manager read through varlock, and rewrote `db:rotate` and `secrets:coolify` to find secrets by key. The change is consistent across scripts, schemas, runbooks and specs, and no stale references to `bw-session`, `bwp()` or `initBwp` are left. I found no blockers or majors. The findings below are edge cases in the rotate script and a few doc gaps.

## Minor
### 🟡 Duplicate keys make `save` create another secret, `scripts/rotate-db-passwords.sh:79`
**Problem**: `secret()` returns nothing unless exactly one secret has the key. In `save`, an empty id means "create". If two secrets share a key (for example someone made a copy by hand), the script creates a third one instead of stopping.
**Why it matters**: The new string lands in a secret that `.env.schema` does not point at, so local runs and GitHub keep using the old, now invalid, password. The stale id problem is documented for a truly missing key, but not for this case.
**Suggested fix**: Count matches in `save`. Zero means create, one means edit, more than one means stop with a clear message.

### 🟡 Rotated strings and the coolify CLI token appear in process arguments, `scripts/rotate-db-passwords.sh:82`
**Problem**: `bws secret edit --value "$value"` puts each connection string in argv for the length of the call. The script's own comment a few lines lower says secrets never go through argv. `docs/runbooks/rebuild-server.md` also passes the Coolify token as an argument to `coolify context add`.
**Why it matters**: Any local user can read it with `ps`. The rationale file documents this trade-off for `bws`, so it is accepted, but it is a real exposure on a shared machine.
**Suggested fix**: Keep as is if you are the only user. Fix the misleading "never argv" comment so it says psql and jq only, and mention the Coolify context command in the rationale trade-off.

### 🟡 Possible stale varlock cache after rotation, `scripts/rotate-db-passwords.sh:138`
**Problem**: The old ending told you to run `varlock load --clear-cache` so local runs pick up new strings. The new ending just says "Done". I could not confirm from the diff whether the bitwarden plugin caches resolved values like the old one did.
**Why it matters**: If it caches, local runs and `db:ping` fail to log in after `db:rotate dev` or `test` until the cache is cleared.
**Suggested fix**: Check varlock's behaviour for this plugin. If it caches, put the clear-cache hint back (or use `--skip-cache` in the `varlock run` wrappers).

## Nits
- ⚪ `.env.schema:31`, the `TEST_*` lines and the Coolify lines in `scripts/github-secrets/.env.schema` have no key comment above them, while the runbook (step 3 of "Add a secret") says every id gets one.
- ⚪ `scripts/github-secrets/.env.schema:1`, the `TEST_*` ids are duplicated from the root schema; if a test secret is ever recreated, two files need the new id (already noted in spec 0001 for the create case).
- ⚪ `docs/runbooks/secrets-manager.md:17`, "as the password manager vault could before" reads oddly next to spec 0001 saying the same; fine, just wording.

## Strengths
- Scripts fail early with clear messages: tool checks, empty keyring token, exactly one project, exactly one key, no multi line or quoted Coolify values.
- Secrets never reach stdout; the rotate flow keeps passwords out of argv for psql and jq, saves to Secrets Manager before touching the database so a rerun repairs a half finished rotation, and asks before prod.
- Docs, both specs, AGENTS.md files and README were all updated together and the trade-offs (prod-capable token, Linux keyring, one-time token display) are stated honestly.

## Test coverage
Shell scripts, schema and docs only. Vitest is configured but nothing here is unit testable business logic, and I do not ask for tests. The rotate script is best exercised by a `db:rotate dev` run by hand, which I did not do (secrets were off limits).
