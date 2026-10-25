# 0030. Approvals matrix: every teacher against every class on one Lærere tab, read from the class authorisation rows, with the card's confirm dialog in each cell, and the teacher list sorted by regodkjenning

**Date**: 2026-10-21
**Status**: Done

Condensed on 2026-10-21. The full original (user stories, feature design, value sourcing, test scenarios, build plan, rationale with the faglig-leder agent's legal reading) is at [git e648787](https://github.com/shift-primal/gront-lys-app/tree/e648787f5401f79fa70e648286b0ecfc4b8a7625/docs/specs/0030-approvals-matrix).

## Summary

The faglig leder gets a third tab on Lærere, "Godkjenninger": one row per person who teaches at the school, one column per class, and in each cell what the school has recorded for that person and class. A cell can also say that the person has no right to teach the class even though an approval is recorded: the period ended without etterutdanning (tlf § 19), or B96 without BE (tlf § 9 (1)). Clicking a current approval opens the same confirm dialog as the teacher card, so the change lands on the same row and shows on the card at once. Nothing is stored and nothing new is migrated: the matrix is computed in core from the facts the readiness board already reads. The teacher list also gets a "Regodkjenning" column (the end of the approval period) and a sort by it. Covers scope #40 (F-038) and [issue 150](https://github.com/shift-primal/gront-lys-app/issues/150).

## Decision

- **A third Lærere tab** computed in core from the readiness facts: `approvalsMatrix(facts, today)` in `packages/core/src/readiness/matrix.ts`, built on the board's `heldBy` (exported from `readiness.ts`, not the package index), so `teaches` and `lostTo` are the board's own. Rows keep the facts' order; the edge sorts by name with `Intl.Collator('nb')`.
- **Cells**: the recorded state, plus a separate "Uten undervisningsrett" line (`tlf_19_1`, `tlf_19_2`, `tlf_21`, `tlf_9_1`) as Grønt Lys's reading; the recorded state never changes.
- **Columns**: offered classes plus any class a listed person currently holds ("(tilbys ikke)"), never B78, then "Regodkjenning" (the stored period end, tlf § 18).
- **Confirm in place** through the card's `ConfirmDialog` and the existing `confirmAuthorisation`.
- **Leader only** (`teacher.list`, `hideForbidden`), Kasper's decision on 2026-10-21: no rule gives a faglig medansvarlig a right or duty to see colleagues' approvals (tof § 6-6 (1) c and f, (5)), and any deputy read needs an RLS migration.
- **Server function** `getApprovalsMatrix` (`apps/web/src/features/teachers/matrix.ts`, body in `matrix-actions.ts`), one `readReadinessFacts` read that also gives the "Klasser" count. `listTeachers` gains `sort: 'name' | 'period'` (`ORDER BY period_ends_on ASC NULLS LAST`, then the name order). No migration.

## Rejected options

- **Where**: a toggle inside the paged teacher list (mixes a list with a whole school grid), its own menu item (one more item for the same people).
- **Cells**: the recorded state only (a green cell after a lost right misleads), one merged verdict (hides what Statens vegvesen recorded).
- **Columns**: all 18 authorisable classes (mostly empty), offered only (hides a held class that is still on the card).
- **Writes**: read only (the scope says read and confirm), full add, end and remove (duplicates the card).
- **Deputies**: own area names and valid only (an RLS migration), the whole school (fails GDPR art. 5 (1) c).

## Acceptance criteria

- **AC-1** (who): `/s/<slug>/laerere/godkjenninger` and its "Godkjenninger" tab exist only for the active faglig leder (`teacher.list`); every other role gets the normal not found, on the page and on a direct `getApprovalsMatrix` call (`hideForbidden`). A closed school shows the matrix with no confirm buttons and a read only notice; a confirm answers `read_only`. A faglig medansvarlig sees none of it, nor the teacher list (Kasper's decision on issue 150, 2026-10-21: no rule needs it, and any deputy read needs an RLS migration).
- **AC-2** (tabs): the Lærere tabs read "Lærere", "Godkjenninger", "Klasser" (with the "Klasser" count of spec 0022 AC-9), as links on all three routes. The route is static, so it wins over `$memberId`.
- **AC-3** (rows): one row per member with role `faglig_leder`, `deputy_lead` or `teacher` who is still at the school (not `deactivated`, profile not `left`; spec 0015 AC-6), ordered by family name, then given name (`nb` collation), then id. The first cell is the name (a link to the card, at "Klassegodkjenninger") and the role in bokmål ("Faglig leder", "Faglig medansvarlig", "Lærer"). No one: "Ingen lærere ennå." with a link to Personer.
- **AC-4** (columns): every class the school offers today (`class_offered.removed_on` null) except `B78`, then every other class in which a listed person holds a current authorisation (`ended_on` null), all in `licence_class.sort_order`. A class not offered has "(tilbys ikke)" in its header. `B78` gets no column: it is never authorised on its own and counts through B (spec 0015); when the school offers it, a line above the table says so (usertest 2026-10-25). After the classes, "Regodkjenning" (AC-6). No class at all: the rows still show, with the note "Skolen tilbyr ingen klasser ennå." and a link to Skolen.
- **AC-5** (a cell): the person's current authorisation in the class (`ended_on` null), with its state from `authorisationState` (spec 0015 AC-6): `valid` "Gyldig til <dato>" (ok), `expiring` "Utløper <dato>" (warning), `expired` "Utløpt <dato>" (danger), `waiting` "Venter på kontroll" (info); the date is the latest check's `valid_until`. No current authorisation: "Ingen" (muted text, no badge). Ended rows never show here (they stay on the card's "Historikk").
- **AC-6** (regodkjenning): the "Regodkjenning" cell is the person's stored period end ("<dato>", spec 0023), or "Ikke registrert". Never computed from a group or the checks. A line above the table says which date applies when a class's "Gyldig til" and "Regodkjenning" differ: the earlier one (usertest 2026-10-25).
- **AC-7** (no right to teach): an active authorisation (`valid` or `expiring`) whose class the person may not teach gets a second line, a danger badge "Uten undervisningsrett", and a "Hvorfor?" disclosure: after the period end with the general etterutdanning part `missing`, every class (`tlf_19_1`); with a class group part `missing`, that group's classes (`tlf_19_2`); otherwise after the end, until the new period is typed, every class (`tlf_21`, spec 0023 AC-24); B96 with no active BE (`tlf_9_1`). The words of those rules are the readiness board's (spec 0023 AC-11), and the disclosure adds "Dette er Grønt Lys sin lesing av forskriften. Sjekk hos Statens vegvesen." The recorded state is never changed by it. The rule is the board's own: a cell is "Uten undervisningsrett" exactly when the board would not count that authorisation as a teacher or as cover (spec 0022 AC-4, spec 0023 AC-22 to AC-24).
- **AC-8** (confirm in place): for the leader in an open school, every cell with a current authorisation is a button opening the card's confirm dialog (spec 0015 AC-4, "Registrer kontroll" for waiting, "Registrer ny kontroll" otherwise) with the same fields, rules and errors; its accessible name says the action, the class and the person ("Registrer ny kontroll av Klasse B for Ola Nordmann", the visible words first). On save the matrix reloads by router invalidate and the card shows the same new check (same row, never a copy). `stale` shows the dialog's own words. Adding, ending or removing classes stays on the card.
- **AC-9** (phone): below 768px each row becomes a card (the `Table` component's stacked layout), with each class as a labelled line.
- **AC-10** (teacher list, regodkjenning): the teacher list (spec 0013 AC-2) gets a column "Regodkjenning" with the stored period end or "Ikke registrert", and a "Sorter etter" select with "Navn" (default, today's order) and "Regodkjenning" (period end ascending, no period last, then the name order). The choice is in the URL search params as `sorter=regodkjenning` beside `sok`, `status`, `klasse` and `side`, and paging keeps it. Spec 0023 AC-13 is amended for the new column.
- **AC-11** (one computation, one read): `approvalsMatrix(facts, today)` in `@gront-lys/core/readiness` decides every cell from the same `ReadinessFacts` and the same `Held` rule (`teaches`) the board uses, read by the existing `readReadinessFacts` in a fixed number of queries. It stores nothing. `today` is `osloDay(now)`, read once at the edge.
- **AC-12** (quality): WCAG 2.1 AA (keyboard, visible focus, labelled controls, the header row and the name column as table headers, status by words and icon, never colour alone, works at 390px), axe passes on the new route, every string is a Paraglide message, `pnpm lint` passes.

## Key invariants

- The matrix and the board never disagree on whether an authorisation lets a person teach a class: both use `heldBy(...).teaches`.
- A matrix load writes nothing; the only write is `confirmAuthorisation` with its own permission, version and lock.
- The cell shows the recorded state; "Uten undervisningsrett" is a separate line and never replaces it.

## Gotchas

- `laerere/godkjenninger` is a static route, so it wins over `$memberId`.
- A wide school (many classes) scrolls sideways on a laptop; below 768px the `Table` stacks each row as a card.

## Where it lives

- Core: `packages/core/src/readiness/matrix.ts`, `heldBy` in `packages/core/src/readiness/readiness.ts`
- Web: `apps/web/src/features/teachers/` (`matrix.ts`, `matrix-actions.ts`, the matrix page and words, `teacher-list.tsx`), the route `apps/web/src/routes/s/$schoolSlug/laerere/godkjenninger.tsx`
- Db: `listTeachers` in `packages/db/src/teachers.ts`

## Open

Nothing open.
