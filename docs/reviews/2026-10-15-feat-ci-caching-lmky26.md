# Review, feat/ci-caching, 2026-10-15

**Reviewed by**: Sonnet 5.5 (author on another model)
**Scope**: 1 file (.github/workflows/check.yml), branch vs main
**Verdict**: Approve with nits

## Summary
Extends the docs-only skip in the `changes` job to newly opened PRs (via the merge-base's passing run) and to pushes to main/production (via that branch's last passing push run), treats design.md as code, adds job timeouts and bumps cache/upload-artifact. The shell logic holds up: empty results fall through to `code=true`, the ancestor check guards rewritten history, the `case` arms are correct and `check` still has `if: always()` over all needs, so it always reports. I found no input that a real test or build reads being skipped, except through rename detection (below). Remaining items are minor hardening.

## Minor
### 🟡 Rename hides code deletions behind a docs path, `.github/workflows/check.yml:60-61`
**Problem**: `git diff --name-only` has rename detection on by default and prints only the new path. Moving a code file (or `design.md` itself) to `docs/...` or `*.md` lists only the docs path, so both greps pass and the run is skipped.
**Why it matters**: The deleted source or `design.md` can break build, typecheck or `design-md.test.ts`, yet `check` goes green. Rare, but it is exactly the "wrongly skipped" case this logic must exclude.
**Suggested fix**: Add `--no-renames` to both `git diff --name-only` calls, and compute the list once into a variable to avoid running it twice.

### 🟡 `gh api` failure now fails `changes` on main/production pushes, `.github/workflows/check.yml:49-57`
**Problem**: GitHub runs `run:` with `bash -e`. A failed `base="$(gh api ...)"` (rate limit, 5xx, network) aborts the step, so `changes` fails and `check` goes red. Before, this only affected PR synchronize; now it also affects main/production pushes and PR opens. (I verified that `[ -n "$fork" ] && ...` with an empty fork does not trip `-e`; only the API failure does.)
**Why it matters**: A transient API blip turns main red and can block the Railway "Wait for CI" deploy for a docs-irrelevant reason.
**Suggested fix**: Append `|| true` to each `gh api` substitution so any failure falls back to a full run (the safe direction).

### 🟡 Fork lookup is not restricted by event or draft status, `.github/workflows/check.yml:53`
**Problem**: `runs?head_sha=$fork&status=success` accepts any event. A successful run at that sha may be a draft PR's run (e2e skipped) or a `workflow_dispatch` run.
**Why it matters**: Only reachable when the merge-base sha is a commit that was only ever checked as a draft PR head (stacked PRs, merge-commit merges). Then e2e never ran on that commit yet a docs-only PR is skipped.
**Suggested fix**: Filter the jq to runs whose `event` is `push` (or accept pull_request only if not a draft), or accept the risk and say so in the comment.

## Nits
- ⚪ `.github/workflows/check.yml:61`, the separate `grep -qx 'design.md'` could be folded into the first regex by dropping the `.md$` match for it, e.g. `^docs/|(^|/)[^/]*\.md$` with design.md excluded, or a single `grep -vE` plus a `grep -v '^design.md$'` pipe; two diffs is fine but one variable is tidier.
- ⚪ `.github/workflows/check.yml:36-40`, the opened case compares against the fork point, not the base tip. Merged result = base tip plus docs, and base tip was verified by its own push run, so this is sound, but a short comment saying so would help the next reader.
- ⚪ `.github/workflows/check.yml`, timeout values (5/15/25) look reasonable but are unverified against real durations; check recent run times so a slow Docker or e2e run does not start timing out and failing `check`.
- ⚪ `actions/cache@v6` and `actions/upload-artifact@v7`: I could not verify the tags (no GitHub access in this session); confirm they exist before merge. v7 upload-artifact is fine on hosted runners.

## Strengths
- Comparing against the last passing run (not the previous push) correctly handles concurrency cancellation: a docs push that cancels a running code check still triggers a full run, because cancelled runs are never `success`.
- Every uncertain path (no prior pass, non-ancestor, reopened, ready_for_review, workflow_dispatch, first push to a branch) defaults to `code=true`.
- `check` still `needs` all jobs with `if: always()` and treats only success/skipped as pass, so a failed or timed-out `changes` fails the required check instead of leaving it missing.
- `^docs/|\.md$` was audited against tests and build: the only non-docs file a test reads is `design.md` (design-md.test.ts), now handled; docs/ is dockerignored and not read by code.

## Test coverage
CI-only change; no unit tests apply. Worth a manual check after merge: open a docs-only PR, push docs to it, merge it, and confirm `check` is green with verify/e2e/images skipped each time, and that a code push after a docs-only skip runs in full.
