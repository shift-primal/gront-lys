# 0022. Compliance readiness board: one pure computation of whether the school is lawfully set up, shown as a class grid on Lærere and a summary on Innboks

**Date**: 2026-10-16
**Status**: In Progress

## Summary

The faglig leder gets one answer to "is the school lawfully set up right now?". A single function in core reads the school's offered classes, the leader's and teachers' class authorisations, the deputy areas, health dates and first aid, and returns every gap with how serious it is (red or yellow), the rule it breaks and what fixes it. The Lærere page gets a "Klasser" tab with one row per offered class and a list of people with gaps, and Innboks shows a one line summary from the same function, so the two never disagree. A red cell opens the dialog that fixes it right there; nothing is stored, nothing is blocked.

## Requirements

**User stories**:
- As a faglig leder, I want to see at a glance which offered classes are covered and confirmed, so that the school never teaches a class nobody may lead (tof § 6-6 (1) j).
- As a faglig leder, I want every gap to say which rule it breaks and to fix it in one click, so that I can get the school inspection ready without hunting through cards.
- As a faglig leder, I want a short summary on Innboks, so that I notice a new gap the day it appears.

**Acceptance criteria** (the contract):
- **AC-1** (who): only the school's active faglig leder sees the "Klasser" tab, the board and the Innboks summary; every other role gets no tab and no summary, and `getReadiness` answers not found to them (`readiness.view`, leader only). In a closed school the board shows read only (no fix buttons) and every fix answers `read_only`, as the dialogs already do.
- **AC-2** (one computation): `readiness(facts, today)` in `@gront-lys/core/readiness` is the only place that decides a gap. The board, the tab's counts and the Innboks summary all call it on the same facts read by one db helper, so the same school and day always give the same answer. It stores nothing and changes nothing (F-088: it warns, it never blocks).
- **AC-3** (class rows): the "Klasser" tab lists every current offered class (`class_offered.removed_on` null) in `licence_class.sort_order`, each with: the class label, "Dekket av" (the faglig leder's name, the faglig medansvarlig's name with "(medansvarlig)", "Krever ikke faglig leder" for S, or "Ingen"), "TEA" ("Bekreftet <date>" or "Ikke bekreftet"), the number of active members holding an active authorisation in the class ("Lærere med godkjenning"), and a status badge: "Klar" (green), "Bør sjekkes" (yellow) or "Må fikses" (red), the worst of the class's gaps. No offered class shows "Skolen tilbyr ingen klasser ennå. Legg til klasser på Skolen." with a link.
- **AC-4** (cover rule, tof § 6-6 (1) j, (3), (5)): a class is covered when:
  - S: always (no leader cover needed, § 6-6 (3)).
  - AM146, A1, A2, A, T (a `licence_class.deputy_area`): the faglig leder has an active authorisation in the class, or the current holder of that area has one (§ 6-6 (5)).
  - B78: the faglig leder has an active authorisation in B (B78 is never authorised on its own, spec 0015).
  - B96: the faglig leder has an active authorisation in B96 or in BE (tlf § 9: only a BE teacher may teach B96).
  - every other class (AM147, B, BE and the heavy classes): the faglig leder has an active authorisation in the class. § 6-6 (4) exempts only the heavy class courses, not the class itself.
  "Active" is spec 0015 AC-6 (`valid` or `expiring`, member not deactivated and not `left`).
- **AC-5** (class gaps), each with its words, rule and fix:
  - red `no_leader`: the school has no active faglig leder ("Skolen har ingen aktiv faglig leder", tof § 5-3 (1)); every class that needs leader cover shows it; fix: link to Personer.
  - red `not_covered`: the class is not covered by AC-4 ("Ingen faglig leder eller medansvarlig med gyldig godkjenning i <klasse>", § 6-6 (1) j). In a deputy area with a holder whose authorisation in the class is not active, the words name the holder ("<Navn> er faglig medansvarlig, men mangler gyldig godkjenning i <klasse>"). Fix: when the person who should cover it has a current authorisation row in the class (expired or waiting), the confirm dialog for that row; otherwise a link to that person's card at "Klassegodkjenninger" (the leader's own card when no area applies).
  - red `no_teacher`: no active member at all holds an active authorisation in the class ("Ingen lærer har gyldig godkjenning i <klasse>", § 6-6 (1) f); for S this is the only red. Fix: link to Lærere.
  - yellow `cover_expiring`: the authorisation that gives cover is `expiring` ("Godkjenningen som dekker <klasse> utløper <date>"); fix: the confirm dialog for it.
  - yellow `tea_missing`: `tea_confirmed_on` is null ("Ikke bekreftet i TEA"); fix: the existing TEA dialog from the school page (spec 0011), on the board.
- **AC-6** (people): below the class rows, "Personer" lists each active `faglig_leder`, `deputy_lead` and `teacher` member (not deactivated, profile not `left`) that has at least one gap, worst first, then by family name; each person shows their gaps as lines with the fix. With no person gaps it says "Ingen mangler hos lærerne." Person gaps:
  - red `authorisation_expired`: an authorisation with `ended_on` null is `expired` ("Godkjenningen i <klasse> er utløpt <date>", tlf § 18); fix: the confirm dialog ("Bekreft på nytt"), or end it on the card.
  - yellow `authorisation_expiring`: `expiring` ("… utløper <date>"); fix: the confirm dialog.
  - yellow `authorisation_waiting`: `waiting` ("<Klasse> venter på kontroll"); fix: the confirm dialog.
  - red `first_aid_instructor_missing`: "Underviser i førstehjelp" is on and `firstAidMissing` (spec 0013) holds ("Mangler gyldig instruktørgodkjenning i førstehjelp", tof § 6-1 (5)); fix: link to the card at "Kompetanse".
  - yellow `health_expired` or `health_expiring`: from `healthWarning` (spec 0013: past, or within 6 months) ("Helseattesten er utløpt <date>" or "… utløper <date>", tlf § 18 (5)); a teacher's own duty, so never red; fix: link to the card at "Helseattest".
  - yellow `deputy_without_area`: a `deputy_lead` with no current area ("Faglig medansvarlig uten område", F-007); fix: link to the card at "Faglig medansvarlig".
  - yellow `leader_course_missing` (faglig leder only): no current `faglig_leder_training` competence ("Faglig lederkurs er ikke registrert", tlf § 5 (1)); fix: link to the leader's card at "Kompetanse".
- **AC-7** (fix in place): a fix that is a dialog (confirm an authorisation, TEA date) opens the existing dialog on the board with the same fields, rules, step up and refusals it has on the card or school page. On save the board's data reloads (router invalidate, no full page load) and the cell or line shows its new state; a `stale` answer shows the dialog's own stale words. A fix that is a link goes to the page and section named in AC-5 and AC-6 (card sections get an `id` to land on).
- **AC-8** (each gap is explained): every gap line and red or yellow class status has a "Hvorfor?" disclosure with the rule in plain words and the paragraph ("trafikkopplæringsforskriften § 6-6 (1) j"), from Paraglide messages; no law text is fetched at runtime.
- **AC-9** (tab counts): the "Klasser" tab label shows the number of red rows (classes and people whose worst gap is red) as a count pill when above zero ("Klasser 2"), with an accessible name ("Klasser, 2 må fikses").
- **AC-10** (Innboks summary): for the faglig leder, Innboks shows one line above the groups: "Skolen er klar" (green) when there are no gaps, else "<n> må fikses, <m> bør sjekkes" (red when any red, else yellow), where n and m count rows (classes and people) by their worst gap, as the badges do, with a link "Se klasser" to the tab. The counts are the board's (AC-2). Other roles see no line.
- **AC-11** (today): every date rule uses `today = osloDay(now)`, `now` read once at the edge per request (spec 0015 AC-6).
- **AC-12** (performance): one board load runs a fixed number of queries (not one per member or class), so a school with 100 members and all 19 classes loads in one round of reads.
- **AC-13** (quality): the tab, the board and the summary meet WCAG 2.1 AA (keyboard, visible focus, the status never by colour alone: badge words and icons, works at 390px where the class grid becomes one card per class), pass the axe run, every string is a Paraglide message, and `pnpm lint` passes.

## Decision

**Chosen option**: Option 1: a pure `readiness(facts, today)` in a new `@gront-lys/core/readiness` entry over facts read by one db helper, shown as a "Klasser" tab on Lærere and a one line summary on Innboks, with red and yellow gaps fixed through the existing dialogs on the board. No table, no migration.

It gives one answer computed the same way everywhere (the scope's "the board and the inbox summary always agree"), builds only on rows specs 0011, 0013 and 0015 already store, and keeps every later rule (routines #31, the change notice #38, etterutdanning hours) a new branch in the same function.

**Implementation skills**: `tanstack-start`, `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `shadcn` (user level) · `vitest` (`antfu/skills`, `.claude/skills/`)

## Rationale

The legal basis from the faglig leder agent, the options and every sub decision with its runner up: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**: none new. Read only over `class_offered`, `licence_class`, `member`, `teacher_profile`, `teacher_health`, `teacher_competence`, `class_authorisation`, `class_authorisation_check` and `deputy_area_assignment`, all on the app role under the leader's RLS (the leader reads every row of these tables already).

**Core** (`packages/core/src/readiness/`, exported as `@gront-lys/core/readiness`, pure, no words):
- `ReadinessFacts`: `licenceClasses` (code, deputyArea, sortOrder), `offered` (classOfferedId, code, version, teaConfirmedOn), `members` (id, role, status, givenName, familyName, profile `{ employmentStatus, teachesFirstAid }`, `healthValidUntil`, competences, `authorisations` (the spec 0015 row plus its checks)), `areaHolders` (area → memberId).
- `readiness(facts, today)` → `{ classes: ClassReadiness[], people: PersonReadiness[], counts: { red, yellow } }` (a missing leader shows on each class as `no_leader`, so there is no separate school list). `ClassReadiness`: code, `cover` (`{ by: 'leader' | 'deputy', memberId }` · `{ by: 'not_required' }` · `{ by: 'none' }`), teaConfirmedOn, teacherCount, `gaps`, `tone` (`ok | warning | danger`). `PersonReadiness`: memberId, `gaps`, `tone`. `Gap`: `kind` (the codes in AC-5 and AC-6), `tone`, `rule` (a code like `tof_6_6_1_j`, mapped to words at the edge), the subject ids (`classCode`, `authorisationId`, `memberId`) and `fix` (`{ kind: 'confirm', authorisationId }` · `{ kind: 'tea', classCode }` · `{ kind: 'card', memberId, section }` · `{ kind: 'people' }` · `{ kind: 'teachers' }`).
- Reuses `authorisationState`, `isActiveAuthorisation` (spec 0015), `healthWarning`, `firstAidMissing`, `isCurrentCompetence` (spec 0013). One `classCover(code, …)` function holds AC-4 and is unit tested per class.
- `readinessCounts(result)` is the only count the tab and Innboks use.

**db** (`packages/db/src/readiness.ts`): `readReadinessFacts(tx)`: six reads in one transaction (offered with licence classes; members with profile and health; competences; authorisations; checks; current area holders), no per member query (AC-12). Authorisations and checks reuse `readAuthorisationsOf` (spec 0015).

**API surface** (server functions in `apps/web/src/features/readiness/server.ts`, bodies in `actions.ts`, `schoolInput` and `schoolHandler`, `hideForbidden: true`)

| Function | Method | Key inputs | Key outputs | Key | Key errors |
|---|---|---|---|---|---|
| `getReadiness` | GET | `slug` | classes and people with names, labels, gaps and fix payloads (for `confirm`: the authorisation's class, version and latest `valid_until`; for `tea`: the `class_offered` id, version and offered from), counts, `readOnly`, `now` | `readiness.view` | not found |
| `readinessSummary` | GET | `slug` | `{ red, yellow }` | `readiness.view` | not found (Innboks skips the line) |

Fixes call the existing server functions: `confirmAuthorisation` (spec 0015) and the school page's TEA save (spec 0011). `readiness.view` joins `schoolActions` as leader only (spec 0004 matrix).

**Web**: `apps/web/src/features/readiness/` (`board.tsx`, `words.ts` mapping every gap kind and rule to Paraglide words, `summary.tsx`); route `apps/web/src/routes/s/$schoolSlug/laerere/klasser.tsx` (static, so it wins over `$memberId`); the Lærere tabs ("Lærere", "Klasser") as links on both routes; the confirm dialog and the TEA dialog exported from their features and reused; card sections get stable ids (`klassegodkjenninger`, `kompetanse`, `helseattest`, `faglig-medansvarlig`). The route joins `e2e/routes.ts`.

**Value sourcing**

| Action | Value | Source |
|---|---|---|
| every action | school, actor, role | `schoolHandler` |
| AC-3 | offered classes, order, label | `class_offered` (`removed_on` null) joined to `licence_class` |
| AC-3, AC-5 | TEA date | `class_offered.tea_confirmed_on` |
| AC-4 | the faglig leder | the member with role `faglig_leder` and status `active` (at most one, spec 0002) |
| AC-4 | area of a class, area holder | `licence_class.deputy_area`; current `deputy_area_assignment` (`ended_on` null) |
| AC-4 to AC-6 | authorisation state and latest check | `authorisationState` over `class_authorisation` and its checks (spec 0015) |
| AC-5 | teacher count | active members with an active authorisation in the class |
| AC-6 | health date | `teacher_health.valid_until` through `healthWarning` |
| AC-6 | first aid | `teacher_profile.teaches_first_aid` and current `first_aid_instructor` competences through `firstAidMissing` |
| AC-6 | leader course | a current `teacher_competence` of kind `faglig_leder_training` on the leader |
| AC-6 | deputy without area | role `deputy_lead` and no current area row |
| AC-7 | dialog inputs | the fix payload from `getReadiness` (version and dates as loaded) |
| AC-8 | rule words | a Paraglide message per `rule` code |
| AC-11 | today | `osloDay(now)` |

**Key invariants**
- One function decides every gap; no other code compares dates for readiness. The board and the summary read the same facts.
- Nothing is written by a board load; every fix goes through an existing server function with its own permission, version and step up checks.
- A gap names only ids and class codes in core; names and words are added at the edge.
- A teacher's own duties (health, etterutdanning) are never red.

**Security model**: leader only (tof § 6-6 (1) gives the duty to the faglig leder). The board shows names, class codes, dates and gap kinds, no health data beyond the date the card already holds. No new personal data, no log lines with names. Deputies get no board for now (Follow-up).

**Configuration required**: none.

**Critical test scenarios**
- Cover per class (unit): `classCover` for S, an area class covered by the leader, by the holder, by a holder with an expired row, B78 through B, B96 through BE, a heavy class with only a teacher holding it; verifies **AC-4**, **AC-5**.
- Gaps (unit): each gap kind appears with its tone, rule and fix; worst tone wins; a deactivated or left member's authorisation never gives cover; today plus 90 days and 6 months at the edges; verifies **AC-5**, **AC-6**, **AC-11**.
- Agreement (integration): `getReadiness` counts equal `readinessSummary` for a seeded school; verifies **AC-2**, **AC-10**.
- Queries (integration): facts for 100 members load in the fixed number of queries; verifies **AC-12**.
- Auth (integration): teacher, deputy and office get not found from both functions; a closed school loads read only; verifies **AC-1**.
- Fix in place (e2e): the leader opens Lærere, "Klasser", sees B "Må fikses" because their own B authorisation has run out, confirms it in the dialog on the board, the row turns "Bør sjekkes"; sets the TEA date on B the same way and it turns "Klar"; Innboks shows "Skolen er klar"; axe at 390px; verifies **AC-3**, **AC-5**, **AC-7**, **AC-9**, **AC-10**, **AC-13**.

## Build plan

Tracer Bullet: one class rule end to end first, then thicken.

1. Core `readiness` with `classCover`, the class gaps and `readinessCounts`, unit tests; `readiness.view` in the access matrix; satisfies **AC-2**, **AC-4**, **AC-5**, **AC-11**.
2. Thin thread: `readReadinessFacts`, `getReadiness`, the "Klasser" tab with class rows and badges, the TEA and confirm fixes on the board; satisfies **AC-1**, **AC-3**, **AC-5**, **AC-7**, **AC-8**, **AC-12**.
3. People gaps and the "Personer" list with their fixes and card section ids; satisfies **AC-6**, **AC-7**.
4. The tab count and the Innboks summary; satisfies **AC-9**, **AC-10**.
5. e2e with axe at 390px, the auth and closed school checks, demo seed rows (spec 0017) for a school with one gap of each tone; satisfies **AC-1**, **AC-13**.

## Consequences

**Positive**:
- One answer for "are we lawfully set up?", the same on the board and on Innboks.
- Later rules (routines #31, change notice #38, etterutdanning) add a gap kind, not a new screen.
- No migration, so it does not join the one migration in flight rule.

**Negative / tradeoffs**:
- Etterutdanning hours, routines and unreported changes are not checked yet; the board says what it covers (Follow-up).
- Gaps are not inbox items yet; only the summary line is (F-088 wants both; #29 adds non case items).
- "Covered" means "the record says so": nothing is read from Statens vegvesen.
- B78 counted through B is our practice, not a stated rule.

**Neutral**:
- The board computes on every load; at school sizes (under a few hundred members) that is cheap, and nothing can go stale.
- Deputies keep no read access to the school page (spec 0011's open question): the board is the leader's.

## Follow-up

- [ ] #29: each gap as an inbox item with its fix, from the same `readiness` result.
- [ ] #31 routines and #38 change notice: add their gap kinds here when built.
- [ ] Etterutdanning (tlf §§ 18, 23 to 25): track hours per approval period and add a yellow gap; needs a decision on how hours are recorded.
- [ ] A deputy's view of their own area's classes on the board.
- [ ] Ask Statens vegvesen whether B78 is covered by a B approval for the faglig leder, and whether mørkekjøring or TIM need a separate teacher qualification.
