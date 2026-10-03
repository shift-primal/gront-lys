# 0007. Core loop: report a deviation, see it in the inbox, work it to closed

**Date**: 2026-10-03
**Status**: Proposed

## Summary

This is the walking skeleton's last piece. Anyone in a school can report a deviation on `/s/<slug>/meld-avvik`, and it lands in the faglig leder's inbox with a reason ("Venter på din vurdering") and one main action. The faglig leder opens the case, moves it on with a note, and closes it; every step lands on the case timeline, and the item leaves the inbox. The inbox is computed from the cases on every load (no table of its own), so later sources (#29) plug into the same function. No migration is needed: the case spine (spec 0003), the permission check (spec 0004) and sign in (spec 0006) already exist, and #8 builds the three screens the 2026-10 design draws on top of them.

## Requirements

**User stories**:
- As a teacher, I want to report something that went wrong in a minute, from my phone, so that it reaches the faglig leder without an email.
- As a faglig leder, I want new reports to wait in my inbox with what they need from me, so that nothing is missed between lessons.
- As a faglig leder, I want to move a case on with a note and close it, so that the timeline shows what I decided and when.
- As a faglig leder in one school, I want nothing from another school to ever appear, so that each school's cases stay its own.

**Acceptance criteria** (the contract):
- **AC-1**: Every active member can open `/s/<slug>/meld-avvik` and report a deviation:
  - Fields: a title (1 to 200 characters, the spine's limit), what happened (1 to 10000), an optional suggested severity (lav, middels, høy, kritisk) and an optional class (the licence classes).
  - It creates a `deviation` case through `createCaseRecord`: the reporter is the member, the owner is the type's default (the school's active faglig leder, else the reporter), and the description is the `description` section.
  - The reporter then lands on `/s/<slug>/sak/AVV-<n>` with the toast "Avvik AVV-<n> er meldt".
- **AC-2**: A missing or too long field shows its own message under the field, and nothing is written. The form carries an id made when it opens, so a double click or a retry creates one case only (spec 0003, AC-11), and the second answer lands on the same case.
- **AC-3**: `/s/<slug>/innboks` shows one item per open case (stage `new` or `in_progress`) that the viewer owns and may read. Nothing else appears: not closed or cancelled cases, not cases someone else owns, never a case from another school.
- **AC-4**: Items sit in four groups, in this order, each shown only when it has items, under an H2 with its count:
  - **Forfalt**: the due date is before today (Europe/Oslo).
  - **Snart frist**: the due date is today or within the next 7 days.
  - **Venter på deg**: the case is still `new` (and not in a group above).
  - **Planlagt**: everything else.

  Within a group: critical first, then high, medium, low and no severity; then the earliest due date (none last); then the newest case first. An old case never rises just for being old.
- **AC-5**: Each item shows:
  - the kind and area ("Avvik · Klasse B", or "Avvik · Hele skolen" with no class);
  - the title as a link to the case;
  - the reason ("Meldt av {navn} {når}. Venter på din vurdering." for a `new` case, "Under behandling. {når} sist endret." for one in handling);
  - a status badge with icon and word (Forfalt for N dager, danger; Frist {dato} or I dag, warning; Nytt, info; Under behandling, neutral);
  - an action button ("Vurder" for `new`, "Behandle" in handling) that opens the case, labelled "{handling}: {tittel}".
- **AC-6**: An empty inbox shows "Ingen saker her" and "Alt du har ansvar for, er i orden." with a "Meld avvik" button. Every inbox also has a "Meld avvik" button in its header.
- **AC-7**: The sidebar shows the item count as a pill beside Innboks, and the phone tab bar shows a dot when there is at least one. Both refresh on every navigation inside the school.
- **AC-8**: `/s/<slug>` opens Innboks (`/s/<slug>/innboks`) until Oversikt arrives with #29. The nav shows Innboks for every role and Meld avvik for every role.
- **AC-9**: `/s/<slug>/sak/AVV-<n>` shows the case through `readCase` (spec 0004):
  - a breadcrumb back to Innboks, the kind chip, the status badge and the title;
  - "Hva det gjelder" (the description), editable by those `allowed` to save it;
  - "Ansvar og frist": owner, due date, severity, class, reported by and when;
  - "Neste steg": the reason and the primary action;
  - "Historikk": the timeline, newest first, each line "{når} · {hvem}" and its text, with hidden actors shown as "en kollega" and redacted text as "Innhold fjernet".

  A reference that is malformed, unknown, or a case the viewer may not read gives the not found page; all three look the same.
- **AC-10**: The faglig leder moves the case on from "Neste steg":
  - `reported`: "Start behandling" moves it to `handling`; "Lukk uten behandling" closes it.
  - `handling`: "Lukk saken" closes it.

  Each opens a dialog with an optional note. Closing shows "Når du bekrefter, er saken ferdig og flyttes ut av innboksen. Den lagres i historikken." The move and the note are written in one transaction (`step_changed` or `closed`, plus `note_added` when a note was written). Afterwards the inbox item changes its reason (`handling`) or leaves (closed), and a toast confirms.
- **AC-11**: From a "Flere valg" menu, the faglig leder can cancel an open case or reopen a closed or cancelled one. Both need a reason, and the reason shows on the timeline.
- **AC-12**: In "Ansvar og frist" (one save for the section), the faglig leder can change the severity, the owner (any active member of the school) and the due date. Moving or clearing a due date that was set asks for a reason before saving. Only the fields that changed are written, one event each.
- **AC-13**: If someone else changed the case after the page loaded, a save is refused with "Noen andre har endret saken mens du skrev." The newer timeline lines show, and the person's own input stays in the form (spec 0003, AC-10).
- **AC-14**: Every read and write goes through a school server function (`schoolHandler`) with a case action, and the page offers only what `allowed` lists. A teacher who reported sees the case, their description and the timeline lines they may read, but no step, owner or severity actions; a forged request for one answers `forbidden` and writes nothing. A closed case offers only reopen.
- **AC-15**: Every label (type, steps, sections, event kinds, groups, badges, actions) is a Paraglide message, including the keys spec 0003 left to #8 (`case_type_deviation`, `case_step_deviation_reported`, …). Every new page uses `packages/ui` parts only, works by keyboard at 390px, passes axe, and is added to `e2e/routes.ts`.
- **AC-16**: The whole thread works end to end in one school: report, inbox item, case page, step change with note, timeline entry, close, and the item leaves the inbox. A faglig leder of a second school sees no item, no count and gets not found on the case's URL.

## Decision

**Chosen option**: Option 1: inbox items computed from cases by a pure core function, three screens on the existing spine and permission check, no migration.

Add `packages/core/src/inbox/` with a pure `inboxItems(cases, { viewerMemberId, today })` that groups, ranks and describes items. Add school server functions for reporting, listing the inbox, reading a case by reference and its actions. Build Innboks, Sak and Meld avvik from the design, with router loaders for data and TanStack Form for every form.

**Implementation skills**: `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**: no new tables and no migration.
- Cases, sections, people and events are spec 0003's `case_file`, `case_section`, `case_person` and `case_event`.
- The inbox query (open cases a member owns) is served by the existing `case_file_open_owner_idx`.
- New is only text: Paraglide messages for the deviation type, its steps, sections, event kinds, the four groups, the badges and the actions.

**Inbox item** (core type, computed, never stored):

| Field | Source |
|---|---|
| `caseId`, `reference` | `case_file.id`; `caseReference(type, number)` |
| `kind` | the type key, labelled by Paraglide (`case_type_deviation` → "Avvik") |
| `area` | the class label from `licence_class.label`, else "Hele skolen" |
| `title` | `case_file.title` |
| `group` | `forfalt`, `snart_frist`, `venter`, `planlagt` (AC-4) |
| `reason` | built in the UI from `stage`, `reporter` name and the `created_at` or `updated_at` time (AC-5) |
| `badge` | tone and word from the group and due date (AC-5) |
| `action` | `vurder` (stage `new`) or `behandle` (stage `in_progress`) |
| `rank` | severity, then due date, then newest (AC-4) |

`inboxItems` lives in `packages/core/src/inbox/items.ts` and takes `today` as a `YYYY-MM-DD` string. `#29` adds its own sources to the same function and keeps its output shape.

**State transitions**: those of spec 0003 for `deviation` (reported → handling → closed, either open step → cancelled, closed or cancelled → handling on reopen). The inbox adds none: an item exists exactly while its case is open and owned by the viewer.

**API surface** (TanStack Start server functions, every one with `.validator(schoolInput(…))` and `.handler(schoolHandler('<action>', …))`):

| Function | Method | Key inputs | Key outputs | Action (spec 0004) | Key errors |
|---|---|---|---|---|---|
| `reportDeviation` | POST | `slug`, `id: uuid` (from the form), `title`, `text`, `severity?`, `classCode?` | `{ reference }` | `case.create` | `invalid_input`, `id_conflict`, `no_owner` |
| `myInbox` | GET | `slug` | `{ items: InboxItem[], count }` | `case.list` | `not_found`, `paused` |
| `caseByReference` | GET | `slug`, `reference` (`AVV-17`) | `CaseReading` plus member names for the people and actors shown | `case.read` | `not_found` (bad, unknown or hidden) |
| `moveCase` | POST | `slug`, `caseId`, `to` (step), `expectedVersion`, `seenEventId`, `noteId?: uuid`, `note?` | the updated case | `changeStep` (and `addNote` when a note is given) | `forbidden`, `invalid_transition`, `stale`, `case_frozen` |
| `cancelCase`, `reopenCase` | POST | `slug`, `caseId`, `expectedVersion`, `seenEventId`, `reason` | the updated case | `cancel`, `reopen` | `forbidden`, `reason_required`, `stale` |
| `changeCaseFields` | POST | `slug`, `caseId`, `expectedVersion`, `seenEventId`, `severity?`, `ownerMemberId?`, `dueOn?` (`null` clears), `reason?` | the updated case | `changeSeverity`, `changeOwner`, `changeDue` for each field given | `forbidden`, `reason_required`, `owner_not_active`, `stale` |
| `saveDescription` | POST | `slug`, `caseId`, `text`, `expectedVersion?` | the section | section `saveSection` on `description` | `forbidden`, `invalid_content`, `stale` |
| `schoolMembers` | GET | `slug` | `{ id, name }[]` of active members (the owner select) | `case.list` | `not_found`, `paused` |

`moveCase` runs `changeStep` and, when a note is given, `addNote` on the same locked state inside one `updateCase` call, so both events land in one transaction or neither does.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| `reportDeviation` | reporter | `scope.memberId` from `withSchool` |
| `reportDeviation` | owner | the type's default through `createCase`: `activeLeaderId` is the school's `member` with role `faglig_leder` and status `active`, read in the same transaction (none means the reporter owns it) |
| `reportDeviation` | case id | the form's `id`, made with `crypto.randomUUID()` when the form opens |
| `reportDeviation` | class options | `licence_class` (code, label, sort order) |
| inbox | today | `now` at the edge, as a Europe/Oslo date (`Intl.DateTimeFormat`, `timeZone: 'Europe/Oslo'`) |
| inbox | the viewer | `scope.memberId` |
| inbox | reporter name, area | `member.given_name` and `family_name` of the case's `reporter` person; `licence_class.label` |
| case page | the case | `reference` param → prefix and number; prefix → type through the registry, then `case_file` by `(school, type, number)` |
| case page | names on the timeline and people | `member` names for the ids `caseView` leaves unmasked |
| case page | `expectedVersion`, `seenEventId` | the loaded `case.version` and the newest loaded event id |
| step dialogs | note id | `crypto.randomUUID()` when the dialog opens |
| owner select | options | active members of the school, by name |
| all times | format | Europe/Oslo, "i dag kl. 08.12", "3. oktober" (Paraglide and `Intl`) |

**Key invariants**:
- An inbox item exists exactly while its case is open, owned by the viewer, and readable by them. No query bypasses RLS and `can`.
- `inboxItems` is pure: same cases and same `today` give the same groups and order.
- No action is offered that `allowed` does not list, and every server function checks again (the UI is never the guard).
- A step move and its note commit together or not at all.
- The not found answer is identical for a malformed, unknown or hidden reference.

**Security model**:
- School scope through `schoolHandler` on every function; RLS and `can` from spec 0004 decide visibility and actions. The deviation type already declares who reads and writes what: notes and people only for leader and owner, the description for leader, owner and reporter, facts for leader and owner.
- A reporter who is not owner or leader sees their case but no notes and no actions beyond editing their own description while `allowed`.
- Compliance scope: GDPR. Deviation text can hold personal data; the description field shows the hint "Skriv elev-ID, ikke navn." and redaction (spec 0003) stays available for the leader in a later feature. Logs carry ids only.

**Configuration required**: none.

**Critical test scenarios**:
- **Happy path** (Playwright, verifies **AC-1**, **AC-3**, **AC-9**, **AC-10**, **AC-16**): a teacher reports a deviation and lands on its page. The faglig leder sees it under "Venter på deg", opens it, starts handling with a note (the item now reads "Under behandling"), closes it, and the inbox is empty with the "Meld avvik" button.
- **Grouping and order** (unit, `inboxItems`, verifies **AC-4**, **AC-5**): overdue, due today, due in 7 and 8 days, new and in handling, each severity, no due date; the groups and order come out as specified, across a date change at midnight Oslo time.
- **Double submit** (integration, verifies **AC-2**): the same form id posted twice makes one case and the same answer.
- **Stale save** (integration plus e2e, verifies **AC-13**): two sessions open the case; one changes the owner, the other saves the severity and gets the stale message with its input kept.
- **Permissions** (integration, verifies **AC-14**): a teacher's forged `moveCase` answers `forbidden` and writes nothing; a deputy lead outside the case's area cannot read it.
- **Tenancy** (integration plus e2e, verifies **AC-16**): a second school's leader gets no item, a zero count and not found on the URL.
- **Note atomicity** (integration, verifies **AC-10**): a note that fails validation leaves the step unmoved.

## Build plan

Tracer Bullet: the first task is the whole thread, thin: report, inbox, open, close. The rest thickens it.

1. **Thin thread: report, see, close.**
   - Paraglide labels for the deviation type, steps and sections.
   - `reportDeviation` and `/s/<slug>/meld-avvik` with title and text only.
   - `inboxItems` in core with the `venter` and `planlagt` groups, `myInbox`, and `/s/<slug>/innboks` as a plain grouped list. `/s/<slug>` redirects there.
   - `caseByReference` and `/s/<slug>/sak/$reference` with the header, description and timeline.
   - `moveCase` with the "Lukk saken" and "Start behandling" dialogs (note included).
   - The happy path in Playwright, plus the second school check.

   Satisfies **AC-1**, **AC-3**, **AC-8**, **AC-9**, **AC-10**, **AC-14**, **AC-16**.
2. **The full report form and the inbox as designed:**
   - Severity and class on the form, field errors, the idempotent form id.
   - All four groups, ranking, reasons, badges and action verbs; the empty state; the count pill and tab dot; nav entries.

   Satisfies **AC-1**, **AC-2**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**.
3. **The case page's editing:**
   - "Ansvar og frist" with `changeCaseFields` and `schoolMembers`, the due date reason.
   - `saveDescription`, cancel and reopen with reasons, "Flere valg".
   - The stale answer in every form.

   Satisfies **AC-11**, **AC-12**, **AC-13**, **AC-14**.
4. **Finish and prove:**
   - The remaining labels, the routes in `e2e/routes.ts`, axe at 390px.
   - Integration tests for permissions, stale saves, note atomicity and double submit.

   Satisfies **AC-15**, and closes out **AC-2**, **AC-10**, **AC-13**, **AC-14**.

## Consequences

**Positive**:
- Slice 1 is whole: a real person signs in, reports, triages and closes a case in one school, on every layer.
- The inbox function is the single place #29 extends; groups, ranking and reasons are tested pure code.
- No migration, so nothing to coordinate with the production deploy beyond PR #5's secrets.

**Negative / tradeoffs**:
- The inbox is computed on every load: one query plus names. Cheap now; #29 may need a stored layer for snooze and hand off, and its query cost must be measured with many sources.
- No live updates (#32): a new report shows up on the next navigation or reload.
- The form is deliberately thin. Type, vehicle, how found, affected teacher and facts wait for #19, so early reports carry less structure.
- Owner can be any active member. A real "who may own" rule (deputy leads per area) arrives with #17 and #19.

**Neutral**:
- `/s/<slug>` points at Innboks until Oversikt (#29).
- The design's Innboks chips and search, and its Avvik list, wait for #29, #26 and #19.

## Follow-up

- [ ] #19 adds the full deviation form (type, vehicle, how found, affected teacher), facts with sharing, assessments and the list with filters, on top of this spec's screens.
- [ ] #29 adds the other inbox sources, the filter chips, snooze and hand off (a small stored state per person), and Oversikt.
- [ ] #32 adds live updates to the inbox and the count.
- [ ] `docs/design/screens.md` lists "case fields", "overall status" and "Innboks empty state" as owed by #8: this spec answers the first and third (the design's `zone`, `area`, `reason`, `action` map as in the inbox item table; the empty state gets "Meld avvik"). Overall status moves to #29 with Oversikt.
