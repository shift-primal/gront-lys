# 0019. Follow ups: a follow up case type with a named controller, case links, and "create a follow up" from another case

**Date**: 2026-10-16
**Status**: Accepted

## Summary

A follow up (tiltak) is a case with an owner and a deadline: the work someone must do after a deviation, a meeting or an observation. The faglig leder or a deputy lead creates it, on its own or from another case, and the two cases are linked both ways. The owner works it through its steps with subtasks and progress notes, and can send it to a named controller who checks the work and closes it or sends it back. Teachers it concerns see it, moving the deadline needs a reason, and a "Tiltak" page lists follow ups by owner, status and due date. This spec also builds the case link table that spec 0003 designed, which meetings (#22) and later types reuse.

Builds on [spec 0018](../0018-general-deviations/index.md) (the shared `category` column, `listCases`, the section and person server functions); build it after #19.

## Requirements

**User stories**:
- As a faglig leder, I want to give a concrete action to a named person with a deadline, so that what a deviation or meeting concluded actually gets done.
- As a faglig leder, I want a follow up made from a deviation to stay linked to it, so that an inspector sees the line from what went wrong to what was done.
- As the owner of a follow up, I want to break it into subtasks and log progress, and send it to someone who checks it, so that "done" means verified.
- As a teacher a follow up concerns, I want to see what is planned for me and when.
- As a faglig leder, I want to see every follow up by owner, status and deadline, with overdue ones marked, so that nothing slips.

**Acceptance criteria** (the contract):
- **AC-1** (type): a `follow_up` case type with prefix `TIL`, steps `open` (new) → `in_progress` (in progress) → `for_control` (in progress) → `closed`, plus `open` → `closed`, `in_progress` → `closed`, `for_control` → `in_progress` ("send back"), and `cancelled`; reopen to `in_progress`. Fields: due `required`, severity `optional` (labelled "Prioritet" on follow ups: "Lav", "Middels", "Høy", "Kritisk"), class `optional`, category `optional` (spec 0018) with `training_guidance` "Opplæring eller veiledning", `process_change` "Endring i rutine", `documentation` "Dokumentasjon", `equipment` "Teknisk eller utstyr", `other` "Annet". Person roles `reporter`, `affected`, `controller` (new in `casePersonRoles`). `creators`: `faglig_leder`, `deputy_lead`. `defaultAudience`: `standard`. Labels: "Tiltak", steps "Åpen", "Under arbeid", "Til kontroll", "Lukket", "Avbrutt".
- **AC-2** (create): "Nytt tiltak" (on the "Tiltak" page and in the inbox's create menu, for creators only) asks "Tittel" (with spec 0018's title hint), "Ansvarlig" (required, any active member, default the creator), "Frist" (required date, not before today: `due_in_past`, "Fristen kan ikke være før i dag"), and under "Flere detaljer": "Beskrivelse", "Hva slags", "Prioritet", "Klasse", "Gjelder lærere" (any number of active teaching members, AC-6 of spec 0018), and "Når ble behovet oppdaget?" (date, not after today). The owner defaults to the creator, and for follow ups the creator counts as the default owner in spec 0004's `ownerIsDefault`, so a deputy lead may create a follow up they own with no class. An owner other than the creator follows spec 0004 AC-8 (the creator must lead the chosen class, or be the faglig leder). `due_in_past` is a new `CaseError`, checked on create only against the Oslo date of `ctx.now`; a later move to a past date with a reason is allowed (spec 0003). "Ansvarlig" is never left empty, and the creator is the case's `reporter` (spec 0004 AC-8). The case, the reporter, each affected teacher (`person_added`) and the description are written in one transaction, with the form's id for repeats (spec 0003 AC-11).
- **AC-3** (sections): `description` (document `{ text (1 to 10000), foundOn? }`), `subtasks` (document `{ items: [{ id, text (1 to 200), dueOn?, doneOn? }] }`, at most 30, `id` a uuid made by the form so ticking one item never rewrites another's identity), `progress` (entries `{ text (1 to 4000) }`). Readers of all three: `leader`, `owner`, `affected`, `controller`. Writers: `description` and `subtasks` `leader`, `owner`; `progress` `leader`, `owner`, `controller`. `notesReaders`: `leader`, `owner`. `peopleReaders`: `leader`, `owner`, `controller`, so teachers do not see who else a follow up concerns; an affected teacher still sees the case and that it concerns them. A creator who is neither owner nor leader of the case keeps only the spine (spec 0004), as on every type. Every free text field carries spec 0018 AC-12's hint.
- **AC-4** (subtasks): the owner ticks a subtask ("Ferdig"), which sets `doneOn` to today (Europe/Oslo, from the server) and saves the section; unticking clears it. Each tick is a whole-section save with `expectedSectionVersion` (`stale` when someone else saved first); ticking an item that is already done is an empty change. Only `leader` and `owner` write subtasks, so the controller cannot tick. The list may shrink and be reordered; `doneOn` comes from `ctx.now`, never from the client. A subtask's `dueOn` is optional and shows "Forfalt" when past and not done. Subtasks are a checklist only: open subtasks never block a step.
- **AC-5** (deadline): moving or clearing the due date needs a reason (spec 0003 AC-5); clearing is refused (`field_required`). The page shows the deadline with spec 0007's badges (overdue, due within a week).
- **AC-6** (control): "Send til kontroll" (owner or leader, from `in_progress`) asks for "Kontrollør" (required, an active member except the owner: `controller_is_owner`, "Den ansvarlige kan ikke kontrollere sitt eget tiltak"); in one change it adds that member as `controller` and moves to `for_control`. It is the only way into `for_control`: the type's `next` for `in_progress` does not list it for the generic "Neste steg", and `moveCase` to `for_control` returns `invalid_transition`. `controller` is set only by `sendToControl`: `changeCasePerson` and `addPerson` refuse that role (`forbidden`), `changeOwner` to the current controller returns `controller_is_owner`, and removing the controller in `for_control` is refused. "Send tilbake" (to `in_progress`, reason required, "Hva må gjøres?") and closing remove the controller (`person_removed`) in the same change, so a later send to control always picks one afresh. From `for_control`, only the controller or a leader of the case may move: "Godkjenn og lukk" (to `closed`) or "Send tilbake". The registry gains `stepMovers`, per step the audiences who may move out of it (`for_control`: `leader`, `controller`). `CaseTarget` and `caseTarget()` gain `step`; at a step listed in `stepMovers` that list replaces spec 0004's leader-or-owner rule for `changeStep` (cancel and reopen stay leaders only). `offeredActions` filters the offered steps by the same rule, so the owner is not offered "Lukk" or "Send tilbake" in `for_control`, and `canChange` applies it to `step_changed` and `closed`. `validateCaseType` refuses an unknown step or audience. The 0004 role matrix tests it.
- **AC-7** (close without control): the owner or a leader may close from `open` or `in_progress` directly ("Lukk"); control is optional. Cancel and reopen follow spec 0003 (leaders, reason).
- **AC-8** (inbox): a follow up appears in its owner's inbox while open (as every owned case does). In `for_control` it also appears in the controller's inbox with a new reason `for_control` ("Til kontroll", its own badge and group). `InboxCase` gains `viewerRoles` (the viewer's `case_person` roles on the case), loaded in `listInboxCases` by an exists-subquery on `case_person` with a new index `(school_id, member_id, role)`; `picksCase` adds the rule "open case whose current step lists in `stepMovers` a person role the viewer holds", and a case shows once per viewer (the first matching reason wins). The nav count uses the same `picked()`. The registry gains `inboxLeadersSeeNew` (default `true`); `follow_up` sets it `false`, so an `open` follow up owned by someone else does not land in other leaders' inboxes as "vurder". The owner is not notified by email (that is #30); the inbox is the notice.
- **AC-9** (case links): `case_link` is migrated as spec 0003 designed it: `from_case_id`, `to_case_id` (composite FKs to `case_file`), `kind` (`created_from`, `related`), `unique (school_id, from_case_id, to_case_id)`, CHECK `from_case_id <> to_case_id`, forced RLS, the open school rules, and restrictive visibility policies for SELECT, INSERT and DELETE that need both cases visible (`exists` on `case_file` for each end, as spec 0004 does for child tables), so a guessed id of a hidden case fails as `not_found`, not as an FK error. The DELETE policy also needs `kind = 'related'` (#27 adds removal). `case_link` joins the catalog's `requiredRestrictivePolicies` and `tablesAppMayDelete`. `link_added` and `link_removed` join `caseEventKinds` (body `{ caseId, kind }`), written on both cases in the same transaction. Linking is a new case action `link` in `caseActionKeys` (leader or owner of the case, no frozen check), and `eventActions` maps `link_added` and `link_removed` to it, so linking is allowed on a closed or cancelled case because it adds a pointer, not content. `caseView` shows a `link_added` or `link_removed` event only when the viewer can see the other case (checked against `listCaseLinks`); otherwise the event is dropped. The 0004 view tests cover it.
- **AC-10** (create from a case): a case type declares `spawns` (the types that can be created from it). `deviation` gets `spawns: ['follow_up']`. On a deviation the viewer can see, a member who may create a follow up and is a leader of that deviation (`isCaseLeader`; an owner who is not a leader is refused) sees "Opprett tiltak" in the conclusion section and in "Flere valg", shown by a `canSpawn` flag in `CasePageData` derived from `can` (the page never reads the registry). It opens AC-2's form prefilled with the deviation's class and, as affected teachers, its current `affected` people who are active teaching members (read under the creator's RLS), each with spec 0018's confirm line "<Navn> får se saken"; a role change after the prefill gives `member_not_found` as usual. The title is empty with the hint. Saving creates the follow up and a `created_from` link (from the follow up to the deviation) in one transaction, with `link_added` on both. Error order: a hidden source gives `not_found`, then `forbidden`, then `cannot_spawn`. `validateCaseType` refuses an unknown type or the type itself in `spawns`.
- **AC-11** (links on the page): every case page shows "Koblede saker" listing linked cases the viewer can see (reference, type, title, status), "Laget fra" for the source and "Tiltak laget herfra" for the follow ups. A link to a case the viewer cannot see is not shown, and no page, list or inbox ever shows a link count. "Tiltak laget herfra" lists `created_from` links pointing to this case; "Laget fra" lists those from it.
- **AC-12** (list): a page "Tiltak" at `/s/<slug>/tiltak`, in the main navigation for every role, using spec 0018's `listCases` (newest first by number, 50 per page, "Vis flere"). Columns: reference, "Tittel", "Klasse", "Prioritet", "Ansvarlig", "Frist" (with the overdue badge), "Status". Filters (URL search params, Zod, defaults on bad values): "Ansvarlig" ("Meg", any active member, "Alle"), "Gjelder" (`involving=meg`: the viewer is owner, affected or controller); the default is "Alle" for leaders and "Gjelder meg" for everyone else, so a teacher sees the follow ups that concern them, "Status" (spec 0018 AC-14's stage choices plus `for_control` "Til kontroll"), "Frist" (`overdue` "Forfalt", `week` "Neste 7 dager", `all` "Alle"; the first two only count open follow ups), "Hva slags". Three preset links above the filters: "Forfalt" (`?frist=overdue`), "Mine" (`?ansvarlig=meg`), "Til kontroll" (`?status=for_control&kontroll=meg` for non-leaders, `?status=for_control` for leaders, who see every one).
- **AC-13** (permissions): follow ups follow spec 0004: visibility by owner, people (affected, controller, reporter) and audience; spine changes for leaders and the owner; `changeCategory`, severity, owner and class for leaders. A controller has the case's read access and writes only `progress` and their two moves; an affected teacher reads and writes nothing else (no notes, no moves). Office can own and control follow ups ("A follow up for office staff needs no class", F-028).

## Decision

**Chosen option**: Option 1: a declared `follow_up` type with a `controller` person role, `step` on `CaseTarget` and two small registry rules (`stepMovers`, `inboxLeadersSeeNew`), plus the `case_link` table from spec 0003 and a declared `spawns` list for "create from".

**Implementation skills**: `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-router/`) · `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-form/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

One migration.

**New table `case_link`** (`schoolTable`: `id`, `school_id`, standard columns, forced RLS, app policy, open school policies, touch trigger)

| Column | Type | Null | Notes |
|---|---|---|---|
| `from_case_id` | uuid | no | `case_link_from_fk`: `(school_id, from_case_id) → case_file(school_id, id)` |
| `to_case_id` | uuid | no | `case_link_to_fk`: `(school_id, to_case_id) → case_file(school_id, id)` |
| `kind` | text | no | CHECK from `caseLinkKinds` (`created_from`, `related`) |

Keys: `case_link_unique` `unique (school_id, from_case_id, to_case_id)`; CHECK `case_link_not_self` `from_case_id <> to_case_id`; index `(school_id, to_case_id)` for reading links both ways. `related` is stored once and read both ways (#27). Restrictive policies `case_link_app_visible_select`, `_insert` and `_delete`: both ends visible; `_delete` also `kind = 'related'`. Grants for `gront_lys_app`: SELECT, INSERT, DELETE; no UPDATE. No platform grant. Listed in the catalog's `requiredRestrictivePolicies` and `tablesAppMayDelete`. New index `case_person (school_id, member_id, role)` for the inbox rule. The purge order (Deferred) gains `case_link` before `case_file`.

**Changed values** (generated CHECKs change): `caseTypeKeys` + `follow_up`; `caseTypeSteps` + its triples; `caseTypeCategories` + its pairs; `casePersonRoles` + `controller`; `caseEventKinds` + `link_added`, `link_removed` (body `{ caseId, kind }`, no reason, not redactable); `caseActionKeys` + `link`. Link events do not bump the case `version`.

**Type declaration**

| Field | `follow_up` |
|---|---|
| steps | `open` (new: `in_progress`, `closed`), `in_progress` (in progress: `closed`; `for_control` only through `sendToControl`), `for_control` (in progress: `in_progress`, `closed`), `closed`, `cancelled` |
| `initialStep`, `reopenStep` | `open`, `in_progress` |
| `reasonRequired` | `[{ from: 'for_control', to: 'in_progress' }]` |
| `stepMovers` (new) | `{ for_control: ['leader', 'controller'] }` |
| `inboxLeadersSeeNew` (new) | `false` |
| `fields` | severity `optional`, class `optional`, due `required`, category `optional` |
| `categories` | AC-1 |
| `personRoles` | `reporter`, `affected`, `controller` |
| `creators`, `defaultAudience`, `defaultOwner` | `faglig_leder`, `deputy_lead`; `standard`; the creator (the form always sends an owner, and `ownerIsDefault` treats the creator as the default) |
| `notesReaders`, `peopleReaders` | `leader`, `owner`; `leader`, `owner`, `controller` |
| `spawns` (new) | `[]` (`deviation` gets `['follow_up']`) |
| sections | AC-3 |

`for_control` → `in_progress` moves within one stage, which spec 0003's "stages only move forward" allows.

### State transitions

```
open ──► in_progress ──send to control──► for_control ──► closed (controller removed)
 │          │   ▲                            │
 │          │   └─send back─────────────────┘ (reason; controller or leader; controller removed)
 └──────────┴──────────────────► closed (owner or leader)
open, in_progress, for_control ──cancel (reason, leader)──► cancelled
closed, cancelled ──reopen (reason, leader)──► in_progress
```

### API surface

| Function (location) | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `followUp` declaration (`core/cases/types/follow-up.ts`) | data | | | | `validateCaseType` |
| `validateCaseType` (extended) | pure | `stepMovers`, `spawns` | | | unknown step, role, audience or type; self spawn |
| `changeStep` (extended) | pure | as 0003 | from `for_control`, also `person_removed` for the controller | | `invalid_transition` into `for_control` |
| `can`, `offeredActions`, `canChange` (extended, `core/access/`) | pure | `CaseTarget` with `step` | at a `stepMovers` step, those audiences replace leader-or-owner for `changeStep`; `link` action; `controller` refused for `addPerson` | | `forbidden` |
| `caseView` (extended) | pure | the visible links | drops `link_added`/`link_removed` whose other case is hidden | | |
| `changeOwner`, `removePerson` (extended) | pure | | | | `controller_is_owner`; `forbidden` for the controller in `for_control` |
| `sendToControl(case, { expectedVersion, controllerMemberId, controller: { status }, reason? }, ctx)` (`core/cases/flows.ts`) | pure | | one change: `person_added` (none when the member is already controller), `step_changed` | owner or leader | `controller_is_owner`, `member_not_found` (not active), `invalid_transition` |
| `followUpCreate(input, ctx)` (`core/cases/flows.ts`) | pure | title, owner, due, optional fields, affected ids with statuses, the source's full `CaseTarget` and type | the create change with people, description and, from a source, `links` (the link and both `link_added` events) | `isCaseLeader` on the source | `forbidden`, `cannot_spawn`, `due_in_past`, `date_in_future`, `member_not_found` |
| `createCaseRecord` (extended) | write | the change's `links` | order: lock and load the source (`not_found` if hidden), run the core checks, allocate the number, insert the case (no `RETURNING`), then the people, sections, link and events; a refusal takes no number; a replayed create skips the link | `assertActor` on both cases' events | `not_found` |
| `writeCaseLink(tx, { from, to, kind })` (`packages/db/src/case-links.ts`) | write | | the link row and both events; on create only the source is locked (the new case is born in the transaction); for `related` (#27) both cases are locked in id order under RLS | inside `withSchool` | `not_found` |
| `listCaseLinks(tx, { caseId })` | read | | one query joining `case_file` under RLS: kind, direction, the other case's reference, type, title, step, stage | RLS | none |
| `createFollowUp` (server fn) | POST | AC-2's form, `sourceCaseId?` | `{ reference }` | `case.create`, then `can` for the create and, with a source, `isCaseLeader` on the source | as above, `forbidden` |
| `followUpOptions` (server fn) | GET | `sourceCaseId?` | members, teaching members, classes, `today`, the prefill from the source | `case.create` | `not_found` |
| `sendFollowUpToControl` (server fn) | POST | `caseId`, `expectedVersion`, `seenEventId?`, `controllerMemberId` | the case view | `case.update` | as `sendToControl`, `stale` |
| `moveCase` (existing) | POST | send back and close | | `stepMovers` via `can` | `reason_required`, `forbidden`, `invalid_transition` to `for_control` |
| `listFollowUps` (server fn) | GET | AC-12's filters, `after?` | rows | `case.list` | none |
| `listCases` (spec 0018, extended) | read | owner filter, involving filter, controller filter, due filter on open stages (`overdue`: `due_on` before today; `week`: today to today + 7), step filter | | RLS | |
| inbox `picksCase` and `listInboxCases` (extended) | read | `viewerRoles`, `inboxLeadersSeeNew` | `for_control` rows | | |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| create | today (due, found on) | Europe/Oslo date of `ctx.now`; `followUpOptions.today` for defaults |
| create | owner options | `activeMembers`; teaching members from spec 0018's `activeTeachingMembers` |
| create | owner's and affected members' status | read by the edge in the transaction (`owner: { status }` pattern) |
| create from | prefill class and affected | the source case's `class_code` and its `affected` `case_person` rows that are active teaching members, read under the creator's RLS |
| create from | may spawn | the source type's `spawns` |
| create from | creator leads the source | `isCaseLeader(actor, caseTarget(source))` on the full target (audience, area, owner, people) |
| page | "Opprett tiltak" shown | `canSpawn` in `CasePageData`, from `can` |
| send to control | controller status | the edge, same transaction |
| moves out of `for_control` | who may | `stepMovers` against `caseTarget` people |
| subtask done | `doneOn` | the server's Oslo date |
| list | overdue, due within 7 days | `due_on` against today in Europe/Oslo, in SQL with today as a parameter |
| list | "Meg" | `scope.memberId` |
| links | other case's reference and title | `case_file` under RLS, `caseReference` |
| inbox | controller rows | `viewerRoles` from `case_person`, against the registry's `(type, step, role)` set from `stepMovers`, passed as parameters |
| links on events | readable | the other case is in the viewer's `listCaseLinks` |

### Key invariants

- A follow up always has a deadline and an owner.
- A follow up in `for_control` always has exactly one active `controller`, who is not the owner; outside `for_control` it has none.
- Only `sendToControl` enters `for_control` and sets a controller.
- Only the controller or a leader moves a follow up out of control.
- A link exists only between two cases of the same school, never to itself, and is shown only to someone who sees both ends.
- Creating from a case writes the link and both events in the same transaction as the case.

### Security model

- **Visibility**: spec 0004 unchanged; affected and controller people see the case because they are on it. Links add no access: a follow up made from a restricted deviation does not let its affected teachers see the deviation, and the link is hidden from them.
- **Who may**: AC-13. Creating is for leaders; creating from a case also needs leading the source.
- **GDPR**: follow ups hold work tasks about named teachers. Same minimisation as spec 0018: no health data, students by reference, the hint on every text field.
- **Logs**: ids and kinds only.

### Configuration required

None.

### Critical test scenarios

- Happy path: a leader creates a follow up from a deviation's conclusion with two affected teachers; the owner adds subtasks, logs progress and sends it to a controller; the controller approves and closes; both cases show the link; the teachers see the follow up but not the deviation, verifies **AC-1** to **AC-4**, **AC-6**, **AC-9** to **AC-11**.
- Control rules: the owner cannot close from `for_control` (`forbidden`); send back without a reason returns `reason_required`; sending to control with the owner as controller returns `controller_is_owner`; a raw `moveCase` to `for_control` returns `invalid_transition`; send back removes the controller; `changeOwner` to the controller returns `controller_is_owner`; adding a `controller` through `changeCasePerson` is `forbidden`; the owner is not offered "Lukk" in `for_control`, verifies **AC-6**.
- Deadline: moving the due date without a reason returns `reason_required`; clearing it returns `field_required`; a past due date at create returns `due_in_past`, verifies **AC-2**, **AC-5**.
- Links: a link row between schools is rejected by the FK; a viewer who sees only one end sees no link; linking on a closed deviation works; a deviation's reporter does not see the `link_added` event; a guessed id of a hidden case returns `not_found`; a refused create from a source takes no number and a replay writes no second link, verifies **AC-9** to **AC-11**.
- Permissions: a teacher cannot create a follow up; an affected teacher cannot write progress; a controller can write progress but not tick subtasks; an affected teacher does not see the other affected teachers; a deputy lead creates a follow up they own with no class, verifies **AC-2**, **AC-4**, **AC-13**.
- Inbox and list: the controller sees "Til kontroll" in their inbox; another leader's inbox does not show an `open` follow up; a teacher's default Tiltak page shows the follow ups that concern them; "Forfalt" lists exactly the open follow ups due before today in Oslo, verifies **AC-8**, **AC-12**.

## Build plan

Tracer Bullet. One migration in task 1.

1. **Thin thread.** The `follow_up` declaration, `controller` role, `step` on `CaseTarget`, `stepMovers` in `can`, `offeredActions` and `validateCaseType`; migration (type, steps, categories, role, event kinds, `case_link`); "Nytt tiltak" with title, owner, due; the case page reusing the deviation page's shell; "Tiltak" list with the default filter. Satisfies **AC-1**, **AC-2**, **AC-5**, **AC-12**, **AC-13**.
2. **Sections.** Description, subtasks with ticking, progress entries through spec 0018's section and entry server functions. Satisfies **AC-3**, **AC-4**.
3. **Control.** `sendToControl`, the two moves out of control, the inbox rule. Satisfies **AC-6**, **AC-7**, **AC-8**.
4. **Links and create from.** `writeCaseLink`, `listCaseLinks`, `spawns`, "Opprett tiltak" on deviations, "Koblede saker" on every case page. Satisfies **AC-9**, **AC-10**, **AC-11**.
5. **Full list.** The rest of the filters and presets, e2e and axe at 390px. Satisfies **AC-12**.

## Consequences

**Positive**:
- Deviations, meetings (#22) and hospitering (#25) get "create a follow up" by adding to `spawns`.
- The control step makes "done" mean checked, with the checker on the timeline.
- `case_link` lands once, as spec 0003 designed, ready for #27.

**Negative / tradeoffs**:
- Two new registry rules (`stepMovers`, `inboxLeadersSeeNew`) and `step` on `CaseTarget` widen what every type reads; each is small but must be tested.
- A link to a case the viewer cannot see is silently hidden, so two people can see different "Koblede saker" on the same case.
- Linking is allowed on closed cases, so a closed deviation's timeline can still grow with `link_added`.
- Subtasks live in one document, so two people ticking at once get "someone changed this" for the second.

**Neutral**:
- No email to the owner yet; the inbox is the notice until #30.
- `related` links and removing links come with #27.

## Follow-up

- [ ] #22 meetings: decisions spawn follow ups (`spawns: ['follow_up']`), linked `created_from`.
- [ ] #25 hospitering: `spawns: ['follow_up', 'deviation']`.
- [ ] #27: `related` links, search to pick a case, removing a link.
- [ ] #30: notify the owner and the controller by email.
- [ ] Purge closed schools (Deferred): delete `case_link` before `case_file`.
