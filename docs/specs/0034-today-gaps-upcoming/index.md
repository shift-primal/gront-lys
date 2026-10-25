# 0034. I dag lists what must be fixed now and what is coming in the next 90 days

**Date**: 2026-10-24
**Status**: Done

Condensed on 2026-10-24. The full original (user stories, build plan, consequences, rationale with the faglig leder agent's legal reading) is at [git 0cb024c](https://github.com/shift-primal/gront-lys-app/tree/0cb024c01c7754cedea2db1b154da69648744165/docs/specs/0034-today-gaps-upcoming). Built in #218 (no migration).

Changes [spec 0032](../0032-ui-rework-sanntid/index.md) AC-9 and AC-10, and [spec 0025](../0025-annual-plan/index.md) AC-15. Builds on [spec 0033](../0033-late-annual-plan/index.md). Part of [#141](https://github.com/shift-primal/gront-lys-app/issues/141). Comes from the faglig leder usertest of 2026-10-24 (findings 1 and 3, Silje and Erik).

## Summary

Silje saw "2 må fikses hos lærere og klasser" on I dag and had to leave I dag to find out what they were; Erik saw nothing of what was coming. Now every red row of the readiness board (spec 0022) is its own row in Neste, ranked with the overdue cases; a missing annual plan for this year is a row too; and Senere looks 90 days ahead with the plan's months, the lock date, next year's plan and the dated yellow gaps. The nav count and the band count the same rows.

The ranking follows the law (faglig leder agent): a class with no cover or a leader without approval makes every lesson break tof § 5-3 (1) or § 6-6 (1) j; a teacher without approval (tlf § 19, § 20 (1)) or a first aid teacher without the instructor approval (tof § 6-1 (5)) next; an overdue TEA correction is already a breach (tof § 7-6 (1)), before other overdue cases whose deadlines are Grønt Lys choices. The plan's grace day is practice: the law sets no date (tof § 6-6 (2)).

## Decision

Build the rows in core from what the summaries already compute, and widen the two summary reads.

- **Core**: `TodayRow` gains `gap` and `missing_plan`; Senere's rows are `TodayLaterRow` (`case`, `missing_plan`, `dated`, and `always` for a row the window never cuts). `splitToday(items, extras, now)`, `nesteCount` and `todayStatus` take extras `{ plan, gaps, missingPlan, later }`. Core ranks only by `subject` and `leader`; the edge's rows carry their words. `todayGaps(board, leaderId)` → `{ red, dated }` (readiness); `upcomingMonths` and `planCalendar` → `{ locks, missing, next }` (planning).
- **Edge**: `readinessSummaryAction` returns `{ counts, red, dated }` with names, labels and targets resolved; `planSummaryAction` adds `upcoming` and, for the leader, `calendar`, from `planTodayRows` in `packages/db`. `todayExtras(plan, readiness)` in `features/inbox/today-rows.ts` builds the extras for the page and the nav count alike.
- **Web**: `today-page.tsx` renders the rows with `ListRow` and `DayCountdown`; strings in `nb.json`.
- No migration and no new permission: the leader already reads readiness and the plan; a teacher reads only their own lines (RLS).

## Rejected options

- **One "Må fikses" row linking to the board**: what Silje had, one click from the fix.
- **One row per red gap**: a teacher whose period ended has three or four; one row per person or class, as the board counts (Kasper's pick).
- **Red gaps after the overdue cases**: a teacher teaching without approval or a class without cover is worse than a late correction.
- **Plan lines one row each**: 30 lines in November would be 30 rows; by month says the same.
- **Keep 30 days**, or **cut the dated gaps at 90 days**: the plan's months and the lock date need more warning, and the health certificate (six months) and etterutdanning (twelve) follow the board's windows.
- **The missing plan in Neste from 1 January**: nobody can make it on New Year's Day; a month's grace is the practice.

## Acceptance criteria

- **AC-1** (red gaps in Neste): for the faglig leder, every class and person whose board tone is `danger` is one `gap` row: the name or class label, the worst gap's words (`gapText`) plus "og n til", "Må fikses" in danger, the avatar or class badge. A person links to their card at the gap's section (`/laerere/<memberId>#<section>`), a class to Klasser; I dag opens no dialog.
- **AC-2** (ranking): Neste is red class rows, the faglig leder's own row, other red people, overdue TEA cases, other overdue cases, the plan's overdue row, the missing plan row, then the rest as before. Yellow gaps never enter Neste. Red gap rows count in the band as `gapsRed`, never as overdue.
- **AC-3** (no plan this year): with no plan for the current Oslo year and at least one member in a plan role, the leader sees "Ingen årsplan for <år>" ("Forskriften krever en årlig plan for veiledning og kontroll (tof § 6-6 (2)).") linking to the plan. Until its grace day (the later of 31 January and 30 days after the school's `created_at`, Oslo) it is in Senere, dated that day; after, in Neste with "Lag årsplan" in warning, counted under "Snart frist".
- **AC-4** (Senere is 90 days): `laterWindowDays` is 90; the summary says "n de neste 90 dagene"; sorted by date, undated last. Besides spec 0032's cases it holds the plan months (AC-5), the lock date ("Årsplanen for <år> låses <dato>", while before `lock_on`, plans not closed), next year's plan ("kan lages fra <dato>", then "Lag årsplan for <år+1>" dated 31 December), and the dated yellow gaps (`authorisation_expiring`, `cover_expiring`, `health_due`, `continuing_education_due`) for as long as the board shows them. Undated yellow gaps stay on the board.
- **AC-5** (plan lines by month): the leader gets one row per month whose `planned` lines end in the window, "<n> linjer i årsplanen innen <siste dag>", linking to the "Ikke gjennomført" chip; a teacher or deputy lead the same for their own lines, linking to "Min plan". Closed plans are left out.
- **AC-6** (counts agree): `nesteCount` counts every Neste row; `myInboxCountAction` asks for readiness and the plan summary as `loadToday` does, and a test holds the nav count equal to Neste. A failed readiness read leaves the gap rows out of both, never an error row, and never turns the band red.
- **AC-7** (band): the readiness link reads only the yellow part ("m bør sjekkes hos lærere og klasser") and is gone with no yellow rows; the counts line is unchanged, with red gap rows in none of its three counts and the missing plan under "Snart frist".
- **AC-8** (phone and tablet first): I dag with gap rows, the missing plan and a full Senere works at 390px, 820px and 1180px, every row one link whose name holds title, second line and date, no sideways scroll, axe passes.

- **AC-9** (your own approval, [#238](https://github.com/shift-primal/gront-lys-app/issues/238), 2026-10-25): a teacher or deputy lead sees their own etterutdanning parts and health certificate on I dag, from their own card (`teacher.viewCard` on themselves; `myApprovalToday`, `ownApprovalRows` in core): a part `due` with the period end within 90 days is a Neste row "Etterutdanning: <del>" with "Ikke registrert som fullført. Uten den mister du godkjenningen i klasse <klasser> etter <dato>." (every class for the general part) and the end's countdown, counted as "Snart frist"; a part `missing` after the end says "Må fikses" and counts as overdue; an earlier due part and `health_due` sit in Senere, dated the period end, for as long as they are due. Own rows rank first in Neste, the nav counts them, and every row links to "Mitt lærerkort" at "Godkjenning og etterutdanning". The faglig leder gets none (the board has them, AC-1), office none, nor someone who has left; `health_unconfirmed` and a missing period are the leader's to fix and stay on the board, and a part on hold waits on the general part's own row.

## Key invariants

- Every Neste row counts once, and the nav, the heading and the band agree.
- A failed readiness or plan read leaves its rows out; it never fails I dag and never turns the band red.
- I dag shows nothing a role cannot already read: gaps only for the faglig leder, a teacher's own lines only.

## Gotchas

- `myInboxCountAction` runs the plan and readiness reads in their own savepoints (`tx.transaction`), so a failure is left out of the count instead of aborting the shared transaction; `loadToday` reports it to Sentry, the count does not.
- The lock date, plan months and next year's plan are cut by the 90 days; a dated gap is not (`always`).
- The Lærere tab reads `readinessSummary` too: its count is `counts.red`.
- A leader always has a Senere row while next year has no plan, so Senere is never empty for the leader.
- The nav count now computes readiness on every count read (a few queries for a school of tens of people).

## Where it lives

- Core: `packages/core/src/inbox/today.ts`, `packages/core/src/readiness/today.ts` (`todayGaps`), `packages/core/src/planning/executions.ts` (`upcomingMonths`, `planCalendar`)
- DB: `planTodayRows` in `packages/db/src/plans.ts`
- Web: `apps/web/src/features/inbox/` (`today-rows.ts`, `today-page.tsx`, `load-today.ts`, `actions.ts`), `apps/web/src/features/readiness/`, `apps/web/src/features/planning/actions.ts`
- Own approval rows (AC-9): `ownApprovalRows` in `packages/core/src/readiness/today.ts`, `apps/web/src/features/teachers/my-approval.ts`
- Tests: `packages/core/tests/inbox/`, `packages/core/tests/readiness/today.test.ts`, `apps/web/tests/features/inbox/today.int.test.ts`, `apps/web/e2e/today.spec.ts`

## Open

- Notifications for what is coming: [#142](https://github.com/shift-primal/gront-lys-app/issues/142); the rest of the full inbox, including "Avslutt året" as a Senere row: [#141](https://github.com/shift-primal/gront-lys-app/issues/141).
- A row for a teacher who starts or leaves, reported to Statens vegvesen within two weeks (tof § 5-3 (7)), comes with the change notice: [#148](https://github.com/shift-primal/gront-lys-app/issues/148).
