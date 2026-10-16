# Epic: People and readiness

The school, its teachers, their authorisations, and one clear answer to "is the school lawfully set up?". Back to [the scope index](./index.md).

## Slice 3: Readiness

### 15. School information and teaching offer · done
The school profile (F-070) in sections with one save each, and the classes the school offers (F-071) with each class's TEA confirmation date and removal reason.
**Done when:** the faglig leder can edit legal details, contacts, and addresses section by section, add or remove an offered class, and record when it was seen on TEA.
spec [0011](../specs/0011-school-information/index.md)
code in `apps/web/src/features/school-info/`, `packages/core/src/tenancy/school-info.ts`, `packages/db/src/school-info.ts`
- [x] Design it (spec): `/architect school information and teaching offer`
- [x] Build it: `/develop school information and teaching offer`
  - [x] Thin thread: core rules, migration 0020 (`class_offered`, `school_event`, the leader guard on `school`), `/s/<slug>/skole` with "Navn og godkjenning" end to end (AC-1 to AC-4, AC-7 to AC-9, AC-15)
  - [x] The other sections: both addresses and contact (AC-2, AC-5 to AC-9)
  - [x] Classes: list, add, seen in TEA, remove, earlier classes (AC-10 to AC-14)
  - [x] Prove it: Playwright and axe over the page and its dialogs (AC-1, AC-16)
- [x] Verify it: `/check verify school information and teaching offer`
- [x] Test it: `/test school information and teaching offer`

### 16. Teacher list and teacher card · done
A searchable, filterable teacher list (F-030) and a teacher card split into sections (F-031): profile, status, health certificate date, employment dates, competences (F-035), and teaching toggles for TGK, TIM, and first aid (F-034). A teacher can edit their own contact details.
**Done when:** the faglig leder can find a teacher and edit each section on its own; a teacher sees and edits only their own card; the card has no inline form walls.
spec [0013](../specs/0013-teacher-list-card/index.md)
- [x] Design it (spec): `/architect teacher list and teacher card`
- [x] Build it: `/develop teacher list and teacher card`
  - [x] Thin thread: core rules, migration 0021 (`teacher_profile`, `teacher_health`, `teacher_competence`, the guards, new `member_event` kinds), the list and the card with "Kontakt" end to end (AC-1 to AC-6, AC-12, AC-13, AC-15)
  - [x] Employment, health certificate and teaching sections, leaving, the office refusal (AC-7 to AC-10, AC-12 to AC-14)
  - [x] Competences: list and dialogs, the first aid warning (AC-10 to AC-13)
  - [x] Prove it: Playwright and axe over the list, the card, its dialogs and the self path (AC-1, AC-16)
- [x] Verify it: `/check verify teacher list and teacher card`
- [x] Test it: `/test teacher list and teacher card`

### 17. Class authorisations and deputy areas · in-progress
Record and confirm each teacher's class authorisations (F-032): what was shown, date checked, valid until, confirmed by. Assign deputy lead areas, at most one per area (F-033). The lifecycle is waiting for confirmation → active → historical.
**Done when:** a faglig leder can confirm an authorisation in a small focused dialog; it turns historical when its date passes; assigning a deputy area asks for step up and refuses a second holder for the same area.
spec [0015](../specs/0015-class-authorisations-deputy-areas/index.md). Build after #12 (one migration in flight at a time). Code in `packages/core/src/people/authorisation.ts` and `deputy.ts`, `packages/db/src/authorisations.ts`, `apps/web/src/features/teachers/`.
- [x] Design it (spec): `/architect class authorisations and deputy areas`
- [x] Build it: `/develop class authorisations and deputy areas`
  - [x] Thin thread: core rules, the migration (two tables, the append only check log, the deputy column, leader only policies), "Klassegodkjenninger" with add and confirm end to end (AC-1 to AC-4, AC-6, AC-13 to AC-15, AC-17)
  - [x] History, end and remove, "Vis kontroller" (AC-5, AC-7, AC-13, AC-14)
  - [x] Deputy areas: eligibility, assign and end with step up, takeover, the role following the areas, the people page changes (AC-8 to AC-11, AC-13 to AC-15)
  - [x] Teacher list "Klasser" and "Klasse" filter, then prove it: Playwright and axe (AC-1, AC-12, AC-16)
- [x] Verify it: `/check verify class authorisations and deputy areas`
- [x] Test it: `/test class authorisations and deputy areas`

### 18. Compliance readiness board · in-progress · GA
One computation of whether the school is lawfully set up (F-088), covering the school check (F-007) and class coverage (F-071): offered classes, faglig leder and deputy cover, confirmed authorisations, TEA confirmation, recertifications, health certificates, first aid, routines, and unreported changes. A grid of classes and people in green, yellow, or red, where every red cell links to the exact fix. A summary sits on top of the inbox.
**Done when:** the board and the inbox summary always agree; each red cell names the rule it breaks and opens the field that fixes it; fixing it turns the cell green without a reload of the whole board.
From spec 0011: derive "ready" per class from `class_offered.tea_confirmed_on` plus cover, and decide whether deputies may read the school page (a `school.viewInfo` roles change).
spec [0022](../specs/0022-compliance-readiness-board/index.md). No migration. Code in `packages/core/src/readiness/`, `packages/db/src/readiness.ts`, `apps/web/src/features/readiness/`.
- [x] Design it (spec): `/architect compliance readiness board`
- [x] Build it: `/develop compliance readiness board`
  - [x] Core `readiness` with cover, class and person gaps and the counts; `readiness.view` (AC-2, AC-4 to AC-6, AC-11)
  - [x] The "Klasser" tab with class rows, people, the fixes on the board and "Hvorfor?" (AC-1, AC-3, AC-5 to AC-8, AC-12)
  - [x] The tab count and the Innboks summary (AC-9, AC-10)
  - [x] Prove it: Playwright and axe at 390px, the auth and closed school checks, demo seed rows (AC-1, AC-13)
- [ ] Verify it: `/check verify compliance readiness board`
- [ ] Test it: `/test compliance readiness board`

## Next

### 38. Change notice to Statens vegvesen · needs a decision
Collect reportable changes (teachers, offered classes, leader roles) as they happen and produce the letter to the road authority (F-072), then mark them as sent.
**Done when:** every reportable change lands on the next letter on its own; the letter downloads as a PDF; marking it sent clears those changes from readiness.
From spec 0011: read class periods from `class_offered` and other changes from `school_event`; decide whether a class removed as "Lagt til ved en feil" stays off the letter. Ask Statens vegvesen first whether a new org number needs a new approval, and the notice deadline for name, org number and class changes (the law does not say).
- [ ] Design it (spec): `/architect change notice to Statens vegvesen`

### 40. Approvals matrix
A read and confirm view of every teacher's approvals across classes (F-038), sharing the same data as the teacher card, so nothing is edited in two places.
**Done when:** the matrix shows every teacher against every class, and a change made here shows on the teacher card at once (same record).
- [ ] Build it: `/develop approvals matrix`

### 47. Guided school setup
A guided path for a new school (F-089): school information → classes offered → teachers → authorisations → deputy leads → routines → first annual plan → first report, with a progress card until it's done.
**Done when:** a new faglig leder can go from an empty school to a green readiness board by following the steps; each step shows what is left and links to the right page.
- [ ] Build it: `/develop guided school setup`

### 51. Faglig leder handover and leaving · needs a decision
Hand the faglig leder role to a successor or leave with no successor (spec 0002's `handover` and `noSuccessor` rules), with the successor invite, the warning that the successor must be approved as faglig leder (trafikklærerforskriften § 5), and naming any waiting leader invite the handover withdraws. Parked on #16 by specs 0002 and 0010; split out by spec 0013.
**Done when:** the active faglig leder can hand over to an invited successor or an existing teacher in one confirmed step, or leave with an explicit "no successor" choice; the old leader stays a teacher; every step is in `member_event`.
From spec 0013. From spec 0015: a successor who is `deputy_lead` has their areas ended in the handover write (or it is refused with `deputy_areas_open`), since a faglig leder holds no area.
- [ ] Design it (spec): `/architect faglig leder handover and leaving`
