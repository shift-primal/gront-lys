# 0034. I dag lists what must be fixed now and what is coming in the next 90 days

**Date**: 2026-10-24
**Status**: In Progress

Changes [spec 0032](../0032-ui-rework-sanntid/index.md) AC-9 and AC-10, and [spec 0025](../0025-annual-plan/index.md) AC-15. Builds on [spec 0033](../0033-late-annual-plan/index.md) (`lineStatus` with `added_on`, `nextYearFrom`). Part of [#141](https://github.com/shift-primal/gront-lys-app/issues/141). Comes from the faglig leder usertest of 2026-10-24 (findings 1 and 3, Silje and Erik).

## Summary

Silje opened I dag in the morning, saw "Forfalt" and "2 må fikses hos lærere og klasser", and had to leave I dag to find out what the two were. Erik saw nothing of what was coming: Senere held only the cases planned in the next 30 days, never the annual plan's lines, the lock date, next year's plan or a teacher's health certificate due. With this spec every red "må fikses" row of the readiness board (spec 0022) is its own row in Neste, ranked with the overdue cases, a missing annual plan for this year is a row too, and Senere looks 90 days ahead and holds the plan's lines by month, the lock date, next year's plan and the dated yellow gaps (approvals and certificates running out). The nav count and the band count the same rows.

## Requirements

**User stories**:
- As a faglig leder, I want each thing that must be fixed on I dag with its name and a link to the fix, so that I never have to go looking for it on Lærere or Klasser.
- As a faglig leder, I want to see in one list what is coming in the next three months (plan lines, approvals and certificates running out, the lock date, next year's plan), so that nothing comes as a surprise.
- As a teacher or medansvarlig, I want my own plan lines for the coming months on I dag, so that I know when the faglig leder will guide or check me.

**Acceptance criteria**:
- **AC-1** (red gaps in Neste): for the faglig leder, every class and every person of the readiness board whose tone is `danger` (spec 0022 AC-9, the rows `readinessCounts` counts as red) is one `gap` row in Neste. The row shows the person's name (or the class label, "Klasse B"), and as its second line the worst gap's words from `gapText` (the first red gap in the board's order), plus "og n til" when the row has more gaps. Its trailing slot says "Må fikses" in the danger tone. The lead slot is the person's avatar (as on Lærere) or the class code badge (as on Klasser). The row links to the fix: a person to the teacher card at the gap's section (`/s/<slug>/laerere/<memberId>#<section>`), a class to `/s/<slug>/laerere/klasser`. A `confirm` or `tea` fix (a dialog on the board) links to the teacher card or Klasser where that dialog is offered; I dag opens no dialog.
- **AC-2** (ranking): Neste is, in this order:
  1. the red class rows (no faglig leder, a class not covered: every lesson in it breaks tof § 5-3 (1) or § 6-6 (1) j), in the board's class order;
  2. the faglig leder's own person row, then the other red person rows in the board's order (a lost approval, tlf § 19, § 20 (1); a first aid teacher without the instructor approval, tof § 6-1 (5));
  3. the overdue TEA cases (a deadline in tof § 7-6 (1)), then the other overdue cases, each in `inboxItems`' order;
  4. the plan's overdue row (spec 0025 AC-15);
  5. the missing plan row (AC-3);
  6. the rest of Neste as today (snart, kontroll, referat, skriv, venter, a member's executions to confirm).

  Every red gap today stops someone teaching or a class being taught; the yellow ones (`no_teacher`, `tea_missing` and the rest) never come into Neste. The red gap rows count in the band as `gapsRed`, never also as overdue.
- **AC-3** (no plan this year): when the current Oslo year has no annual plan and at least one member at the school is in a plan role (teacher or deputy lead, spec 0025 AC-14), the faglig leder sees a `plan` row "Ingen årsplan for <år>", second line "Forskriften krever en årlig plan for veiledning og kontroll (tof § 6-6 (2)).", link `/s/<slug>/arsplan?ar=<år>`. Until its grace day (the later of 31 January and 30 days after the school's `created_at`, as an Oslo day) it is in Senere, dated that day. From the day after it is in Neste with the trailing "Lag årsplan", in the warning tone: it makes the band at least Snart frist and counts under "Snart frist". (The law sets no date; the grace day is a practice choice, rationale.)
- **AC-4** (Senere is 90 days): `laterWindowDays` becomes 90. The fold's summary says "n de neste 90 dagene" (and "m til senere" as now). Senere is sorted by date, earliest first, undated cases last, and holds, besides the planned and invited cases of spec 0032 AC-10:
  - **Plan lines by month** (AC-5).
  - **The lock date** (leader): "Årsplanen for <år> låses <dato>", second line "Etter det må hver endring begrunnes.", dated `lock_on`, while today is before `lock_on`, for every plan of this year and next that is not closed. Link to the plan.
  - **Next year's plan** (leader), while next year has no plan: before `nextYearFrom` it is "Årsplan for <år+1> kan lages fra <dato>", dated that day; from that day it is "Lag årsplan for <år+1>", dated 31 December. Link to `?ar=<år+1>`.
  - **Dated yellow gaps** (leader): each `warning` gap with a date (`authorisation_expiring`, `cover_expiring`, `health_due`, `continuing_education_due`), one row per gap, titled with the name or class, second line `gapText`, the date as its countdown, linking as AC-1. These come in for as long as the board shows them, whatever the 90 days say: the board's own windows decide (the health certificate from six months before the period ends, tlf § 18 (5); etterutdanning from twelve months, spec 0023 AC-2), since a doctor's appointment or a course takes longer than 90 days to get. A yellow gap without a date (`approval_period_missing`, `plan_line_missing` and the rest) stays on the board only, reached through the band's link.
- **AC-5** (plan lines by month): the faglig leder gets one row per month in which `planned` lines (spec 0025 `lineStatus`, never `overdue`, `done`, `left` or removed) end within the window: "<n> linjer i årsplanen innen <siste dag i måneden>" ("1 linje" at one), dated the month's last day, linking to `?ar=<år>&status=ikke_gjennomfort` (the "Ikke gjennomført" chip). A teacher or deputy lead gets the same per month for their own lines ("<n> linjer i planen din innen <dato>"), linking to "Min plan". Lines in a closed plan are left out.
- **AC-6** (counts agree): `nesteCount` counts every Neste row of AC-2, so the nav count for the faglig leder adds the red gap rows and the missing plan row; `myInboxCountAction` asks for readiness and the plan summary as `loadToday` does, and a test holds the nav count equal to the length of `splitToday`'s Neste for the same data. If readiness fails, the gap rows are left out of both (never an error row), and the band still never turns red from an error (spec 0032 AC-9).
- **AC-7** (band): the band's lead keeps its words; the readiness link under it now reads only the yellow part ("m bør sjekkes hos lærere og klasser") once the red rows are in Neste, and is gone when there are no yellow rows. The counts line is unchanged ("Forfalt n · Snart frist n · Andre n"), with a red gap row counted in none of the three and the missing plan row under "Snart frist" (AC-3).
- **AC-8** (phone and tablet first): I dag with gap rows, the missing plan row and a full Senere works at 390px, 820px and 1180px wide, every row is one link with an accessible name holding its title, second line and date, no sideways scroll, and axe passes.

## Decision

Build the rows in core from what the summaries already compute, and widen the two summary reads.

- **Core** (`@gront-lys/core/inbox`): `TodayRow` gains `{ kind: 'gap' }` and `{ kind: 'missing_plan' }`; Senere's rows are `TodayLaterRow` (`case`, `missing_plan`, or `dated` around any `TodayLater` with a `dueOn`, and `always` for a row the window never cuts). `splitToday(items, extras, now)` takes `{ plan, gaps, missingPlan, later }` and merges them by AC-2 and AC-4; `nesteCount(items, extras, now)` and `todayStatus` take the same rows. Core ranks only by `subject` and `leader`; the edge's rows carry their words. `@gront-lys/core/readiness` gets `todayGaps(board, leaderId)` → `{ red, dated }` (pure, from `Readiness`). `@gront-lys/core/planning` gets `upcomingMonths(plans, lines, executions, teachers, now, windowDays)` from `lineStatus`, and `planCalendar(plans, { schoolJoinedOn, hasPlanMembers }, now)` → `{ locks, missing, next }`.
- **Edge**: `readinessSummaryAction` returns `{ counts, red, dated }` with names, class labels and each row's target resolved as `getReadinessAction` does (no new query; the rows carry no fix, since I dag opens no dialog). `planSummaryAction` returns, besides the count, `upcoming` months and, for the leader, `calendar`, from `planTodayRows` in `packages/db` (the plans of this Oslo year and next). `todayExtras(plan, readiness)` in `features/inbox/today-rows.ts` turns both into the extras for the page and the nav count alike. Both summaries keep `loadToday`'s `.catch(leftOut)`.
- **Web**: `today-page.tsx` renders the new rows with `ListRow` (the gap words in `detail`, so they wrap on a phone) and `DayCountdown` for a dated row; every string in `nb.json`.

No migration and no new permission: the leader reads readiness and the plan already; a teacher reads only their own lines (RLS, spec 0025 AC-11).

## Rejected options

- **One "Må fikses" row linking to the board**: what Silje had, one click away from the fix; she asked to see what it is.
- **One row per red gap**: a teacher whose approval period ended gets three or four red gaps (health, each etterutdanning part); four rows for one fix crowd Neste. One row per person or class, as the board counts (Kasper's pick, decision card 2026-10-24).
- **Red gaps after the overdue cases**: a red gap means a teacher may be teaching without a valid approval or a class has no cover right now; that is worse than a late correction (see rationale).
- **Plan lines one row each in Senere**: 30 lines in November is 30 rows; by month says the same in one.
- **Keep 30 days**: the plan's months and the lock date need more warning than a month.
- **Cut the dated gaps at 90 days too**: the health certificate has a six month window and the etterutdanning courses fill up; the faglig leder agent asked for six and twelve months, which the board already uses.
- **The missing plan in Neste from 1 January**: the law sets no date, and nobody can make the plan on New Year's Day; a month's grace, as the lock date's default, is the practice (faglig leder agent).

## Key invariants

- Every Neste row counts once: in the nav, in the heading and in the band, and the three agree.
- A failed readiness or plan read leaves its rows out; it never fails I dag and never turns the band red.
- I dag shows nothing a role cannot already read: gaps only for the faglig leder, a teacher's own lines only.

## Gotchas

- `myInboxCountAction` runs the plan and readiness reads in their own savepoints (`tx.transaction`), so a failed one is left out of the count instead of aborting the transaction the inbox read shares; `loadToday` reports the failure to Sentry, the count does not.
- The lock date, a plan month and next year's plan are cut by the 90 days; a dated gap is not (`always`), since the board's own windows decide it (AC-4).
- The Lærere tab reads `readinessSummary` too: its count is now `counts.red`.
- A leader always has a Senere row while next year has no plan ("kan lages fra 1. desember"), so Senere is never empty for the leader.

## Build plan

One milestone, one PR, after #209 and #210 merge (both change `today.ts` or the plan summary), branched fresh from main.

1. Core: `todayGaps`, `upcomingMonths`, the new row types, `splitToday`, `nesteCount` and `todayStatus` (AC-1 to AC-7). Unit tests first.
2. Edge: the two summary actions and `myInboxCountAction`. Integration test: the nav count equals Neste for a school with a red gap, a missing plan and plan lines in two months.
3. Web: the rows, the fold summary, the band link; strings in `nb.json`; spec 0032 AC-9 and AC-10 and spec 0025 AC-15 point here.
4. E2e in `sanntid.spec.ts` (or a new `today.spec.ts`) at 390px, 820×1180 and 1180×820: a red gap row opens the teacher card at its section; Senere lists a plan month, the lock date and a health certificate due; axe passes (AC-8).

## Consequences

- The nav count rises for a faglig leder with red gaps or no plan this year; it now matches what I dag shows.
- The nav count for the faglig leder computes readiness on each count read (the same reads as the board, a few queries for a school of tens of people).

## Follow-up

- A teacher's own approval windows (health certificate, etterutdanning) on their I dag: not asked for now.
- "Avslutt året" from 1 December as a Senere row.
- Notifications for what is coming (#142).
- Senere rows the faglig leder agent asked for that need new data: a teacher who started or left must be reported to Statens vegvesen within two weeks (tof § 5-3 (7)), and a new teacher with no plan line (SVV 2009 "relativt raskt"). Candidates for issues.

## Rationale

See [rationale.md](rationale.md).
