# 0022. Rationale

## Context

Scope #18 (F-088, absorbing F-007 school check and F-071 class coverage) asks for one computation of whether the school is lawfully set up, shown as a grid where every red cell links to its fix, with a summary on Innboks that always agrees with it. Specs 0011 (offered classes and TEA date), 0013 (teacher card: health date, first aid, competences) and 0015 (class authorisations and deputy areas) store every row it needs; each of them deferred "readiness" to here and promised never to store a derived state.

Without it the leader has to open every card and the school page to know whether a class may be taught, which is exactly the question an inspector asks first.

## Legal basis (faglig leder agent, from `docs/legal/`, 2026-10-16)

| Rule | What it says | What it means here |
|---|---|---|
| tof § 6-6 (1) j | the leader makes sure the school teaches no class that the leader or a medansvarlig lacks formal competence for | the cover rule, red when missing |
| tof § 6-6 (3) | S may be taught without the leader's special education in S | S needs no leader cover |
| tof § 6-6 (4) | heavy classes may be taught without the leader being qualified for the courses in tlf §§ 13 to 16 | exempts only lastsikring, ulykkesberedskap and bane courses, not the class |
| tof § 6-6 (5) | AM146, A1, A2, A and T may be covered by a medansvarlig with teaching rights and 3 years of practice | area classes covered by the holder |
| tlf § 9 | only a BE teacher may teach B96 | B96 covered by BE or B96 |
| tof § 6-1 (2), § 29-8 | no rule found that B78 is covered by B | our practice; ask Statens vegvesen |
| tlf § 5 (1), tof § 5-3 (1) | the leader holds teacher approval, 3 years of practice and the faglig leder course; the school needs an approved leader | `no_leader` red; leader course yellow (a missing record is not proof it is missing) |
| tlf § 18, § 19 | approval periods and etterutdanning are the teacher's own duty; missing them loses approval | expired authorisation red, expiring yellow; etterutdanning later |
| tlf § 4 (2) b, § 18 (5), § 20 | every teacher meets the class D health standard, shown every 5 years | health is the teacher's duty, yellow only |
| tof § 6-1 (5) | first aid points 5 and 6 only by people with an instructor approval from Norsk Førstehjelpsråd | red when someone teaches first aid without it |
| tof § 6-6 (1) f | only qualified staff teach | `no_teacher` red |
| tof § 5-2, § 5-3 (6) | the approval states the school's offer; changes are reported at once | TEA date is our practice, so `tea_missing` is yellow |

Left out for now (no data yet): office and hours, student records and backups, teaching plans, vehicles, owner, annual plan, reporting (tof §§ 4-2, 5-1, 5-3, 5-5, 5-6, 6-6 (2), 7-6).

## Options considered

### Option 1: pure computation in core, shown as a tab on Lærere (chosen)

`readiness(facts, today)` over rows read in one helper; a "Klasser" tab beside the teacher list (as `docs/design/screens.md` draws it) and a summary line on Innboks; fixes through the existing dialogs.

**Pros**: one answer by construction; nothing to keep in sync or migrate; matches the approved design; reuses tested dialogs.
**Cons**: computed on every load; gaps are not inbox items until #29.

### Option 2: a stored readiness table refreshed by triggers or jobs

**Pros**: cheap reads, history of when a gap appeared.
**Cons**: two sources of truth that can disagree (the scope forbids it); every write in three features must refresh it; a date passing needs a job. Refused.

### Option 3: its own page in the menu

**Pros**: room for a people grid and later rules.
**Cons**: one more menu item for the leader; splits classes from the teacher list they are made of. Runner up; can move later without changing core.

## Sub decisions

| Decision | Pick | Why | Runner up |
|---|---|---|---|
| First version's checks | the rules with data today (Kasper's card) | each later feature adds a gap kind | wait for routines and the change notice |
| Place | "Klasser" tab on Lærere (Kasper's card) | the approved design, no new menu item | its own page |
| Fix | dialog on the board where one exists, else a link (Kasper's card) | the scope's done when; the dialogs exist | always link away |
| TEA missing | yellow | seeing the class in TEA is our practice, not law | red |
| Health | yellow only | the teacher's own duty (tlf § 3 (6)) | red when expired |
| Expired authorisation | red | the approval has lapsed; the leader must confirm or end it | yellow |
| Leader course | yellow | a missing record is not a missing course | red |
| Who sees | faglig leder only | the duty is the leader's | deputies for their area |
| Gaps in the inbox | summary only now | non case inbox items arrive with #29 | build inbox items here |
