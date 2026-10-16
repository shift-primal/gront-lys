# 0015. Class authorisations and deputy areas: rationale

Back to [the spec](index.md).

## Context

The faglig leder must make sure only qualified staff teach, and the school may only teach classes the faglig leder, or a faglig medansvarlig, is qualified for (scope #17, features F-032 and F-033, workflow 5 in the domain research). Spec 0013 built the teacher card and left the teacher approval and its classes out of the competence list on purpose: "they are class authorisations (#17)". Spec 0004 migrated `deputy_area_assignment` (three areas, one current holder each, history kept) and the leader only keys `authorisation.confirm` and `deputyArea.assign`, but no screen writes either. Spec 0002 left #17 four questions: keep the area grouping, allow several holders, drive permissions from the area rather than the school wide role, and check the three years of practice.

What nothing decided: the unit an authorisation is recorded in, what "valid until" means, what proof is recorded and how it stays trustworthy, who may record it, when a deputy is eligible, and how the `deputy_lead` role relates to holding an area. #18 (readiness board) and #40 (approvals matrix) read whatever this spec stores, so the shape is load bearing.

Compliance scope: GDPR (approvals are personal data about employees; the school is controller, Grønt Lys processor; no special category data here) and the driving school rules below. This is a Tracer Bullet project (`AGENTS.md`), web, on the existing stack; no new tools.

### The legal basis (faglig leder agent, 2026-10-16, from `docs/legal/`)

| Rule | What it says | What it means here |
|---|---|---|
| tlf § 4 (3), (6); § 7 to § 12 | The trafikklærer approval is given by Statens vegvesen and shown in TSK; B and AM147 come with the base, other classes need their own education (A1/A2/A, AM146, BE and B96, heavy, S, T) | One authorisation per teacher and licence class, recorded from what TSK shows |
| tlf § 2 (1) e, § 18 (6), § 36 | The approval period is five years and ends 31 December; the first periods end 2026 to 2030 by group | "Gyldig til" is the end of the period, hinted to be 31 December; never computed from the health date |
| tlf § 19, § 20, § 24 (2) | Missing etterutdanning loses the approval (all of it, or per class group); losing the health certificate loses it | The leader can end an authorisation mid period ("Avslutt") |
| tof § 6-6 (1) f | The faglig leder makes sure only qualified staff teach | Leader only writes, a confirm checkbox, the log of checks |
| none | How to check or document a teacher's approval | "Hva ble vist" is a product choice; Statens vegvesen / TSK is the strongest proof |
| tof § 6-6 (1) j, (5) | The school teaches only classes the leader or a medansvarlig is competent for; a medansvarlig is possible for AM146, A1, A2, A and T, needs teaching rights and at least 3 years of teaching practice in that class; the leader keeps the main responsibility | Areas MC, AM146, Traktor; eligibility needs active authorisations; a practice tick; the "you cover it yourself" note |
| none | One medansvarlig per class; how the 3 years count; reporting a medansvarlig change | Product rules (one holder, the leader's tick); a non blocking § 5-3 (6) hint |
| tof § 6-6 (3), (4) | S and the heavy classes need no medansvarlig | For #18, not here |
| none (tof § 5-5, § 5-6 are about students) | Retention of authorisation checks | Kept with the school's records and purged with the school |

Not confirmed: whether TSK shows a per class end date, how the three years are counted, and whether a medansvarlig change is reportable.

## Options considered

### Option 1: one row per member and class, an append only check log, derived states, the deputy table made leader only and tied to the role (chosen)

`class_authorisation` holds the fact "this person is recorded for this class" (current until ended); every confirmation is a new `class_authorisation_check` row that the app can never change; the state is computed. Deputy areas reuse spec 0004's table, gain a practice confirmer column, and move the role.

**Pros**: the proof cannot be quietly rewritten; "confirm again without changing the date" is just another check; readiness and the list compute the same state from rows; no new deputy model, so case access keeps working.
**Cons**: two tables and a join to read the latest check; the SQL class filter must repeat the core rule; the role change couples the card to spec 0010's people page.

### Option 2: one row per member and class with the latest check in columns, history in `member_event`

Store `shown`, `checked_on`, `valid_until`, `confirmed_by` on the authorisation row and overwrite them on each confirm; the event log says a confirm happened.

**Pros**: one table, simple reads and filters.
**Cons**: the earlier proof is gone after a re confirm (events carry no values by design), so "history is permanent" (F-032) fails; an update policy must allow overwriting proof.

### Option 3: one row per approval period (a new row per confirmation that changes the date)

Each period is its own row with a status `waiting`, `active`, `historical`, moved by a worker job when the date passes.

**Pros**: matches the lifecycle words of the scope one to one.
**Cons**: a stored status goes stale between job runs and disagrees with the board; "confirm again unchanged" needs either a second row or an update; a scheduled job (#28) becomes a prerequisite.

### Option 4: record per approval group instead of per class

One row per tlf group (base, MC, AM146, BE and B96, heavy, S, T).

**Pros**: fewer rows; matches how etterutdanning lapses.
**Cons**: readiness and offered classes are per licence class, so every reader maps groups back; the base group is not a class. Kasper chose per class (decision card, 2026-10-16).

## Rationale

The legal force is tof § 6-6 (1) f: the leader answers for who teaches. What an inspector will ask is "how did you know?", so the record that matters is the check, with what was shown, when and by whom, kept as written. That rules out Option 2 (proof overwritten) and argues for an append only log, with the database refusing UPDATE and DELETE on it. The state is computed rather than stored (Option 3) because the readiness board must never disagree with the card, and the project already computes health warnings the same way (spec 0013).

Kasper's decision cards (2026-10-16) settled the forks: per licence class (not per group); leader only, with "Kontroller senere" as the waiting state; three "shown" choices (Statens vegvesen / TSK, the teacher's document, other with a note); keep the three areas with one holder; enforce the active authorisations and record the leader's tick for the three years; and link the role to the areas.

Sub decisions made here, each with its runner up:
- **"Gyldig til" is the end of the approval period**, with a non blocking 31 December hint. Runner up: force 31 December; refused because § 30 (2) extensions and early ends make other dates possible.
- **Eligibility counts only the area's classes the school offers today.** Runner up: every class of the area; refused because a school teaching only A2 would need a deputy with A1 and A as well, which the law ("i vedkommende klasse") does not ask.
- **No eligible area without an offered class.** Runner up: allow assigning ahead of offering; refused to keep the rule checkable, and #47 sets up classes first.
- **Expiry does not end a deputy assignment.** Runner up: end it automatically; refused because it would change case access silently on a date, and the leader may simply be late confirming; #18 shows it red instead.
- **`assigned_on` and takeover ends are today.** Runner up: a date input; refused for now (history dates for #38 stay honest), the import (#34) can backfill.
- **"Utløper snart" at 90 days**, from F-032's recertification lead time. Runner up: 6 months as the health certificate; the period end is fixed and known years ahead, so 90 days is enough warning on screen.
- **`B78` is not authorisable.** Runner up: list all 19 units; a separate B78 approval does not exist in tlf.
- **Assign and end ask for step up, confirming does not.** Runner up: step up on confirm too; area changes alter case access (spec 0004), a class check does not, and spec 0014 keeps step up to access changes.
- **Removing `deputy_lead` from invite and role change.** Runner up: keep it and allow area less deputies; refused because then the role and the areas can disagree, which spec 0004's case access already treats as "teacher rights", a confusing state the domain research (F-073) already avoided.

## Options not taken for the deputy model

Per class deputies (five values) and several holders per area were both offered on the card and declined; they would rework `licence_class.deputy_area`, `app_case_visible` and the unique key from spec 0004 for no legal gain.

## Cross check (2026-10-16)

A different model read the draft against the code and specs 0002, 0004, 0010, 0013 and 0014 and found 20 points; Kasper chose to apply every recommended fix. The ones that changed the design: "Deaktiver" is refused while a person holds an area and only `active` members can get one (so the role flip never meets a member `memberTransition` refuses); the role follows the areas through a new core action `areaRole`, while `changeRole` no longer targets `deputy_lead`; a confirm bumps the authorisation's version; expired rows stay current, renewable and endable; the check log gets the project's append only trigger with the `app.purge` exception, and its note may be null so anonymising can clear it; "Gyldig til" is per class when adding several; and an authorisation of a deactivated or `left` member does not count as active. Declined: dropping "Fjern" (a typo should not leave a permanent ended line) and decoupling the role from the areas (Kasper chose linked).
