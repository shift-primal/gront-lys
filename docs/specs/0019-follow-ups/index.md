# 0019. Follow ups: a follow up case type with a named controller, case links, and "create a follow up" from another case

**Date**: 2026-10-16
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0019-follow-ups).

## Summary

A follow up (tiltak) is a case with an owner and a deadline: the work someone must do after a deviation, a meeting or an observation. The faglig leder or a deputy lead creates it, on its own or from another case, and the two cases are linked both ways. The owner works it through its steps with subtasks and progress notes, and can send it to a named controller who checks the work and closes it or sends it back. Teachers it concerns see it, moving the deadline needs a reason, and a "Tiltak" page lists follow ups by owner, status and due date. This spec also builds the `case_link` table that [spec 0003](../0003-case-model/index.md) designed, which meetings ([spec 0020](../0020-meetings/index.md)) and later types reuse. It builds on [spec 0018](../0018-general-deviations/index.md) (the shared `category` column, `listCases`, the section and person server functions).

## Decision

- **Type**: a declared `follow_up` type (`packages/core/src/cases/types/follow-up.ts`), prefix `TIL`. Steps `open` (new: `in_progress`, `closed`), `in_progress` (in progress: `closed`; `for_control` only through `sendToControl`), `for_control` (in progress: `in_progress`, `closed`), `closed`, `cancelled`. `initialStep` `open`, `reopenStep` `in_progress`, `reasonRequired` `[{ from: 'for_control', to: 'in_progress' }]`. `for_control` to `in_progress` moves within one stage, which spec 0003's "stages only move forward" allows.
- **Fields**: due `required`, severity `optional` (shown as "Prioritet"), class `optional`, category `optional`. Person roles `reporter`, `affected`, `controller` (new in `casePersonRoles`). `creators` `faglig_leder`, `deputy_lead`; `defaultAudience` `standard`; the default owner is the creator (the form always sends an owner, and `ownerIsDefault` treats the creator as the default). `notesReaders` `leader`, `owner`; `peopleReaders` `leader`, `owner`, `controller`.
- **Registry rules** (new, read by every type): `stepMovers` (per step, the audiences who may move out of it; `follow_up` sets `{ for_control: ['leader', 'controller'] }`), `inboxLeadersSeeNew` (default `true`; `follow_up` sets `false`) and `spawns` (the types that can be created from a type; `follow_up` has `[]`, `deviation` gained `follow_up`). `CaseTarget` and `caseTarget()` gain `step`, so `stepMovers` lives in `can`, `offeredActions` and `canChange`.
- **Control**: `sendToControl` in `packages/core/src/cases/flows.ts` is the only way into `for_control` and the only setter of `controller`; in one change it writes `person_added` (none when the member is already controller) and `step_changed`. Send back and close remove the controller (`person_removed`) in the same change. Control is optional: the owner may close directly.
- **Subtasks** are one document with uuid ids made by the form, not an entries section (which could not be unticked).
- **Case links**: table `case_link` (migration `0029_follow_ups.sql`): `from_case_id`, `to_case_id` with composite FKs `case_link_from_fk` and `case_link_to_fk` to `case_file(school_id, id)`, `kind` CHECK from `caseLinkKinds` (`created_from`, `related`), `case_link_unique (school_id, from_case_id, to_case_id)`, CHECK `case_link_not_self`, index `(school_id, to_case_id)`. `related` is stored once and read both ways (#27). Restrictive policies `case_link_app_visible_select`, `_insert`, `_delete` need both ends visible; `_delete` also needs `kind = 'related'`. Grants for `gront_lys_app`: SELECT, INSERT, DELETE, no UPDATE, no platform grant. Listed in the catalog's `requiredRestrictivePolicies` and `tablesAppMayDelete`. New index `case_person (school_id, member_id, role)` for the inbox rule.
- **Changed values**: `caseTypeKeys` + `follow_up`, its step and category triples and pairs, `casePersonRoles` + `controller`, `caseEventKinds` + `link_added`, `link_removed` (body `{ caseId, kind }`, no reason, not redactable), `caseActionKeys` + `link`. Link events do not bump the case `version`.
- **New errors**: `due_in_past`, `controller_is_owner`, `cannot_spawn`.
- **Server functions** (`apps/web/src/features/cases/server.ts`): `createFollowUp` (AC-2's form plus `sourceCaseId?`, returns `{ reference }`), `followUpOptions` (members, teaching members, classes, `today`, prefill from a source), `sendFollowUpToControl` (`caseId`, `expectedVersion`, `seenEventId?`, `controllerMemberId`), `listFollowUps`; send back and close go through the existing `moveCase`. DB: `writeCaseLink` and `listCaseLinks` (`packages/db/src/case-links.ts`); `createCaseRecord` writes the change's `links`; `listCases` gains owner, involving, controller, due and step filters.
- **Value sourcing**: today and `doneOn` are the Europe/Oslo date of `ctx.now`, never the client; overdue and week filters compare `due_on` in SQL with today as a parameter; owner, affected and controller statuses are read by the edge in the transaction; the prefill comes from the source's `class_code` and `affected` rows read under the creator's RLS.
- **Picks** (Kasper, 2026-10-16): a named controller, affected teachers see the follow up, leaders create follow ups, priority is the case's severity.

## Rejected options

- **The faglig leder always controls**: the leader becomes the bottleneck for every check, and a deputy or the asker cannot be the checker.
- **A `source_case_id` field instead of a link table**: one source only, no `related` links for #27, and a spine column spec 0003 already decided against.
- **A `personRequired` registry rule for entering control**: let a raw move reuse a stale controller (replaced by `sendToControl`, from the cross check).
- **Control always required**: blocks simple follow ups; control is optional.
- **A "hidden case" placeholder for invisible links**: leaks that the case exists.
- **Refuse linking on closed cases (`case_frozen`)**: blocks the common "conclude, close, then create follow ups" order.
- **`peopleReaders` everyone**: let teachers see who else a follow up concerns.

## Acceptance criteria

- **AC-1** (type): a `follow_up` type with prefix `TIL`, the steps above, labels "Tiltak", "Åpen", "Under arbeid", "Til kontroll", "Lukket", "Avbrutt"; severity labelled "Prioritet" ("Lav", "Middels", "Høy", "Kritisk"); categories `training_guidance` "Opplæring eller veiledning", `process_change` "Endring i rutine", `documentation` "Dokumentasjon", `equipment` "Teknisk eller utstyr", `other` "Annet".
- **AC-2** (create): "Nytt tiltak" (on "Tiltak" and in the inbox's create menu, creators only) asks "Tittel" (spec 0018's hint), "Ansvarlig" (required, any active member, default the creator), "Frist" (required, not before today: `due_in_past`, "Fristen kan ikke være før i dag", checked on create only against the Oslo date of `ctx.now`), and under "Flere detaljer" "Beskrivelse", "Hva slags", "Prioritet", "Klasse", "Gjelder lærere" (active teaching members) and "Når ble behovet oppdaget?" (not after today); the creator counts as default owner in `ownerIsDefault`, so a deputy lead may own a follow up with no class, and another owner follows spec 0004 AC-8; the creator is `reporter`; case, reporter, affected (`person_added`) and description are one transaction with the form's id for repeats (spec 0003 AC-11).
- **AC-3** (sections): `description` (`{ text (1 to 10000), foundOn? }`), `subtasks` (`{ items: [{ id, text (1 to 200), dueOn?, doneOn? }] }`, at most 30, uuid ids from the form), `progress` (entries `{ text (1 to 4000) }`); readers `leader`, `owner`, `affected`, `controller`; writers `description` and `subtasks` `leader`, `owner`, `progress` also `controller`; an affected teacher sees the case and that it concerns them, not the other people; every free text field carries spec 0018 AC-12's hint.
- **AC-4** (subtasks): ticking ("Ferdig") sets `doneOn` to the server's Oslo date and saves the whole section with `expectedSectionVersion` (`stale` if someone saved first); unticking clears it; ticking a done item is an empty change; the controller cannot tick; the list may shrink and be reordered; a past `dueOn` not done shows "Forfalt"; open subtasks never block a step.
- **AC-5** (deadline): moving the due date needs a reason (spec 0003 AC-5), clearing it is refused (`field_required`); the page shows spec 0007's overdue and due within a week badges.
- **AC-6** (control): "Send til kontroll" (owner or leader, from `in_progress`) asks "Kontrollør" (active member, not the owner: `controller_is_owner`, "Den ansvarlige kan ikke kontrollere sitt eget tiltak") and adds them as `controller` while moving to `for_control`; `moveCase` to `for_control` is `invalid_transition`; `changeCasePerson` and `addPerson` refuse the `controller` role (`forbidden`), `changeOwner` to the controller is `controller_is_owner`, removing the controller in `for_control` is refused; from `for_control` only the controller or a leader moves: "Godkjenn og lukk" or "Send tilbake" (reason, "Hva må gjøres?"), both removing the controller; `offeredActions` and `canChange` (`step_changed`, `closed`) apply `stepMovers`; `validateCaseType` refuses an unknown step or audience; the 0004 role matrix tests it.
- **AC-7** (close without control): the owner or a leader may close from `open` or `in_progress` ("Lukk"); cancel and reopen follow spec 0003 (leaders, reason).
- **AC-8** (inbox): an open follow up is in its owner's inbox; in `for_control` also in the controller's with reason `for_control` ("Til kontroll", own badge and group); `InboxCase` gains `viewerRoles` (exists-subquery on `case_person`), `picksCase` adds "open case whose current step lists in `stepMovers` a role the viewer holds", a case shows once per viewer (first reason wins), the nav count uses the same `picked()`; `inboxLeadersSeeNew: false` keeps an `open` follow up owned by someone else out of other leaders' "vurder"; no email to the owner (that is #30).
- **AC-9** (case links): `case_link` as designed by spec 0003, with forced RLS, the open school rules and restrictive SELECT, INSERT and DELETE policies needing both ends visible, so a guessed hidden id fails as `not_found`, not an FK error; DELETE also needs `kind = 'related'`; `link_added` and `link_removed` are written on both cases in the same transaction; linking is the `link` action (leader or owner, no frozen check) that `eventActions` maps both events to, so it works on closed or cancelled cases; `caseView` drops a link event whose other case the viewer cannot see (checked against `listCaseLinks`); the 0004 view tests cover it.
- **AC-10** (create from a case): a type declares `spawns`; on a visible deviation a member who may create a follow up and leads the deviation (`isCaseLeader`; an owner who is not a leader is refused) sees "Opprett tiltak" in the conclusion section and "Flere valg", via a `canSpawn` flag in `CasePageData` from `can`; the form is prefilled with the deviation's class and its active teaching `affected` people (each with "<Navn> får se saken"; a later role change gives `member_not_found`), title empty; saving writes the follow up and a `created_from` link (follow up to deviation) with `link_added` on both in one transaction; error order `not_found`, `forbidden`, `cannot_spawn`; `validateCaseType` refuses an unknown type or self in `spawns`.
- **AC-11** (links on the page): every case page shows "Koblede saker" (reference, title, status) for linked cases the viewer can see, grouped by the other case's type in the registry's order ("Avvik", "Tiltak", "Møter", spec 0020 AC-13), each with "Laget fra" (`created_from` from this case) or "Laget herfra" (`created_from` to this case); a hidden link is not shown, and no page, list or inbox shows a link count.
- **AC-12** (list): "Tiltak" at `/s/<slug>/tiltak` in the main navigation for every role, on `listCases` (newest first, 50 a page, "Vis flere"); columns reference, "Tittel", "Klasse", "Prioritet", "Ansvarlig", "Frist" (overdue badge), "Status"; filters in URL search params with Zod defaults: "Ansvarlig" ("Meg", "Alle", and each active member only for a role that creates follow ups, on purpose: others filter by themselves), "Gjelder" (`involving=meg`: owner, affected or controller; default "Alle" for leaders, "Gjelder meg" for others), "Status" (spec 0018 AC-14's stages plus `for_control` "Til kontroll"), "Frist" (`overdue` "Forfalt", `week` "Neste 7 dager", `all`; the first two count open follow ups only), "Hva slags"; presets "Forfalt" (`?frist=overdue`), "Mine" (`?ansvarlig=meg`), "Til kontroll" (`?status=for_control&kontroll=meg` for non-leaders, `?status=for_control` for leaders).
- **AC-13** (permissions): spec 0004 applies: visibility by owner, people and audience; spine changes for leaders and the owner; `changeCategory`, severity, owner and class for leaders; a controller reads the case and writes only `progress` and their two moves; an affected teacher reads and writes nothing else; office can own and control follow ups (no class needed, F-028).

## Key invariants

- A follow up always has a deadline and an owner; "Ansvarlig" is never empty.
- A follow up in `for_control` has exactly one active `controller`, who is not the owner; outside `for_control` it has none.
- Only `sendToControl` enters `for_control` and sets a controller; only the controller or a leader moves out of it.
- A link joins two cases of the same school, never a case to itself, and is shown only to someone who sees both ends. Links add no access: an affected teacher of a follow up made from a restricted deviation does not see the deviation or the link.
- Creating from a case writes the link and both events in the same transaction as the case.
- A creator who is neither owner nor leader of the case keeps only the spine (spec 0004).
- GDPR: same minimisation as spec 0018 (no health data, students by reference, the hint on every text field); logs carry ids and kinds only.

## Gotchas

- `createCaseRecord` order on create from a source: lock and load the source (`not_found` if hidden), run the core checks, allocate the number, insert the case (no `RETURNING`), then people, sections, link and events. A refusal takes no number, and a replayed create skips the link. `assertActor` runs on both cases' events.
- `writeCaseLink` on create locks only the source (the new case is born in the transaction); for `related` (#27) it must lock both cases in id order under RLS.
- `stepMovers` replaces spec 0004's leader-or-owner rule for `changeStep` only at the listed step; cancel and reopen stay leaders only. The owner must not be offered "Lukk" or "Send tilbake" in `for_control`.
- A role held only at a step (the controller) comes and goes with the step, so the controller reads no other notes.
- Two people see different "Koblede saker" on the same case, since hidden links are dropped per viewer.
- A closed deviation's timeline can still grow with `link_added`.
- Subtasks are one document, so two people ticking at once get "someone changed this" for the second.

## Where it lives

- Type and flows: `packages/core/src/cases/types/follow-up.ts`, `packages/core/src/cases/flows.ts` (`sendToControl`, `followUpCreate`), `packages/core/src/cases/define.ts`, `packages/core/src/cases/forms.ts`
- Access: `packages/core/src/access/can.ts`, `packages/core/src/access/case.ts`, `packages/core/src/access/view.ts`; inbox rule: `packages/core/src/inbox/items.ts`, `packages/db/src/inbox.ts`
- DB: `packages/db/migrations/0029_follow_ups.sql`, `packages/db/src/case-links.ts`, `packages/db/src/cases.ts`, `packages/db/src/case-list.ts`
- Web: `apps/web/src/features/cases/` (`follow-up-actions.ts`, `follow-up-control.tsx`, `follow-up-page.tsx`, `follow-up-sections.tsx`, `follow-up-list-page.tsx`, `linked-cases.tsx`, `server.ts`), routes `apps/web/src/routes/s/$schoolSlug/tiltak/`
- Tests: `apps/web/tests/features/cases/follow-up-*.int.test.ts`, `apps/web/e2e/follow-ups.spec.ts`

## Open

Open work is tracked in GitHub Issues:
- [Ideas parked for later](https://github.com/shift-primal/gront-lys-app/issues/162)
- [Link related cases](https://github.com/shift-primal/gront-lys-app/issues/139)
- [Notifications and preferences](https://github.com/shift-primal/gront-lys-app/issues/142)
