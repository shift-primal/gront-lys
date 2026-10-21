# 0028. Faglig leder handover and leaving: hand the role to a teacher at the school in one confirmed step, or step down with no successor and a hard warning

**Date**: 2026-10-21
**Status**: Proposed

## Summary

The active faglig leder gets a "Faglig leder" section on "Personer" with two actions. "Overlat rollen" hands the role to an active teacher or faglig medansvarlig at the school in one confirmed step: the old leader becomes a teacher, the successor becomes faglig leder, the successor's medansvarlig areas end, and the cases the old leader owns move to the successor. "Gå av uten etterfølger" lets the leader step down and keep teaching, or leave the school, after a hard warning that a school may not run without a faglig leder. An outside successor is first invited as a teacher on today's invite, so there is no special successor invite. Every step lands in `member_event`, where the change notice to Statens vegvesen (#148) will read it.

## Legal basis

From the faglig leder agent (2026-10-21), quoting [docs/legal](../../legal/). Law, guidance and judgement are kept apart.

- **Who may be faglig leder is law**, trafikklærerforskriften § 5 (1) and (2): "Faglig leder av en trafikkskole skal ha godkjenning som trafikklærer, ha minst tre års lærerpraksis som hovedyrke ved en trafikkskole etter grunnutdanning for trafikklærere, og ha gjennomgått faglig lederkurs ved Nord universitet eller ha annen tilsvarende lederutdanning." and "Godkjenning som faglig leder gis av Statens vegvesen." The approval is personal, not tied to one school; the person applies (vegvesen.no, "Søk om godkjenning", fetched by the agent and not yet in [statens-vegvesen.md](../../legal/statens-vegvesen.md)). Grønt Lys cannot check it, so it warns and never blocks.
- **A faglig leder is always an approved trafikklærer** (same paragraph), so every successor can join the school as a teacher first. This is what lets the handover go only to an existing member.
- **The change is a notice "straks"**, trafikkopplæringsforskriften § 5-3 (6): "Ved opphør eller flytting av trafikkskoler, samt skifte av eier, faglig leder eller andre forhold som har hatt betydning for godkjenningen, skal skriftlig melding straks sendes til Statens vegvesen." A notice, not an application; the law does not name the sender. Judgement: the school sends it (§ 5-3 (9), § 6-6 (1) h, i). A leader who leaves the school entirely is most likely also a two week staff notice under § 5-3 (7) ("innen to uker når undervisningspersonell begynner eller slutter ved skolen"); the agent's reading, not confirmed.
- **No leader means no lawful school**: § 5-3 (1) "Trafikkskolene må ha en faglig leder som er godkjent", and § 5-12 (8) "Statens vegvesen kan fastsette tidsfrist for avvikling av en trafikkskole som ikke har faglig leder og kan sette forbud mot at skolen tar inn nye elever." There is no acting or interim leader (no "stedfortreder" or "fungerende" in either regulation), and a medansvarlig does not stand in. Whether SVV gives a grace period is not in the text.
- **A leader is never their own medansvarlig**, § 6-6 (5): "forutsatt at en annen trafikklærer ved trafikkskolen er faglig medansvarlig for opplæringen i vedkommende klasse". A medansvarlig who becomes leader is no longer "en annen trafikklærer", so their areas end. A class in AM146, A1, A2, A or T then needs either the new leader's own teaching right or another medansvarlig, or it may not be taught (§ 6-6 (1) j).
- **The annual plan**, § 6-6 (2): the law is silent on a change of leader mid year. Judgement: the plan and its records stay with the school, the new leader takes it over, and the old leader, now a teacher, needs a line. Whether guidance the old leader documented counts for the year is not confirmed (SVV).
- **Records stay with the school**: § 5-5 (4) and § 5-6 (4) put the five year keeping duties on the school, and § 5-11 (5) lets SVV ask for a printout "undertegnet av faglig leder", which after a handover is the new leader. Nothing moves record duties between leaders.
- **Product rules, not law**: "one active leader per school" (spec 0002), the five year retention, moving the old leader's cases, and the plan line status below.

## Requirements

**User stories**:
- As a faglig leder, I want to hand my role to a colleague in one step, so that the school is never without a leader and the successor starts with the plan, the cases and the history.
- As a faglig leder, I want to see what the handover changes before I confirm, so that I know which areas end, which classes lose their medansvarlig and what I must report.
- As a faglig leder with no successor, I want to step down or leave on purpose, with the risk spelled out, so that the school's state in Grønt Lys matches reality.
- As the new faglig leder, I want everything the old leader held, so that I can carry on without asking Grønt Lys for help.

**Acceptance criteria** (the contract):

- **AC-1** (where): "Personer" gets a "Faglig leder" section above the list, for the active faglig leder only, showing their own name and the buttons "Overlat rollen" and "Gå av uten etterfølger". Both are write actions under `member.handover` (spec 0004's key, already `faglig_leder` only), behind step up (spec 0014). In a closed school the section shows no buttons and the server answers `read_only`; anyone else gets `not_found` as for the rest of the page (spec 0010 AC-2).
- **AC-2** (who can take over): "Overlat rollen" lists the school's members with status `active` and role `teacher` or `deputy_lead`, by family name, given name, then id. Office staff, invited, `no_login`, deactivated and anonymised members are never listed, and the server refuses them with `not_eligible` ("Personen kan ikke overta rollen. Bare en aktiv lærer eller faglig medansvarlig kan bli faglig leder."). With nobody to list the dialog says "Ingen ved skolen kan overta rollen ennå. Inviter etterfølgeren som lærer først, så kan du overlate rollen når personen har godtatt." with a link that opens "Inviter person".
- **AC-3** (preview): after picking a person the dialog shows, before any write, what will happen, all read through `readHandoverPreview` under no lock: "Du blir lærer. <Navn> blir faglig leder."; each current medansvarlig area of the successor that ends ("Ansvaret for <område> avsluttes"); each offered class whose cover becomes `none` (AC-11's rule) ("<klasse> får ingen faglig medansvarlig. Klassen kan bare undervises hvis <Navn> selv har undervisningsrett i den, eller noen andre blir medansvarlig (trafikkopplæringsforskriften § 6-6 (5))."); the count of cases that move ("<n> saker du eier, flyttes til <Navn>") and those that stay (AC-7); a waiting leader invite that would be withdrawn (AC-9), named; and the fixed warnings: "<Navn> må være godkjent som faglig leder av Statens vegvesen (trafikklærerforskriften § 5).", "Meld fra til Statens vegvesen straks når faglig leder byttes (trafikkopplæringsforskriften § 5-3 (6)).", and "Har <Navn> ikke to-trinns innlogging, må det settes opp ved neste innlogging.". When the successor's teacher card has no current `faglig_leder_training` competence it adds, without blocking, "<Navn> har ikke registrert faglig lederkurs på lærerkortet." The confirm button reads "Overlat rollen til <Navn>".
- **AC-4** (the handover write): one transaction under `lockLeaderContext` re-reads the actor and the successor, runs core's checks again, and then, in this order: ends the successor's current deputy areas (`deputy_area_assignment.ended_on` today with one `deputy_area_ended` per area, as spec 0015 AC-11, but without its `areaRole` member write, since the role goes straight to faglig leder); moves the cases (AC-7); records `leader_handover` (actor the outgoing leader, member the successor); and swaps the two member rows through `app_change_leader` (AC-13): the outgoing leader to `active` `teacher`, the successor (`teacher` or `deputy_lead`) to `active` `faglig_leder`. Any refusal rolls back all of it.
- **AC-5** (after the handover): the old leader's response is "Du er nå lærer. <Navn> er faglig leder." and the page goes to `/s/<slug>`, since "Personer" is no longer theirs. From the next request each sees the school as their new role (access is resolved from `member` on every call). The new leader without two factor lands on `/konto/to-trinn` at the next page (spec 0014 AC-4). Nothing else of either person changes: names, account, teacher card, authorisations, approval period and plan lines stay as they were.
- **AC-6** (refusals): a successor whose status or role changed since the dialog opened, or who is the actor, answers `invalid_transition` ("Noen har endret denne personen. Last siden på nytt."); an actor who is no longer the active leader gets `not_found` (the handler's check); a paused school shows the paused page to everyone, so no handover happens there (spec 0002 AC-5).
- **AC-7** (cases move): every `case_file` whose `owner_member_id` is the outgoing leader, open or closed, gets the successor as owner, with one `owner_changed` case event each (actor the outgoing leader, `{ from, to }` as spec 0003), written by core's `handoverCaseOwners`, which unlike `changeFields` also covers frozen (closed or cancelled) cases. A case on which the successor is a `controller` person keeps its owner, since a controller never owns the work it checks (spec 0019 AC-6); the preview says "<n> saker beholder deg som eier fordi <Navn> er kontrollør på dem. Flytt dem etterpå." A case with audience `owner_rep` (spec 0029, a report about a faglig leder sent to the owner representative) also keeps its owner, since it belongs to the owner representative and not to the leader role; the preview leaves it out of both counts. The old leader keeps reading only cases they still own or are a named person on (`app_case_visible`, unchanged).
- **AC-8** (the annual plan): nothing in the plan is rewritten. Plan writes follow the active leader through the existing RLS, so the new leader manages the plan at once and the old leader sees "Min plan". `performed_by_member_id` keeps the old leader's id and their name still shows on each execution. `lineStatus` gains `leader` between `left` and `overdue`: a line whose teacher is now the school's faglig leder shows "Er faglig leder", is never overdue, never counts in Innboks and is never asked for a gap reason at close; the leader may still remove it. `lineStatus`'s teacher argument gains `role` for this. The old leader, now a `teacher` with no line, gets spec 0025 AC-14's `plan_line_missing` readiness gap with no new code (that gap is built in #122's milestone 3; until then the plan page alone shows they have no line).
- **AC-9** (a waiting leader invite): a waiting `faglig_leder` invite beside an active leader cannot arise today (only the platform invites a leader, and only with no active leader; reactivation refuses with `faglig_leder_invite_pending`). Should one exist, the preview names it ("Invitasjonen til <e-post> som faglig leder trekkes tilbake.") and the write revokes it first through core `handover`'s `revoke` (spec 0002 AC-19), recording `invite_withdrawn`. Inside a school nobody else withdraws a leader invite; the platform keeps spec 0002 AC-20.
- **AC-10** (no successor, the dialog): "Gå av uten etterfølger" opens a dialog with the warning "Skolen står da uten faglig leder. En trafikkskole må ha en godkjent faglig leder (trafikkopplæringsforskriften § 5-3 (1)), og Statens vegvesen kan sette en frist for å avvikle skolen og forby nye elever (§ 5-12 (8)). Meld fra til Statens vegvesen straks (§ 5-3 (6)). Ingen ved skolen kan gjøre det bare faglig leder kan før Grønt Lys har invitert en ny faglig leder." It asks "Hva skjer med deg?" with "Jeg fortsetter som lærer" (default) and "Jeg slutter ved skolen" (then "Siste dag", a date not after today, default today, Oslo), and a required checkbox "Jeg forstår at skolen står uten faglig leder". The button reads "Gå av som faglig leder".
- **AC-11** (no successor, the writes): one transaction under `lockLeaderContext`. Staying: records `leader_stepped_down` (actor and member the leader), then sets the leader's own row to `active` `teacher` through `app_change_leader(null)` (AC-13). Leaving: records `leader_left`, `employment_changed` and `member_deactivated`, sets the teacher profile to `left` with `employed_to` the chosen day (spec 0013 AC-9's `employmentChange`, here allowed on the leader's own card), then deactivates the row with `deactivated_at` now (core `deactivate` with `noSuccessor: true`). Events go first because `member_event` inserts need the actor to still be the leader. Cases are not moved (there is nobody to move them to); when leaving, a deactivated owner reads nothing. The response is "Du er ikke lenger faglig leder." and the page goes to `/s/<slug>` when staying, or to the landing when leaving (the school now answers `not_found` for them).
- **AC-12** (after no successor): the school has no active leader, which spec 0002 allows. Leader only pages and functions answer `not_found` to everyone; teachers keep working. The admin area shows "Ingen faglig leder" (spec 0008 AC-4), and the platform invites a new first leader as today (spec 0002 AC-20). A former leader who stayed as a teacher cannot be invited as leader again by the platform (`member_one_per_account`), so the new leader is someone else, or the platform reinstates them by hand (a known limit).
- **AC-13** (database backstop): a new `SECURITY DEFINER` function `app_change_leader(p_incoming uuid)` (owner owned, `search_path = public, pg_temp`, `REVOKE ALL FROM PUBLIC`, EXECUTE to `gront_lys_app` only) is the only app role path that changes a faglig leder's role or makes someone faglig leder. It raises `insufficient_privilege` unless `app_actor_is_faglig_leder()`. With an incoming member it raises `check_violation` (constraint name `leader_handover_invalid`) unless that member is in `app_school_id()`, is not the caller's own member, is `active` with role `teacher` or `deputy_lead`, holds no current deputy area, and the school is not closed; then it updates the caller's row to `teacher` and the incoming row to `faglig_leder`, in that order (the `member_one_faglig_leder` index rejects the other order). With `null` (step down, AC-11) it updates only the caller's row to `teacher`. It changes no other column, so `owner_rep` (spec 0029) stays where it is. Because the function runs as its owner, `member_app_guard` lets its writes through; the guard itself needs no change from this spec, and spec 0029's rule that the leader may not change an owner representative's row (spec 0029 AC-5) then needs no handover exception either, since neither swap nor step down is an app role write.
- **AC-14** (audit): `memberEventKinds` gains `leader_handover`, `leader_stepped_down` and `leader_left` (ids only, no roles, names or values). The school log (spec 0016) shows them as "<A> overlot rollen som faglig leder til <B>", "<A> gikk av som faglig leder uten etterfølger" and "<A> gikk av som faglig leder og sluttet ved skolen". Every write in AC-4 and AC-11 records its events in the same transaction.
- **AC-15** (for the change notice): these three kinds plus `member_deactivated` are what #148 reads to start a § 5-3 (6) notice, dated by the event's `created_at` (the transaction's `now`). This spec builds no notice itself.
- **AC-16** (quality): the section and both dialogs meet WCAG 2.1 AA (keyboard, visible focus, labelled controls, 390px), pass axe, use only Paraglide strings, and `pnpm lint` passes.
- **AC-17** (owner representative, spec 0029): `owner_rep` is independent of the role. A handover never moves it, whichever of the two holds it, and a successor who holds it may take over (a one person school). Staying as a teacher with no successor keeps it. Leaving the school with no successor while holding it is refused with `owner_rep_protected` ("Eierrepresentanten endres bare av Grønt Lys.") in core before any write, and by `member_app_guard` on a raw update (spec 0029 AC-5); Grønt Lys moves the marker first. The no successor dialog then offers only "Jeg fortsetter som lærer", with that sentence as the reason. This AC applies once spec 0029 is built; until then `owner_rep` does not exist.

## Decision

- **Option 2**: hand over only to an active member, with an outside successor invited as a teacher first; one confirmed write that ends the successor's areas, moves the old leader's cases and swaps the rows through one definer function. See [rationale.md](rationale.md).
- **No successor invite.** The issue's first step (a leader invite inside the school, extending `member_app_guard` and the `member_invite` policies) is dropped: the `member_invite` policies keep refusing `faglig_leder` members on the app role, and the accept keeps `handover_required` as an error that cannot be reached from the app.
- **Successor areas end in the write**, never refused with `deputy_areas_open`: the law ends them anyway (§ 6-6 (5)), and refusing would only send the leader to end each area by hand first.
- **One permission key**: both actions use `member.handover`. No new key in spec 0004's matrix.
- **Implementation skills**: none beyond the project's own; the definer function follows `app_redact_plan_event` (migration 0035) and `app_actor_is_faglig_leder` (migration 0018).

### Amendments to earlier specs

- Spec 0002: the handover goes only to an active `teacher` or `deputy_lead`; core `handover`'s invited branch stays but the edge never calls it. AC-19's revoke stays as defence (AC-9 here).
- Spec 0010: AC-13's "the actor's own row shows no actions" stands; the leader's own actions live in the new section (AC-1), not on the row.
- Spec 0013: AC-9's leaving write is allowed on the leader's own card only through AC-11 here.
- Spec 0015: AC-11's area ending also runs inside the handover (AC-4), without its role write.
- Spec 0025: `lineStatus` gains `leader` (AC-8).

### Milestones

Build when the migration lane is free (one migration in flight at a time). Spec 0029 also changes the `member` rules (`member_app_guard`, `owner_rep`), so the two builds run one after the other, never as parallel PRs; whichever goes second adds AC-17's checks against the other's code.

1. The handover: migration (the three kinds, `app_change_leader`), core, db, server functions, the section and dialog, deputy areas, case moves, the plan line status, the audit words, e2e (AC-1 to AC-9, AC-13 to AC-16).
2. No successor: the dialog and both writes, e2e (AC-10 to AC-12, AC-14, AC-16, and AC-17 if spec 0029 is built by then).

## Feature design

**Data model sketch**: no new table.

| Change | Detail |
|---|---|
| `member_event.kind` CHECK | from `memberEventKinds`, plus `leader_handover`, `leader_stepped_down`, `leader_left`; the `from_role` and `to_role` CHECK is unchanged (none of the three carries roles) |
| `app_change_leader(p_incoming uuid) returns void` (`null` steps down) | `SECURITY DEFINER`, volatile (it writes), owner owned, pinned `search_path`, `REVOKE ALL FROM PUBLIC`, EXECUTE to `gront_lys_app`; checks and writes as AC-13; raises with `TABLE = 'member'` |
| `plan_line` | nothing stored; `leader` is derived in `lineStatus` from the line's member role |

**State transitions** (member rows, one transaction each):

- Handover: outgoing `active faglig_leder` → `active teacher`; incoming `active teacher` or `active deputy_lead` (areas ended first, so `teacher`) → `active faglig_leder`.
- Step down: `active faglig_leder` → `active teacher`.
- Leave: `active faglig_leder` → `deactivated faglig_leder` (`deactivated_at` now; the role stays, as for every deactivated leader).

**API surface** (server functions in `apps/web/src/features/people/server.ts`, each `schoolInput` plus `schoolHandler`):

| Function | Action | Key inputs | Key outputs | Key errors |
|---|---|---|---|---|
| `listHandoverCandidates` | `member.handover` | none | members (id, name, role) | `read_only` |
| `readHandoverPreview` | `member.handover` | `incomingMemberId` | areas ending, classes losing cover, cases moving and kept, waiting invite, `leaderCourseMissing` | `not_eligible`, `read_only` |
| `handOverLeader` | `member.handover`, step up | `incomingMemberId` | `{ incomingName }` | `not_eligible`, `invalid_transition`, `read_only` |
| `stepDownAsLeader` | `member.handover`, step up | `choice: 'stay' \| 'leave'`, `lastDay?` (date, required for leave), `understood: true` | none | `date_in_future`, `read_only` |

**Core** (`packages/core/src/tenancy/handover.ts`, pure): `handoverCandidates(members)`, `canTakeOver(member)` (AC-2), `handoverPreview(facts)` (AC-3: areas, classes losing cover by running readiness's class cover on the facts with the successor as leader and their areas ended, cases split by the controller rule, the course warning), `leaderStepDown(member, choice, ctx)` (AC-11, using `memberTransition`'s `deactivate` with `noSuccessor`). `packages/core/src/cases/` gains `handoverCaseOwners(cases, from, to, actor)` returning the owner changes and their `owner_changed` events. `lineStatus` in `packages/core/src/planning/` gains `leader`.

**DB** (`packages/db/src/leader-handover.ts`): `readHandoverFacts`, `handOverLeader`, `stepDownAsLeader`, reusing `lockLeaderContext`, `endDeputyArea`'s write, `recordMemberEvent` and the teacher card's employment write.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| every write | today, `ended_on`, `deactivated_at`, event `created_at` | `ctx.now` from the server clock; today is `osloDay(ctx.now)` |
| candidates | who may take over | `member` rows with `status = 'active'` and role `teacher` or `deputy_lead`, read under RLS |
| preview | areas ending | the successor's `deputy_area_assignment` rows with `ended_on` null |
| preview | classes losing cover | `class_offered` current rows, `licence_class.deputy_area`, `class_authorisation` of the successor and every area holder, through readiness's class cover |
| preview | cases moving and kept | `case_file.owner_member_id` = the actor and `audience` not `owner_rep`; `case_person` rows with role `controller` and member the successor |
| preview | waiting leader invite | `lockLeaderContext`'s `pendingLeaderInviteId`, its `member_invite.email` |
| preview | course warning | the successor's `teacher_competence` rows of kind `faglig_leder_training`, `isCurrentCompetence` |
| handover | outgoing member | `scope.memberId`, re-read under the lock |
| handover | event actor and member | outgoing `scope.memberId`, incoming `incomingMemberId` |
| leave | `employed_to` | `lastDay` from the form, checked not after today (Oslo) |
| after | redirect target | `/s/<slug>` (stay or handover), the account landing (leave) |
| plan | `leader` status | the line's member `role = 'faglig_leder'` read with the plan |

**Key invariants**:
- A school has at most one active faglig leder at every commit, and on the app role a leader's role changes only through `app_change_leader` (handover, or step down with `null`).
- Only someone already active at the school as a teacher becomes faglig leder in the app; the platform's first leader invite is the only other way in.
- Nobody is a faglig leder and a medansvarlig at once: areas end in the same transaction as the handover.
- After a handover the old leader owns no case where the successor is not a controller, except `owner_rep` audience cases (spec 0029).
- The plan, its executions and its history are never rewritten by a handover.
- Every handover or step down and its events commit together or not at all.

**Security model**: only the active faglig leder, behind step up; the server check, core, the definer function and `member_app_guard` all hold it. The app role still cannot make anyone faglig leder outside the function. No names, emails or values go into `member_event`, logs or Sentry; the preview returns names only to the leader, who already reads them on "Personer".

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: a leader hands over to a teacher; the rows swap, `leader_handover` is recorded, the old leader lands on the school as a teacher and the new one sees "Personer", verifies **AC-4**, **AC-5**, **AC-14**.
- Deputy successor: a `deputy_lead` with the `mc` area takes over; the area ends, the preview listed the MC classes losing cover, the readiness board shows them, verifies **AC-3**, **AC-4**.
- Cases: the leader owns three open and two closed cases and the successor is controller on one of them; four move with `owner_changed`, one stays, verifies **AC-7**.
- Plan: the successor's own line shows "Er faglig leder" and is not overdue; the old leader has a `plan_line_missing` gap, verifies **AC-8**.
- Concurrency: two leader tabs hand over to two different people; the second gets `not_found` or `invalid_transition` and nothing changes, verifies **AC-6**.
- Database: on the app role, a teacher calling `app_change_leader` gets `42501`; the leader calling it on an office member, an invited member, themself or a member with a current area gets `leader_handover_invalid`; a direct `UPDATE member SET role = 'faglig_leder'` by the leader fails on `member_one_faglig_leder`, verifies **AC-13**.
- No successor: stay leaves zero active leaders and an active teacher; leave deactivates and sets the card `left`; both record their events, verifies **AC-11**, **AC-12**.
- Permission: a teacher calling `handOverLeader` gets `not_found`; in a closed school the leader gets `read_only`, verifies **AC-1**.

## Build plan

1. Migration: the three member event kinds in the CHECK and `app_change_leader`; catalog guard sees the new definer function, satisfies **AC-13**, **AC-14**.
2. Core `tenancy/handover.ts` (`canTakeOver`, `handoverCandidates`, `handoverPreview`) with tests, satisfies **AC-2**, **AC-3**, **AC-9**.
3. Core `handoverCaseOwners` with tests, including frozen cases and the controller rule, satisfies **AC-7**.
4. DB `leader-handover.ts`: `readHandoverFacts` and `handOverLeader` (lock, re-check, areas, cases, event, function), integration tests incl. the database refusals, satisfies **AC-4**, **AC-6**, **AC-9**, **AC-13**.
5. Server functions `listHandoverCandidates`, `readHandoverPreview`, `handOverLeader` with step up, satisfies **AC-1**, **AC-2**, **AC-6**.
6. The "Faglig leder" section and the handover dialog on "Personer", the redirect and message, satisfies **AC-1**, **AC-3**, **AC-5**.
7. `lineStatus` `leader` with the plan and Innboks words, satisfies **AC-8**.
8. Audit words for the three kinds in the school log, satisfies **AC-14**, **AC-15**.
9. Milestone 1 proof: Playwright and axe over the section and dialog at 390px, satisfies **AC-16**.
10. Core `leaderStepDown`, DB `stepDownAsLeader` (events first, profile, row), server function and the no successor dialog, satisfies **AC-10**, **AC-11**, **AC-12**, **AC-17**.
11. Milestone 2 proof: e2e for stay and leave, axe at 390px, satisfies **AC-12**, **AC-16**.

## Consequences

**Positive**:
- A school can change its faglig leder without Grønt Lys, in one step that leaves no gap and no stale access.
- The handover reuses the invite, the deputy area write, the case event and the plan's RLS; the only new database surface is one function and three event kinds.
- The events give #148 what it needs for the § 5-3 (6) notice.

**Negative / tradeoffs**:
- An outside successor shows as "Lærer" between joining and the handover, and joining starts a § 5-3 (7) staff notice (#148), which is correct but may surprise.
- Moving closed cases rewrites who owns them; the `owner_changed` events keep the trail, but a case list sorted by owner changes.
- A leader who stays as a teacher with no successor keeps the cases they own until a new leader moves them.
- A former leader cannot be invited back as leader by the platform, since they are still a member; reinstating them is SQL by hand.

**Neutral**:
- `member_app_guard` and the `member_invite` policies do not change, contrary to the issue's plan.
- One migration, small; it must be the only migration in flight when it merges.

## Gotchas

- `member_event` inserts and `member_app_guard` both ask "is the actor the active leader?" at each statement, so every event and every other write goes before the row swap; the swap itself runs as the function's owner.
- `app_actor_is_faglig_leder()` is `STABLE`; inside the function call the outgoing row is still the leader when checked, then both updates run.
- An open leader hospitering (spec 0026) with the old leader as observer can no longer be counted by the new leader (`countHospitering` needs the active leader as observer); the new leader changes the people on it first.
- Inbox items and case visibility for "the faglig leder" follow the role, so they move on their own; only owner based things need AC-7.
- The new leader's two factor is enforced on the next page, not in the handover; a successor who cannot set it up is stuck until they do (spec 0014 AC-4).
- A paused school cannot hand over at all, since everyone sees the paused page.

## Follow-up

Open work is tracked in GitHub Issues:
- [Faglig leder handover and leaving](https://github.com/shift-primal/gront-lys-app/issues/158)
- [Change notice to Statens vegvesen](https://github.com/shift-primal/gront-lys-app/issues/148)
- [Send Statens vegvesen our open questions](https://github.com/shift-primal/gront-lys-app/issues/119)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
