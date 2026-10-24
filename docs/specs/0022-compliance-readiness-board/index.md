# 0022. Compliance readiness board: one pure computation of whether the school is lawfully set up, shown as a class grid on Lærere and a summary on Innboks

**Date**: 2026-10-16
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0022-compliance-readiness-board).

## Summary

The faglig leder gets one answer to "is the school lawfully set up right now?". A single function in core reads the school's offered classes, the leader's and teachers' class authorisations, the deputy areas, health dates and first aid, and returns every gap with how serious it is (red or yellow), the rule it breaks and what fixes it. The Lærere page gets a "Klasser" tab with one row per offered class and a list of people with gaps, and Innboks shows a one line summary from the same function, so the two never disagree. A red cell opens the dialog that fixes it right there; nothing is stored, nothing is blocked. It covers scope #18 (F-088, absorbing F-007 school check and F-071 class coverage) over rows specs [0011](../0011-school-information/index.md), [0013](../0013-teacher-list-card/index.md) and [0015](../0015-class-authorisations-deputy-areas/index.md) already store; each of them deferred readiness to here and promised never to store a derived state.

## Decision

- **Pure computation**: `readiness(facts, today)` in `packages/core/src/readiness/`, exported as `@gront-lys/core/readiness` (pure, no words). No table, no migration. Later rules (routines #31, change notice #38, etterutdanning) add a gap kind to the same function, not a new screen.
- **Types**: `ReadinessFacts` (`licenceClasses`, `offered`, `members` with profile, `healthValidUntil` (since spec 0023 the delivery date, period and parts), competences and `authorisations` with their checks, `areaHolders`). The result is `{ classes: ClassReadiness[], people: PersonReadiness[], counts: { red, yellow } }`; a missing leader shows on each class as `no_leader`, so there is no separate school list. `ClassReadiness` has `cover` (`leader` or `deputy` with `memberId`, `not_required`, `none`), `teaConfirmedOn`, `teacherCount`, `gaps`, `tone` (`ok | warning | danger`). A `Gap` has `kind`, `tone`, `rule` (a code like `tof_6_6_1_j`, worded at the edge), subject ids (`classCode`, `authorisationId`, `memberId`) and `fix` (`confirm` with `authorisationId`, `tea` with `classCode`, `card` with `memberId` and `section`, `people`, `teachers`).
- **Reuse**: `authorisationState`, `isActiveAuthorisation` (spec 0015), `healthWarning` (since spec 0023 `approvalStatus` and `healthState`), `firstAidMissing`, `isCurrentCompetence` (spec 0013). One `classCover(code, …)` holds AC-4, unit tested per class. `readinessCounts(result)` is the only count the tab and Innboks use.
- **DB**: `readReadinessFacts(tx)` in `packages/db/src/readiness.ts`: six reads in one transaction (offered with licence classes; members with profile and health; competences; authorisations; checks; current area holders), reusing `readAuthorisationsOf` (spec 0015). Read only over `class_offered`, `licence_class`, `member`, `teacher_profile`, `teacher_health`, `teacher_competence`, `class_authorisation`, `class_authorisation_check`, `deputy_area_assignment`, on the app role under the leader's RLS.
- **Server functions** (`apps/web/src/features/readiness/server.ts`, bodies in `actions.ts`, `schoolInput` and `schoolHandler` with `hideForbidden: true`): `getReadiness` (classes and people with names, labels, gaps and fix payloads: for `confirm` the authorisation's class, version and latest `valid_until`, for `tea` the `class_offered` id, version and offered from; counts, `readOnly`, `now`) and `readinessSummary` (`{ red, yellow }`; on not found Innboks skips the line). Key `readiness.view`, leader only in `schoolActions` (spec 0004 matrix). Fixes call the existing `confirmAuthorisation` (spec 0015) and the school page's TEA save (spec 0011).
- **Web**: `board.tsx`, `words.ts` (every gap kind and rule to Paraglide), `summary.tsx`; route `apps/web/src/routes/s/$schoolSlug/laerere/klasser.tsx` (static, so it wins over `$memberId`); the Lærere tabs ("Lærere", "Klasser") as links on both routes (`teachers/teachers-tabs.tsx`, `TabNav` in `packages/ui`); the confirm and TEA dialogs exported from their features and reused; card sections get stable ids `klassegodkjenninger`, `kompetanse`, `helseattest`, `faglig-medansvarlig`. The route is in `e2e/routes.ts`.
- **Tones** (picks with runners up): `tea_missing` yellow (seeing the class in TEA is our practice, not law); health expired red, expiring yellow (an expired certificate loses the approval, faglig leder too, tlf § 20; was yellow only until 2026-10-18, PR #102); expired authorisation red (the approval has lapsed); leader course yellow (a missing record is not a missing course); first version checks only the rules with data today; fix through a dialog on the board where one exists, else a link; faglig leder only; gaps in the inbox as a summary only for now.
- **Legal basis** (faglig leder agent, from `docs/legal/`, 2026-10-16): tof § 6-6 (1) j (cover, red), § 6-6 (3) (S needs no leader cover), § 6-6 (4) (exempts only the heavy class courses in tlf §§ 13 to 16, not the class), § 6-6 (5) (area classes by a medansvarlig), tlf § 9 (B96 only by a BE teacher), tlf § 5 (1) and tof § 5-3 (1) (`no_leader`, leader course), tlf §§ 18, 19 (approval periods), tlf § 4 (2) b, § 18 (5), § 20 (health), tof § 6-1 (5) (first aid instructors), tof § 6-6 (1) f and § 5-1 (4) (`no_teacher`, a readiness check: no rule asks for a qualified teacher per offered class, and tof § 4-1 (2) lets a school offer any class; faglig leder agent, 2026-10-21), tof § 5-2, § 5-3 (6) (TEA date, our practice). No rule was found that B78 is covered by B (tof § 6-1 (2), § 29-8). Left out for lack of data: office and hours, student records and backups, teaching plans, vehicles, owner, annual plan, reporting.

## Rejected options

- **A stored readiness table refreshed by triggers or jobs**: two sources of truth that can disagree (the scope forbids it), every write in three features must refresh it, and a date passing needs a job.
- **Its own page in the menu**: one more menu item, and it splits classes from the teacher list they are made of. Runner up; it can move later without changing core.
- **Wait for routines and the change notice**: each later feature adds a gap kind instead.
- **Always link away to fix**: the dialogs exist, and the scope's done when asks for a fix on the board.
- **Deputies see their area**: the duty is the leader's.
- **Build inbox items here**: non case inbox items arrive with #29.

## Acceptance criteria

- **AC-1** (who): only the active faglig leder sees the "Klasser" tab, the board and the Innboks summary; every other role gets no tab, no summary, and not found from `getReadiness` (`readiness.view`, leader only); in a closed school the board is read only (no fix buttons) and every fix answers `read_only`.
- **AC-2** (one computation): `readiness(facts, today)` in `@gront-lys/core/readiness` is the only place that decides a gap; the board, the tab's counts and the Innboks summary call it on the same facts from one db helper, so the same school and day always give the same answer; it stores and changes nothing (F-088: it warns, it never blocks).
- **AC-3** (class rows): "Klasser" lists every current offered class (`class_offered.removed_on` null) in `licence_class.sort_order` with the label, "Dekket av" (the faglig leder's name, the medansvarlig's name with "(medansvarlig)", "Krever ikke faglig leder" for S, or "Ingen"), "TEA" ("Sett i TEA <date>" or "Ikke sett i TEA", the words Skoleinformasjon uses), "Lærere med godkjenning" (members with an active authorisation in the class, signed in yet or not: the right to teach is the approval, not the account; issue 164), and a badge "Klar" (green), "Bør sjekkes" (yellow) or "Må fikses" (red), the worst of its gaps; no offered class shows "Skolen tilbyr ingen klasser ennå. Legg til klasser på Skolen." with a link.
- **AC-4** (cover rule, tof § 6-6 (1) j, (3), (5)): S is always covered; AM146, A1, A2, A, T (a `licence_class.deputy_area`) are covered by an active authorisation in the class held by the faglig leder or the area's current holder; B78 by the faglig leder's active authorisation in B (B78 is never authorised on its own, spec 0015); B96 by the faglig leder's in BE (tlf § 9 (1) since 1 March 2026; until spec 0023's amendment of 2026-10-21 also by one in B96); every other class (AM147, B, BE, heavy classes) by the faglig leder's in the class; "active" is spec 0015 AC-6 (`valid` or `expiring`, member not deactivated and not `left`), and since spec 0023 AC-23 also not lost to an etterutdanning part missing after the period end, and since AC-24 (#193) not after a period end with no new period typed.
- **AC-5** (class gaps): red `no_leader` ("Skolen har ingen aktiv faglig leder", tof § 5-3 (1)) on every class needing leader cover, fix a link to Personer; red `not_covered` ("Ingen faglig leder eller medansvarlig med gyldig godkjenning i <klasse>", § 6-6 (1) j, or "<Navn> er faglig medansvarlig, men mangler gyldig godkjenning i <klasse>" for an area holder without an active one), fix the confirm dialog when the person who should cover it has a current row in the class (expired or waiting), else a link to their card at "Klassegodkjenninger" (the leader's own when no area applies); yellow `no_teacher` ("Ingen lærer har gyldig godkjenning i <klasse>", § 6-6 (1) f; yellow since issue 164: offering a class breaks no rule, only teaching it without a qualified teacher does, and S has no red gap; left out while the class has a red gap), fix a link to Lærere; yellow `cover_expiring` ("Godkjenningen som dekker <klasse> utløper <date>"), fix the confirm dialog; yellow `tea_missing` ("Ikke sett i TEA"), fix the school page's TEA dialog (spec 0011) on the board.
- **AC-6** (people): "Personer" below the classes lists each active `faglig_leder`, `deputy_lead` and `teacher` (not deactivated, profile not `left`) with at least one gap, worst first, then family name, each gap a line with its fix; none gives "Ingen mangler hos lærerne."; gaps: red `authorisation_expired` ("Godkjenningen i <klasse> er utløpt <date>", tlf § 18; fix "Registrer ny kontroll" or end it on the card), yellow `authorisation_expiring` ("… utløper <date>"), yellow `authorisation_waiting` ("<Klasse> venter på kontroll"), both fixed by the confirm dialog; red `first_aid_instructor_missing` ("Mangler gyldig instruktørgodkjenning i førstehjelp", tof § 6-1 (5)) when "Underviser i førstehjelp" is on and `firstAidMissing` holds, link to "Kompetanse"; yellow `health_expired` or `health_expiring` from `healthWarning` (past, or within 6 months; "Helseattesten er utløpt <date>" or "… utløper <date>", tlf § 18 (5); `health_expired` red since 2026-10-18, tlf § 20), link to "Helseattest" (both replaced by spec 0023's `health_due`, `approval_period_missing` and the etterutdanning gaps, and since its amendment of 2026-10-21 `health_missing` by `health_unconfirmed`, red since #193, plus `continuing_education_on_hold` and yellow `b96_without_be`: "B kode 96 uten BE gir ikke undervisningsrett i B kode 96", tlf § 9 (1), link to "Klassegodkjenninger"); yellow `deputy_without_area` ("Faglig medansvarlig uten område", F-007), link to "Faglig medansvarlig"; yellow `leader_course_missing` (faglig leder only, no current `faglig_leder_training`; "Faglig lederkurs er ikke registrert", tlf § 5 (1)), link to the leader's "Kompetanse".
- **AC-7** (fix in place): a dialog fix (confirm, TEA date) opens the existing dialog on the board with the same fields, rules, step up and refusals as on the card or school page; on save the board reloads by router invalidate (no full page load) and shows the new state; `stale` shows the dialog's own words; a link fix goes to the page and section named in AC-5 and AC-6 (card sections get an `id`).
- **AC-8** (each gap is explained): every gap line and red or yellow class status has a "Hvorfor?" disclosure with the rule in plain words and the paragraph ("trafikkopplæringsforskriften § 6-6 (1) j"), from Paraglide; no law text is fetched at runtime.
- **AC-9** (tab counts): the "Klasser" tab shows the number of red rows (classes and people whose worst gap is red) as a count pill when above zero ("Klasser 2"), with the accessible name "Klasser, 2 må fikses".
- **AC-10** (Innboks summary): for the faglig leder, one line above the groups: "Skolen er klar" (green) with no gaps, else "<n> må fikses, <m> bør sjekkes" (red when any red, else yellow), counting rows by their worst gap as the badges do, with a link "Se klasser"; the counts are the board's; other roles see no line.
- **AC-11** (today): every date rule uses `today = osloDay(now)`, `now` read once at the edge per request (spec 0015 AC-6).
- **AC-12** (performance): one board load runs a fixed number of queries (not one per member or class), so a school with 100 members and all 19 classes loads in one round of reads.
- **AC-13** (quality): the tab, board and summary meet WCAG 2.1 AA (keyboard, visible focus, status never by colour alone, at 390px the class grid becomes one card per class), pass axe, use only Paraglide strings, and pass `pnpm lint`.

## Key invariants

- One function decides every gap; no other code compares dates for readiness. The board and the summary read the same facts.
- A board load writes nothing; every fix goes through an existing server function with its own permission, version and step up checks.
- A gap names only ids and class codes in core; names and words are added at the edge.
- An expired health date is red (tlf § 20); since 2026-10-21 nothing about the certificate is stored, so the board only reminds (spec 0023). Etterutdanning is not checked yet; the board's scope note says so, and the approval period design that ties health to the period window and adds etterutdanning is being specced as spec 0023 (decided 2026-10-18).
- A deactivated or left member's authorisation never gives cover.
- Leader only (tof § 6-6 (1) gives the duty to the faglig leder); no health data (since 2026-10-21 none at all), no new personal data, no log lines with names.

## Gotchas

- The `klasser` route must stay static so it wins over `$memberId` under `laerere/`.
- "Covered" means "the record says so": nothing is read from Statens vegvesen.
- B78 counted through B is our practice, not a stated rule.
- The board computes on every load; cheap at school sizes (under a few hundred members), and nothing can go stale.
- Deputies keep no read access to the school page (spec 0011's open question); the board is the leader's.
- Date edges to test: today plus 90 days (authorisation expiring) and 6 months (health).
- Demo seed (spec 0017): Trafikkskole Nord shows one class of each tone (`packages/db/src/seed/demo-data.ts`).

## Where it lives

- Core: `packages/core/src/readiness/readiness.ts`, `packages/core/src/readiness/index.ts`, `packages/core/src/access/school.ts` (`readiness.view`)
- DB: `packages/db/src/readiness.ts`
- Web: `apps/web/src/features/readiness/`, `apps/web/src/features/teachers/teachers-tabs.tsx`, `apps/web/src/routes/s/$schoolSlug/laerere/klasser.tsx`, the Innboks line in `apps/web/src/routes/s/$schoolSlug/innboks.tsx`; `packages/ui/src/components/tab-nav.tsx`, section anchors in `packages/ui/src/components/section.tsx`
- Tests: `packages/core/tests/readiness/readiness.test.ts`, `apps/web/tests/features/readiness/`, `apps/web/e2e/readiness.spec.ts`

## Open

Open work is tracked in GitHub Issues:
- [Full inbox](https://github.com/shift-primal/gront-lys-app/issues/141)
- [Fixed routines and attestations](https://github.com/shift-primal/gront-lys-app/issues/143)
- [Change notice to Statens vegvesen](https://github.com/shift-primal/gront-lys-app/issues/148)
- [Ideas parked for later](https://github.com/shift-primal/gront-lys-app/issues/162)
- [Send Statens vegvesen our open questions](https://github.com/shift-primal/gront-lys-app/issues/119)
