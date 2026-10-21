# 0030. Approvals matrix: every teacher against every class on one Lærere tab, read from the class authorisation rows, with the card's confirm dialog in each cell, and the teacher list sorted by regodkjenning

**Date**: 2026-10-21
**Status**: In Progress

## Summary

The faglig leder gets a third tab on Lærere, "Godkjenninger": one row per person who teaches at the school, one column per class, and in each cell what the school has recorded for that person and class. A cell can also say that the person has no right to teach the class even though an approval is recorded: the period ended without etterutdanning (tlf § 19), or B96 without BE (tlf § 9 (1)). Clicking a current approval opens the same confirm dialog as the teacher card, so the change lands on the same row and shows on the card at once. Nothing is stored and nothing new is migrated: the matrix is computed in core from the facts the readiness board already reads. The teacher list also gets a "Regodkjenning" column (the end of the approval period) and a sort by it. Covers scope #40 (F-038) and [issue 150](https://github.com/shift-primal/gront-lys-app/issues/150).

## Requirements

**User stories**:
- As a faglig leder, I want to see every teacher's class approvals on one screen, so that I can check who may teach what (trafikkopplæringsforskriften § 6-6 (1) f) without opening each card.
- As a faglig leder, I want to confirm an approval right from that screen, so that I can work through the school in one pass and the teacher card shows it at once.
- As a faglig leder, I want to sort the teacher list by when each approval period ends, so that I see who needs regodkjenning first.

**Acceptance criteria** (the contract):
- **AC-1** (who): `/s/<slug>/laerere/godkjenninger` and its "Godkjenninger" tab exist only for the active faglig leder (`teacher.list`); every other role gets the normal not found, on the page and on a direct `getApprovalsMatrix` call (`hideForbidden`). A closed school shows the matrix with no confirm buttons and a read only notice; a confirm answers `read_only`. A faglig medansvarlig sees none of it, nor the teacher list (Kasper's decision on issue 150, 2026-10-21: no rule needs it, and any deputy read needs an RLS migration).
- **AC-2** (tabs): the Lærere tabs read "Lærere", "Godkjenninger", "Klasser" (with the "Klasser" count of spec 0022 AC-9), as links on all three routes. The route is static, so it wins over `$memberId`.
- **AC-3** (rows): one row per member with role `faglig_leder`, `deputy_lead` or `teacher` who is still at the school (not `deactivated`, profile not `left`; spec 0015 AC-6), ordered by family name, then given name (`nb` collation), then id. The first cell is the name (a link to the card, at "Klassegodkjenninger") and the role in bokmål ("Faglig leder", "Faglig medansvarlig", "Lærer"). No one: "Ingen lærere ennå." with a link to Personer.
- **AC-4** (columns): every class the school offers today (`class_offered.removed_on` null) except `B78`, then every other class in which a listed person holds a current authorisation (`ended_on` null), all in `licence_class.sort_order`. A class not offered has "(tilbys ikke)" in its header. `B78` gets no column: it is never authorised on its own and counts through B (spec 0015). After the classes, "Regodkjenning" (AC-6). No class at all: the rows still show, with the note "Skolen tilbyr ingen klasser ennå." and a link to Skolen.
- **AC-5** (a cell): the person's current authorisation in the class (`ended_on` null), with its state from `authorisationState` (spec 0015 AC-6): `valid` "Gyldig til <dato>" (ok), `expiring` "Utløper <dato>" (warning), `expired` "Utløpt <dato>" (danger), `waiting` "Venter på kontroll" (info); the date is the latest check's `valid_until`. No current authorisation: "Ingen" (muted text, no badge). Ended rows never show here (they stay on the card's "Historikk").
- **AC-6** (regodkjenning): the "Regodkjenning" cell is the person's stored period end ("<dato>", spec 0023), or "Ikke registrert". Never computed from a group or the checks.
- **AC-7** (no right to teach): an active authorisation (`valid` or `expiring`) whose class the person may not teach gets a second line, a danger badge "Uten undervisningsrett", and a "Hvorfor?" disclosure: after the period end with the general etterutdanning part `missing`, every class (`tlf_19_1`); with a class group part `missing`, that group's classes (`tlf_19_2`); B96 with no active BE (`tlf_9_1`). The words of those rules are the readiness board's (spec 0023 AC-11), and the disclosure adds "Dette er Grønt Lys sin lesing av forskriften. Sjekk hos Statens vegvesen." The recorded state is never changed by it. The rule is the board's own: a cell is "Uten undervisningsrett" exactly when the board would not count that authorisation as a teacher or as cover (spec 0022 AC-4, spec 0023 AC-22 and AC-23).
- **AC-8** (confirm in place): for the leader in an open school, every cell with a current authorisation is a button opening the card's confirm dialog (spec 0015 AC-4, "Bekreft" for waiting, "Bekreft på nytt" otherwise) with the same fields, rules and errors; its accessible name says the action, the class and the person ("Bekreft på nytt Klasse B for Ola Nordmann", the visible words first). On save the matrix reloads by router invalidate and the card shows the same new check (same row, never a copy). `stale` shows the dialog's own words. Adding, ending or removing classes stays on the card.
- **AC-9** (phone): below 768px each row becomes a card (the `Table` component's stacked layout), with each class as a labelled line.
- **AC-10** (teacher list, regodkjenning): the teacher list (spec 0013 AC-2) gets a column "Regodkjenning" with the stored period end or "Ikke registrert", and a "Sorter etter" select with "Navn" (default, today's order) and "Regodkjenning" (period end ascending, no period last, then the name order). The choice is in the URL search params as `sorter=regodkjenning` beside `sok`, `status`, `klasse` and `side`, and paging keeps it. Spec 0023 AC-13 is amended for the new column.
- **AC-11** (one computation, one read): `approvalsMatrix(facts, today)` in `@gront-lys/core/readiness` decides every cell from the same `ReadinessFacts` and the same `Held` rule (`teaches`) the board uses, read by the existing `readReadinessFacts` in a fixed number of queries. It stores nothing. `today` is `osloDay(now)`, read once at the edge.
- **AC-12** (quality): WCAG 2.1 AA (keyboard, visible focus, labelled controls, the header row and the name column as table headers, status by words and icon, never colour alone, works at 390px), axe passes on the new route, every string is a Paraglide message, `pnpm lint` passes.

## Decision

**Chosen option**: a third Lærere tab computed in core from the readiness facts, cells as the recorded state plus a separate "no right to teach" marker, the card's confirm dialog in each current cell, leader only, no migration.

**Implementation skills**: `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`) · `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-router/`)

## Feature design

**Mode**: ENHANCEMENT of specs 0013 (teacher list), 0015 (class authorisations), 0022 (readiness) and 0023 (approval period). Web only.

**Data model**: none new. Reads `licence_class`, `class_offered`, `member`, `teacher_profile`, `teacher_approval_period`, `teacher_continuing_education`, `teacher_competence`, `class_authorisation`, `class_authorisation_check`, `deputy_area_assignment` through `readReadinessFacts`. `listTeachers` left joins `teacher_approval_period` for the column and the sort.

**Core** (`packages/core/src/readiness/matrix.ts`, exported from `@gront-lys/core/readiness`):

```ts
type MatrixCell = {
  readonly classCode: string
  readonly authorisationId: string
  readonly state: 'waiting' | 'valid' | 'expiring' | 'expired'
  readonly validUntil: string | undefined
  readonly noRight: 'tlf_19_1' | 'tlf_19_2' | 'tlf_9_1' | undefined
}
type MatrixRow = { readonly memberId: string; readonly role: MemberRole; readonly periodEndsOn: string | undefined; readonly cells: readonly MatrixCell[] }
type MatrixColumn = { readonly code: string; readonly offered: boolean }
type ApprovalsMatrix = { readonly columns: readonly MatrixColumn[]; readonly rows: readonly MatrixRow[] }
function approvalsMatrix(facts: ReadinessFacts, today: string): ApprovalsMatrix
```

It reuses `heldBy` (made a module export in `readiness.ts`, not in the package index) so `teaches` is the same function the board uses; `noRight` is `tlf_9_1` for an active B96 with no active BE, else the lost right's rule when `active && !teaches`. Rows keep the facts' order; the edge sorts by name.

**API surface** (`apps/web/src/features/teachers/matrix.ts`, body in `matrix-actions.ts`):

| Function | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `getApprovalsMatrix` | GET | `slug` | columns with labels, rows with name, role and cells (each with the `AuthorisationView` the confirm dialog needs), `readOnly`, `today`, `red` | `schoolInput`, `schoolHandler('teacher.list', …, hideForbidden)` | `not_found` |
| `listTeachers` (changed) | GET | adds `sort: 'name' \| 'period'` | rows add `periodEndsOn` | as before | as before |

The confirm itself is the existing `confirmAuthorisation` (`authorisation.confirm`). `red` is `readinessCounts` of the same `readiness(facts, today)` for the "Klasser" tab count, from the same read.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| Matrix | rows, roles | `member` through `readReadinessFacts`; at school and teaching role as `readiness` |
| Matrix | names | `ReadinessRead.names`, sorted with `Intl.Collator('nb')` at the edge |
| Matrix | columns and labels | `facts.offered` plus classes of current rows; `licence_class.sort_order` and `label` |
| Matrix | cell state and date | `authorisationState` and `latestCheck(...).validUntil` |
| Matrix | no right | `heldBy(...).teaches` and `b96WithoutBe` |
| Matrix | regodkjenning | `teacher_approval_period.period_ends_on` |
| Matrix | confirm dialog row | `ReadinessRead.authorisations` through `authorisationView(row, today, [])` |
| Matrix | read only | `can(actor, authorisation.confirm)` as the board |
| Teacher list | regodkjenning, sort | `teacher_approval_period.period_ends_on`, `ORDER BY period_ends_on ASC NULLS LAST` then the name order |

**Key invariants**:
- The matrix and the board never disagree on whether an authorisation lets a person teach a class: both use `heldBy(...).teaches`.
- A matrix load writes nothing; the only write is `confirmAuthorisation` with its own permission, version and lock.
- The cell shows the recorded state; "Uten undervisningsrett" is a separate line and never replaces it.

**Security model**: leader only by `teacher.list` (read) and `authorisation.confirm` (write), both existing leader only keys; RLS already limits the read tables to the leader (and the person's own rows). No new personal data, no new log lines.

**Critical test scenarios**:
- Columns: offered B and BE plus a teacher's current A2 the school does not offer gives B, BE, A2 (tilbys ikke); an ended A2 gives no A2 column; an offered B78 gives no column (AC-4).
- Cells: waiting, valid, expiring (today plus 90), expired; ended rows absent (AC-5).
- No right: period ended with general missing marks every active cell `tlf_19_1`; a missing `mc` part marks A2 only `tlf_19_2`; B96 without BE `tlf_9_1`; the same school's board shows the class not covered (AC-7, AC-11).
- Rows: a deactivated member and a left one are absent; office is absent (AC-3).
- Permission: a teacher and a deputy calling `getApprovalsMatrix` get `not_found`; a closed school returns `readOnly` (AC-1).
- Confirm from the matrix, then the card shows the new check (AC-8, e2e).
- Teacher list sorted by regodkjenning: soonest first, no period last, paging keeps `sorter` (AC-10).

## Build plan

One milestone, one PR, no migration.

1. Core `approvalsMatrix` with unit tests (AC-4, AC-5, AC-7, AC-11).
2. `getApprovalsMatrix` server function and action with an integration test (AC-1, AC-3, AC-6, AC-11).
3. Route `laerere/godkjenninger`, the tab, the matrix page with the confirm dialog, Paraglide words (AC-2, AC-5, AC-7, AC-8, AC-9, AC-12).
4. Teacher list column and sort, db and integration test (AC-10).
5. e2e: the leader confirms from the matrix and sees it on the card, a teacher gets not found, axe at 390 and 1280px; add the route to `e2e/routes.ts` (AC-1, AC-8, AC-12).

## Consequences

- Positive: the leader checks the whole school at once, and the matrix can never disagree with the board or the card, since all three read the same rows and the same rule.
- Negative: a wide school (many classes) needs horizontal scrolling on a laptop; the phone layout stacks instead. Deputies who do guidance in their classes still cannot see who is approved there.

## Open

Nothing open. Deputy access was decided leader only (2026-10-21); own area access would need an RLS migration and a new decision.

## Rationale

See [rationale.md](./rationale.md).
