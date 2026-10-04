# Review, feat/core-loop-inbox, 2026-10-04

**Reviewed by**: Sonnet 5.5 (author on Opus 5.5)
**Scope**: 74 files, branch vs main
**Verdict**: Approve with nits

## Summary
You added the core loop from spec 0007: report a deviation, see it in the inbox, open the case page, edit it, move it, cancel and reopen it. The rules sit in `packages/core` as pure functions, the server functions are thin and all use `schoolInput` and `schoolHandler`, and the tests are strong. I found no blockers and no majors. The issues are small: a decorative count that can break every school page, a few silent exits, and some extra database work.

## Minor
### 🟡 The inbox count can break every school page, `apps/web/src/routes/s/$schoolSlug/route.tsx:21`
**Problem**: `myInboxCount` runs inside `Promise.all` with `openSchool` in the layout's `beforeLoad`. You handle a refused answer (`count.ok ? ... : 0`), but if the count query throws, the whole layout fails.
**Why it matters**: The count is only a pill. A failure in it should not take down the Innboks, the case page, or the report form. It also adds a second transaction and connection on every navigation, and on a paused school it writes a second `permission_denied` log line.
**Suggested fix**: Catch a throw from the count call and fall back to 0. Think about skipping the count call when the school is paused, or only running it after `openSchool` says ok.

### 🟡 Writes quietly do nothing when there is no seen event, `apps/web/src/features/cases/move-dialog.tsx:389`
**Problem**: `confirm` returns with no message if `page.seenEventId` is empty. `more-menu.tsx:221` does the same. `facts-section.tsx:73` and `description-section.tsx:46` send `''`, which fails the `z.uuid()` check and shows a generic error.
**Why it matters**: `seenEventId` is empty when the viewer can read no events on the page. The person clicks a button and nothing happens, with no explanation.
**Suggested fix**: Show the "try again" text in these paths, or make the page always carry a seen event. Use one way to handle the empty case in all four places.

### 🟡 Report form has no catch for a thrown request, `apps/web/src/features/cases/report-page.tsx:445`
**Problem**: `reportDeviation` is awaited with no try and catch. The other case writes use a catch and show `case_error_failed`.
**Why it matters**: A network error leaves the form with no message. The submit button comes back and the person does not know if the report was sent. The form id makes a retry safe, so this is easy to fix.
**Suggested fix**: Wrap the call in try and catch and show `m.report_failed()`.

### 🟡 Every "Vis eldre" click rebuilds the whole case page data, `apps/web/src/features/cases/actions.ts:178`
**Problem**: `caseByReferenceAction` is used for the first load and for older lines. For older lines it still loads names for owner and people, the owner options list, and the licence classes.
**Why it matters**: It is extra queries for data the history list throws away. `readCase` in `packages/db/src/cases.ts:268` also runs one extra `listCaseEvents` for the created event on every call, including the older pages.
**Suggested fix**: Add a smaller server function for older lines, or skip the extras when `beforeEventId` is set.

### 🟡 Inbox list has no upper bound, `packages/db/src/inbox.ts:37`
**Problem**: `listInboxCases` returns every open case the viewer picks, with a correlated subquery per row for the step time and the reporter.
**Why it matters**: Fine at pilot size. A leader at a large school with many open items will get a slow page and a long list.
**Suggested fix**: Note the limit as known, or add paging when the inbox grows. The indexes you mention should be enough for now.

## Nits
- ⚪ `apps/web/src/features/cases/facts-section.tsx:89`, `baseRef.current = loaded` is written during render. It works, but React asks you not to change refs while rendering. Move it to an effect or derive it.
- ⚪ `apps/web/src/features/cases/actions.ts:389`, if only `fields.reason` is sent, no field changed and the server returns ok and drops the reason. Say so in a comment or return `invalid_content`.
- ⚪ `apps/web/src/features/cases/actions.ts:394`, `memberStatus` runs before the permission checks inside `updateCase`. It only returns a status, but it lets any writer test member ids. The `schoolHandler` check already limits who can reach it, so this is low risk.
- ⚪ `packages/core/src/inbox/items.ts:141`, `openBadge` throws for a closed case. It is unreachable because `picksCase` filters first, but the type does not show it. A narrower type for open cases would remove the throw.
- ⚪ `apps/web/src/features/shell/nav-list.tsx:60`, the tab bar shows `99+` through `nav_count_many`, the sidebar pill shows the raw number.
- ⚪ `apps/web/src/features/cases/server.ts:473`, the comment promises a malformed reference never fails validation, but a bad `beforeEventId` (not a uuid) does fail validation.
- ⚪ `packages/db/src/people.ts:51`, `and(eq(...))` with a single condition. Drop the `and`.
- ⚪ `docs/specs/0007-core-loop-inbox/index.md:4`, status is "In Progress" while the scope doc says the build is done. Update it when you merge.
- ⚪ `apps/web/src/features/cases/forms` wire shape, `null` is used to mean "clear this field" (`packages/core/src/cases/forms.ts:87`). This goes against "prefer undefined", but it is the only way to tell clear from not sent in JSON. A comment saying so would help.

## Strengths
- Core stays pure: `moveWithNote`, `deviationReport`, `inboxItems`, `offeredActions` and `osloWhen` take `now` and ids in, return `Result`, and have no I/O.
- Every new server function uses `schoolInput` and `schoolHandler`, and the page only shows the moves `offeredActions` lists, while the server runs `can` again on each write. A forged move is refused and tested.
- Stale saves, repeated note ids, repeated form ids and a repeated close are all handled and tested end to end.
- The inbox SQL and the core `picksCase` rule agree, and the integration test checks that the count equals the list for each viewer.
- Hidden or malformed references all answer the same not found, so a case number cannot be probed.
- All UI text goes through Paraglide, and the labels test fails on a missing type or step word.

## Test coverage
Good. Core has unit tests for flows, forms, registry, inbox items, view and oslo. `actions.int.test.ts` covers AC-1 to AC-16 against the real database, including forged writes, stale answers, other school isolation and a non active owner. `labels.test.ts` and `nav.test.ts` cover the words and the nav. Two Playwright specs with axe cover the full loop and editing. Small gaps: no test for the layout count failing, no test for the empty seen event path, and no test for the report form on a network failure.
