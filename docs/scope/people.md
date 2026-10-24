# Epic: People and readiness

The school, its teachers, their authorisations, and one clear answer to "is the school lawfully set up?". Back to [the scope index](./index.md).

## Slice 3: Readiness

### 15. School information and teaching offer · done
The school profile (F-070) in sections with one save each, and the classes the school offers (F-071) with each class's TEA confirmation date and removal reason. Done · spec [0011](../specs/0011-school-information/index.md) · code in `apps/web/src/features/school-info/`, `packages/core/src/tenancy/school-info.ts`, `packages/db/src/school-info.ts`

### 16. Teacher list and teacher card · done
A searchable, filterable teacher list (F-030) and a teacher card split into sections (F-031): profile, status, employment dates, competences (F-035), and teaching toggles for TGK, TIM, and first aid (F-034). A teacher can edit their own contact details. Done · spec [0013](../specs/0013-teacher-list-card/index.md)

### 17. Class authorisations and deputy areas · done
Record and confirm each teacher's class authorisations (F-032): what was shown, date checked, valid until, confirmed by. Assign deputy lead areas, at most one per area (F-033). The lifecycle is waiting for confirmation → active → historical. Done · spec [0015](../specs/0015-class-authorisations-deputy-areas/index.md) · code in `packages/core/src/people/authorisation.ts` and `deputy.ts`, `packages/db/src/authorisations.ts`, `apps/web/src/features/teachers/`

### 18. Compliance readiness board · done · GA
One computation of whether the school is lawfully set up (F-088), covering the school check (F-007) and class coverage (F-071): offered classes, faglig leder and deputy cover, confirmed authorisations, TEA confirmation, recertifications, health certificates, first aid, routines, and unreported changes. A grid of classes and people in green, yellow, or red, where every red cell links to the exact fix. A summary sits on top of the inbox. Done · spec [0022](../specs/0022-compliance-readiness-board/index.md) · code in `packages/core/src/readiness/`, `packages/db/src/readiness.ts`, `apps/web/src/features/readiness/`

### 53. Approval period and etterutdanning · done · GA
Each trafikklærer's and faglig leder's approval period (start and end), when the health certificate is due (nothing about it stored), each etterutdanning part with its completion date, and what a new approval from 2025 does not owe yet, on the teacher card and the readiness board (trafikklærerforskriften § 36). Done · spec [0023](../specs/0023-approval-period-etterutdanning/index.md) · code in `packages/core/src/people/`, `packages/core/src/readiness/`, `packages/db/src/teachers.ts`, `packages/db/src/readiness.ts`, `apps/web/src/features/teachers/`, `apps/web/src/features/readiness/`

## Next

### 38. Change notice to Statens vegvesen · [spec 0038](../specs/0038-change-notice-svv/index.md) · in progress
Collect reportable changes (teachers, offered classes, leader roles) as they happen and produce the letter to the road authority (F-072), then mark them as sent.
**Done when:** every reportable change lands on the next letter on its own; the letter downloads as a PDF; marking it sent clears those changes from readiness. Milestone 1 (the lines, the page, mark sent, the board row) is built; milestone 2 (the PDF letter) is next.
Tasks: [issue 148](https://github.com/shift-primal/gront-lys-app/issues/148)

### 40. Approvals matrix · done
"Godkjenninger" on Lærere (F-038): every teacher against every class from the card's own rows, confirm in a cell, and the teacher list sorted by regodkjenning. Done · spec [0030](../specs/0030-approvals-matrix/index.md) · code in `packages/core/src/readiness/matrix.ts`, `apps/web/src/features/teachers/` (`matrix*.ts(x)`, `teacher-list.tsx`)

### 47. Guided school setup
A guided path for a new school (F-089): school information → classes offered → teachers → authorisations → deputy leads → routines → first annual plan → first report, with a progress card until it's done.
**Done when:** a new faglig leder can go from an empty school to a green readiness board by following the steps; each step shows what is left and links to the right page.
Tasks: [issue 156](https://github.com/shift-primal/gront-lys-app/issues/156)

### 51. Faglig leder handover and leaving · [spec 0028](../specs/0028-leader-handover/index.md)
Hand the faglig leder role to an active teacher or faglig medansvarlig in one confirmed step, or step down or leave with no successor after a hard warning (tof § 5-3 (1), § 5-12 (8)). An outside successor joins as a teacher first; there is no successor invite.
**Done when:** the active faglig leder can hand over to an active teacher or faglig medansvarlig in one confirmed step, or step down or leave with an explicit "no successor" choice; the old leader stays a teacher on a handover; every step is in `member_event`.
Tasks: [issue 158](https://github.com/shift-primal/gront-lys-app/issues/158)
