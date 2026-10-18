# 0023. Approval period and etterutdanning: one period end date per person, the health certificate as a delivery date in its window, and each etterutdanning part on the teacher card and the readiness board

**Date**: 2026-10-18
**Status**: Accepted

## Summary

Every trafikklærer and faglig leder has an approval period (godkjenningsperiode) that ends on 31 December of a set year. Before it ends they must deliver a health certificate to Statens vegvesen in the last six months, and complete etterutdanning: a general part, a part for each extra class group they hold, and a leader part for the faglig leder. If any of this is missing when the period ends, the approval is lost. The teacher card gets one "Godkjenningsperioden slutter" date per person, the health certificate becomes the date it was delivered, and each etterutdanning part gets a completion date. The readiness board turns yellow a year before the end (six months for the health certificate) and red once the period has ended with something missing. Nothing is stored about the certificate or the course beyond dates, and no reminder email is sent.

## Requirements

**User stories**:
- As a faglig leder, I want to see for each teacher, and for myself, what is still owed before the approval period ends, so that nobody loses their approval without warning and I only let qualified staff teach (trafikkopplæringsforskriften § 6-6 (1) f).
- As a faglig leder, I want to record the period end date, the health certificate delivery and each etterutdanning part as dates only, so that the card holds no health details or course paperwork.
- As a teacher, I want to see my own period, health and etterutdanning status on my card, so that I know what I owe (trafikklærerforskriften § 18 (7) puts the duty on me).

**Acceptance criteria** (the contract):
- **AC-1** (period end): the teacher card of a member with role `faglig_leder`, `deputy_lead` or `teacher` gets a new section "Godkjenning og etterutdanning" (section id `godkjenning`) with "Godkjenningsperioden slutter" (a date, leader only, required to save; "Fjern datoen" clears it after a confirm). Help text: "Den første godkjenningsperioden avhenger av gruppen personen er i, og slutter 31. desember et år fra 2026 til 2030 (trafikklærerforskriften § 36). Senere perioder er fem år fra 1. januar året etter (§ 18 (6)). Bruk sluttdatoen du ser hos Statens vegvesen. Ved forlenget periode (§ 30) skriver du den nye sluttdatoen." A date not on 31 December warns "Godkjenningsperioder slutter vanligvis 31. desember." without blocking. Date bounds are the card's (`earliestCardDay`, today plus 20 years). Without a date the section says "Ikke registrert".
- **AC-2** (the period window): core derives the period start from the end date alone: an end on or before 2030-12-31 is a first period of § 36 and starts 1 January of the year before the end year (group 1: 2025-01-01 to 2026-12-31); a later end starts on the end minus five years plus one day (2027-01-01 to 2031-12-31). The section shows "Periode: <start> til <end>". The health window is the six months before the end: from the end minus six calendar months plus one day, through the end (31 December gives 1 July). The etterutdanning warning starts on the end minus twelve calendar months plus one day.
- **AC-3** (health certificate): the "Helseattest" section's "Gyldig til" becomes "Levert til Statens vegvesen" (a date, leader only, not after today, required to save; "Fjern datoen" as before). Help text: "Helseattest for klasse D skal leveres til Statens vegvesen i løpet av de siste 6 månedene av godkjenningsperioden, og den må ikke være eldre enn 3 måneder når den leveres (trafikklærerforskriften § 18 (5)). Registrer bare datoen den ble levert, aldri selve attesten eller helseopplysninger." With a period end, the section also says "Leveres mellom <window start> og <end>." A delivery date inside the current health window shows "Levert for denne perioden"; one outside it shows "Gjelder ikke denne perioden". The words "Utløpt" and "Utløper snart" and `healthWarning` are gone everywhere (list, card header, card, board).
- **AC-4** (parts owed): core decides which etterutdanning parts a person owes from facts already stored: the general part (`general`, trafikklærerforskriften § 23) for every `faglig_leder`, `deputy_lead` and `teacher`; one class group part per § 24 group the person holds a current class authorisation in (`isActiveAuthorisation`, spec 0015): `mc` for A1, A2 or A; `am146` for AM146; `be` for BE; `heavy` for C1, C1E, C, CE, D1, D1E, D or DE; `s` for S; `t` for T (B, B96 and AM147 need the general part only); and the leader part (`leader`, § 25) for the `faglig_leder` only. A `deputy_lead` owes no leader part (§ 25 names the faglig leder only). Parts read "Generell del (5 dager)", "Klasse A1, A2 og A (2 dager)", "Klasse AM146 (2 dager)", "Klasse BE (2 dager)", "Klasse C og D (2 dager)", "Klasse S (2 dager)", "Klasse T (2 dager)", "Faglig leder (3 dager)".
- **AC-5** (record a part): the "Godkjenning og etterutdanning" section lists each part owed with "Fullført <date>" (the latest completion inside the current period) or "Ikke registrert", then any other recorded part rows (a class group no longer held) under "Annen registrert etterutdanning". "Registrer fullført del" (leader only) opens a dialog with "Del" (every part, the owed ones first; required) and "Fullført dato" (required, not after today, within the card's date bounds), saved as one new row. Each row has "Fjern" (leader only, after a confirm "Fjerne denne registreringen?") for a row typed by mistake. The same part may be recorded again on another date (a later period); the same part on the same date twice is refused with "Denne delen er allerede registrert på denne datoen." (`duplicate`). Help text: "Kursarrangøren melder etterutdanningen til Statens vegvesen. Her registrerer du bare datoen den ble fullført, så tavla kan vise hva som mangler (trafikklærerforskriften § 18 (7), § 29)."
- **AC-6** (what counts): a part counts for the current period when a row of that part has a completion date from the period start through the end (AC-2). The health certificate counts when its delivery date is inside the health window. Rows from earlier periods stay on the card and never count for a later one.
- **AC-7** (board, no period): on the readiness board (spec 0022 AC-6), an active `faglig_leder`, `deputy_lead` or `teacher` with no period end gets one yellow gap `approval_period_missing` ("Godkjenningsperioden er ikke registrert", rule `tlf_18`, fix: link to the card's "Godkjenning og etterutdanning"). No health or etterutdanning gap is computed for them.
- **AC-8** (board, health): with a period end, the health certificate not counted (AC-6) gives: nothing before the window opens; from the window start through the end, a yellow `health_due` ("Helseattesten skal leveres innen <end>", rule `tlf_18_5`); after the end, a red `health_missing` ("Helseattesten ble ikke levert i perioden som sluttet <end>", rule `tlf_20`). Both link to "Helseattest". These replace `health_expired` and `health_expiring`.
- **AC-9** (board, etterutdanning): with a period end, each owed part not counted (AC-6) gives: nothing before the warning start; from the warning start through the end, a yellow `continuing_education_due` ("<part> er ikke registrert som fullført. Fristen er <end>"); after the end, a red `continuing_education_missing` ("<part> ble ikke fullført i perioden som sluttet <end>"). The rule is `tlf_19_1` for the general part, `tlf_19_2` for a class group part and `tlf_19_3` for the leader part. Each links to "Godkjenning og etterutdanning". One gap per part, so a person missing two parts shows two lines.
- **AC-10** (red until a new date): after the end, the red gaps stay until the leader types the next period end date (AC-1), which SVV decides (§ 18 (6)); the app never moves the date itself and has no grace period after the end (§ 21 (1)). A new end date makes the old period's rows count for nothing new, so the board then shows what the new period owes.
- **AC-11** (rule words): the rule texts read: `tlf_18` "Godkjenningen som trafikklærer og faglig leder gjelder for en godkjenningsperiode (trafikklærerforskriften § 18 og § 36)"; `tlf_20` "Uten helseattest levert i perioden mister personen godkjenningen som trafikklærer, og det gjelder også faglig leder (trafikklærerforskriften § 20)"; `tlf_19_1` "Uten den generelle delen av etterutdanningen i perioden mister læreren godkjenningen (trafikklærerforskriften § 19 (1) og § 23)"; `tlf_19_2` "Uten klassedelen av etterutdanningen i perioden mister læreren godkjenningen i de aktuelle klassene (trafikklærerforskriften § 19 (2) og § 24)"; `tlf_19_3` "Uten etterutdanningen for faglig leder i perioden mister faglig leder godkjenningen som faglig leder (trafikklærerforskriften § 19 (3) og § 25)". `tlf_18_5` keeps its #102 wording. Each must pass the readiness words test (`forskriften § \d`).
- **AC-12** (board words): `readiness_scope_note` drops etterutdanning: "Tavla sjekker klassegodkjenninger, faglig leder og medansvarlige, TEA, godkjenningsperiode, helseattest, etterutdanning, førstehjelp og faglig lederkurs. Rutiner er ikke med ennå, så dem må du følge opp selv." `teachers_health_note`, `teachers_health_expired`, `teachers_health_expiring` and `readiness_gap_health_expired`/`_expiring` are replaced by the AC-3 and AC-8 words.
- **AC-13** (teacher list): the list's health column shows "Levert <date>" when a delivery is recorded, and adds "Mangler" in the danger tone when the person has a `health_missing` gap and "Skal leveres" in the warning tone when they have a `health_due` gap, both from the same core function the board uses. No other column changes.
- **AC-14** (who sees and writes): only the active faglig leder writes the period end, the health delivery date and the part rows; the leader reads every card's; the card's own person reads their own (section and header) and nobody else does, as with `teacher_health` today. A deputy lead or teacher opening another card sees none of it. The server refuses a write by anyone else with spec 0004's refusals, and the database refuses it under RLS.
- **AC-15** (leaving and deactivation): leaving through "Sluttet" (spec 0013 AC-9) deletes the `teacher_health` row as before; the period end and part rows stay (they are course history, not health data). Deactivation keeps all three. A deactivated member's card shows the section read only.
- **AC-16** (audit): `member_event` records `approval_period_changed`, `approval_period_removed`, `continuing_education_added` and `continuing_education_removed`, ids and kinds only, never the dates or the part. The health save keeps `health_changed` and `health_removed`.
- **AC-17** (migration): one migration drops `teacher_health.certificate_valid_until` and adds `delivered_on` (`date`, not null), deleting every existing `teacher_health` row first (Kasper chose to drop the old dates; no real school has any), deletes every `teacher_competence` row with kind `continuing_education` and removes the kind from `competenceKinds` and its CHECK, and creates `teacher_approval_period` and `teacher_continuing_education` (Feature design). The "Etterutdanning" choice is gone from "Legg til kompetanse".
- **AC-18** (no reminders): nothing is emailed; the board and the card are the only places these show (Kasper's choice for now).

## Decision

**Chosen option**: one period end date per person typed from SVV, the health certificate as a delivery date checked against that period's last six months, and each etterutdanning part as dated rows checked against the period, all computed in `readiness(facts, today)` with no stored state.

The period end is a fact only SVV decides, so the leader copies it and the app derives everything else from it and from class authorisations already confirmed under spec 0015. Kasper's answers on 2026-10-18 settled every fork: a new field per person (not derived from class checks, not a group picker), a delivery date (not a validity date or a tick), each part separately (not one tick, not hours), yellow twelve months ahead for etterutdanning, dropping the old health dates and the old "Etterutdanning" competence kind, class group parts derived from class approvals, the leader typing each new period end, a yellow gap when no period is recorded, the board as the only reminder, and the build after #102.

**Implementation skills**: `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`) · `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-form/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`)

## Feature design

**Mode**: ENHANCEMENT of specs 0013 (teacher card), 0015 (class authorisations) and 0022 (readiness board), on the existing stack, in `packages/core/src/people/`, `packages/core/src/readiness/`, `packages/db` and `apps/web/src/features/teachers/` and `readiness/`. Web only.

**Data model sketch**:

| Table | Columns | Keys and rules |
|---|---|---|
| `teacher_approval_period` (new) | `school_id`, `id`, `member_id`, `period_ends_on date not null`, timestamps and `version` as the other card tables | FK (`school_id`, `member_id`) to `member`, restrict; unique (`school_id`, `member_id`); CHECK `period_ends_on between '1950-01-01' and '2100-12-31'` |
| `teacher_continuing_education` (new) | `school_id`, `id`, `member_id`, `part text not null`, `completed_on date not null`, `created_at` | FK as above; unique (`school_id`, `member_id`, `part`, `completed_on`); CHECK `part` in `continuingEducationParts`; index (`school_id`, `member_id`) |
| `teacher_health` (changed) | `delivered_on date not null` replaces `certificate_valid_until` | unchanged keys and policies |
| `teacher_competence` (changed) | kind CHECK without `continuing_education` | rows of that kind deleted first |

Both new tables use the `leaderWrites` policies plus a leader only UPDATE policy for `teacher_approval_period` (`teacher_continuing_education` rows are only inserted and deleted), exactly as `teacher_health`: select by the leader or the row's own person, write by the active faglig leder. No platform grants. A member's rows stay until anonymise or the school purge removes them (spec 0002).

Core values (`packages/core/src/people/teacher.ts` or a new `src/people/approval-period.ts`): `continuingEducationParts = ['general', 'mc', 'am146', 'be', 'heavy', 's', 't', 'leader'] as const` (generates the CHECK), `classGroupOf(code)` (the AC-4 map, `undefined` for B, B78, B96 and AM147), `periodStart(end)`, `healthWindowStart(end)`, `continuingEducationWarnFrom(end)`, `partsOwed(role, activeClassCodes)` (the current authorisations' class codes, read by the caller), `partCounted(rows, part, end)`, `healthCounted(deliveredOn, end)`. All pure; dates as `YYYY-MM-DD` strings with `addMonths` and `addDays` from `src/oslo.ts`.

**State**: no state machine. Per person and period, each requirement is `not_yet` (before its warning start), `due` (yellow), `done`, or `missing` (red, after the end), computed on every read.

**API surface** (server functions in `apps/web/src/features/teachers/server.ts`, each `.validator(schoolInput(…))` and `.handler(schoolHandler('teacher.editCard', …, { ...hide, target: (data) => data.memberId }))`, no step up):

| Function | Method | Key inputs | Key outputs | Key errors |
|---|---|---|---|---|
| `saveApprovalPeriod` | POST | `memberId`, `version?`, `periodEndsOn?` (absent clears) | the card section | `stale`, `member_deactivated`, `date_out_of_range`, `not_found` |
| `saveTeacherHealth` (changed) | POST | `memberId`, `version?`, `deliveredOn?` | the card section | as today, plus `date_in_future` |
| `addContinuingEducation` | POST | `memberId`, `part`, `completedOn` | the new row | `duplicate`, `date_in_future`, `date_out_of_range`, `member_deactivated`, `not_found` |
| `removeContinuingEducation` | POST | `memberId`, `id` | ok | `not_found`, `member_deactivated` |

`getTeacherCard` and `getMyTeacherCard` return `approvalPeriod` (`endsOn`, `start`, `healthWindowStart`), `continuingEducation` (owed parts with their counted row, and other rows) and the health delivery date with its counted flag, only to the leader and the person. `readReadinessFacts` adds `approvalPeriodEndsOn`, `healthDeliveredOn` and `continuingEducation` rows per member.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| Card, board | period end | `teacher_approval_period.period_ends_on`, typed by the leader from SVV (AC-1) |
| Card, board | period start, health window, warning start | derived from the end in core (AC-2) |
| Card, board | today | `osloDay(now)` at the edge, passed in |
| Card, board | parts owed | role from `member.role`; class groups from current `class_authorisation` rows through `isActiveAuthorisation` and `classGroupOf` (AC-4) |
| Card, board | part done | `teacher_continuing_education.completed_on` inside the period (AC-6) |
| Card, board | health done | `teacher_health.delivered_on` inside the window (AC-6) |
| Board | tone, rule, date words | `readiness` (AC-7 to AC-9); words in `apps/web/src/features/readiness/words.ts` |
| List | health column | `teacher_health.delivered_on` and the person's health gap from the same core function (AC-13) |

**Key invariants**:
- Gaps are computed, never stored; the board, the tab count, Innboks and the teacher list read the same core function (spec 0022 AC-2).
- A row from an earlier period never counts for a later one (AC-6); a recorded date is never changed by the app.
- The app never advances the period end (AC-10).
- Dates only: no certificate content, issuer, doctor, course provider or hours are stored (GDPR art. 9 for health; data minimisation for the rest).
- `continuingEducationParts` generates the CHECK; a change needs a migration in the same change (packages/core conventions).

**Security model**: leader only writes and leader or self reads, by the existing `teacher.editCard` permission and the `teacher_health` style RLS (AC-14). The health date stays in its own table so the policies hide it whole. No new step up: none of these writes is in spec 0014 AC-8's list. Nothing is logged with a date, part or name (AC-16; logger rules).

**Critical test scenarios**:
- Group 1 edge: end 2026-12-31 gives period 2025-01-01 to 2026-12-31 and health window from 2026-07-01; a general part completed 2025-01-01 counts, one completed 2024-12-31 does not (AC-2, AC-6).
- Five year period: end 2031-12-31 starts 2027-01-01 (AC-2).
- Tones by date: health on today = window start minus one day gives nothing, on the window start yellow, on the end yellow, on the end plus one day red; etterutdanning the same around the warning start (AC-8, AC-9).
- Parts owed: a teacher with B, B96 and AM147 owes general only; with A2 and C owes general, `mc` and `heavy`; the faglig leder owes `leader` too; a deputy lead does not (AC-4).
- Ended authorisation: a teacher whose BE approval ended owes no `be` part, and an old `be` row shows under "Annen registrert etterutdanning" (AC-4, AC-5).
- No period: a teacher without an end date gets only `approval_period_missing` (AC-7).
- New period: after the end, the leader types 2031-12-31; the red gaps go, and the old rows no longer count (AC-10).
- Permission: a teacher saving another card's period, health or part is refused; a teacher reading their own card sees the section; a deputy reading another card does not (AC-14).
- Duplicate: the same part on the same date is `duplicate` (AC-5).
- Migration: old `teacher_health` rows are deleted, the column replaced, `continuing_education` competence rows deleted, and the CHECKs match core (AC-17).

## Build plan

Migration lane: this is the next migration after #102's `0032_email_retries`, so regenerate it as `0033` after #102 merges.

- **M1. Data and core** (AC-2, AC-4, AC-6, AC-16, AC-17): the core values and pure functions with unit tests (the date edges above); the migration (`pnpm db:generate`, then the delete statements and CHECK edits by hand); the Drizzle tables and policies; `packages/db` reads and writes (`readTeacherCard`, `readReadinessFacts`, the three new writes, the health write on `delivered_on`) with integration tests, including RLS for self and other.
- **M2. Card** (AC-1, AC-3, AC-5, AC-14, AC-15): the "Godkjenning og etterutdanning" section with the period date, the parts list and the record and remove dialogs; the reworded "Helseattest" section; server functions with the guard test entry; the leaving path keeps the new rows; Paraglide words.
- **M3. Board and list** (AC-7 to AC-13): the new gap kinds and rules in `readiness`, removing `healthWarning`; the board words, the scope note and the list column; the readiness words test.
- **M4. Prove it** (AC-1 to AC-18): e2e for a leader recording a period, a delivery and parts and the board turning yellow and then green, and for a teacher reading their own card; axe at 390 and 1280px; update the demo seed (#52) so staging shows a teacher due, one missing and one done.

## Consequences

- Positive: the board finally reflects the two duties that lose an approval outright, before group 1's first period ends on 31 December 2026; the health date now means what the law asks.
- Negative: every existing person shows a yellow `approval_period_missing` until the leader types their date, so the first visit after release is noisy by design. A § 30 (2) one year extension is entered as the new end date, and AC-2 then derives a start one year too late, so a part done in the first year of an extended period does not count (stricter, and visible as a gap the leader can question). If that bites, add an optional "Perioden startet" date.
- The derived start for first periods assumes § 36's two year groups; a person who joins a school during a period still has the same SVV period, so this holds.

## Open

- Ask Statens vegvesen how a person's § 36 group is assigned and where the group or period end is shown (TSK-registeret is assumed; the regulation does not say).
- Ask SVV or a lawyer whether a renewal decided in January, with everything done in time, leaves a gap with no approval; the design shows red after the end until the leader types the new date, and assumes no grace period.
- Reminder emails (to the teacher when a window opens, or a leader digest) are a later feature; #30 Notifications is the natural home.
- The "ikke eldre enn 3 måneder" rule cannot be checked without the certificate's issue date, which we do not store; it stays as help text.
