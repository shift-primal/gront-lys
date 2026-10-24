# 0038. Change notice to Statens vegvesen: compare the school with what Statens vegvesen last heard, list every difference on the next letter, and mark it sent

**Date**: 2026-10-24
**Status**: In Progress

Builds [issue 148](https://github.com/shift-primal/gront-lys-app/issues/148) (scope #38, F-072). Amends [spec 0011](../0011-school-information/index.md) (three dialog texts), [spec 0022](../0022-compliance-readiness-board/index.md) (a school row on the board), [spec 0016](../0016-audit-log/index.md) (new kinds) and [spec 0028](../0028-leader-handover/index.md) AC-15 (the notice reads state, not its events). Prints through [spec 0036](../0036-tilsyn-printouts/index.md)'s `printRoute`.

## Summary

A school must tell Statens vegvesen in writing when certain things change: "straks" for its name, org number, place of business, a dropped class, its faglig leder or owner, or closing (tof § 5-3 (6)), and within two weeks when a teacher starts or leaves (§ 5-3 (7)). Grønt Lys keeps a copy of the school as Statens vegvesen last heard it (the starting point the leader confirms, then each letter marked sent), compares it with the school today, and lists every difference as a line on the next letter. The leader downloads the letter as a PDF, sends it, and marks it sent, which makes today's school the new copy and clears the lines from the readiness board. Until then each line is yellow, then red when its deadline passes.

## Legal basis

From the faglig leder agent (2026-10-24), quoting `docs/legal/` (Lovdata text in force 2026-06-01). Law, guidance, Grønt Lys's choices and judgment are kept apart. The issue 119 research (2026-10-21) and Kasper's strict readings are not reopened.

- **Law**, trafikkopplæringsforskriften § 5-3 (6): "Ved opphør eller flytting av trafikkskoler, samt skifte av eier, faglig leder eller andre forhold som har hatt betydning for godkjenningen, skal skriftlig melding straks sendes til Statens vegvesen." § 5-3 (7): "Trafikkskolene skal melde fra skriftlig til Statens vegvesen innen to uker når undervisningspersonell begynner eller slutter ved skolen." [Lovdata](https://lovdata.no/forskrift/2004-10-01-1339/§5-3)
- **Law**, § 5-2 (2): the approval holds the "forretningsnavn, organisasjonsnummer og faste forretningssted … samt hvilket opplæringstilbud skolen vil tilby". So those four, plus the faglig leder, are what the letter compares.
- **Law**, § 1-2 (1) e and § 5-1 (4): "undervisningspersonell" at a school means trafikklærere, a faglig medansvarlig included. Office staff are not. A first aid instructor who is not a trafikklærer is unclear; Grønt Lys counts every member in a teaching role (over reporting costs nothing).
- **Not regulated**: what the notice must contain, who signs it, and whether an emailed PDF counts as "skriftlig". The two weeks run from the start or leave itself, not from when the school learns of it; read as 14 calendar days (judgment). "Straks" has no day count.
- **SVV practice**: SVV's school application form asks teaching staff for "Fullt navn" and "Fødselsnummer (11 siffer)", and gives Postboks 1010 Nordre Ål, 2605 Lillehammer and firmapost@vegvesen.no. No form or Din side path for change notices was found.
- **Law**, § 5-3 (3): the school "må melde fra skriftlig … om åpningstid". No change trigger and no deadline; Grønt Lys stores no opening hours, so a change is a line the leader adds by hand (AC-9), yellow only.
- **Law**, § 5-3 (5): a second place of business is notified "på forhånd", a separate notice, not on this letter.
- **Decided earlier (issue 119, Kasper, 2026-10-21)**: converting ENK, ANS or DA to AS is not a new approval (NTSF, secondary); a sale to another legal entity is a new school (the buyer applies under § 5-2 a month ahead, § 31-6 (2), (3), and the seller notifies under § 5-3 (6)); adding a class is an "utvidelse" application, not a notice; a faglig medansvarlig swap where both stay always goes on the letter (§ 6-6 (1) j and (5)).
- **Judgment**: nothing requires notifying teachers and classes Statens vegvesen already knows when the school starts using Grønt Lys; a class added by mistake was never offered and need not be notified.
- **Grønt Lys's choice**: copies of sent letters are kept five years (no rule sets a period; by analogy with § 5-5 (4) and § 5-6).

## Requirements

**User stories**:
- As a faglig leder, I want every change Statens vegvesen must hear about to land on the next letter by itself, so that I never have to remember what to report.
- As a faglig leder, I want to see each change's deadline, so that I send in time.
- As a faglig leder, I want a ready letter as a PDF on my phone, so that I can sign and send it at once.
- As a faglig leder, I want a record of what I sent and when, so that I can show it at a tilsyn.

**Acceptance criteria** (the contract):

*Milestone 1: the lines, the page, marking sent and readiness*

- **AC-1** (who): the page `/s/<slug>/skole/endringsmelding` and every function in this spec are for the active faglig leder only, under `school.viewInfo` (reads) and `school.editInfo` (writes), with `hideForbidden`; anyone else gets the normal not found. In a closed school the page is read only (no buttons, downloads still work) and every write answers `read_only`. A paused school shows the paused page.
- **AC-2** (the starting point): until the school has a `change_notice` row, the page shows "Endringsmelding er ikke satt opp" with "Statens vegvesen kjenner allerede skolen slik den var før dere tok i bruk Grønt Lys. Når skolen er registrert her (navn, forretningssted, klasser, medansvarlige og lærere), bekrefter du utgangspunktet. Endringer etter det kommer på neste endringsmelding." and the button "Bekreft utgangspunkt". Its dialog repeats the list of what is copied and confirms with "Bekreft". The write stores a `baseline` row with today's state (AC-4), records `change_notice_started`, and answers `stale` when a row already exists.
- **AC-3** (the readiness reminder): with no `change_notice` row, the board shows the yellow gap `change_notice_not_started` ("Endringsmelding er ikke satt opp"), linked to the page.
- **AC-4** (the state): core's `NoticeState` (with `v: 1`) holds what Statens vegvesen is told about: `legalName`, `orgNumber`, `placeOfBusiness` (street, postcode, city, or none), `classes` (the offered class codes), `leaderMemberId` (or none), `areaHolders` (one member id or none per deputy area) and `staff` (the ids of members on teaching staff). On teaching staff means role `faglig_leder`, `deputy_lead` or `teacher`, status `no_login`, `invited` or `active`, and a teacher profile that is not `left` (the people the Lærere list shows as current). Each `change_notice` row stores the state as it was when the row was written. Core parses stored state and lines by their `v`; an unknown `v` throws (a bug), and a later version adds a parser instead of changing `v: 1`.
- **AC-5** (the lines): core's `noticeLines(last, facts, entries, today)` compares the newest row's state with today's and returns one line per difference, by date, then key. "The last row" is the newest `change_notice` row, and "the start day" is the Oslo day of the oldest remaining row (the baseline while it is kept). A date that no source gives falls back to the last row's Oslo day, never today, so a deadline cannot drift.
  - `legal_name_changed`, `org_number_changed`, `place_of_business_changed`: the old and new value, dated by the **oldest** `school_event` of that kind after the last row. Straks. No line when the old value was none (a field filled in after the starting point is not news to Statens vegvesen); a place of business cleared reads "Forretningssted er fjernet".
  - `class_removed`: a code in the last state and no longer offered, dated by the earliest `removed_on` among that code's periods that ended after the last row. Straks. A class removed and offered again before the letter shows nothing.
  - `leader_changed`: a new leader id, dated by the oldest `invite_accepted`, `role_changed` or `member_deactivated` event (and spec 0028's three kinds once built) on the old or new leader after the last row. Straks. "No leader" is never a line: with no active leader nobody can open the page (spec 0028 AC-12), so the leaving leader sends that notice before stepping down; the next leader's line covers the rest.
  - `deputy_area_changed`, per area whose holder differs: the new holder (dated by `assigned_on`) or none (dated by the old holder's `ended_on`). Straks.
  - `staff_started`: on staff now and not in the last state. Dated by `employed_from` when the member row was created after the last row; otherwise (a return: reactivated, back from `left`, office to teacher) by the oldest `member_reactivated`, `role_changed` or `employment_changed` event on them after the last row. Two weeks. Left out only for a member created after the starting point whose `employed_from` is before the start day (a teacher typed in late during setup).
  - `staff_left`: in the last state and not on staff now, dated by `employed_to`, else `deactivated_at`, else the oldest `role_changed` event that took them out of a teaching role after the last row. Two weeks.
  - Joined and left between two letters: a member in neither state who has a `member_invited`, `member_reactivated`, `role_changed` or `employment_changed` event after the last row, is in a teaching role and is not on staff now gives both lines when they really started: an `invite_accepted` event after the last row, or an `employed_from` on or before today and after the last row. An invite withdrawn and then deactivated gives nothing. A withdrawn invite alone leaves the person `no_login` and on staff, so their start line carries the hint "Trukket tilbake? Deaktiver personen hvis vedkommende ikke skal jobbe her."
  - Each manual entry (AC-9) is a line of its own.
  - A class in today's state and not the last one is never a line; the page lists it under "Ikke på brevet" with "Ny klasse krever søknad om utvidelse, godkjent før undervisningen starter."
  Every line has a `key` (`<kind>|<subject id, class code or area>|<a 16 hex digest of the new value (FNV-1a 64-bit, core's `digest`; core has no crypto), or none>`, at most 120 characters), a `date`, a `due` and a `tone`.
- **AC-6** (deadlines and tone): a straks line (every school line, leader, medansvarlig, and the manual `owner_changed`, `school_closing` and `other`) is due on its date: yellow "Meldes i dag" on that day (or "Meldes <dato>" before it), red "Skulle vært meldt <dato>" from the day after. A two week line is due on its date plus 14 days: yellow "Frist <dato>" until then, red after. A manual `opening_hours_changed` line is yellow and never red. `today = osloDay(now)`, `now` read once at the edge.
- **AC-7** (the page): after the starting point, "Til neste endringsmelding" lists the pending lines in three groups, "Meldes straks (trafikkopplæringsforskriften § 5-3 (6))", "Lærere som begynner eller slutter, innen to uker (§ 5-3 (7))" and "Andre endringer" for manual entries. Each line shows its words (AC-12), its date, its deadline badge (AC-6, in words, never by colour alone) and "Skal ikke meldes" (or "Fjern" on a manual entry). Nothing pending shows "Ingen endringer å melde." with "Sist sendt <dato>" or "Utgangspunkt bekreftet <dato>". The Skolen page gets a section "Endringsmelding til Statens vegvesen" with the pending count and the worst badge, linking to the page.
- **AC-8** (not to be reported): "Skal ikke meldes" opens a dialog with "Begrunnelse" (required, trimmed, 1 to 500, help "Ikke skriv personopplysninger her") and stores a `dismissal` entry with the line's key and the line itself (`line` jsonb, so the history can show what was dismissed). The line then shows only under "Skal ikke meldes" with its reason and "Angre", which deletes the entry. A dismissed line leaves the letter and the board. A dismissal whose key no longer matches any line (the value changed again) still shows there, from its stored line, with "Angre"; it is attached to the next letter like the rest. A key not among today's lines answers `stale` on dismiss. Dismissing a start also lets the person into the next state, so their later leave is a line Statens vegvesen never heard the start of; the dialog says "Hvis du ikke melder at personen begynner, skal du heller ikke melde at personen slutter."
- **AC-9** (a change added by hand): "Legg til annen endring" opens a dialog with "Hva gjelder det?" (`owner_changed` "Skifte av eier", `school_closing` "Skolen legges ned", `opening_hours_changed` "Ny åpningstid", `other` "Annet som har betydning for godkjenningen"), "Dato" (default today, from two years back to one year ahead) and "Beskrivelse" (required, trimmed, 1 to 500). It stores a `manual` entry and becomes a line; while pending it can be removed ("Fjern", deleting the entry).
- **AC-10** (mark sent): "Merk som sendt" opens a dialog with the required checkbox "Brevet er sendt til Statens vegvesen" and "Merk som sendt"; the sent day is always today (no date field, so later changes cannot ride along as sent). Every write in this spec (start, dismiss, restore, add, remove, mark sent) runs under the school lock (`lockLeaderContext`). Mark sent computes the lines again and answers `stale` ("Endringene har endret seg siden du lastet siden. Se over endringene på nytt.") unless their `linesKey` (a hash of each pending line's key and date, the pending entry ids, and the dismissed entry ids, sorted) equals the one the page loaded. Then it stores a `sent` row with today's state and the pending lines (`v: 1`, ids, codes, dates and values, no names), attaches exactly the entries counted in that `linesKey` (manual and dismissed), and records `change_notice_sent`. No pending line answers `nothing_to_send`, and the button is disabled. There is no undo in this spec ([follow-up](#follow-up)).
- **AC-11** (history): "Sendte endringsmeldinger" lists the rows newest first: "Sendt <dato> av <navn>, <n> endringer" (with "Last ned" from milestone 2, AC-19) and, last, "Utgangspunkt bekreftet <dato> av <navn>". A sent row's dismissed entries show under it with their stored line and reason.
- **AC-12** (words): every line is worded at the edge from its kind and values, from Paraglide: "Nytt foretaksnavn: <ny> (var <gammel>)", "Nytt organisasjonsnummer: <ny> (var <gammel>)", "Nytt forretningssted: <adresse>" or "Forretningssted er fjernet", "Klassen <klasse> er tatt ut av tilbudet", "Ny faglig leder: <navn>", "Ny faglig medansvarlig for <område>: <navn>" or "Ingen faglig medansvarlig for <område>", "<navn> begynner som lærer", "<navn> slutter som lærer", and the manual entry's topic and text. An anonymised person prints "[Anonymisert]".
- **AC-13** (readiness, spec 0022 amended): `Readiness` gains a `school` slot (`{ gaps, tone }`, its own row, not a class or person gap). Its gaps: AC-3's `change_notice_not_started`, and either red `change_notice_overdue` ("<n> endringer skulle vært meldt til Statens vegvesen", n the red lines) when any pending line is red, or yellow `change_notice_due` ("<n> endringer skal meldes til Statens vegvesen", n all pending lines). Each has "Hvorfor?" (§ 5-3 (6) and (7)) and a link to the page. The board shows the row above "Klasser" when it has a gap; it counts as one row in the tab pill and the Innboks summary, and a red school row is the first of I dag's red rows (spec 0034), linked to the page. The "Godkjenninger" tab's count takes the notice in only for the faglig leder. Dismissed lines never count. `readReadinessFacts` takes `today` and adds the notice facts from `readChangeNoticeFacts`, the same helper the page uses (a fixed number of extra reads, office members included there); `readiness(facts, today)` stays the only place that decides it.
- **AC-14** (the school page texts, spec 0011 amended): spec 0011 AC-4's org number dialog reads "Er det samme virksomhet med ny selskapsform (for eksempel ENK til AS), kommer det på neste endringsmelding. Er skolen solgt til et annet foretak, må kjøperen søke ny godkjenning minst en måned før overtakelsen (trafikkopplæringsforskriften § 5-2 og § 31-6)."; spec 0011 AC-11's add class dialog adds "En ny klasse krever søknad om utvidelse til Statens vegvesen, godkjent før undervisningen starter."; spec 0011 AC-13's remove dialog reads "Kommer på neste endringsmelding til Statens vegvesen." instead of "bør meldes".
- **AC-15** (database backstop): `change_notice` is append only (trigger as `school_event`, with the same owner DELETE bypass when `app.purge` is on); the app role may SELECT and INSERT it only as the school's active faglig leder. `change_notice_entry` likewise, plus UPDATE of `notice_id` only, from null, and DELETE only while `notice_id` is null (in `tablesAppMayDelete`). No grants to the platform role. Both tables are in the catalog lists and in `purgeOrder` (entries, then notices, before `member`).
- **AC-16** (Logg, spec 0016 amended): a new `changeNoticeEventKinds` (`change_notice_started`, `change_notice_sent`, `change_line_dismissed`, `change_line_restored`, `change_entry_added`, `change_entry_removed`) joins `schoolEventKinds` for the CHECK only, so `reportableChanges` keeps its narrow type. Ids and kinds only, as today, shown under "Skolen" as "Bekreftet utgangspunkt for endringsmelding", "Merket endringsmeldingen som sendt", "Merket en endring som ikke meldepliktig", "Angret at en endring ikke skulle meldes", "La til en endring i endringsmeldingen" and "Fjernet en endring fra endringsmeldingen". Every write records its event in the same transaction.
- **AC-17** (retention): migration 0043's prune function is replaced (`CREATE OR REPLACE`) to also delete `change_notice` rows older than `interval '5 years'`, their entries first, except the school's newest row and its entries, which are always kept (the newest row is the state the next letter compares with). Pending entries are never pruned.

*Milestone 2: the letter*

- **AC-18** (the letter PDF): "Last ned brev (PDF)" on the page is a native form post to `/s/<slug>/utskrift/endringsmelding` with the page's `linesKey`, through `printRoute` (spec 0036 AC-1 to AC-4, AC-8, AC-9; `PrintKind` gains `notice`, `page` returns `/s/<slug>/skole/endringsmelding`). A key that no longer matches answers 303 `?utskrift=endret` (a third `PrintNotice`, so `feil` keeps its own words) with "Endringene har endret seg. Last inn siden på nytt." It prints the pending lines (no dismissed ones) as A4 portrait in spec 0036's frame, dated by the print day: the title "Melding om endringer til Statens vegvesen"; "Til: Statens vegvesen, Postboks 1010 Nordre Ål, 2605 Lillehammer"; "Fra: <school name from `printFrameFacts`>, org.nr. <nummer>, <forretningssted>"; then "Meldes straks etter trafikkopplæringsforskriften § 5-3 (6)" with each line and its date; then "Undervisningspersonell som begynner eller slutter (§ 5-3 (7))" as a block per person with "Navn", "Fødselsnummer: ______" (filled in by hand, never stored), "Begynner <dato>" with "Klasser: <the classes of their active authorisations today>" (or "Ingen klasser registrert"), or "Slutter <dato>"; then "Andre endringer"; then spec 0036's signature block. No pending line answers 404, and the button is hidden.
- **AC-19** (a sent letter again): "Last ned" on a sent row posts `melding=<id>` to the same route and prints that row's stored lines with "Sendt <dato>" under the title, the sender ("Fra"), names and a starter's classes read on the print day (said in a note on the PDF: "Avsender, navn og klasser slik de er registrert på utskriftsdagen."). A refused reprint comes back with `kopi=1`, so its notice shows above the history. An id that is not a `sent` row of this school answers 404.
- **AC-20** (Logg for the letter): `auditEventKinds` and `printedAuditKinds` gain `change_notice_printed` with `subject_change_notice_id` (null for the pending letter, the row for a reprint; composite FK, `restrict`), "Skrev ut endringsmeldingen" or "Skrev ut endringsmeldingen sendt <dato>" under "Innsyn og tilgang", kept five years (spec 0036 AC-15, AC-16). File name `<slug>-endringsmelding-<yyyy-mm-dd>.pdf` from `printFileName`.

*All milestones*

- **AC-21** (privacy): the tables hold ids, class codes, dates, the school's own values and the leader's free text; no names, no fødselsnummer. For a sole proprietorship (ENK) the business name and address can be personal data, and the newest row is kept as long as the school exists; the records of processing say so. Logs and Sentry get ids and kinds only. The free text fields carry the hint "Ikke skriv personopplysninger her". `docs/privacy/records-of-processing.md` gains the change notice under the school's records.
- **AC-22** (quality): the page, the Skolen section, the board row and every dialog meet WCAG 2.1 AA at 390px first (one column, full width buttons), pass axe, use only Paraglide strings, and pass `pnpm lint`.

## Decision

- **Compare state, not replay events** (recommended to Kasper, 2026-10-24): a stored copy of the reportable state per letter, diffed against today by one pure function. See [rationale.md](rationale.md).
- **The leader confirms a starting point** instead of a join date cut off (recommended).
- **Manual entries** for what Grønt Lys cannot see (owner, closing, opening hours, other) (recommended).
- **"Skal ikke meldes" with a reason** for mistakes, instead of guessing from free text (recommended).
- **Straks: yellow on the day, red after; two weeks: red after day 14** (recommended).
- **Staff identified by name with a blank fødselsnummer line** for a hand fill when signing; nothing new stored (recommended).
- Settled here as the architect's calls: the page under Skolen; the existing `school.viewInfo` and `school.editInfo` keys (no new key in spec 0004's matrix); `jsonb` for the state and the lines, validated by Zod in core (runner up: normalised child tables, four more tables for a value that is only ever read whole); the stale check by `linesKey` (runner up: a version column, which misses changes in other tables); one school row on the board (runner up: one gap per line, which floods the board after a busy week); the PDF in milestone 2 with its audit kind already in milestone 1's migration, so milestone 2 needs none.
- **Implementation skills**: `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`) for the route and server functions, `tanstack-form` (`.claude/skills/tanstack-form/`) for the dialogs, `vitest` (`antfu/skills`, `.claude/skills/vitest/`).

## Feature design

**Data model sketch** (migration `0045_change_notice`, after #223's 0044):

| Table | Columns | Rules |
|---|---|---|
| `change_notice` (`schoolTable`) | `kind` text (`baseline`, `sent`); `actor_member_id` uuid not null, FK `(school_id, actor_member_id) → member` restrict; `state` jsonb not null; `lines` jsonb not null (`[]` for `baseline`). The sent day is the Oslo day of `created_at` (AC-10) | CHECK kind; unique `(school_id) where kind = 'baseline'`; index `(school_id, created_at)`; append only trigger; app SELECT and INSERT for the leader |
| `change_notice_entry` (`schoolTable`) | `kind` text (`manual`, `dismissal`); `actor_member_id` FK restrict; `notice_id` uuid null, FK `(school_id, notice_id) → change_notice` restrict; `topic` text (manual only: `owner_changed`, `school_closing`, `opening_hours_changed`, `other`); `happened_on` date (manual only); `line_key` text (dismissal only, 1 to 120); `line` jsonb (dismissal only, the dismissed `NoticeLine` as `{ v: 1, line }`); `text` text not null, 1 to 500 | CHECKs tie the columns to the kind; unique `(school_id, line_key) where notice_id is null`; index `(school_id, notice_id)`; app SELECT, INSERT for the leader; UPDATE of `notice_id` only, from null; DELETE while `notice_id` is null; owner DELETE with `app.purge` |
| `school_event` | kinds gain AC-16's six | CHECK from `schoolEventKinds` plus `changeNoticeEventKinds` |
| `audit_event` | kinds gain `change_notice_printed`; column `subject_change_notice_id` uuid null, FK `(school_id, subject_change_notice_id) → change_notice` restrict, set only for a reprint | the 0043 lists (read once index, trigger, prune), replaced with `CREATE OR REPLACE` |

`state` is `NoticeState` (AC-4); `lines` is `{ v: 1, lines: readonly NoticeLine[] }` (kind, key, date, due, subject ids or class codes, old and new values). Both parse through Zod in core by their `v` (AC-4).

**State transitions**: a school has no row → `baseline` (once) → `sent`, `sent`, … (append only). An entry is pending (`notice_id` null; may be deleted) → attached to a `sent` row (final).

**API surface** (`apps/web/src/features/change-notice/server.ts`, bodies in `actions.ts`, `schoolInput` plus `schoolHandler`):

| Function | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|
| `getChangeNotice` | slug | `started`, pending `lines` with words and badges, `dismissed`, `notOnLetter` (added classes), `history`, `linesKey`, `readOnly`, `today` | `school.viewInfo` | not found |
| `startChangeNotice` | slug | ok | `school.editInfo` | `stale`, `read_only` |
| `dismissChangeLine` | `lineKey`, `reason` | ok | `school.editInfo` | `stale`, `not_started`, `read_only` |
| `addChangeEntry` | `topic`, `happenedOn`, `text` | ok | `school.editInfo` | `not_started`, `read_only` |
| `removeChangeEntry` | `entryId` | ok ("Angre" on a dismissal, "Fjern" on a manual entry: both delete the pending entry) | `school.editInfo` | `stale`, `read_only` |
| `markChangeNoticeSent` | `linesKey`, `confirmed: true` | ok | `school.editInfo` | `stale`, `nothing_to_send`, `not_started`, `read_only` |
| POST `/s/<slug>/utskrift/endringsmelding` (M2) | `linesKey` (pending letter) or `melding` (a sent row's id) | the PDF | `school.viewInfo` via `printRoute` | 404, 303 notices |

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| lines | last state, last row's day | newest `change_notice` row (`state`, `created_at`) |
| lines | legal name, org number, place of business today | `school` row |
| lines | their change dates | oldest `school_event` of the kind after the last row's `created_at`, `osloDay` |
| lines | offered classes, removal date | `class_offered` (`removed_on` null; else the earliest `removed_on` after the last row) |
| lines | leader today and the change date | `member` (active `faglig_leder`); `member_event` kinds of AC-5 |
| lines | area holders and dates | `deputy_area_assignment` (`ended_on` null; `assigned_on`, `ended_on`) |
| lines | staff today | `member` role and status, `teacher_profile.employment_status` |
| lines | start and leave dates | `teacher_profile.employed_from`, `employed_to`; `member.created_at`, `deactivated_at`; `member_event` `member_invited`, `member_reactivated`, `role_changed`, `employment_changed`, `invite_accepted` (oldest after the last row) |
| lines | the start day | the oldest remaining row's `created_at`, `osloDay` |
| lines | a date no source gives | the last row's `created_at`, `osloDay` (never today) |
| lines | manual and dismissed | pending `change_notice_entry` rows; a dismissal's own `line` when its key no longer matches |
| badges | today | `osloDay(now)`, `now` once at the edge |
| page, PDF | names, class labels, area names | `member` given and family name (or "[Anonymisert]"), `licence_class.label`, the deputy area messages |
| PDF | a starter's classes | `class_authorisation` rows active today (spec 0015 `isActiveAuthorisation`) |
| PDF | header, footer, signature, print day, "Fra" name | spec 0036 `printFrameFacts` (`legalName` else `displayName`) |
| PDF | Statens vegvesen's address | a Paraglide message (Postboks 1010 Nordre Ål, 2605 Lillehammer, from SVV's school form) |
| mark sent, PDF | `linesKey` | input from the page; recomputed from each pending line's key and date and the pending entry ids, under the lock |
| history | who, when, how many, what was dismissed | `change_notice.actor_member_id`, `created_at`, `lines` length; the attached dismissal entries' `line` and `text` |

**Key invariants**:
- One pure function decides the lines; the page, the board, the Innboks count and the PDF all call it on facts from one db helper (`readChangeNoticeFacts`), so they never disagree.
- The newest `change_notice` row is the state Statens vegvesen last heard; it is never changed or pruned.
- A letter marked sent holds exactly the lines the leader saw (the `linesKey` check under the lock).
- No row holds a name or a fødselsnummer.
- Only the active faglig leder reads or writes any of it, and every write holds the school lock.
- The facts are several reads under read committed; a writer that skips the school lock (an invitee's accept, an admin rename) can land between them. The `linesKey` check makes mark sent safe; a page or board read may be one change behind until reload.

**Security model**: leader only on every function and both tables (RLS plus the access keys); free text with the personal data hint; the PDF shows only what the leader already sees (spec 0036). No new personal data category: employment dates and member ids already exist on the teacher card.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: confirm the starting point, rename the legal name, add a teacher with `employed_from` today, remove a class; three lines with the right tones; download, mark sent; the board is clear and the history shows the letter. Verifies AC-2, AC-5 to AC-7, AC-10, AC-11, AC-13, AC-18.
- Onboarding: teachers and classes entered before the starting point give no line; a teacher added after it with `employed_from` before it gives none. Verifies AC-4, AC-5.
- Undone change: a legal name changed and changed back before the letter gives no line. Verifies AC-5.
- Joined and left between letters: two lines; an invite withdrawn and deactivated: none; withdrawn only: a start line with the hint. Verifies AC-5.
- Returns: a reactivated teacher, one back from `left`, and office to teacher each give a start line dated by their event, not by the old `employed_from`. Verifies AC-5.
- Empty to filled: a legal name filled in after the starting point gives no line; a cleared place of business gives "Forretningssted er fjernet". Verifies AC-5, AC-12.
- Dates: two name changes after a letter are dated by the first; a line with no logged date keeps the last row's day and turns red. Verifies AC-5, AC-6.
- Medansvarlig swap: area holder A ends, B starts; one line for the area. Verifies AC-5.
- Deadlines: a straks line on its day is yellow, the next day red; a staff line red on day 15. Verifies AC-6.
- Stale: a change saved between page load and "Merk som sendt" (an `employed_from` edit included) answers `stale` and stores nothing; an entry added after the recompute is not attached. Verifies AC-10.
- Dismiss: dismissed line leaves the board and the PDF; "Angre" brings it back; a dismissal whose value changed again still shows with "Angre". Verifies AC-8, AC-13, AC-18.
- Auth: a teacher, an office member and a deputy get not found on the page, every function and the PDF route; the database refuses their raw INSERT. Verifies AC-1, AC-15.
- Retention and purge: the newest row older than five years is kept with its entries; a purged school deletes both tables. Verifies AC-15, AC-17.

## Build plan

Tracer Bullet, two milestones in one PR (#229): Kasper wanted one full test run after milestone 2, and a separate milestone 2 PR would have stacked on the open milestone 1 PR (2026-10-24).

*Milestone 1 (migration 0045, after #223 merges)*

1. Core `packages/core/src/notice/` (exported as `@gront-lys/core/notice`, a new entry in `packages/core/package.json`): `NoticeState`, `NoticeFacts`, `NoticeLine` and their Zod schemas, `noticeState(facts)`, `noticeLines(last, facts, entries, today)`, `lineDue`, `lineTone`, `linesKey`, `changeEntryTopics`; unit tests per kind, date and tone. Satisfies AC-4 to AC-6.
2. Migration `0045_change_notice`: both tables, policies, grants, triggers, catalog lists and `purgeOrder`, the new `school_event` and `audit_event` kinds and the audit subject column, the replaced prune function. Satisfies AC-15 to AC-17, AC-20 (kind only).
3. DB `packages/db/src/change-notice.ts`: `readChangeNoticeFacts(tx)` (a fixed number of reads), `startChangeNotice`, `dismissChangeLine`, `addChangeEntry`, `removeChangeEntry` (also "Angre"), `markChangeNoticeSent` (under `lockLeaderContext`); integration tests for the policies, the append only trigger, the lock and the stale check. Satisfies AC-2, AC-8 to AC-10, AC-15.
4. Web `apps/web/src/features/change-notice/` (server, actions, page, line list, dialogs, words) and the route `skole/endringsmelding`; the Skolen section; the three spec 0011 texts. Satisfies AC-1, AC-2, AC-7 to AC-12, AC-14.
5. Readiness: the school row in core `readiness` (facts gain the notice lines), the db read, the board block, the counts. Satisfies AC-3, AC-13.
6. Logg words for the six kinds; the records of processing line. Satisfies AC-16, AC-21.
7. E2E `apps/web/e2e/change-notice.spec.ts` with axe at 390px; the route in `e2e/routes.ts`. Satisfies AC-22.

*Milestone 2*

8. `apps/web/src/features/print/notice-document.tsx`, `notice-spec.tsx`, the route `utskrift/endringsmelding.tsx`, `printFileName` for it, the Logg words. Satisfies AC-18 to AC-20.
9. The page's two download buttons; e2e for the download. Satisfies AC-18, AC-19, AC-22.

## Consequences

**Positive**:
- No existing save changes, and spec 0028's handover lands on the letter with no notice code of its own.
- A typo fixed before the letter vanishes by itself.
- A tilsyn sees one record: every letter, its lines, and every "Skal ikke meldes" with a reason.

**Negative / tradeoffs**:
- A change done and undone between two letters is not reported (correct for a typo, wrong for a short real change such as a medansvarlig for one week). The leader can add it by hand.
- The leader must confirm the starting point; a school that confirms late swallows any real change made before it.
- Change dates come from several logs and fall back to the last letter's day when none is found, so a deadline can read earlier than the real change (strict, never later).
- The board goes yellow for every new school until the starting point is confirmed.
- `jsonb` holds values the database does not check; core's versioned Zod parse is the guard.
- No leader, no letter: once the leader steps down with no successor (spec 0028), nobody can open the page, so the leaving leader sends that notice first. A closed school is read only, so the closing notice (a manual `school_closing` line) is sent and marked before Grønt Lys closes the school.
- No undo of "Merk som sendt"; the checkbox guards a mistaken tap.

**Neutral**:
- Two new tables, one migration; it waits for #223's 0044.
- The demo seed gets a starting point and a few pending lines after the parallel seed PR merges, not in this PR.

## Follow-up

- [ ] Demo seed: a starting point and a pending line of each group, after the seed PR merges.
- [ ] Undo of "Merk som sendt" (a new issue, after launch).
- [ ] The admin's close school flow warns when the school has pending lines (a new issue, after launch).
- [ ] Ask Statens vegvesen (if the email is ever sent) whether an emailed PDF counts as "skriftlig", and whether they want fødselsnummer on staff notices.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
