# 0020. Meetings: a meeting case type with participants, agenda, decisions that spawn follow ups, minutes with read receipts per version, and a private leader note

**Date**: 2026-10-16
**Status**: Accepted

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
- **AC-1** (type): a `meeting` case type, prefix `MØT`, label "Møte". Steps `planned` (new, "Planlagt") → `held` (in progress, "Gjennomført, referat skrives") → `closed` ("Lukket"), plus `planned` → `closed` and `cancelled` ("Avlyst"). Reopen goes to `planned` when the meeting date is after today (Europe/Oslo), otherwise to `held` (AC-7). Fields: due `required` (the meeting date, labelled "Dato"), severity `absent`, class `optional`, category `required` with `guidance` "Veiledning", `follow_up` "Oppfølging", `debrief` "Gjennomgang etter hendelse", `clarification` "Avklaring", `escalated_deviation` "Avvik tatt opp i møte", `all_staff` "Personalmøte", `other` "Annet". Person roles `reporter`, `participant`. `creators`: `faglig_leder`, `deputy_lead`, `office`. `defaultAudience`: `standard`. `defaultOwner`: `creator` (AC-2). `spawns`: `['follow_up']`. The type's labels (type, steps, categories, roles, sections) go in `labels.ts` and Paraglide, as for the other types.
- **AC-2** (who may create): the registry's `defaultOwner` widens from `'faglig_leder'` to `'faglig_leder' | 'creator'`, one shared rule: with `creator`, spec 0004's `ownerIsDefault` is true when the owner is the creator. This spec introduces it, since spec 0019 states the rule for follow ups in prose only; `meeting` declares `creator`, and `follow_up` declares `creator` too, so an office or deputy organiser owns their own meeting. The registry also gains `creatorCategories`, an optional per role list of the categories that role may create; `meeting` declares `office: ['all_staff', 'other']`. `validateCaseType` refuses a role in `creatorCategories` that is not in `creators`, or a category the type does not list; a creator not listed may create every category. The `create` access action gains `category`, so `can` enforces `creatorCategories` and a create outside it returns `forbidden`. A deputy lead who creates a meeting of any category other than `all_staff` or `other` must give a class in their area (`field_required` without one, `forbidden` outside the area), so they lead the meeting they organise. Office never gets `changeCategory` (leader only, spec 0018). A leader's `changeCategory` to a category outside the owner's `creatorCategories` returns `owner_category_mismatch` ("Ta over som ansvarlig før du endrer hva slags møte det er"), so the leader takes over ownership first and an office owner never holds a pedagogical meeting.
- **AC-3** (create): "Nytt møte" (on the "Møter" page and the inbox create menu, for creators) asks "Hva slags møte?" (required, office sees only its two), "Deltakere" (one or more active members, not the organiser: `participant_required`, "Velg minst én deltaker"), "Dato" (required, may be in the past for a meeting recorded afterwards: `meeting` does not set the registry's per type `refusePastDue` flag, which `follow_up` sets for spec 0019's `due_in_past`), "Klokkeslett" (required `HH:MM`), "Varighet" (minutes, default 60, 15 to 480), "Sted eller lenke" (optional, 1 to 200), "Formål" (optional, 1 to 500), "Klasse" (optional, but required for a deputy lead as AC-2 says), and "Tittel" (prefilled "<Hva slags> <dato>", for example "Veiledning 12.11.2026" or "Personalmøte 12.11.2026", never a participant's name; editable, with spec 0018's title hint). The agenda is prefilled from the category's template (AC-6) and editable before saving. The organiser is owner and reporter; each participant is a `participant` person. One transaction, with the form's id for repeats; the edge makes the agenda item ids, so a replay writes the same ones.
- **AC-4** (sections): `plan` (document `{ startsAt (HH:MM), durationMinutes, place?, purpose? }`, readers `everyone`, writers `leader`, `owner`); `agenda` (document `{ items: [{ id, text (1 to 500), ownerMemberId? }] }`, at most 30 items, as spec 0019's subtasks: `id` a uuid, so an item can be edited, removed or moved without changing another's identity; readers `everyone`, writers `leader`, `owner`); `decisions` (entries `{ text (1 to 2000), needsFollowUp: boolean }`, readers `everyone`, writers `leader`, `owner`; the edge makes each entry's id, so a replay writes the same one); `minutes` (document `{ summary (1 to 10000), mainPoints? (1 to 10000), conclusion? (1 to 4000) }`, readers `everyone`, writers `leader`, `owner`); `leaderNote` (document `{ text (1 to 10000) }`, readers `leader`, writers `leader`). `notesReaders`: `leader`, `owner`. `peopleReaders`: `everyone`. Every free text field, and every reason field (move, cancel, reopen, redact), carries spec 0018 AC-12's hint. A decision is corrected by a new entry (spec 0003), and a correction keeps or changes `needsFollowUp`. Saving a document section with content identical to its current version is an empty change, for every section of every type: no event and no new version, so receipts are not reset.
- **AC-5** (private leader note): `leaderNote` is read and written only by a leader of the case (the faglig leder, or the area's deputy lead when the audience is not restricted, spec 0004 AC-6). An office organiser, participants and teachers never see it, its `section_saved` events, or that it exists: `CasePageData`'s `allowed.sections` is filtered with the same `readsSection` as `caseView`, so a section the viewer cannot read has no key there.
- **AC-6** (agenda templates): each category has a starting agenda in Paraglide (`meeting_agenda_<category>_<n>`), for example guidance: "Hvordan har det gått siden sist", "Observasjoner", "Hva vi blir enige om", "Neste steg"; all staff: "Informasjon", "Saker", "Eventuelt". Templates live in code; a settings page for them is later.
- **AC-7** (date rules): the meeting date moves only with a reason (spec 0003 `due_changed`), shown as "Flytt møtet" (date, time, duration in one save: one `CaseChange` from the core flow `meetingMove`, with the due change and the `plan` save). Changing only the time or duration needs no reason and writes the `plan` save to the timeline. A meeting whose date is after today (Europe/Oslo) cannot move to `held` or `closed` (`meeting_in_future`, "Møtet er ikke holdt ennå"), and "Flytt møtet" refuses a date after today while the meeting is `held` or `closed` (`meeting_in_future`). Reopen goes to `planned` when the date is after today, otherwise to `held`; for this the registry's `reopenStep` may be a pure function of the state and today. Cancel ("Avlys møtet") needs a reason, as every cancel.
- **AC-8** (open decisions): decisions are read by a new loader `loadSectionEntries(tx, caseId, section)`, called under the case's row lock, which returns the section's entry events with their corrections and redactions. Its result goes to `stepCheck` and `openDecisions`, by four rules. Entries are grouped by chain and normalised to the chain root (the original entry's id), which links and every other reference use. When two corrections fork from the same entry, the latest by time is the current state. A chain whose latest entry is redacted counts as open, until a follow up is linked to it or a leader corrects it with a new entry. The same loader serves the read receipts (AC-11). A decision is open when its current state has `needsFollowUp` true (or is redacted) and no `case_link` of kind `created_from` points from a follow up to this meeting with `source_event_id` equal to the chain root. The linked ids come from the SECURITY DEFINER function `app_decision_linked(case_id)` (AC-9), so a viewer who cannot see a follow up still gets the right answer; the follow up's reference shows only to viewers who can see it. Each open decision shows "Opprett tiltak" to a viewer who may create a follow up from the meeting (spec 0019 AC-10: a leader of the meeting); anyone else sees the hint "Be faglig leder opprette tiltak". "Opprett tiltak" opens spec 0019's form prefilled with the decision text as description, the meeting's class, and as affected teachers the meeting's `participant` people who are active teaching members, with spec 0019's confirm line. Spec 0019's prefill becomes role aware: a deviation prefills from `affected`, a meeting from `participant`, and an `all_staff` meeting prefills no one. Saving writes the follow up and the link with `source_event_id`. A follow up later cancelled still counts as made (its own timeline says why).
- **AC-9** (one follow up per decision): `createFollowUp` with `sourceEventId` checks, under the source meeting's lock, that the event is an entry of that meeting's `decisions` section, normalises it to the chain root, and checks that no follow up is linked to that root yet; otherwise it returns `invalid_source` ("Vedtaket kan ikke få et nytt tiltak"), a new `CaseError`. The database backs each part: `case_event` gains `unique (school_id, case_id, id)`; `case_link` gets the FK `(school_id, to_case_id, source_event_id) → case_event(school_id, case_id, id)`, so the event belongs to the meeting the link points to; and a partial unique index on `(school_id, to_case_id, source_event_id) where source_event_id is not null` allows one follow up per decision. `app_decision_linked(case_id)` returns the linked `source_event_id`s of one case in the current school and nothing else (no case ids, titles or counts); it is SECURITY DEFINER with a pinned `search_path` and listed in the catalog checks.
- **AC-10** (closing): closing needs a saved `minutes` section (spec 0018's `sectionRequired`, from `held` and from `planned`) and no open decision (`decisions_open`, "Opprett tiltak for <n> vedtak før møtet lukkes"). The registry gains `stepCheck`, an optional pure function on the type that gets the state, the target step and `{ links, entries, now }` (the linked ids and the loaded entries, AC-8), and may return an error; `changeStep` runs it after `section_required` and before `reason_required`. `moveCase` and `moveWithNote` load and pass the entries and linked ids for a type that declares it. The meeting's `stepCheck` returns `meeting_in_future` for a move to `held` or `closed` before the date, and `decisions_open` for a move to `closed`. `CasePageData` carries, per allowed move, a `blocked` reason (`decisions_open`, `meeting_in_future`), so the dialog never reads the registry. "Lagre referat og lukk" runs the core flow `meetingSaveMinutes`, which checks the close against the state with the new minutes applied: when nothing blocks, it saves and closes in one change; when decisions are still open, it commits the save alone and returns the open decisions as a normal result, which the page shows.
- **AC-11** (read receipts): a new event kind `minutes_read` (body `{ sectionVersion }`, no reason, not redactable) and core action `confirmMinutesRead(case, { sectionVersion }, ctx)`. Access is a new case action `confirmMinutes` in `caseActionKeys`, for the `participant` role and allowed on a frozen case; `eventActions` maps `minutes_read` to it, and the frozen branch of `offeredActions` exempts it. A participant may confirm only when the minutes are saved and `sectionVersion` is the current one (`stale` otherwise); confirming the same version again is an empty change. The receipts are read with the loader from AC-8. The page shows, per current participant, "Lest <dato>" when their latest `minutes_read` matches the current version, "Har lest en eldre versjon" when it is older, else "Ikke lest". A participant added after the minutes were saved counts as "Ikke lest"; a removed participant's receipts stay on the timeline but are not counted.
- **AC-12** (inbox): two new inbox reasons, each with its own group and badge, from a second source query in `listInboxCases`, with the same rule in `picksCase` and `picked()` so the nav count matches. `invited` ("Invitert til møte"): a `planned` meeting where the viewer is a `participant`. `confirm_minutes` ("Bekreft referat", item "Bekreft at du har lest referatet"): a closed meeting where the viewer is a current participant who has not confirmed the current minutes version, within 60 days of the latest `closed_at`. The organiser's own planned meeting shows "Planlagt", not "vurder".
- **AC-13** (escalate a deviation): `deviation` declares `spawns: ['follow_up', 'meeting']`. On a deviation, a leader of it sees "Ta opp i møte", which opens "Nytt møte" prefilled with category `escalated_deviation`, the deviation's class and its `affected` people who are still active members as participants, each shown with "<Navn> får se møtet" before saving (spec 0019's prefill rule); saving writes the meeting and a `created_from` link (from the meeting to the deviation) with `link_added` on both. A meeting made from a `restricted` deviation is `restricted` too, and the confirm line adds "Avviket forblir skjult for deltakerne." As in spec 0019, a `link_added` or `link_removed` event shows only to a viewer who can see the other case. "Koblede saker" (spec 0019 AC-11) groups the linked cases by the other case's type.
- **AC-14** (list): a page "Møter" at `/s/<slug>/moter`, in the main navigation for every role, with tabs "Kommende" (every open meeting, oldest date first; one whose date is before today shows "Referat mangler") and "Tidligere" (closed and cancelled meetings, newest date first), 50 per page with "Vis flere", using `listCases` with a date order (keyset on `(due_on, number)`, served by a new index `(school_id, type, due_on, number)` on `case_file`). Columns: date and time, "Hva slags", "Tittel", "Deltakere" (names, "+n" after two), "Status", and for closed meetings "Lest av" (`x av y`). This is a named exception to spec 0018's spine only list: the list also reads `plan.startsAt` (readers `everyone`) and the participant names (`peopleReaders: everyone`), nothing else, and the read counts come from one batched query per page. Filters: "Hva slags", "Deltaker" (any active member, or "Meg"), "Status". A teacher sees exactly the meetings they organise or take part in, plus any `team` audience meeting (spec 0004).
- **AC-15** (permissions): spec 0004 as declared: participants read plan, agenda, decisions, minutes and the people; only the organiser (owner) and leaders write; only leaders read and write the leader note; moving the date and the steps are for leaders and the owner; cancel and reopen for leaders; a participant may only confirm reading (`confirmMinutes`). Office as organiser has owner rights on its own meetings and no leader rights.

## Decision

**Chosen option**: Option 1: a declared `meeting` type over the case spine, the meeting date as the case's due date, decisions as entries with a per decision link to their follow up, a type level `stepCheck`, a `creatorCategories` limit for office, and read receipts as timeline events tied to the minutes version.

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-router/`) · `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-form/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

One migration.

**Changed `case_event`**: `case_event_case_id_unique` `unique (school_id, case_id, id)`, the target of the FK below.

**Changed `case_link`** (from spec 0019): `source_event_id` uuid, nullable, `case_link_source_event_fk`: `(school_id, to_case_id, source_event_id) → case_event(school_id, case_id, id)`, so the event belongs to the meeting the link points to; it holds the root of the decision chain a follow up was made from. CHECK `case_link_source_kind`: `source_event_id is null or kind = 'created_from'`. Partial unique index `case_link_source_event_unique` on `(school_id, to_case_id, source_event_id) where source_event_id is not null`: one follow up per decision. Grant unchanged (INSERT covers it).

**New function** `app_decision_linked(case_id uuid) returns setof uuid`: SECURITY DEFINER, `set search_path = pg_catalog, public`, owned by the migration role, EXECUTE granted to `gront_lys_app` only. It returns the `source_event_id`s of the `created_from` links pointing to that case in the current school (`app.school_id`) and nothing else. Listed in the catalog checks with its pinned `search_path`.

**Changed `case_file`**: index `case_file_type_due_idx` on `(school_id, type, due_on, number)` for the meeting list.

**Changed values** (generated CHECKs): `caseTypeKeys` + `meeting`; its steps and categories; `caseEventKinds` + `minutes_read`; `caseActionKeys` + `confirmMinutes`. `caseEventBodySchema` gains `minutes_read` (`{ sectionVersion }`) and `link_added.sourceEventId?`. `CaseError` + `invalid_source`, `owner_category_mismatch`, `decisions_open`, `meeting_in_future`, `participant_required`. Inbox reasons + `invited`, `confirm_minutes`.

**Registry additions**: `defaultOwner: 'faglig_leder' | 'creator'` (widened; `follow_up` and `meeting` declare `creator`); `creatorCategories?: Partial<Record<MemberRole, readonly string[]>>` (each role a creator, each list within `categories`; `validateCaseType` checks both); `refusePastDue?: boolean` (`follow_up` sets it, for `due_in_past`); `reopenStep` may be `(state: CaseState, today: string) => Step`; `stepCheck?: (state: CaseState, to: string, input: { links: readonly string[], entries: SectionEntries, now: Date }) => CaseError | undefined` (the edge loads the linked ids and the entries for a type that declares it).

**Type declaration**

| Field | `meeting` |
|---|---|
| steps | `planned` (new: `held`, `closed`), `held` (in progress: `closed`), `closed`, `cancelled` |
| `initialStep`, `reopenStep` | `planned`; `planned` when the date is after today, else `held` |
| `sectionRequired` | `[{ from: 'held', to: 'closed', section: 'minutes' }, { from: 'planned', to: 'closed', section: 'minutes' }]` |
| `stepCheck` | `meeting_in_future` (to `held` or `closed` before the date), `decisions_open` (to `closed` with open decisions) |
| `fields`, `refusePastDue` | due `required`, severity `absent`, class `optional`, category `required`; not set (past dates allowed) |
| `personRoles` | `reporter`, `participant` |
| `creators`, `creatorCategories` | `faglig_leder`, `deputy_lead`, `office`; `{ office: ['all_staff', 'other'] }` |
| `defaultAudience`, `defaultOwner` | `standard` (`restricted` when made from a restricted deviation); `creator` |
| `notesReaders`, `peopleReaders` | `leader`, `owner`; `everyone` |
| `spawns` | `['follow_up']` |
| `inboxLeadersSeeNew` | `false` (spec 0019): a planned meeting is not a case for other leaders to assess |
| sections | AC-4 |

### State transitions

```
planned ──► held ──► closed      (date not in future; minutes saved; no open decisions)
   └─────────────────► closed    (same rules)
planned, held ──cancel (reason, leader)──► cancelled
closed, cancelled ──reopen (reason, leader)──► planned   (date after today)
                                          └──► held      (date today or earlier)
```
"Flytt møtet" to a date after today is refused while `held` or `closed`, so a closed meeting always reopens to `held`; a cancelled one may reopen to `planned`. Freeze exceptions on a closed meeting: `confirmMinutes`, `changeAudience`, links (spec 0019), redaction.

### API surface

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `meeting` declaration (`core/cases/types/meeting.ts`) | data | | | | `validateCaseType` |
| `validateCaseType` (extended) | pure | `creatorCategories`, `defaultOwner`, `reopenStep` | | | a `creatorCategories` role not in `creators`, an unknown category |
| `can` (extended, `core/access/`) | pure | the `create` action with `category`; `defaultOwner` | `ownerIsDefault` from `defaultOwner`; `creatorCategories`; `confirmMinutes` for participants, also when frozen | | `forbidden` |
| `allowedActions`, `offeredActions` (extended) | pure | | `allowed.sections` filtered by `readsSection`; `confirmMinutes` exempt in the frozen branch; a `blocked` reason per move | | |
| `meetingCreate(input, ctx)` (`core/cases/flows.ts`) | pure | category, participants with statuses, date, plan, agenda items with ids, title, class, source case with its audience? | create change with people, `plan`, `agenda`, link; `restricted` from a restricted source | `can` create with `category` | `participant_required`, `member_not_found`, `forbidden`, `invalid_category`, `field_required` (a deputy's class) |
| `meetingMove(case, { dueOn, plan, reason? }, ctx)` (`core/cases/flows.ts`) | pure | | one `CaseChange`: `due_changed` (when the date changes) and the `plan` save | leader or owner | `reason_required` (date changed), `meeting_in_future` (`held` or closed), `stale` |
| `meetingSaveMinutes(case, { minutes, close }, { links, entries }, ctx)` (`core/cases/flows.ts`) | pure | | the save, plus the close when nothing blocks on the state with the new minutes; else the save and the open decisions | leader or owner | `meeting_in_future`, `stale` |
| `openDecisions(entries, links)` (`core/cases/meeting.ts`) | pure | `decisions` entries from `loadSectionEntries`, linked ids | the open chains by root id | | |
| `changeStep` (extended) | pure | `{ links, entries, now }` | runs `stepCheck`; reopen through `reopenStep` | | `decisions_open`, `meeting_in_future` |
| `changeCategory` (extended) | pure | the owner's role | | | `owner_category_mismatch` |
| `saveSection` (extended, every type) | pure | | empty change when the content equals the current version | | |
| `confirmMinutesRead(case, { sectionVersion }, ctx)` | pure | the receipts from `loadSectionEntries` | `minutes_read` or empty | `confirmMinutes` | `forbidden`, `stale`, `section_required` |
| `loadSectionEntries(tx, caseId, section)` (`packages/db`, new) | read | | the section's entry events, corrections and redactions and, for `minutes`, the `minutes_read` events; passed only to core and `caseView`, never to the client directly | under the row lock, RLS | none |
| `app_decision_linked(case_id)` (SQL, new) | read | | linked `source_event_id`s only | SECURITY DEFINER, current school | none |
| `createMeeting` (server fn) | POST | AC-3's form, `sourceCaseId?` | `{ reference }` | `case.create` | as above |
| `meetingOptions` (server fn) | GET | `sourceCaseId?` | categories allowed for the actor, members, classes, `today`, prefill, the source's audience | `case.create` | `not_found` |
| `moveMeeting` (server fn) | POST | `caseId`, versions, `dueOn`, `plan`, `reason?` | the case view | `case.update` | `reason_required`, `meeting_in_future`, `stale` |
| `saveMinutesAndClose` (server fn) | POST | `caseId`, versions, minutes content, `close: boolean` | `{ view, openDecisions }` (empty when closed or not asked) | `case.update` | `meeting_in_future`, `section_required`, `stale` |
| `moveCase`, `moveWithNote` (existing, extended) | POST | | load and pass the entries and linked ids for a type with `stepCheck` | | `decisions_open`, `meeting_in_future` |
| `confirmMinutes` (server fn) | POST | `caseId`, `sectionVersion` | the case view | `case.read` then `can` | as `confirmMinutesRead` |
| `createFollowUp` (spec 0019, extended) | POST | `sourceEventId?` | | the event is a `decisions` entry of the source meeting, normalised to its root, with no follow up yet, checked under the source lock | `invalid_source` |
| `followUpOptions` (spec 0019, extended) | GET | | the prefill from the source type's role (`affected` or `participant`; none for `all_staff`) | | |
| `listMeetings` (server fn) | GET | tab, filters, `after?` (`due_on`, `number`) | rows with `plan.startsAt`, participant names and read counts (one batched query per page) | `case.list` | none |
| inbox `listInboxCases`, `picksCase`, `picked()` (extended) | read | | `invited` and `confirm_minutes` rows from a second source query | | |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| create | categories offered | `categories`, limited by `creatorCategories[role]` when the role has a list |
| create | title default | category label and the date (Paraglide), never a name |
| create | agenda default | Paraglide `meeting_agenda_<category>_<n>` |
| create | agenda item and decision entry ids | the edge, kept for replays |
| create | participants' status | the edge, same transaction |
| create from a deviation | audience | the deviation's audience: `restricted` stays `restricted` |
| held/close | "date in future" | `due_on` against the Europe/Oslo date of `ctx.now` |
| reopen | target step | `reopenStep` with today in Europe/Oslo |
| close | open decisions | `loadSectionEntries` under the row lock (the latest correction by time per chain root; a redacted latest entry counts as open) and `app_decision_linked` |
| create follow up | prefilled teachers | the source type's role: `affected` on deviations, `participant` on meetings, none on `all_staff` |
| receipt | current minutes version | `case_section.version` of `minutes` |
| receipt display | per participant state | latest `minutes_read` per current participant (from `loadSectionEntries`) vs the current version |
| inbox receipt item | which meetings | closed meetings within 60 days of the latest `closed_at` where the viewer is a current participant without a current receipt |
| inbox invite item | which meetings | `planned` meetings where the viewer is a `participant` |
| list | "Kommende"/"Tidligere" | `stage` open vs closed or cancelled; "Referat mangler" when open and `due_on` before today |
| list | time and participants | `plan.startsAt` and the `participant` names (readers `everyone`) |
| list | "Lest av x av y" | one batched query per page: current participants with a receipt at the current version / current participants |
| escalate | prefill | the deviation's class, audience and `affected` people |

### Key invariants

- A meeting always has a date, a category and at least one participant other than the organiser.
- A meeting is never held or closed before its date, and a held or closed meeting never has a future date.
- A closed meeting has saved minutes and every decision needing follow up has one linked to it.
- A decision has at most one follow up, and the link's `source_event_id` is a decision chain root on the meeting it points to.
- A read receipt names the minutes version it confirms; saving unchanged minutes never resets receipts.
- Only leaders of the case ever see the leader note, its history, or that it exists.
- Office never creates a meeting outside its two categories, and never owns a meeting of another category.
- Section content and events read by a new loader reach a viewer only through `caseView`; the list's only exception is `plan.startsAt` and the participant names.

### Security model

- **Visibility**: spec 0004; participants see the meeting because they are on it. The leader note follows its readers, so even an office organiser (owner) does not see it, and `allowed.sections` names only readable sections. A meeting made from a restricted deviation is restricted.
- **Open decisions**: `app_decision_linked` bypasses RLS to return event ids only, for one case in the current school, with a pinned `search_path`; nothing about the follow up itself leaks.
- **GDPR**: minutes about teachers are personal data; the hint against health data, sick leave and private matters is on every text and reason field (F-025). Students by number only. The title default carries no name.
- **Logs**: ids and kinds only.

### Configuration required

None.

### Critical test scenarios

- Happy path: a leader plans a guidance meeting with a teacher, holds it, records two decisions (one needing follow up), creates that follow up, saves minutes and closes; the teacher confirms reading; the leader edits nothing after; the list shows "Lest av 1 av 1", verifies **AC-1**, **AC-3**, **AC-4**, **AC-8** to **AC-11**, **AC-14**.
- Close guards: closing with an open decision returns `decisions_open`; without minutes `section_required`; a future meeting `meeting_in_future`; "Lagre referat og lukk" on a meeting with no minutes yet and no open decision closes in one change, and with an open decision saves and returns the open decisions, verifies **AC-7**, **AC-10**.
- Decision chains: a correction that clears `needsFollowUp` closes the decision; two forked corrections resolve to the latest by time; a redacted latest entry counts as open; a follow up from a corrected entry links to the root; a second follow up for the same decision returns `invalid_source`, and so does an event from another case or another section; an office organiser sees a decision as settled when a leader made its follow up, without seeing the follow up, verifies **AC-8**, **AC-9**.
- Dates and reopen: reopening a cancelled future meeting goes to `planned`, a closed one to `held`; "Flytt møtet" to a future date while `held` returns `meeting_in_future`; changing only the time needs no reason and shows on the timeline; a meeting recorded with a past date is allowed, verifies **AC-1**, **AC-7**.
- Receipts: after a reopen and a new minutes save, the earlier receipt shows "Har lest en eldre versjon" and the inbox asks again; saving unchanged minutes keeps the receipts; confirming an old version returns `stale`; confirming on a closed meeting works; a participant added after the minutes shows "Ikke lest", and a removed one is not counted, verifies **AC-4**, **AC-11**, **AC-12**.
- Inbox: a participant sees "Invitert til møte" for a planned meeting; the organiser sees "Planlagt"; the confirm item disappears 60 days after the latest close; the nav count matches the list, verifies **AC-12**.
- Privacy: an office organiser and a teacher participant never see the leader note, its events, or a `leaderNote` key in `allowed.sections`; office cannot create a guidance meeting (`forbidden`); a leader changing an office meeting to guidance gets `owner_category_mismatch`; the list returns no section content except `plan.startsAt`, verifies **AC-2**, **AC-5**, **AC-14**, **AC-15**.
- Organisers: office and a deputy lead create meetings they own (`defaultOwner: 'creator'`); a deputy creating a guidance meeting without a class gets `field_required`; on a deputy's `all_staff` meeting with no class, an open decision shows "Be faglig leder opprette tiltak" to the deputy and the faglig leder creates the follow up; a follow up still accepts its creator as owner, verifies **AC-2**, **AC-3**, **AC-8**.
- Escalate: "Ta opp i møte" on a deviation creates a linked meeting with the affected teacher as participant; the teacher sees the meeting but not the deviation; from a restricted deviation the meeting is restricted; "Koblede saker" groups by type, verifies **AC-13**.

## Build plan

Tracer Bullet. One migration in task 1.

1. **Thin thread.** The `meeting` declaration and its labels in `labels.ts` and Paraglide; `defaultOwner: 'creator'` (also on `follow_up`), `creatorCategories` with `category` on the create action, `refusePastDue`, the deputy's class rule; migration (type, steps, categories, `minutes_read`, `confirmMinutes`, the `case_event` unique key, `case_link.source_event_id` with its FK and partial unique index, `app_decision_linked` and its catalog check, the list index); "Nytt møte" with category, participants, date and plan; the case page; "Møter" with "Kommende" and the "Referat mangler" label. Satisfies **AC-1** to **AC-3**, **AC-14**, **AC-15**.
2. **Sections.** Agenda as a document with templates and edge made ids, decisions, minutes, the leader note; `allowed.sections` filtered by `readsSection`; an empty change on an unchanged save for every section; the hint on every text and reason field. Satisfies **AC-4** to **AC-6**.
3. **Dates and closing.** `meetingMove` and "Flytt møtet", `reopenStep` as a function, `loadSectionEntries`, `stepCheck` with `meeting_in_future` and `openDecisions`, `blocked` in `CasePageData`, "Opprett tiltak" per decision with `source_event_id` and `invalid_source`, the role aware prefill, "Be faglig leder opprette tiltak", `meetingSaveMinutes` and "Lagre referat og lukk", `owner_category_mismatch` in `changeCategory`. Satisfies **AC-7** to **AC-10**.
4. **Read receipts and inbox.** `confirmMinutes` in `can`, `eventActions` and `offeredActions`, `confirmMinutesRead`, `minutes_read` in `caseEventBodySchema`, the page states, the `invited` and `confirm_minutes` inbox reasons. Satisfies **AC-11**, **AC-12**.
5. **Escalate and full list.** "Ta opp i møte" on deviations with the restricted audience rule, "Koblede saker" by type, "Tidligere", the filters, "Lest av" with the batched count, e2e and axe at 390px. Satisfies **AC-13**, **AC-14**.

## Consequences

**Positive**:
- Every decision that needs action ends in a linked follow up before the meeting closes, which is the record an inspector asks for after guidance.
- Read receipts are proof of what was read, because they name the version.
- Meetings reuse the spine: date, owner, people, links, timeline, list.
- `defaultOwner: 'creator'` is one registry rule that follow ups and meetings share, instead of a special case in `ownerIsDefault`.

**Negative / tradeoffs**:
- `stepCheck` is the first function in a type declaration, and `reopenStep` may now be one too; both must stay pure and are tested on their own.
- `stepCheck` needs data the case load does not carry, so every move on a meeting loads the decision entries under the row lock.
- `app_decision_linked` is a SECURITY DEFINER function, which bypasses RLS by design; it returns ids only, and is pinned and checked in the catalog.
- The meeting list reads `plan.startsAt` and participant names, a named exception to spec 0018's spine only list.
- Using the due date as the meeting date means the overdue badge would show on a meeting held but not closed; on meetings it reads "Referat mangler" instead (a label per type).
- Minutes can only change after a reopen, so a typo fix after closing costs a reason and a new round of receipts.
- A deputy lead must give a class for a pedagogical meeting, and decisions on a meeting without a class need the faglig leder to create their follow ups.
- No calendar invite; participants learn about meetings from their inbox until #30.

**Neutral**:
- The administrative flag (F-025) is left out: an office organiser already owns its meetings.
- Agenda templates are fixed in code until a settings page is designed.

## Follow-up

- [ ] #30: calendar invite (.ics) on create, move and cancel, behind notification preferences.
- [ ] #26: search in the meeting list.
- [ ] Later: agenda templates per school on a settings page.
- [ ] #41 office reports: convert a report into a meeting.
