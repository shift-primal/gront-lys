# 0033. An annual plan made late in the year plans the rest of the year, and is never overdue for months before it existed

**Date**: 2026-10-24
**Status**: Done

Condensed on 2026-10-24. The full original (user stories, build plan, consequences, rationale with the faglig leder agent's legal reading) is at [git 0cb024c](https://github.com/shift-primal/gront-lys-app/tree/0cb024c01c7754cedea2db1b154da69648744165/docs/specs/0033-late-annual-plan). Built in #210 (migration 0041).

Changes [spec 0025](../0025-annual-plan/index.md) AC-1, AC-2, AC-12 and AC-13. Comes from the faglig leder usertest of 2026-10-24 (finding 2, Erik, and finding 19).

## Summary

A new faglig leder, or a school that starts partway through the year, makes the year's annual plan in October. Before this spec the plan suggested months already past, and seconds later those lines read "146 dager forsinket" and I dag counted them as overdue. Now a plan made late plans the rest of the year: every suggestion lands in a month still ahead, a line is never overdue for months that ended before it was added, the dialog says which months it plans, and the plan shows when it was made. Next year's plan is offered from 1 December, the same day "Avslutt året" opens. The method field gets an example text.

The faglig leder agent found nothing in tof § 6-6 (2) ("en årlig plan", no start date) or Statens vegvesen's 2009 guidance against a plan for the rest of the year, as long as it shows when it was made and earlier work can be recorded with its real date. 1 December is not regulated (Kasper's pick).

## Decision

Measure overdue against a stored `added_on` per line, and move suggestions in core.

- **Migration** `0041_plan_line_added_on.sql`: `plan_line.added_on date not null`, filled from each line's first `line_added` event (as an Oslo date) with the touch trigger off, so no version moves. No UPDATE grant: it never changes.
- **Core** (`@gront-lys/core/planning`): `firstMonthAhead` and the moves in `suggest.ts`; `added_on` on `NewPlanLine` and `PlanLineRow`; `lineStatus` reads it. `daysLate` is unchanged.
- **Web**: the create dialog's year line, "Laget" on the plan, "Lagt inn etter perioden", the method example fold, the warning sentence; strings in `nb.json`.

## Rejected options

- **Measure against the plan's creation**: a line added by hand in October for March would still be overdue. The line's own day covers both cases.
- **Derive the added day from `plan_event` on every read**: every list, the inbox summary and `todayStatus` would join the history; one date column is cheaper.
- **Refuse lines whose period has passed**: the leader needs them to record guidance done earlier in the year.
- **Keep 1 November for next year's plan**: Kasper picked 1 December, the day the year can be closed.

## Acceptance criteria

- **AC-1** (first month ahead): `firstMonthAhead(year, now)` is 1 for a year after the current Oslo year, the month after today's Oslo month for the current year, 12 in December, and none for a past year.
- **AC-2** (suggestions land ahead): `suggestLines` moves every suggested period to end in or after `firstMonthAhead`: an earlier start moves to the first month ahead (a range keeps its end), a period ending before it becomes that single month, a half year stays a half year while it ends ahead ("1. halvår" past June becomes "2. halvår"). A new teacher's month is `max(the month after employed_from, firstMonthAhead)`. Only periods move; the leader can still change every suggestion.
- **AC-3** (added on): `plan_line.added_on` is the Oslo day the line was added (`osloDay(ctx.now)` in `createPlan` and `addLine`, never the database clock), backfilled from the first `line_added` event, never changed (not by `changeLine`), in no form.
- **AC-4** (never overdue before it existed): `lineStatus` gives `overdue` only when `period_end` is before today and on or after `added_on`. A line whose period had ended when it was added is `done` with an execution, else `planned`, and shows "Lagt inn etter perioden". Everything that reads `lineStatus` follows; moving a line's period later is measured against the same `added_on`.
- **AC-5** (which year): for the current year with `firstMonthAhead` above 1 the create dialog says "Planen gjelder resten av <år>, fra <måned> til desember. Det som allerede er gjort i år, registrerer du på linjene med riktig dato."; for next year "Planen gjelder hele <år>."
- **AC-6** (made on): the leader's plan page shows "Laget <dato>" under the lock date, from the `plan_created` event ("Min plan" has no such line).
- **AC-7** (next year from 1 December): `nextYearFrom` is `12-01`, for "Lag årsplan for <neste år>" and the year switcher. Plans already made for next year stay.
- **AC-8** (follow up every year): the plan's "Uten linje" lead adds "Statens vegvesen venter at hver lærer får en viss oppfølging hvert år." (guidance, never "forskriften").
- **AC-9** (method example): under "Slik gjennomføres veiledning og kontroll" a folded "Se et eksempel" shows the example; the hint asks for a short, general description for new and experienced teachers and the medansvarlig's part, ending "Statens vegvesen ber om det."; "Bruk eksempelet" fills an empty field and hides once the field has text.
- **AC-10** (phone and tablet first): the create dialog, its suggestions and the plan header work at 390px, 820px and 1180px with no sideways scroll, and pass axe.

## Key invariants

- No line is ever overdue for a day before it was added.
- `added_on` is written once, from the passed in `now`, and never changes.
- Suggestions only move periods; everything else is as spec 0025 AC-2.

## Gotchas

- Test fixtures that insert `plan_line` directly must set `added_on` (the column is not null with no default).
- Lines added late before this change stopped being overdue once 0041 ran, so a school's I dag overdue count could drop.
- Whether an inspection objects to a January to October gap in an established school's record is open; only Statens vegvesen can say.

## Where it lives

- Core: `packages/core/src/planning/suggest.ts` (`firstMonthAhead`, the moves), `plan.ts` (`lineStatus`)
- DB: `packages/db/migrations/0041_plan_line_added_on.sql`, `packages/db/src/plans.ts`
- Web: `apps/web/src/features/planning/` (`plan-dialogs.tsx`, `plan-page.tsx`)
- Tests: `packages/core/tests/planning/`, `apps/web/e2e/annual-plan.spec.ts`

## Open

Nothing open. "Avslutt året" as a Senere row and notifications go with [#141](https://github.com/shift-primal/gront-lys-app/issues/141) and [#142](https://github.com/shift-primal/gront-lys-app/issues/142).
