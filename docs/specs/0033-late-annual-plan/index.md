# 0033. An annual plan made late in the year plans the rest of the year, and is never overdue for months before it existed

**Date**: 2026-10-24
**Status**: In Progress

Changes [spec 0025](../0025-annual-plan/index.md) AC-1, AC-2, AC-12 and AC-13. Comes from the faglig leder usertest of 2026-10-24 (finding 2, Erik, and finding 19).

## Summary

A new faglig leder, or a school that starts with Grønt Lys partway through the year, makes the year's annual plan in October. Today the plan suggests last year's months (May, January), and seconds after it is made those lines read "146 dager forsinket" and I dag counts them as overdue. With this spec a plan made late plans the rest of the year: every suggestion lands in a month still ahead, a line is never overdue for months that ended before it was added, the dialog says which months it plans, and the plan shows when it was made. Next year's plan is offered from 1 December instead of 1 November, the same day "Avslutt året" opens. The method field gets an example text.

## Requirements

**User stories**:
- As a new faglig leder taking over in October, I want "Lag årsplan for 2026" to plan November and December for every teacher, so that I start with a plan I can carry out instead of a list of failures.
- As that leader, I want to record guidance I did in March on a line for March without it ever showing as late, so that the record matches what happened.
- As any faglig leder, I want an example of what to write under "Slik gjennomføres veiledning og kontroll", so that I know what Statens vegvesen expects.

**Acceptance criteria**:
- **AC-1** (first month ahead): `firstMonthAhead(year, now)` in core is 1 for a year after the current Oslo year, the month after today's Oslo month for the current year, and 12 when today is in December. A year before the current one has none (no plan is created for it).
- **AC-2** (suggestions land ahead): `suggestLines` (spec 0025 AC-2) moves every suggested period so it ends in or after `firstMonthAhead`: a period whose start is earlier starts at the first month ahead instead (a range keeps its end), and a period that ends before it becomes the single first month ahead. A half year is kept as a half year when it still ends ahead ("1. halvår" past June becomes "2. halvår"), else it is the single first month ahead. The new teacher month is `max(the month after employed_from, firstMonthAhead)`; the routine line is "1. halvår" while it ends ahead, else "2. halvår". The move never changes kind, class, topic, purpose or source. The leader can still change every suggestion afterwards.
- **AC-3** (added on): `plan_line` gains `added_on` (date, not null), the Oslo day the line was added (`osloDay(ctx.now)` in `createPlan` and `addLine`, never the database clock). The migration fills existing rows from the line's first `line_added` event (`created_at` in Oslo). `added_on` never changes, not by `changeLine` either; it is in no form.
- **AC-4** (never overdue before it existed): `lineStatus` gives `overdue` only when `period_end` is before today and on or after `added_on`. A line whose period had already ended when it was added is a record of past work: it is `done` with an execution, else `planned`, and shows "Lagt inn etter perioden" instead of a countdown. Everything that reads `lineStatus` follows (the plan's chips and filter, the Innboks and I dag summary, `todayStatus`, the close dialog). Changing a line's period later is measured against the same `added_on`, so moving a line into the past never makes it overdue, and moving it to a month still ahead does.
- **AC-5** (which year): when the plan year is the current Oslo year and `firstMonthAhead` is above 1, the create dialog says under its title "Planen gjelder resten av <år>, fra <måned> til desember. Det som allerede er gjort i år, registrerer du på linjene med riktig dato." When the year is the next one it says "Planen gjelder hele <år>." Both use the month name in bokmål.
- **AC-6** (made on): the leader's plan page shows "Laget <dato>" under the lock date, from the plan's `plan_created` event, so a plan made in October never reads as made in January. ("Min plan" reads only the member's own lines' history, so it has no such line.)
- **AC-7** (next year from 1 December): `nextYearFrom` becomes `12-01`, so "Lag årsplan for <neste år>" and the year switcher offer next year from 1 December (spec 0025 AC-1 and AC-13 said 1 November). Plans already made for next year stay.
- **AC-8** (follow up every year): the plan's "Uten linje" lead (spec 0025 AC-13) adds "Statens vegvesen venter at hver lærer får en viss oppfølging hvert år." (guidance, not law; it never says "forskriften").
- **AC-9** (method example): under "Slik gjennomføres veiledning og kontroll" (create dialog and "Endre") a folded "Se et eksempel" shows the example text below; the hint becomes "Skriv kort og generelt hvordan du veileder og kontrollerer nye og erfarne lærere, og hva den faglig medansvarlige gjør, hvis skolen har en." The example is never copied into the field by itself; a button "Bruk eksempelet" fills an empty field and is hidden once the field has text. The method hint also ends "Statens vegvesen ber om det." as before.

  > Nye lærere følger jeg tett det første året, med hospitering i timen og en veiledningssamtale etterpå. Erfarne lærere følger jeg opp på samme måte minst én gang i halvåret. Hver gang går jeg også gjennom elevdokumentasjonen, som opplæringskort og vurderinger. Jeg er alltid til stede selv, i bilen, på øvingsplassen eller i klasserommet, aldri via video. I MC-klassene er den faglig medansvarlige med på det meste av veiledningen og kontrollen, og alltid på de praktiske øvelsene.

- **AC-10** (phone and tablet first): the create dialog, its suggestion list and the plan page header work at 390px, 820px and 1180px wide with no sideways scroll, and pass axe.

## Decision

Measure overdue against a stored `added_on` per line, and move suggestions in core.

- **Migration** `0041_plan_line_added_on.sql`: add `added_on date`, fill it from `min(plan_event.created_at)` of kind `line_added` per line (as an Oslo date), then `SET NOT NULL`. No new grant for the app role beyond INSERT on the column; it is never updated.
- **Core** (`@gront-lys/core/planning`): `firstMonthAhead` and the moves in `suggest.ts`; `added_on` on `NewPlanLine` and `PlanLineRow`; `lineStatus` reads it. `daysLate` is unchanged.
- **Web**: the create dialog's year line, the plan's "Laget" line and "Lagt inn etter perioden", the method example fold, the warning sentence; all new strings in `nb.json`.

## Rejected options

- **Measure against the plan's creation instead of the line's**: a line added by hand in October for March would still be overdue, and a plan made in January keeps every later addition measurable anyway. The line's own day covers both.
- **Derive the added day from `plan_event` on every read**: every list, the Innboks summary and `todayStatus` would join the history; one date column is cheaper and never changes.
- **Refuse lines whose period has passed**: the leader needs them to record guidance done earlier in the year (the faglig leder agent: register earlier work with its real date).
- **Keep 1 November for next year's plan**: Kasper picked 1 December, the same day the year can be closed (no rule either way, faglig leder agent 2026-10-24).

## Key invariants

- No line is ever overdue for a day before it was added.
- `added_on` is written once, from the passed in `now`, and never changes.
- Suggestions only move periods; everything else about a suggestion is as spec 0025 AC-2.

## Build plan

One milestone, one PR (Tracer Bullet within it):

1. Core: `firstMonthAhead`, the moved suggestions, `added_on` in the types and `lineStatus` (AC-1, AC-2, AC-4, AC-7). Unit tests first, at fixed `now` values in January, July, October and December.
2. DB: migration 0041 with the backfill, schema, `plans.ts` writes `added_on` (AC-3). Integration test: the backfill matches the first event, and a write never changes it.
3. Web: dialog year line, "Laget", "Lagt inn etter perioden", the warning sentence, the method example (AC-5, AC-6, AC-8, AC-9).
4. E2e in `annual-plan.spec.ts` at phone and tablet: a plan made in October suggests November or later, shows no overdue line and leaves I dag's overdue count unchanged; a hand added March line with a March execution is done and never late (AC-10).

## Consequences

- Plans made before this change get `added_on` from their history, so a line added late before the change stops being overdue once deployed.
- The I dag overdue count can drop for schools that made a plan late.

## Follow-up

- M3 of the usertest plan (I dag "Senere" with planned lines by month) reads the same `lineStatus`.

## Rationale

See [rationale.md](rationale.md).
