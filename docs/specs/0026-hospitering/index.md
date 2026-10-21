# 0026. Hospitering: an observation case type where each voice writes its own section, closing needs a joint closing or a reason, and the faglig leder's own hospitering ticks the annual plan

**Date**: 2026-10-19
**Status**: In Progress

## Summary

A hospitering is one person sitting in on a teacher's lesson and writing down what they saw. It becomes a case: someone plans it in one short form, the observer writes the observation, the observed teacher writes a reflection and any fact corrections (which never overwrite the observation), the two write a joint closing together, and a leader may add a comment. Each person gets an inbox item for their own part and can write only that part. There are two kinds: the faglig leder's own hospitering, which can tick the teacher's line in the annual plan ([spec 0025](../0025-annual-plan/index.md)), and a collegial one between two teachers, which is useful quality work but never counts for the leader's duty. Only the people involved and the leaders see a hospitering, never the whole staff. Findings become follow ups (Tiltak) or meetings linked to the case. It covers scope #25.

## Legal basis

From the faglig leder agent (2026-10-19), quoting [docs/legal](../../legal/).

- **Hospitering is not named in any rule.** The duty is to "veilede og kontrollere" every teacher (tof § 6-6 (1) c). Statens vegvesen's 2009 reading ([statens-vegvesen.md](../../legal/statens-vegvesen.md)) says the faglig leder must be physically with the teacher ("Internet eller videooverføring er ikke tilstrekkelig") and cannot hand the work to other staff or a consultant. So a colleague observing a colleague cannot be what meets the duty. A hospitering case type is a product choice; only the faglig leder's own (with the medansvarlig present in their classes, § 6-6 (5)) counts for the plan.
- **The observed teacher's rights** are not regulated in the education rules. GDPR gives them access to what is written about them (art. 15), so they read every section, the leader's comment included. Evaluative notes beyond what the duty needs rest on art. 6 (1) f; the hints keep text to what was seen and agreed.

## Requirements

**User stories**:
- As a faglig leder, I want to plan an observation of a teacher, write what I saw, agree a closing with them, and count it on their plan line, so that my guidance and control is documented in one place.
- As a teacher being observed, I want to write my own reflection and correct facts without changing the observer's text, so that my view is on record.
- As a teacher, I want to observe a colleague and write it down, so that we learn from each other, knowing it is not the leader's control.
- As a faglig leder, I want findings to become follow ups or meetings linked to the observation, so that they are tracked to the end.

**Acceptance criteria** (the contract):
- **AC-1** (type): `hospitering`, prefix `HOS`, "Hospitering"; steps `planned` "Planlagt" (new: `observed`), `observed` "Gjennomført, skrives" (in progress: `closed`), `closed` "Lukket", `cancelled` "Avlyst"; no move from `planned` to `closed`; reopen through `hospiteringReopenStep` (like `meetingReopenStep`): to `planned` while the date is after today in Europe/Oslo, else to `observed`, so a cancelled future hospitering never lands in `observed` early; category `required`: `leader` "Faglig leders hospitering", `collegial` "Kollegahospitering"; due `required` ("Dato"), class `optional`, severity `absent`, title `required` (prefilled "<Hva slags> <dato>", never a name, spec 0018's title hint); person roles `reporter`, `observer`, `observed`; creators `faglig_leder`, `deputy_lead`, `teacher`, with `creatorCategories` `{ teacher: ['collegial'] }`; `defaultOwner` `creator`; `defaultAudience` `standard`; `allowedAudiences` `['restricted', 'standard']`; `notesReaders` `leader`; `peopleReaders` `everyone`; `inboxLeadersSeeNew` `false`; `sectionRequiredSinceEntry` `true`; `reasonReaders` left out, so the observed teacher reads the reasons for cancel and reopen; `refusePastDue` left out on purpose (a hospitering may be recorded afterwards); `spawns` `['follow_up', 'meeting']`; labels in `labels.ts` and Paraglide.
- **AC-2** (create): "Ny hospitering" (on "Hospitering", in Innboks's create menu, and as "Planlegg hospitering" on a teacher card for leaders, with that teacher prefilled) asks "Hva slags" (leaders choose; a teacher gets `collegial` without the question), "Hvem observeres" (one active member in `teacher` or `deputy_lead`; `observed_required`), "Observatør" (for `leader`: the active faglig leder, fixed and shown, plus optional "Medansvarlig som er med", an active `deputy_lead`; for `collegial`: exactly one active member in `teacher`, `deputy_lead` or `faglig_leder` other than the observed; `observer_required`, and the same person in both roles is `same_person`), "Dato" (may be past, for one recorded afterwards), "Klokkeslett" (optional, `HH:MM`), "Klasse" (optional; the observed person's active class authorisations first, then every offered class), "Arena" (`driving` "Kjøretime", `theory` "Teori", `course` "Kurs", `other` "Annet") with "Mer om arenaen" (optional, 1 to 200), "Sted" (optional, 1 to 200), "Formål og forventninger" (1 to 2000), "Hvordan kom den i stand" (`planned` "Planlagt", `spot_check` "Uanmeldt kontroll", `teacher_asked` "Læreren ba om det"; `spot_check` needs "Hvorfor uanmeldt?" 1 to 1000, `reason_required`), "Hvem ser den?" (`standard` "De involverte og lederne", `restricted` "Bare de involverte og faglig leder"; default `standard` for `leader` and `restricted` for `collegial`, so leaders do not read colleagues' observations unless the creator chooses it; it sets the case's audience) and "Tittel". A teacher creating must be the observer or the observed (`creator_not_involved`). A deputy lead creating a `leader` hospitering must give a class in their area (`field_required`, or `forbidden` outside it), as meetings do (spec 0020 AC-2). No active faglig leder makes `leader` unavailable (`no_owner` if forced). The creator is owner and reporter, each observer an `observer`, the observed teacher `observed`; case, people and the `plan` section in one transaction with the form's id.
- **AC-3** (sections): `plan` (`{ startsAt?, arena, arenaDetail?, place?, purpose, origin, spotCheckReason? }`) written by `leader` and `owner` at `planned` and `observed`; `observation` (`{ text 1 to 10000 }`, "Observasjon") written by `observer` at `observed`; `reflection` (`{ text 1 to 10000 }`, "Refleksjon") written by `observed` at `observed`; `fact_corrections` (entries `{ text 1 to 2000 }`, "Faktiske rettelser", a correction is a new entry) written by `observed` at `observed`; `joint_closing` (`{ text 1 to 4000, nextSteps? 1 to 2000 }`, "Felles avslutning") written by `observer` and `observed` at `observed`, one shared document that either of them saves (the first save satisfies the close, and the other may edit it; after a reopen a new save is needed, `sectionRequiredSinceEntry`); `leader_comment` (`{ text 1 to 4000 }`, "Leders kommentar") written by `leader` at `observed` and `closed` (`writableWhenFrozen`). Every section is read by `everyone` on the case, which, since the audience is never `team`, means the leaders of the case, the owner, the observers and the observed. Saves follow `sectionSteps` (`section_closed` elsewhere). Every free text field and reason shows spec 0018 AC-12's hint; `observation` and `reflection` also say "Skriv det du så og det dere ble enige om. Ikke helse eller private forhold."
- **AC-4** (people): `flowRoles` `['observer', 'observed']`: `addPerson` and `removePerson` refuse those roles (`forbidden`), and only `hospiteringCreate` and "Endre deltakere" (`hospiteringPeople`, leaders and the owner, at `planned` only, else `case_frozen` or `invalid_transition`) set them, with AC-2's rules: exactly one observed; on `leader` one or two observers with the active faglig leder always among them (`observer_required`); on `collegial` exactly one observer.
- **AC-5** (moves): `planned` to `observed` is refused before the case's date in Europe/Oslo (`hospitering_in_future`, "Hospiteringen har ikke skjedd ennå"); "Flytt hospiteringen" changes the date with a reason (spec 0003 AC-5), refuses a future date once `observed`, and is refused with `hospitering_counted` while the case is counted on a plan line (spec 0025 AC-9), so the execution's date never goes stale; `observed` to `closed` needs a saved `joint_closing`, or a non blank reason ("Hvorfor lukkes den uten felles avslutning?") through the new `sectionRequired` flag `orReason` (the move answers `reason_required` instead of `section_required`, and the reason is on the `closed` event; a reason sent while `joint_closing` is saved is ignored); "Avlys" and reopen follow spec 0003 (leaders, reason). Steps are moved by leaders of the case and the owner (spec 0004 AC-7: a teacher only as initiator). An observer who is not the owner cannot move steps: `stepMovers` would make `observer` a step role, which conflicts with it being a flow role, and a teacher creating is always involved (AC-2), so the owner of a collegial hospitering is always one of the two.
- **AC-6** (inbox): new reasons, mirrored in `picksCase` and the SQL of `listInboxCases` so the count matches, one per viewer by the existing first match order, placed before "owned": `hospitering_due` ("Flytt til gjennomført", group `skriv`) for the owner while `planned` and the date is not after today (Oslo), ahead of `hospitering_planned` for the owner; `hospitering_planned` ("Hospitering planlagt", group `planlagt`) for each observer and the observed while `planned`; `write_observation` ("Skriv observasjonen") for each observer while `observed` with no `observation` saved; `write_reflection` ("Skriv refleksjonen") for the observed while `observed`, `observation` saved and no `reflection`; `joint_closing` ("Skriv felles avslutning") for observers and the observed while `observed`, both saved and no `joint_closing`. `hospitering_due` and the three writing reasons share a new group `skriv` with its own badge. The owner keeps their own case in Innboks as today.
- **AC-7** (count for the plan): on a closed `leader` hospitering, the active faglig leder (an observer on it, AC-4) sees "Tell for årsplanen", also offered right after closing. It lists every line of the observed teacher that is not removed or `left` in the plan for the year of the case's date, whatever its kind or period; when that plan is closed it says "Årsplanen for <år> er avsluttet." and offers nothing; with no line it says "<Navn> har ingen linje i årsplanen for <år>." with a link to add one (spec 0025 AC-14's `?ny=`). Picking a line and confirming "Hva ble gjort" (prefilled from `plan.purpose`, 1 to 4000) calls spec 0025's `countHospitering`. Afterwards the case shows "Telt for årsplanen: <linjens tema>" to the faglig leder and the observed teacher (the line's readers), and the offer is gone; if that execution is withdrawn on the plan (spec 0025 AC-8) the offer returns. A `collegial` hospitering never offers it and its page says "Kollegahospitering teller ikke som faglig leders veiledning og kontroll."
- **AC-8** (list): "Hospitering" at `/s/<slug>/hospitering` in the main navigation for `faglig_leder`, `deputy_lead` and `teacher` (not `office`), on `listCases` with `dueOrder` (spec 0020 AC-14): tabs "Kommende" (`planned`, `observed`, earliest first) and "Tidligere" (`closed`, `cancelled`, latest first), 50 a page with "Vis flere"; columns date, "Hva slags", "Observert", "Observatør", "Klasse", "Status" (people names only for viewers in `peopleReaders`, which is everyone on it); filters "Hva slags", "Status" and, for leaders only, "Lærer" (the observed), which the server ignores for anyone else; a teacher sees the hospiteringer they own or are on.
- **AC-9** (from the case): a leader of the case sees "Opprett tiltak" (spec 0019 AC-10) and "Ta opp i møte" (spec 0020 AC-13); the prefill is role aware as theirs (the observed teacher as `affected` on the follow up, as `participant` on the meeting, the case's class); each writes a `created_from` link. A restricted hospitering makes a restricted meeting, as a restricted deviation does.
- **AC-10** (permissions): spec 0004 applies with the AC-17 fixture made real: visibility by owner, people and audience (`standard` lets the area's deputy see it, `restricted` only the faglig leder, the owner and the people); office is never a creator and never on one, so sees none; the observer writes only `observation` and `joint_closing`, the observed only `reflection`, `fact_corrections` and `joint_closing`, leaders only `leader_comment`, the owner and leaders `plan`, people and steps; the faglig leder as observer writes as observer; for this type `can` never treats the case's `observed` person as a leader of it, so a deputy lead observed in their own area cannot write `leader_comment`, move, cancel, reopen, change people or change the audience on their own hospitering (a role table row proves it); `changeAudience` to `team` is refused for this type (`forbidden`, never offered); the role table test gains the rows from `docs/domain-research/roles-and-data.md`.
- **AC-11** (errors): new `CaseError` members `hospitering_in_future`, `observer_required` ("Velg en observatør"), `observed_required` ("Velg hvem som observeres"), `same_person` ("Observatøren kan ikke observere seg selv"), `creator_not_involved` ("Du må være observatør eller den som observeres"), `hospitering_counted` ("Hospiteringen er telt i årsplanen. Trekk den tilbake der først."); `section_closed`, `reason_required`, `field_required`, `forbidden` and `no_owner` exist.
- **AC-12** (registry additions, reusable): `allowedAudiences?` (checked by `validateCaseType`, which requires `defaultAudience` inside it, and by `can` on create and `changeAudience`); `flowRoles?` (person roles only flows may set, refused by `addPerson` and `removePerson` like step roles); `sectionRequired[].orReason?` (applied in `moveNeeds` and `stepMoveNeeds`; a reason sent while the section is saved is ignored). One type hook beside them: `observedNotLeader?: CasePersonRole` (here `observed`), read by `isCaseLeader`'s callers in `can` so a person holding that role on the case is never its leader. Each has a registry test and `hospitering` passes `validateCaseType`.

## Decision

**Chosen option**: a declared `hospitering` case type on the existing spine, with three small reusable registry additions and a call into spec 0025's `countHospitering`.

- **Type**: `packages/core/src/cases/types/hospitering.ts` as AC-1 to AC-5; `hospiteringStepCheck` (the date rule) reuses `meetingInFuture`'s logic; migration `0036_hospitering.sql` changes values only (type, steps, categories, the generated CHECKs), no table or column.
- **Core flows** (`packages/core/src/cases/hospitering.ts`): `hospiteringCreate`, `hospiteringPeople`, `saveHospiteringDocument`, `hospiteringMove` (date change with reason); a fact correction is the generic `addEntry` on `fact_corrections`, whose writers and steps already hold the rule, plus the inbox reasons in `@gront-lys/core/inbox`.
- **Server functions** (`apps/web/src/features/hospitering/server.ts`): `createHospitering`, `hospiteringOptions` (members by role, the observed person's authorised classes, offered classes, `today`, whether a faglig leder is active), `listHospitering`, `changeHospiteringPeople`, `moveHospitering`, `countHospiteringForPlan` (runs `plan.manage`, then spec 0025's `countHospitering` in the same transaction after reading the case through `readCase`); section saves and steps go through the existing case server functions.
- **Web**: `apps/web/src/features/hospitering/` (create page, list, the count dialog), section components in `apps/web/src/features/cases/`, routes `apps/web/src/routes/s/$schoolSlug/hospitering/`.
- **Picks** (Kasper, 2026-10-19): no separate "follow up" step (findings become linked Tiltak); collegial hospitering included; only the people involved and the leaders see it, never the whole staff; the observed teacher reads the leader's comment; only a hospitering with the faglig leder present ticks a plan line.
- **Decided in the spec**: a collegial hospitering defaults to `restricted` and has one observer; the observed person is never a leader of their own case; reopen respects the date; a counted hospitering cannot move date; the owner gets "Flytt til gjennomført" once the date has passed; the variant is the case category, so spec 0018's shared filter works; observer and observed are flow roles, changed only while planned; the observation, reflection, corrections and joint closing are written only at `observed`; the leader's comment may still be written after closing; a past date is allowed (recorded afterwards); purpose categories and frequency rules wait for #39; spawning a deviation waits until deviations can be created from a source (Open); the phone page waits for #46.

### Milestones

Tests cite these build plan tasks. Build after spec 0025's milestone 1 (its migration 0035), since this migration is 0036 and only one migration may be in flight.

1. Thin thread: the declaration and the three registry additions, migration 0036, the create form with its rules, the case page showing each section to its writer at the right step, a demo hospitering in the seed (AC-1 to AC-4, AC-10 to AC-12).
2. Flow and inbox: the date rule and "Flytt hospiteringen", closing with a joint closing or a reason, "Endre deltakere", the inbox reasons and group (AC-5, AC-6).
3. List, spawn and the plan: "Hospitering" list, "Opprett tiltak" and "Ta opp i møte", "Tell for årsplanen" (needs spec 0025 milestone 3's `countHospitering`), e2e and axe at 390px (AC-7 to AC-9).

## Feature design

**Data model sketch**: no new table. A `case_file` row with `type = 'hospitering'`, `category` the variant, `due_on` the date, `class_code` optional, `owner_member_id` the initiator, `audience` `standard` or `restricted`; `case_person` rows `reporter`, one or two `observer`, one `observed`; `case_section` rows for `plan`, `observation`, `reflection`, `joint_closing`, `leader_comment`; `fact_corrections` as `entry_added` events; links in `case_link`; the plan count as a `plan_execution` row with `hospitering_case_id` (spec 0025).

**State transitions**: `planned` → `observed` (on or after the date) → `closed` (joint closing, or a reason); `planned` or `observed` → `cancelled` (leaders, reason); `closed` or `cancelled` → `observed` (reopen, leaders, reason).

**API surface**:

| Function | Action key | Key inputs | Key outputs | Key errors |
|---|---|---|---|---|
| `createHospitering` | `case.create` | `id`, `category`, `audience`, `observedMemberId`, `observerMemberIds`, `date`, `startsAt?`, `classCode?`, `arena`, `arenaDetail?`, `place?`, `purpose`, `origin`, `spotCheckReason?`, `title` | `{ reference }` | `forbidden`, `observed_required`, `observer_required`, `same_person`, `creator_not_involved`, `field_required`, `reason_required` |
| `hospiteringOptions` | `case.create` | `observedMemberId?` | members by role, classes, `today`, `leaderActive` | none |
| `listHospitering` | `case.list` | tab, filters, cursor | rows, `nextDue` | none |
| `changeHospiteringPeople` | `case.update` | `caseId`, `seenEventId`, observed, the named observer (the faglig leder is added on their own) | `{ version }` | `forbidden`, `invalid_transition`, `case_frozen`, AC-4's errors |
| `moveHospitering` | `case.update` | `caseId`, `expectedVersion`, `dueOn`, `reason` (the time is part of "Planlegging") | `{ version }` | `reason_required`, `hospitering_in_future`, `hospitering_counted`, `stale`, `field_not_allowed` from the generic field change |
| `countHospiteringForPlan` | `plan.manage` | `caseId`, `lineId`, `note` | `{ lineId }` | `invalid_hospitering`, `hospitering_counted`, `plan_closed`, `not_found` |
| existing `saveCaseSection`, `addCaseEntry`, `moveCase`, `moveWithNote` | `case.update` | as today | view | `section_closed`, `section_required`, `reason_required`, `forbidden` |

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| create | the faglig leder as observer on `leader` | `activeLeaderId(tx)` |
| create | classes offered first | the observed member's active `class_authorisation` rows (`isActiveAuthorisation`), then `class_offered` |
| create | today, "may be past" | `osloDay(ctx.now)` |
| move to `observed` | "on or after the date" | `due_on` against `osloDay(ctx.now)` |
| close | joint closing saved | `case_section` for `joint_closing` saved since the case last entered `observed` (a redacted snapshot counts) |
| reopen | landing step | `hospiteringReopenStep(state, osloDay(ctx.now))` |
| move date | counted or not | a `plan_execution` with this `hospitering_case_id` and `withdrawn_at` null |
| inbox | which sections are saved | `case_section` rows of the case, read in the inbox query |
| count | the observed person, the observers, the date, the purpose | `case_person` rows, `due_on`, `plan.purpose` |
| count | the open plan and lines | `annual_plan` for the year of `due_on`, the observed member's `plan_line` rows not removed |
| list | names | `memberNames` for the page's people |

**Key invariants**:
- A hospitering always has exactly one observed teacher and one or two observers, never the same person in both roles; a `leader` hospitering always has the active faglig leder among its observers.
- Each section is written only by its owner role at its step; corrections never change the observation.
- A hospitering is never `observed` before its date, and a closed one has a joint closing or a reason on its `closed` event.
- No hospitering is visible to the whole staff (`team` is never allowed).
- Only a closed `leader` hospitering can tick a plan line, and at most one line.
- GDPR: an assessment of an employee; the hint on every text field, no health data, students never named, logs ids and kinds only.

**Security model**: spec 0004's visibility and `can`, driven by the declaration; the plan count also needs `plan.manage` (spec 0025). Compliance scope: GDPR art. 5 (1) c (minimisation, so no `team` audience), art. 15 (the observed teacher reads everything about them), art. 6 (1) f for evaluative text.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: the faglig leder plans a hospitering of a teacher, moves it to `observed` on the day, writes the observation; the teacher writes a reflection and a correction; both write the joint closing; the leader closes and counts it on the teacher's line, verifies **AC-2**, **AC-3**, **AC-5**, **AC-7**.
- Failure case: moving to `observed` the day before returns `hospitering_in_future`; closing without a joint closing and without a reason returns `reason_required`, with a reason it closes, verifies **AC-5**.
- Auth/permission: the observed teacher saving `observation` gets `forbidden`; the observer saving `reflection` gets `forbidden`; a teacher creating a `leader` hospitering gets `forbidden`; another teacher sees no row; `changeAudience` to `team` is `forbidden`, verifies **AC-3**, **AC-10**.
- Collegial: a collegial hospitering never offers "Tell for årsplanen", and `countHospitering` refuses it, verifies **AC-7**.
- Inbox: the observer gets "Skriv observasjonen" after the move; once saved, the observed gets "Skriv refleksjonen"; the nav count equals the list, verifies **AC-6**.
- People: `addPerson` with role `observer` is `forbidden`; "Endre deltakere" after `observed` is refused; removing the faglig leder from a `leader` hospitering is `observer_required`; a second observer on a `collegial` one is refused, verifies **AC-4**.
- Reopen: a hospitering cancelled while planned for next week reopens to `planned`; one cancelled after its date reopens to `observed`; a joint closing saved before a reopen does not carry the next close, verifies **AC-1**, **AC-3**, **AC-5**.
- Self review: a deputy lead who is the observed teacher on a hospitering with a class in their own area gets `forbidden` on `leader_comment`, on cancel and on "Endre deltakere", verifies **AC-10**.
- Plan link: a counted hospitering refuses "Flytt hospiteringen" with `hospitering_counted`; after the execution is withdrawn on the plan the offer returns; a closed plan shows "Årsplanen for <år> er avsluttet.", verifies **AC-5**, **AC-7**.
- List: a teacher sees only the hospiteringer they own or are on; the "Lærer" filter sent by a teacher is ignored; "Kommende" sorts earliest first, verifies **AC-8**.
- Spawn: "Opprett tiltak" from a hospitering prefills the observed teacher as `affected` and writes a `created_from` link; a restricted hospitering makes a restricted meeting, verifies **AC-9**.
- Registry: a type whose `defaultAudience` is outside `allowedAudiences` fails `validateCaseType`; each new error has its message, verifies **AC-11**, **AC-12**.

## Build plan

1. Registry additions `allowedAudiences`, `flowRoles`, `sectionRequired[].orReason` with `validateCaseType`, `can`, `moveNeeds` and their tests, satisfies **AC-12**.
2. The `hospitering` declaration, labels and Paraglide keys; migration 0036 from `pnpm db:generate`; the role table rows, satisfies **AC-1**, **AC-10**.
3. `hospiteringCreate` and `createHospitering` with `hospiteringOptions` and the create page; a demo hospitering in the seed, satisfies **AC-2**, **AC-11**.
4. The case page sections with `sectionSteps` and writers, fact corrections through the generic `addEntry`, satisfies **AC-3**.
5. `hospiteringPeople` and `changeHospiteringPeople`, satisfies **AC-4**.
6. `hospiteringStepCheck`, `moveHospitering`, closing with `orReason`, satisfies **AC-5**.
7. The inbox reasons in `picksCase` and `listInboxCases`, the `skriv` group and badge, satisfies **AC-6**.
8. "Hospitering" list with tabs and filters, satisfies **AC-8**.
9. `spawns` with the role aware prefill for `observed`, satisfies **AC-9**.
10. "Tell for årsplanen" and `countHospiteringForPlan` over spec 0025's `countHospitering`; Playwright and axe over create, the case page and the list at 390px, satisfies **AC-7**.

## Consequences

**Positive**:
- The faglig leder's observations land on the case timeline with each voice kept apart, and tick the plan in one step.
- Three registry additions (`allowedAudiences`, `flowRoles`, `orReason`) are reusable by office reports (#41) and leader deviations (#43).
- No new table: lists, inbox, links, redaction and permissions work as for every other case type.

**Negative / tradeoffs**:
- Inbox reasons that depend on which sections are saved add a correlated check per row to `listInboxCases` (the Known limit on inbox query cost grows).
- A typo in the observation after closing needs a reopen, which costs a reason, as for meeting minutes.
- Reopening a counted hospitering leaves its plan execution as it is; the leader withdraws it on the plan if the hospitering no longer holds (spec 0025 AC-8).
- Teachers learn of a planned hospitering only through Innboks until #30.

**Neutral**:
- `hospitering` replaces the fixture of the same name in `role-table.test.ts`.
- The existing `deviation_found_by_hospitering` ("Under hospitering") stays a deviation source; linking a deviation to a hospitering waits (Open).

## Follow-up

Open work is tracked in GitHub Issues:
- [Ideas parked for later](https://github.com/shift-primal/gront-lys-app/issues/162)
- [Hospitering frequency rules and categories](https://github.com/shift-primal/gront-lys-app/issues/149)
- [Phone capture for teachers and office](https://github.com/shift-primal/gront-lys-app/issues/155)
- [Notifications and preferences](https://github.com/shift-primal/gront-lys-app/issues/142)
- [Reports and archived PDF](https://github.com/shift-primal/gront-lys-app/issues/145)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
