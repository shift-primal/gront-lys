# 0007. Core loop: report a deviation, see it in the inbox, work it to closed

**Date**: 2026-10-03
**Status**: In Progress

## Summary

This is the walking skeleton's last piece. Anyone in a school can report a deviation on `/s/<slug>/meld-avvik`, and it lands in the faglig leder's inbox with a reason ("Venter på din vurdering") and one main action. The person handling it opens the case, moves it on with a note, and closes it; every step lands on the case timeline, and the item leaves the inbox. The inbox is computed from the cases on every load (no table of its own), so later sources (#29) plug into the same function. No migration is needed: the case spine (spec 0003), the permission check (spec 0004) and sign in (spec 0006) already exist, and #8 builds the three screens the 2026-10 design draws on top of them, plus one small fix to the spine's write order.

## Requirements

**User stories**:
- As a teacher, I want to report something that went wrong in a minute, from my phone, so that it reaches the faglig leder without an email.
- As a faglig leder, I want new reports to wait in my inbox with what they need from me, so that nothing is missed between lessons.
- As the person handling a case, I want to move it on with a note and close it, so that the timeline shows what was decided and when.
- As a faglig leder in one school, I want nothing from another school to ever appear, so that each school's cases stay its own.

**Acceptance criteria** (the contract):
- **AC-1**: Every active member can open `/s/<slug>/meld-avvik` and report a deviation:
  - Fields: a title (1 to 200 characters, the spine's limit), what happened (1 to 10000), an optional suggested severity (lav, middels, høy, kritisk) and an optional class (the licence classes). Title and text carry the hint "Skriv elev-ID, ikke navn."
  - It creates a `deviation` case through `createCaseRecord`: the reporter is the member, the owner is the type's default (the school's active faglig leder, else the reporter), and the text is the `description` section, written with the case (a `created` event and a `section_saved` event).
  - The reporter then lands on `/s/<slug>/sak/AVV-<n>` with the toast "Avvik AVV-<n> er meldt".
- **AC-2**: A missing or too long field shows its own message under the field, and nothing is written. The browser makes the form's id when the form mounts, and makes a new one after each successful report. So a double click or a retry of the same form creates one case and lands on it (spec 0003, AC-11), and a second report from the same page is a new case.
- **AC-3**: `/s/<slug>/innboks` shows, for the viewer:
  - every open case (stage `new` or `in_progress`) that they own and may read;
  - and, for a faglig leder or a deputy lead, every case still `new` that they may read but do not own, unless they reported it themselves.

  Nothing else appears: not closed or cancelled cases, not cases in handling that someone else owns, never a case from another school. A reporter never sees their own report as something to assess.
- **AC-4**: Items sit in four groups, in this order, each shown only when it has items, under an H2 with its count:
  - **Forfalt**: the due date is before today (Europe/Oslo).
  - **Snart frist**: the due date is today or within the next 7 days.
  - **Venter på deg**: the case is still `new` (and not in a group above).
  - **Planlagt**: everything else.

  Within a group: critical first, then high, medium, low and no severity; then the earliest due date (none last); then the newest case first (higher case number first, then id). An old case never rises just for being old.
- **AC-5**: Each item shows:
  - the kind and area ("Avvik · Klasse B" from `licence_class.label`, or "Avvik · Hele skolen" with no class);
  - the title as a link to the case;
  - the reason: "Meldt av {navn} {når}. Venter på din vurdering." for a `new` case (when the viewer does not own it: "Meldt av {navn} {når}. Ingen har tatt den ennå."), and "Under behandling siden {når}." for one in handling;
  - a status badge with icon and word: "Forfalt for N dager" (danger), "Frist {dato}" or "Frist i dag" (warning), "Nytt" (info), "Under behandling" (neutral);
  - an action button ("Vurder" for `new`, "Behandle" in handling) that opens the case, labelled "{handling}: {tittel}".
- **AC-6**: An empty inbox shows "Ingen saker her" and "Alt du har ansvar for, er i orden." with a "Meld avvik" button. Every inbox also has a "Meld avvik" button in its header.
- **AC-7**: The sidebar shows the item count as a pill beside Innboks, and the phone tab bar shows a dot when there is at least one. The count comes from its own cheap query (the same rules as AC-3) in the school layout, refreshed on every navigation inside the school.
- **AC-8**: `/s/<slug>` opens Innboks (`/s/<slug>/innboks`) until Oversikt arrives with #29, and the nav drops its Oversikt item until then. The nav shows Innboks and Meld avvik for every role. The case page's document title is "Sak AVV-<n>".
- **AC-9**: `/s/<slug>/sak/AVV-<n>` shows the case through `readCase` (spec 0004):
  - a breadcrumb back to Innboks, the kind chip, the status badge (open: as in AC-5; "Lukket" ok; "Avbrutt" neutral) and the title;
  - "Hva det gjelder" (the description), editable by those offered `saveSection`;
  - "Ansvar og frist": owner, due date, severity, class, reported by and when (from the `created` event);
  - "Neste steg": a line for the viewer ("Venter på din vurdering" for the owner or a leader, "Saken er meldt, og faglig leder følger den opp." for the reporter) and the actions offered;
  - "Historikk": the timeline, newest first, each line "{når} · {hvem}" and the text for its kind (table below), with hidden actors shown as "en kollega" and redacted text as "Innhold fjernet". The newest 50 lines load first, with "Vis eldre" for the rest.

  A reference that is malformed, unknown, too large, or a case the viewer may not read gives the not found page; all four look the same. References read in any letter case (`avv-17` works); a number with leading zeros or anything but digits is not found.
- **AC-10**: Those offered `changeStep` move the case on from "Neste steg". The buttons come from the type's `next` list for the current step (never the cancelled step):
  - `reported`: "Start behandling" moves it to `handling`; "Lukk uten behandling" closes it.
  - `handling`: "Lukk saken" closes it.

  Each opens a dialog with an optional note (blank or only spaces means no note). Closing shows "Når du bekrefter, er saken ferdig og flyttes ut av innboksen. Den lagres i historikken." The move and the note are written in one transaction, the step event first and then `note_added`, in that order on the timeline. Afterwards the inbox item changes its reason (`handling`) or leaves (closed), and a toast confirms. A repeated "Lukk saken" on a case that is already at that step answers as done.
- **AC-11**: From a "Flere valg" menu, those offered `cancel` can cancel an open case, and those offered `reopen` can reopen a closed or cancelled one. Both need a reason, and the reason shows on the timeline.
- **AC-12**: In "Ansvar og frist" (one save for the section), those offered the matching action can change the severity (`changeSeverity`), the owner (`changeOwner`; any active member of the school) and the due date (`changeDue`; a date, past dates allowed). Moving or clearing a due date that was set asks for a reason before saving. Only the fields that differ from what loaded are sent and written, one event each.
- **AC-13**: If someone else changed the case after the page loaded, a save is refused with "Noen andre har endret saken mens du skrev." The newer timeline lines show, the person's own input stays in the form, and the form takes the newer version so a second save goes through (spec 0003, AC-10).
- **AC-14**: Every read and write goes through a school server function (`schoolHandler`) and, for case writes, `updateCase` with a case action. The page offers exactly `offeredActions(view)`: what `allowed` lists, narrowed by the stage (an open case never offers reopen; a closed or cancelled case offers only reopen). A teacher who reported sees the case, their description and the timeline lines they may read, but no step, owner or severity actions; a forged request for one answers `forbidden` and writes nothing.
- **AC-15**: Every label (type, steps, sections, event lines, groups, badges, actions) is a Paraglide message, including the keys spec 0003 left to #8 (`case_type_deviation`, `case_step_deviation_reported`, …). Every new page uses `packages/ui` parts only, works by keyboard at 390px, passes axe, and is added to `e2e/routes.ts`.
- **AC-16**: The whole thread works end to end in one school: report, inbox item, case page, step change with note, timeline entry, close, and the item leaves the inbox. A faglig leder of a second school sees no item, no count and gets not found on the case's URL.

## Decision

**Chosen option**: Option 1: inbox items computed from cases by a pure core function, three screens on the existing spine and permission check, no migration.

Add `packages/core/src/inbox/` with a pure `inboxItems(cases, { viewerMemberId, viewerRole, now })` that picks, groups, ranks and describes items. Add `parseReference` and `offeredActions` to core. Add school server functions for reporting, the inbox and its count, reading a case by reference, and one function for every case write. Build Innboks, Sak and Meld avvik from the design, with router loaders for data and TanStack Form for every form.

**Implementation skills**: `tanstack-start`, `tanstack-router`, `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**: no new tables and no migration.
- Cases, sections, people and events are spec 0003's `case_file`, `case_section`, `case_person` and `case_event`.
- The inbox query is served by the existing `case_file_open_owner_idx` (owned) and `case_file_stage_due_idx` (new cases).
- New is only text: Paraglide messages for the deviation type, its steps, sections, event lines, the four groups, the badges and the actions.
- One spine fix: `applyCaseChange` writes `case_person` before `case_section`. A section's RLS policy needs the case to be visible, and for a teacher who reports, the reporter row is what makes it visible.

**Core additions** (`packages/core`, pure):
- `InboxCase`: `{ id, type, number, title, stage, step, severity?, classCode?, classLabel?, dueOn?, ownerMemberId, reporterMemberId?, reporterName?, createdAt, stepChangedAt }`. `stepChangedAt` is when the case entered its current stage (the newest `step_changed`, else `created_at`).
- `inboxItems(cases, { viewerMemberId, viewerRole, now })` in `inbox/items.ts`: picks per AC-3, groups and ranks per AC-4, and returns `InboxItem`s. Today comes from `osloDay(now)`; overdue and days left from `isOverdue` and `daysLeft` (`cases/due.ts`).
- `InboxItem`: `{ caseId, reference, kind, classLabel?, title, group, badge: { tone, days? }, reason: { kind, reporterName?, at }, action: 'vurder' | 'behandle' }`. The UI turns `reason` and `badge` into words through Paraglide and `formatWhen`.
- `parseReference(text)` in `cases/registry.ts`: case insensitive prefix, then digits only with no leading zero, at most 9 digits. It returns `{ type, number }` or nothing.
- `offeredActions(view)` in `access/view.ts`: `allowed` narrowed by stage (AC-14), plus `steps`: the type's `next` for the current step minus the cancelled step.
- `formatWhen(at, now)` in `oslo.ts`: "i dag kl. 08.12", "i går kl. 14.30", "3. oktober", "3. oktober 2025" (another year), in Europe/Oslo, with the time separator fixed to ".".

**Event lines on the timeline** (Paraglide, one message per kind):

| Kind | Line |
|---|---|
| `created` | "Meldte avviket" |
| `section_saved` (description) | "Oppdaterte beskrivelsen" |
| `step_changed` | "Flyttet saken til {steg}" |
| `closed` | "Lukket saken" |
| `cancelled`, `reopened` | "Avbrøt saken: {grunn}", "Åpnet saken igjen: {grunn}" |
| `note_added` | "Notat: {tekst}" |
| `severity_changed`, `owner_changed`, `due_set`, `due_changed` | "Endret alvorlighet fra {fra} til {til}", "Ga saken til {navn}", "Satte frist {dato}", "Flyttet fristen fra {fra} til {til}: {grunn}" |
| anything else | "Endret saken" |

**State transitions**: those of spec 0003 for `deviation` (reported → handling → closed, either open step → cancelled, closed or cancelled → handling on reopen). The inbox adds none: an item exists exactly while AC-3 picks its case.

**API surface** (TanStack Start server functions, each with `.validator(schoolInput(…))` and `.handler(schoolHandler('<school action>', …))`; case writes run inside `updateCase` with the case action named):

| Function | Method | Key inputs | Key outputs | School action | Case action | Key errors |
|---|---|---|---|---|---|---|
| `reportDeviation` | POST | `slug`, `id: uuid`, `title`, `text`, `severity?`, `classCode?` | `{ reference }` | `case.create` | n/a | `id_conflict`, `read_only` |
| `myInbox` | GET | `slug` | `{ items }` | `case.list` | n/a | `not_found`, `paused` |
| `myInboxCount` | GET | `slug` | `{ count }` | `case.list` | n/a | `not_found`, `paused` |
| `caseByReference` | GET | `slug`, `reference`, `beforeEventId?` | the case view, `offered`, the names it shows, owner options when `changeOwner` is offered | `case.read` | n/a | `not_found` |
| `moveCase` | POST | `slug`, `caseId`, `seenEventId`, `expectedVersion`, `to` (a step, `cancel` or `reopen`), `noteId?: uuid`, `note?`, `reason?` | the updated case | `case.update` | `changeStep` (plus `addNote` for a note), `cancel`, `reopen` | `forbidden`, `invalid_transition`, `reason_required`, `stale`, `case_frozen`, `read_only` |
| `updateCaseFields` | POST | `slug`, `caseId`, `seenEventId`, `expectedVersion`, and either `fields` (`severity?`, `ownerMemberId?`, `dueOn?` as `YYYY-MM-DD` or `null` to clear, `reason?`) or `description` (`text`, `expectedSectionVersion?`) | the updated case or section | `case.update` | one of `changeSeverity`, `changeOwner`, `changeDue` per changed field; `saveSection` for the description | `forbidden`, `reason_required`, `owner_not_active`, `invalid_content`, `stale`, `read_only` |

How the writes work:
- `reportDeviation`: `createCaseRecord` with `build()` running `createCase`, then adding the description as the change's `section` and a `section_saved` event. Every field check runs before the first write.
- `moveCase`: one `updateCase` call whose `act` runs `changeStep` (or `cancel`, `reopen`), then, for a non blank note, `addNote` on the same state. The two changes merge into one: the patch from the step action, the events in order step then note. When the case is already at `to`, it answers ok and writes nothing. The note's `noteId` is the replay id.
- `updateCaseFields`: the form sends only the fields that differ from what loaded, so `can` checks only those. For an owner change the handler reads the new owner's `status` and passes it to `changeFields`.
- Both write functions take `seenEventId`, so a `stale` answer carries the newer events.

One Zod schema per form lives in core (`cases/forms.ts`) and is used by both TanStack Form in the browser and the server validator, so the field messages appear before a request is sent.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| `reportDeviation` | reporter | `scope.memberId` from `withSchool` |
| `reportDeviation` | owner | the type's default through `createCase`: `activeLeaderId` is the school's `member` with role `faglig_leder` and status `active`, read in the same transaction (none means the reporter owns it) |
| `reportDeviation` | case id | the form's `id`, made with `crypto.randomUUID()` in the browser on mount, renewed after success |
| `reportDeviation` | class options | `licence_class` (code, label, sort order) |
| inbox, count | the cases | one query, `listInboxCases(tx, { memberId, includeNewUnowned })`: open cases owned by the member, plus `new` cases when the viewer is a leader or deputy lead, joined with the reporter's names and the class label. RLS decides what the viewer may read |
| inbox | now | the server's clock at the edge, passed in |
| inbox | the viewer | `scope.memberId` and `scope.role` |
| case page | the case | `parseReference` → `(type, number)` → `findCaseByReference(tx, { type, number })` on `case_file_number_unique`, then `readCase` |
| case page | timeline order | `readCase` with a new `newestFirst` option and `limit: 50`; `beforeEventId` for "Vis eldre" |
| case page | names | `member` names only for the ids the page shows: `caseView`'s unmasked actors, the people, the owner, and member ids inside shown event bodies (`owner_changed`). A member with no name (invited, anonymised) shows "Tidligere medlem" |
| case page | owner options | active members of the school, by name, only when `changeOwner` is offered |
| case page | reported when | the `created` event's time |
| writes | `expectedVersion`, `seenEventId` | the loaded `case.version` and the newest loaded event id; after a `stale` answer, the answer's version and newest event |
| step dialogs | note id | `crypto.randomUUID()` when the dialog opens |
| all times | format | `formatWhen(at, now)` |

**Key invariants**:
- An inbox item exists exactly while AC-3 picks its case, and only for cases the viewer may read. No query bypasses RLS and `can`.
- `inboxItems`, `parseReference`, `offeredActions` and `formatWhen` are pure: same input, same output.
- No action is offered that `offeredActions` does not list, and every server function checks again (the UI is never the guard).
- A step move and its note commit together or not at all.
- The not found answer is identical for a malformed, unknown, too large or hidden reference.

**Security model**:
- School scope through `schoolHandler` on every function; RLS and `can` from spec 0004 decide visibility and actions. The deviation type declares who reads and writes what: notes and people for leader and owner, the description for leader, owner and reporter. An owner and a deputy lead in their area get the actions `can` gives them, not only the faglig leder.
- Member names leave the server only for ids the page shows, and owner options only for someone who may change the owner.
- The replay path in `updateCase` runs before `can`. It answers ok for a repeated note id without revealing the note, and ids are random, so this is accepted as is.
- Compliance scope: GDPR. Deviation text can hold personal data; the title and text fields show "Skriv elev-ID, ikke navn." Logs carry ids only.

**Configuration required**: none.

**Critical test scenarios**:
- **Happy path** (Playwright, verifies **AC-1**, **AC-3**, **AC-9**, **AC-10**, **AC-16**): a teacher reports a deviation and lands on its page. The faglig leder sees it under "Venter på deg", opens it, starts handling with a note (the item now reads "Under behandling"), closes it, and the inbox is empty with the "Meld avvik" button.
- **Teacher report under RLS** (integration, verifies **AC-1**): a teacher who is not the owner reports; the case, the reporter row and the description all write.
- **Grouping and order** (unit, `inboxItems`, verifies **AC-3**, **AC-4**, **AC-5**): overdue, due today, due in 7 and 8 days, new and in handling, owned and unowned, the viewer's own report, each severity, no due date; a run at 23.59 and 00.01 Oslo time.
- **References** (unit, verifies **AC-9**): `AVV-17`, `avv-17` found; `AVV-017`, `AVV-1e3`, `AVV-99999999999`, `XYZ-1` not found, and never a 500.
- **Offered actions** (unit, verifies **AC-14**): a closed case offers only reopen; an open one never offers reopen.
- **Double submit** (integration, verifies **AC-2**, **AC-10**): the same form id twice makes one case; "Lukk saken" twice answers ok twice.
- **Stale save** (integration plus e2e, verifies **AC-13**): two sessions open the case; one changes the owner, the other saves the severity, gets the stale message with its input kept, and a second save goes through.
- **Permissions** (integration, verifies **AC-14**): a teacher's forged `moveCase` answers `forbidden` and writes nothing; owner options are absent for a teacher.
- **Tenancy** (integration plus e2e, verifies **AC-16**): a second school's leader gets no item, a zero count and not found on the URL.
- **Note atomicity** (integration, verifies **AC-10**): a note over 4000 characters leaves the step unmoved.

## Build plan

Tracer Bullet: the first task is the whole thread, thin: report, inbox, open, close. The rest thickens it.

1. **Thin thread: report, see, close.**
   - The `applyCaseChange` write order fix, with the teacher report test.
   - Paraglide labels for the deviation type, steps and sections.
   - `reportDeviation` and `/s/<slug>/meld-avvik` with title and text only.
   - `listInboxCases`, `inboxItems` with the `venter` and `planlagt` groups, `myInbox`, and `/s/<slug>/innboks` as a grouped list. `/s/<slug>` redirects there.
   - `parseReference`, `findCaseByReference`, `caseByReference` and `/s/<slug>/sak/$reference` with the header, description and timeline.
   - `offeredActions`, and `moveCase` with the "Start behandling" and "Lukk saken" dialogs (note included).
   - The happy path in Playwright, plus the second school check.

   Satisfies **AC-1**, **AC-3**, **AC-8**, **AC-9**, **AC-10**, **AC-14**, **AC-16**.
2. **The full report form and the inbox as designed:**
   - Severity and class on the form, the shared form schemas, field errors, the browser made form id.
   - All four groups, unowned new cases for leaders, ranking, reasons, badges and action verbs; the empty state; `myInboxCount` with the pill and tab dot; nav entries.

   Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**.
3. **The case page's editing:**
   - "Ansvar og frist" and the description through `updateCaseFields`, owner options, the due date reason.
   - Cancel and reopen through `moveCase` from "Flere valg".
   - The stale answer in every form, `formatWhen`, the event lines, "Vis eldre".

   Satisfies **AC-9**, **AC-11**, **AC-12**, **AC-13**, **AC-14**.
4. **Finish and prove:**
   - The remaining labels, the routes in `e2e/routes.ts`, axe at 390px.
   - Integration tests for permissions, stale saves, note atomicity, references and double submit.

   Satisfies **AC-15**, and closes out **AC-2**, **AC-10**, **AC-13**, **AC-14**.

## Consequences

**Positive**:
- Slice 1 is whole: a real person signs in, reports, triages and closes a case in one school, on every layer.
- The inbox function is the single place #29 extends; picking, groups, ranking and reasons are tested pure code.
- No migration, so nothing to coordinate with the production deploy beyond PR #5's secrets.

**Negative / tradeoffs**:
- The inbox is computed on every load, and the count on every navigation: two indexed queries. Cheap now; #29 may need a stored layer for snooze and hand off, and its cost must be measured with many sources.
- No live updates (#32): a new report shows up on the next navigation or reload.
- The form is deliberately thin. Type, vehicle, how found, affected teacher and facts wait for #19, so early reports carry less structure.
- Owner can be any active member. A real "who may own" rule (deputy leads per area) arrives with #17 and #19. Cases in handling owned by someone else do not reach a leader's inbox; the leader finds them on the deviation list (#19).
- "Under behandling siden" uses the time the case entered its stage, not the last note or save.

**Neutral**:
- `/s/<slug>` points at Innboks, and the Oversikt nav item is hidden, until Oversikt (#29).
- The design's Innboks chips and search, and its Avvik list, wait for #29, #26 and #19.
- `applyCaseChange` now writes people before sections; nothing else depends on the old order.

## Follow-up

- [ ] #19 adds the full deviation form (type, vehicle, how found, affected teacher), facts with sharing, assessments and the list with filters, on top of this spec's screens.
- [ ] #29 adds the other inbox sources, the filter chips, snooze and hand off (a small stored state per person), Oversikt and the overall status.
- [ ] #32 adds live updates to the inbox and the count.
- [ ] `docs/design/screens.md` lists "case fields", "overall status" and "Innboks empty state" as owed by #8: this spec answers the first and third (the design's `zone`, `area`, `reason`, `action` map onto the inbox item; the empty state gets "Meld avvik"). Overall status moves to #29 with Oversikt.
