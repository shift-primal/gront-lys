# 0020. Meetings: a meeting case type with participants, agenda, decisions that spawn follow ups, minutes with read receipts per version, and a private leader note

**Date**: 2026-10-16
**Status**: Proposed

## Summary

A meeting is a case: it has a date, a type, an organiser and participants, and it is planned, held and closed on one timeline. Participants see the agenda, the decisions and the minutes; only leaders read the private leader note. Each decision is its own record, and one marked as needing follow up creates a follow up linked back to that exact decision; the meeting cannot close until every such decision has its follow up and the minutes are saved. Participants confirm they read the minutes, and the confirmation points at the version they read, so a later change asks them again. Leaders create every kind of meeting, office only staff meetings and "other".

Builds on [spec 0018](../0018-general-deviations/index.md) (category, `listCases`, section and person server functions) and [spec 0019](../0019-follow-ups/index.md) (`case_link`, `spawns`, `followUpCreate`); build it after #21.

## Requirements

**User stories**:
- As a faglig leder, I want to plan a meeting with a teacher, with a type, date, place and agenda, so that guidance and clarifications happen on record.
- As a faglig leder, I want each decision to stand on its own and, when it needs action, to become a follow up linked back to it, so that nothing agreed in a meeting is forgotten.
- As a participant, I want to read the minutes and confirm that I have read them, so that we agree on what was said.
- As a faglig leder, I want a private note on the meeting that teachers and office never see.
- As a faglig leder, I want to escalate a deviation to a meeting in one step, with the affected teacher invited.
- As office staff, I want to plan staff meetings without seeing anything pedagogical.

**Acceptance criteria** (the contract):
- **AC-1** (type): a `meeting` case type, prefix `MØT`, label "Møte". Steps `planned` (new, "Planlagt") → `held` (in progress, "Gjennomført, referat skrives") → `closed` ("Lukket"), plus `planned` → `closed` and `cancelled` ("Avlyst"); reopen to `held`. Fields: due `required` (the meeting date, labelled "Dato"), severity `absent`, class `optional`, category `required` with `guidance` "Veiledning", `follow_up` "Oppfølging", `debrief` "Gjennomgang etter hendelse", `clarification` "Avklaring", `escalated_deviation` "Avvik tatt opp i møte", `all_staff` "Personalmøte", `other` "Annet". Person roles `reporter`, `participant`. `creators`: `faglig_leder`, `deputy_lead`, `office`. `defaultAudience`: `standard`. `spawns`: `['follow_up']`.
- **AC-2** (office limits): the registry gains `creatorCategories`, an optional per role list of the categories that role may create; `meeting` declares `office: ['all_staff', 'other']`. A create outside it returns `forbidden`. Office never gets `changeCategory` (leader only, spec 0018), so an office meeting can only become sensitive through a leader, who then owns that choice.
- **AC-3** (create): "Nytt møte" (on the "Møter" page and the inbox create menu, for creators) asks "Hva slags møte?" (required, office sees only its two), "Deltakere" (one or more active members, not the organiser: `participant_required`, "Velg minst én deltaker"), "Dato" (required, may be in the past for a meeting recorded afterwards), "Klokkeslett" (required `HH:MM`), "Varighet" (minutes, default 60, 15 to 480), "Sted eller lenke" (optional, 1 to 200), "Formål" (optional, 1 to 500), "Klasse" (optional), and "Tittel" (prefilled "<Hva slags> med <første deltaker>" or "Personalmøte <dato>", editable, with spec 0018's title hint). The agenda is prefilled from the category's template (AC-6) and editable before saving. The organiser is owner and reporter; each participant is a `participant` person. One transaction, with the form's id for repeats.
- **AC-4** (sections): `plan` (document `{ startsAt (HH:MM), durationMinutes, place?, purpose? }`, readers `everyone`, writers `leader`, `owner`); `agenda` (entries `{ text (1 to 500), ownerMemberId? }`, readers `everyone`, writers `leader`, `owner`); `decisions` (entries `{ text (1 to 2000), needsFollowUp: boolean }`, readers `everyone`, writers `leader`, `owner`); `minutes` (document `{ summary (1 to 10000), mainPoints? (1 to 10000), conclusion? (1 to 4000) }`, readers `everyone`, writers `leader`, `owner`); `leaderNote` (document `{ text (1 to 10000) }`, readers `leader`, writers `leader`). `notesReaders`: `leader`, `owner`. `peopleReaders`: `everyone`. Every free text field carries spec 0018 AC-12's hint. A decision is corrected by a new entry (spec 0003), and a correction keeps or changes `needsFollowUp`; the latest unredacted entry in a correction chain is the decision's current state.
- **AC-5** (private leader note): `leaderNote` is read and written only by a leader of the case (the faglig leder, or the area's deputy lead when the audience is not restricted, spec 0004 AC-6). An office organiser, participants and teachers never see it, its `section_saved` events, or that it exists.
- **AC-6** (agenda templates): each category has a starting agenda in Paraglide (`meeting_agenda_<category>_<n>`), for example guidance: "Hvordan har det gått siden sist", "Observasjoner", "Hva vi blir enige om", "Neste steg"; all staff: "Informasjon", "Saker", "Eventuelt". Templates live in code; a settings page for them is later.
- **AC-7** (date rules): the meeting date moves only with a reason (spec 0003 `due_changed`), shown as "Flytt møtet" (date, time, duration in one save: the due change plus a `plan` save). A meeting whose date is after today (Europe/Oslo) cannot move to `held` or `closed` (`meeting_in_future`, "Møtet er ikke holdt ennå"). Cancel ("Avlys møtet") needs a reason, as every cancel.
- **AC-8** (open decisions): a decision is open when its current state has `needsFollowUp` true and no `case_link` of kind `created_from` points from a follow up to this meeting with `source_event_id` equal to the decision's chain (the original entry's id). Each open decision shows "Opprett tiltak", which opens spec 0019's form prefilled with the decision text as description, the meeting's class, and the meeting's participants who are active teaching members as affected teachers, with spec 0019's confirm line; saving writes the follow up and the link with `source_event_id`. A follow up later cancelled still counts as made (its own timeline says why).
- **AC-9** (closing): closing needs a saved `minutes` section (spec 0018's `sectionRequired`, from `held` and from `planned`) and no open decision (`decisions_open`, "Opprett tiltak for <n> vedtak før møtet lukkes"). The registry gains `stepCheck`, an optional pure function on the type that gets the state, the target step, the case's links and `now`, and may return an error; `changeStep` runs it after `section_required` and before `reason_required`. The meeting's `stepCheck` returns `meeting_in_future` for a move to `held` or `closed` before the date, and `decisions_open` for a move to `closed`. "Lagre referat og lukk" saves the minutes and, when nothing is open, closes in the same change; otherwise it saves and shows the open decisions.
- **AC-10** (read receipts): a new event kind `minutes_read` (body `{ sectionVersion }`, no reason, not redactable) and core action `confirmMinutesRead(case, { sectionVersion }, ctx)`. A participant may confirm only when the minutes are saved and `sectionVersion` is the current one (`stale` otherwise); confirming the same version again is an empty change. It is a freeze exception (it works on a closed meeting). The page shows, per participant, "Lest <dato>" when their latest `minutes_read` matches the current version, "Har lest en eldre versjon" when it is older, else "Ikke lest". A participant who has not confirmed the current version of a closed meeting's minutes gets an inbox item "Bekreft at du har lest referatet" until they do (for 60 days after close).
- **AC-11** (escalate a deviation): `deviation` declares `spawns: ['follow_up', 'meeting']`. On a deviation, a leader of it sees "Ta opp i møte", which opens "Nytt møte" prefilled with category `escalated_deviation`, the deviation's class and its `affected` people who are still active members as participants, each shown with "<Navn> får se møtet" before saving (spec 0019's prefill rule); saving writes the meeting and a `created_from` link (from the meeting to the deviation) with `link_added` on both. As in spec 0019, a `link_added` or `link_removed` event shows only to a viewer who can see the other case.
- **AC-12** (list): a page "Møter" at `/s/<slug>/moter`, in the main navigation for every role, with tabs "Kommende" (open meetings with a date of today or later, oldest date first) and "Tidligere" (the rest, newest date first), 50 per page with "Vis flere", using `listCases` with a date order (keyset on `due_on`, then `number`). Columns: date and time, "Hva slags", "Tittel", "Deltakere" (names, "+n" after two), "Status", and for closed meetings "Lest av" (`x av y`). Filters: "Hva slags", "Deltaker" (any active member, or "Meg"), "Status". A teacher sees exactly the meetings they organise or take part in, plus any `team` audience meeting (spec 0004).
- **AC-13** (permissions): spec 0004 as declared: participants read plan, agenda, decisions, minutes and the people; only the organiser (owner) and leaders write; only leaders read and write the leader note; moving the date and the steps are for leaders and the owner; cancel and reopen for leaders; a participant may only confirm reading. Office as organiser has owner rights on its own meetings and no leader rights.

## Decision

**Chosen option**: Option 1: a declared `meeting` type over the case spine, the meeting date as the case's due date, decisions as entries with a per decision link to their follow up, a type level `stepCheck`, a `creatorCategories` limit for office, and read receipts as timeline events tied to the minutes version.

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-router/`) · `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-form/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

One migration.

**Changed `case_link`** (from spec 0019): `source_event_id` uuid, nullable, `case_link_source_event_fk`: `(school_id, source_event_id) → case_event(school_id, id)`; the decision entry a follow up was made from. CHECK `case_link_source_kind`: `source_event_id is null or kind = 'created_from'`. Index `(school_id, to_case_id, source_event_id) where source_event_id is not null`. Grant unchanged (INSERT covers it).

**Changed values** (generated CHECKs): `caseTypeKeys` + `meeting`; its steps and categories; `caseEventKinds` + `minutes_read`. The `link_added` body gains `sourceEventId?`.

**Registry additions**: `creatorCategories?: Partial<Record<MemberRole, readonly string[]>>` (each list within `categories`; `validateCaseType` checks it); `stepCheck?: (state: CaseState, to: string, links: readonly CaseLinkRow[], now: Date) => CaseError | undefined` (the edge loads the links for a type that declares it).

**Type declaration**

| Field | `meeting` |
|---|---|
| steps | `planned` (new: `held`, `closed`), `held` (in progress: `closed`), `closed`, `cancelled` |
| `initialStep`, `reopenStep` | `planned`, `held` |
| `sectionRequired` | `[{ from: 'held', to: 'closed', section: 'minutes' }, { from: 'planned', to: 'closed', section: 'minutes' }]` |
| `stepCheck` | `meeting_in_future` (to `held` or `closed` before the date), `decisions_open` (to `closed` with open decisions) |
| `fields` | due `required`, severity `absent`, class `optional`, category `required` |
| `personRoles` | `reporter`, `participant` |
| `creators`, `creatorCategories` | `faglig_leder`, `deputy_lead`, `office`; `{ office: ['all_staff', 'other'] }` |
| `defaultAudience`, `defaultOwner` | `standard`; the form always sends the organiser |
| `notesReaders`, `peopleReaders` | `leader`, `owner`; `everyone` |
| `spawns` | `['follow_up']` |
| `inboxLeadersSeeNew` | `false` (spec 0019): a planned meeting is not a case for other leaders to assess |
| sections | AC-4 |

### State transitions

```
planned ──► held ──► closed      (date not in future; minutes saved; no open decisions)
   └─────────────────► closed    (same rules)
planned, held ──cancel (reason, leader)──► cancelled
closed, cancelled ──reopen (reason, leader)──► held
```
Freeze exceptions on a closed meeting: `confirmMinutesRead`, `changeAudience`, links (spec 0019), redaction.

### API surface

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `meeting` declaration (`core/cases/types/meeting.ts`) | data | | | | `validateCaseType` |
| `meetingCreate(input, ctx)` (`core/cases/flows.ts`) | pure | category, participants with statuses, date, plan, agenda items, title, class, source case? | create change with people, `plan`, agenda entries, link | `can` create with `creatorCategories` | `participant_required`, `member_not_found`, `forbidden`, `invalid_category` |
| `openDecisions(state, links)` (`core/cases/meeting.ts`) | pure | decision entries, links | the open decision chains | | |
| `changeStep` (extended) | pure | the case's links and `now` | runs `stepCheck` | | `decisions_open`, `meeting_in_future` |
| `confirmMinutesRead(case, { sectionVersion }, ctx)` | pure | | `minutes_read` or empty | participant only | `forbidden`, `stale`, `section_required` |
| `createMeeting` (server fn) | POST | AC-3's form, `sourceCaseId?` | `{ reference }` | `case.create` | as above |
| `meetingOptions` (server fn) | GET | `sourceCaseId?` | categories allowed for the actor, members, classes, `today`, prefill | `case.create` | `not_found` |
| `moveMeeting` (server fn) | POST | `caseId`, versions, `dueOn`, `plan`, `reason` | the case view | `case.update` | `reason_required`, `stale` |
| `saveMinutesAndClose` (server fn) | POST | `caseId`, versions, minutes content, `close: boolean` | the case view, or the open decisions | `case.update` | `decisions_open`, `meeting_in_future`, `stale` |
| `confirmMinutes` (server fn) | POST | `caseId`, `sectionVersion` | the case view | `case.read` then `can` | as `confirmMinutesRead` |
| `createFollowUp` (spec 0019, extended) | POST | `sourceEventId?` | | the source must be a `decisions` entry of the source meeting | `invalid_source` |
| `listMeetings` (server fn) | GET | tab, filters, `after?` | rows with participant names and read counts | `case.list` | none |
| inbox (extended) | read | | "Bekreft referat" items | | |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| create | categories offered | `categories` minus `creatorCategories[role]` limits |
| create | title default | category label, first participant's name or the date (Paraglide) |
| create | agenda default | Paraglide `meeting_agenda_<category>_<n>` |
| create | participants' status | the edge, same transaction |
| held/close | "date in future" | `due_on` against the Europe/Oslo date of `ctx.now` |
| close | open decisions | `decisions` entries (latest in each correction chain) and `case_link` rows with `source_event_id` |
| receipt | current minutes version | `case_section.version` of `minutes` |
| receipt display | per participant state | latest `minutes_read` per participant vs the current version |
| inbox receipt item | which meetings | closed meetings within 60 days where the viewer is a participant without a current receipt |
| list | "Kommende"/"Tidligere" | `stage` open and `due_on >= today` vs the rest |
| list | "Lest av x av y" | receipts at the current version / participants |
| escalate | prefill | the deviation's class and `affected` people |

### Key invariants

- A meeting always has a date, a category and at least one participant other than the organiser.
- A meeting is never held or closed before its date.
- A closed meeting has saved minutes and every decision needing follow up has one linked to it.
- A read receipt names the minutes version it confirms.
- Only leaders of the case ever see the leader note or its history.
- Office never creates a meeting outside its two categories.

### Security model

- **Visibility**: spec 0004; participants see the meeting because they are on it. The leader note follows its readers, so even an office organiser (owner) does not see it.
- **GDPR**: minutes about teachers are personal data; the hint against health data, sick leave and private matters is on every text field (F-025). Students by number only.
- **Logs**: ids and kinds only.

### Configuration required

None.

### Critical test scenarios

- Happy path: a leader plans a guidance meeting with a teacher, holds it, records two decisions (one needing follow up), creates that follow up, saves minutes and closes; the teacher confirms reading; the leader edits nothing after; the list shows "Lest av 1 av 1", verifies **AC-1**, **AC-3**, **AC-4**, **AC-8** to **AC-10**, **AC-12**.
- Close guards: closing with an open decision returns `decisions_open`; without minutes `section_required`; a future meeting `meeting_in_future`, verifies **AC-7**, **AC-9**.
- Receipts: after a reopen and a new minutes save, the earlier receipt shows "Har lest en eldre versjon" and the inbox asks again; confirming an old version returns `stale`, verifies **AC-10**.
- Privacy: an office organiser and a teacher participant never see the leader note or its events; office cannot create a guidance meeting (`forbidden`), verifies **AC-2**, **AC-5**, **AC-13**.
- Escalate: "Ta opp i møte" on a deviation creates a linked meeting with the affected teacher as participant; the teacher sees the meeting but not the deviation, verifies **AC-11**.

## Build plan

Tracer Bullet. One migration in task 1.

1. **Thin thread.** The `meeting` declaration, `creatorCategories`, migration (type, steps, categories, `minutes_read`, `case_link.source_event_id`); "Nytt møte" with category, participants, date and plan; the case page; "Møter" with "Kommende". Satisfies **AC-1** to **AC-3**, **AC-12**, **AC-13**.
2. **Sections.** Agenda with templates, decisions, minutes, the leader note. Satisfies **AC-4** to **AC-6**.
3. **Dates and closing.** "Flytt møtet", `stepCheck` with `meeting_in_future` and `openDecisions`, "Opprett tiltak" per decision with `source_event_id`, "Lagre referat og lukk". Satisfies **AC-7** to **AC-9**.
4. **Read receipts.** `confirmMinutesRead`, the page states, the inbox item. Satisfies **AC-10**.
5. **Escalate and full list.** "Ta opp i møte" on deviations, "Tidligere", the filters, "Lest av", e2e and axe at 390px. Satisfies **AC-11**, **AC-12**.

## Consequences

**Positive**:
- Every decision that needs action ends in a linked follow up before the meeting closes, which is the record an inspector asks for after guidance.
- Read receipts are proof of what was read, because they name the version.
- Meetings reuse the spine: date, owner, people, links, timeline, list.

**Negative / tradeoffs**:
- `stepCheck` is the first function in a type declaration; it must stay pure and is tested on its own.
- Using the due date as the meeting date means the overdue badge shows on a meeting held but not closed; on meetings it reads "Referat mangler" instead (a label per type).
- Minutes can only change after a reopen, so a typo fix after closing costs a reason and a new round of receipts.
- No calendar invite; participants learn about meetings from their inbox until #30.

**Neutral**:
- The administrative flag (F-025) is left out: an office organiser already owns its meetings.
- Agenda templates are fixed in code until a settings page is designed.

## Follow-up

- [ ] #30: calendar invite (.ics) on create, move and cancel, behind notification preferences.
- [ ] #26: search in the meeting list.
- [ ] Later: agenda templates per school on a settings page.
- [ ] #41 office reports: convert a report into a meeting.
