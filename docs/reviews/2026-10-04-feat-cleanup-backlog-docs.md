# Review, feat/cleanup-backlog-docs, 2026-10-04

**Reviewed by**: sonnet (author on opus)
**Scope**: 29 files, branch vs origin/main
**Verdict**: Approve with nits

## Summary
Closes the "known limits" from the backlog before slice 2: `invalid_class` as a typed result from `areaOf`/`createCaseRecord`/`updateCase`, an async `act` that runs after `can` (owner status no longer readable by a refused writer), a stale answer that keeps the newest events and treats an unknown seen id as none, a duplicate-key guard in `db:rotate`, a throw-free `openBadge`, plus docs consolidation. I traced the paths and found no correctness or security defects. Unit (1073) and `cases.int.test.ts` (31) pass locally; typecheck is clean. The docs claims I checked (migration 0008, 0014/0015, routes `/sak/$reference`, TanStack Form and Graphile Worker in use, rate-limit fix already in code, no `cacheTtl`) match the code.

## Minor
### 🟡 Unsound type predicate on `picksCase`, `packages/core/src/inbox/items.ts:92`
**Problem**: `picksCase(c, viewer): c is OpenCase` returns false for open cases the viewer merely does not pick (not owner, not reader). A type predicate's false branch narrows `c` to "not OpenCase", so in an `else` the compiler believes `c` is closed or cancelled when it may be open.
**Why it matters**: Today the only use is `.filter`, where it is harmless, but a future `if (!picksCase(...)) { c.stage ... }` gets a wrong type silently.
**Suggested fix**: Keep `picksCase` returning `boolean` and narrow once with a separate `isOpen`-based guard in `inboxItems`, or document the one-way predicate.

### 🟡 No unit test pins the removed throw in the badge path, `packages/core/src/inbox/items.ts:119`
**Problem**: `caseBadge` now calls `openBadge` with a rebuilt `{stage, dueOn}`; behavior is preserved but no core test change accompanies the refactor.
**Why it matters**: Low risk; existing inbox tests cover open cases, the closed/cancelled branches stay in `caseBadge`.
**Suggested fix**: Optional, a one line assertion that `caseBadge` for a closed case still returns `closed` and that `inboxItems` ignores closed cases.

## Nits
- ⚪ `packages/core/src/inbox/items.ts:208`, `.filter((c): c is OpenCase => picksCase(c, viewer))` is redundant now that `picksCase` is itself the predicate; `.filter((c) => picksCase(c, viewer))` narrows the same.
- ⚪ `packages/db/src/cases.ts:345`, `Boolean(seen) && ... eq(caseEvent.id, seen ?? '')` fights the type checker; `seen !== undefined && ...` reads cleaner. The extra existence query could also be a single `exists` in the list query, though one cheap indexed lookup on a stale (rare) path is fine.
- ⚪ `docs/scope/index.md` (Known limits), the "A person added outside `updateCase`" item is marked "needs a decision" inside a section headed "None needs work now"; consider moving it out of that framing so slice 2 planning does not skip it.

## Strengths
- `act` running after `can` fixes the existence-oracle at the right layer (the `updateCase` contract, documented in `packages/db/AGENTS.md` and spec 0004), not just in one action.
- `invalid_class` is checked before `can` and before a number is taken, and the permissions test asserts the counter and row are untouched, for both the declared and the "really" class (`toClassCode` vs patch).
- The 205-event cap test and the foreign-seen-id test assert exact event order, not just length.
- The catalog test that ties the trigger's kind list and the CHECK constraint to `redactableKinds` closes a real drift risk for hand written SQL.
- `db:rotate` guard stops before any save, so a duplicate key cannot create a third secret; message names the key and the fix.

## Test coverage
Configured. New db behavior (`invalid_class` on create and update, stale answer for unknown/foreign seen id and over the cap, redaction kind drift, closed school delete on `case_person`) has integration tests. The `act` ordering change (owner status read after `can`) has no direct test that a refused writer cannot observe `owner_not_active` vs `forbidden`; an int test on `updateCaseFieldsAction` with a forbidden actor and a nonexistent owner id would lock it. The shell script change has no test (acceptable for ops tooling).
