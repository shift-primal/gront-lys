# Epic: People and readiness

The school, its teachers, their authorisations, and one clear answer to "is the school lawfully set up?". Back to [the scope index](./index.md).

## Slice 3: Readiness

### 15. School information and teaching offer · done
The school profile (F-070) in sections with one save each, and the classes the school offers (F-071) with each class's TEA confirmation date and removal reason. Done · spec [0011](../specs/0011-school-information/index.md) · code in `apps/web/src/features/school-info/`, `packages/core/src/tenancy/school-info.ts`, `packages/db/src/school-info.ts`

### 16. Teacher list and teacher card · done
A searchable, filterable teacher list (F-030) and a teacher card split into sections (F-031): profile, status, health certificate date, employment dates, competences (F-035), and teaching toggles for TGK, TIM, and first aid (F-034). A teacher can edit their own contact details. Done · spec [0013](../specs/0013-teacher-list-card/index.md)

### 17. Class authorisations and deputy areas · done
Record and confirm each teacher's class authorisations (F-032): what was shown, date checked, valid until, confirmed by. Assign deputy lead areas, at most one per area (F-033). The lifecycle is waiting for confirmation → active → historical. Done · spec [0015](../specs/0015-class-authorisations-deputy-areas/index.md) · code in `packages/core/src/people/authorisation.ts` and `deputy.ts`, `packages/db/src/authorisations.ts`, `apps/web/src/features/teachers/`

### 18. Compliance readiness board · done · GA
One computation of whether the school is lawfully set up (F-088), covering the school check (F-007) and class coverage (F-071): offered classes, faglig leder and deputy cover, confirmed authorisations, TEA confirmation, recertifications, health certificates, first aid, routines, and unreported changes. A grid of classes and people in green, yellow, or red, where every red cell links to the exact fix. A summary sits on top of the inbox. Done · spec [0022](../specs/0022-compliance-readiness-board/index.md) · code in `packages/core/src/readiness/`, `packages/db/src/readiness.ts`, `apps/web/src/features/readiness/`

### 53. Approval period and etterutdanning · done · GA
Each trafikklærer's and faglig leder's approval period end date, the health certificate as the date it was delivered in the period's last six months, and each etterutdanning part (general, each class group held, faglig leder) with its completion date, on the teacher card and the readiness board: yellow a year before the end (six months for health), red once the period has ended with something missing. Split out of #18 by the pre-ship review on 2026-10-18; group 1's first period ends 31 December 2026 (trafikklærerforskriften § 36).
**Done when:** every active teacher and the faglig leder shows their period, health delivery and parts on the card; the board shows each missing one in the right tone with its rule; a person with no period shows "Godkjenningsperioden er ikke registrert"; nothing beyond dates is stored.
spec [0023](../specs/0023-approval-period-etterutdanning/index.md) · build after #102 (migration `0033`, one migration in flight at a time) · code in `packages/core/src/people/`, `packages/core/src/readiness/`, `packages/db/src/teachers.ts`, `packages/db/src/readiness.ts`, `apps/web/src/features/teachers/`, `apps/web/src/features/readiness/`
- [x] Design it (spec): `/architect approval period and etterutdanning`
- [x] Build it: `/develop approval period and etterutdanning`
  - [x] Data and core: the migration, the period and part rules, reads and writes with RLS (AC-2, AC-4, AC-6, AC-16, AC-17)
  - [x] Card: "Godkjenning og etterutdanning", the reworded "Helseattest", server functions (AC-1, AC-3, AC-5, AC-14, AC-15)
  - [x] Board and list: the new gaps and rules, the scope note, the health column (AC-7 to AC-13)
  - [x] Prove it: Playwright and axe on the card and the board, demo seed (AC-1 to AC-18)
- [x] Verify it: `/check verify approval period and etterutdanning`
- [x] Test it: `/test approval period and etterutdanning`
- [x] Review it (fresh model): `/check review approval period and etterutdanning`
- [x] Document it: `/document approval period and etterutdanning` (CHANGELOG, PR #107)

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
