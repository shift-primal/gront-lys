# Legal library

The legal ground under Grønt Lys: the current text of every rule the product leans on, so specs and answers cite the law itself instead of memory or the domain research. The `faglig-leder` agent reads it first; so should `/architect` whenever a design rests on a legal rule.

**How to use it.** Find the topic below, open the file it names, and grep for the §. Cite as "trafikkopplæringsforskriften § 6-6 (2)" (the number in brackets is the ledd, as numbered in these files). A link straight to one § looks like `https://lovdata.no/forskrift/2004-10-01-1339/§6-6` for a regulation, `https://lovdata.no/lov/1965-06-18-4/§27` for a law, and `https://lovdata.no/lov/2018-06-15-38/gdpr/a9` for a GDPR article.

## Files

| File | What it holds | Last change in force |
|---|---|---|
| [trafikkopplaeringsforskriften.md](trafikkopplaeringsforskriften.md) | FOR-2004-10-01-1339, chapters 1 to 7 and 32: the school, the faglig leder, teaching staff, training rules, personal data | 2026-06-01 |
| [trafikkopplaeringsforskriften-kurs.md](trafikkopplaeringsforskriften-kurs.md) | Same regulation, chapters 8 to 31: stages and courses per class, the driving test, transitional rules (outline at the top) | 2026-06-01 |
| [trafikklaererforskriften.md](trafikklaererforskriften.md) | FOR-2024-10-15-2556, full: approval of teachers and faglige ledere, continuing education, reapproval | 2026-07-01 |
| [forerkortforskriften.md](forerkortforskriften.md) | FOR-2004-01-19-298, chapters 1 to 4: licence classes, codes, ages, limits | 2026-07-17 |
| [vegtrafikkloven.md](vegtrafikkloven.md) | LOV-1965-06-18-4, § 24 to § 29 a: the statutory basis for licences and driver training | 2026-07-01 |
| [personopplysningsloven.md](personopplysningsloven.md) | LOV-2018-06-15-38 without the GDPR text: Norwegian additions and exceptions | 2022-01-01 |
| [gdpr.md](gdpr.md) | The GDPR in Norwegian, as made law by personopplysningsloven § 1 | 2022-01-01 |
| [statens-vegvesen.md](statens-vegvesen.md) | Hand written: TEA is TSK-registeret, the 2009 clarification of the faglig leder's plan (quoted in full), links to the curricula | fetched 2026-09-29 |

The first seven are generated, word for word, from Lovdata's free public data by `pnpm legal:refresh` (`scripts/legal-library.py`). Laws, regulations and statements from public authorities carry no copyright (åndsverkloven § 14 first paragraph).

## Topic map

"tof" is trafikkopplæringsforskriften, "tlf" trafikklærerforskriften, "fkf" førerkortforskriften, "vtl" vegtrafikkloven, "pol" personopplysningsloven, "SVV 2009" the clarification in statens-vegvesen.md.

### The faglig leder's duties (what the whole product serves)

| Duty | Where | Product features |
|---|---|---|
| Responsible that the school follows the rules; the list a to k | tof § 6-6 (1) | all |
| a. coordinate the school's work | tof § 6-6 (1) a | inbox, readiness |
| b. make, carry out and maintain the teaching plan (undervisningsopplegget) | tof § 6-6 (1) b, § 5-1 (2) | fixed routines (the plan attestation) |
| c. guide and check every teacher, in every stage and course they teach | tof § 6-6 (1) c, SVV 2009 | annual plan #23, executions #24, hospitering #25 |
| d. make sure teachers get the professional development they need | tof § 6-6 (1) d, tlf § 22 to § 25 | teacher card, competences |
| e. evaluate the teaching | tof § 6-6 (1) e | student feedback #42 |
| f. only qualified staff teach | tof § 6-6 (1) f, § 6-1, tlf § 4, § 7 to § 17 | class authorisations #17, readiness #18 |
| g. take part in practical and theoretical training | tof § 6-6 (1) g | |
| h. be the school's contact person towards Statens vegvesen | tof § 6-6 (1) h | school information #15 |
| i. give Statens vegvesen the information it needs about the school | tof § 6-6 (1) i, § 5-11 (5) | reports #33, inspection package #37 |
| j. teach no class that neither the faglig leder nor a faglig medansvarlig is qualified for | tof § 6-6 (1) j, (5) | class offered #15, readiness #18 |
| k. make sure mandatory training is reported (innmelding) | tof § 6-6 (1) k, § 7-6, § 29-2 (4) | TEA deviations #20 |
| A yearly plan for guidance and control, and written documentation of what was done | tof § 6-6 (2), SVV 2009 | annual plan #23, executions #24 |

**What the plan and documentation must show (SVV 2009):** each named teacher; what to guide in and check, and roughly when (at least the month for a new teacher, half yearly can be enough for an experienced one); how guidance and control are done; completed guidance and control recorded **with a date and concrete content**. The faglig leder does it **personally and physically present**: video is not enough, and courses, colleagues or consultants are only a supplement. Not every teacher in every stage every year, but **every teacher gets some follow up every year**. Teachers in a trial period with foreign education follow the terms of their own approval decision.

**Faglig medansvarlig (deputy lead):** tof § 6-6 (5). Only for classes AM146, A1, A2, A and T, when the faglig leder lacks teaching competence in that class. They need teaching rights and at least 3 years of teaching practice in that class. The faglig leder keeps the main responsibility. SVV 2009 expects the medansvarlig to take part in most of the guidance and control in their classes. Class S and the heavy classes have their own exceptions (§ 6-6 (3) and (4)).

### Becoming and staying a faglig leder or trafikklærer

| Rule | Where |
|---|---|
| A school must have an approved faglig leder | tof § 5-3 (1) (points to a repealed § 6-14; the approval rule is now tlf § 5) |
| Faglig leder approval: approved teacher, 3 years teaching as main job at a school, faglig lederkurs | tlf § 5 |
| Teacher approval: sober, police certificate, 3 years' licence in the class, class D health requirements, education, Norwegian, age 21 | tlf § 4, vtl § 27 (1) |
| Extra education per class (A, AM146, BE, heavy, S, T, courses) | tlf § 7 to § 17 |
| First aid teaching needs an instructor approval from Norsk Førstehjelpsråd | tof § 6-1 (5), tlf § 3 (5) |
| Approval periods are 5 years; continuing education every period: 35 hours general, 14 hours per extra class group, 21 hours for faglig leder | tlf § 2 (1) e, § 18, § 23, § 24, § 25 |
| Health certificate (class D level) every 5 years, handed in during the last 6 months of the period, no older than 3 months | tlf § 18 (5) |
| Missing continuing education or health certificate loses the approval (per class, or as faglig leder) | tlf § 19, § 20, § 21 |
| First periods: everyone split into five groups, deadlines from 31 Dec 2026 to 31 Dec 2030 | tlf § 35, § 36 |
| The teacher must tell Statens vegvesen when approval conditions no longer hold | tlf § 3 (6) |
| Sanctions against teacher and faglig leder | tof § 6-5, § 6-7, tlf § 6 |

### Notices to Statens vegvesen (change notice #38)

| When | Deadline | Where |
|---|---|---|
| School closes or moves, new owner, new faglig leder, anything that mattered for the approval | at once ("straks") | tof § 5-3 (6) |
| A teacher starts or leaves | within two weeks | tof § 5-3 (7) |
| The school will work from more than one place | in advance | tof § 5-3 (5) |
| Opening hours | in writing | tof § 5-3 (3) |
| A student is turned away as not ready for mandatory training | notify | tof § 7-3 (1) |
| Mandatory training completed | within four days, and before the next stage's mandatory training | tof § 7-6 (1) |

### Records the school keeps, and for how long

| Record | Rule | Where |
|---|---|---|
| Student register (elevfortegnelse): electronic, updated at once, **monthly backup**, kept 5 years | law | tof § 5-5 |
| Training card (opplæringskort) per student per class, kept 5 years | law | tof § 5-6 |
| Student register, teaching plans and training cards available at the office for inspection | law | tof § 5-3 (4) |
| Documentation of guidance and control | law, **but no retention period is stated** | tof § 6-6 (2) |
| On request, a dated printout of electronic records signed by the faglig leder | law | tof § 5-11 (5) |

Grønt Lys keeps faglig leder documentation for 5 years by analogy with § 5-5 (4) and § 5-6 (4). That is a product choice, not a stated rule; say so when citing it.

### Mandatory training, stages and TSK-registeret (TEA)

- Training runs in four stages (trinn): tof § 7-1. Stage assessments (trinnvurdering): § 7-5, reported with a recommendation per § 7-6 (3).
- Mandatory training needs physical attendance and every hour: § 7-4.
- Reporting (innmelding) to TSK-registeret "senest fire dager etter at den er gjennomført": § 7-6 (1). The law says "dager", not calendar or working days; the domain research's "four calendar days" is how the old system read it.
- TEA is Statens vegvesen's name for TSK-registeret: statens-vegvesen.md.
- The stages and courses per class (what a plan line points at, like "B · Trinn 3"): the outline in trafikkopplaeringsforskriften-kurs.md.

### Classes and codes

- Classes and minimum ages: fkf § 3-1. National classes S and T: § 3-1 (5).
- AM codes 145, 146, 147: fkf § 3-1 (3), § 3-16 (2). B with code 96: fkf § 3-5 (1) nr. 4. Automatic only (code 78): fkf § 4-3 (4) with tof § 29-8.
- Who may give paid training at all: tof § 4-1, vtl § 27 (1). Teaching vehicles (lærevogn): tof chapter 4.

### Personal data

| Topic | Where |
|---|---|
| Controller vs processor (each school is controller for its people; Grønt Lys is processor) | GDPR art. 4 nr. 7 and 8, art. 24, art. 28 |
| Principles, data minimisation (pseudonymous students), privacy by design | GDPR art. 5, art. 25 |
| Lawful basis | GDPR art. 6 |
| Health data (teacher health certificates; health details typed into free text) | GDPR art. 9, pol § 6 (special categories in employment) |
| Criminal records (police certificate) | GDPR art. 10, pol § 11 |
| Access, rectification, erasure and its limits (a legal duty to keep records), restriction | GDPR art. 15, 16, 17 (3) b, 18; exceptions in pol § 16 |
| Records of processing, security, breach notice, impact assessment | GDPR art. 30, 32, 33, 34, 35 |
| Transfers outside the EEA | GDPR art. 44 to 46 |
| National identity numbers | pol § 12 |
| TSK-registeret, and the school as controller for data it gets from it | tof chapter 32, § 32-3 (2), § 32-5 |

## Not in the law

These come from the old system or the product, not from any regulation. Present them as choices, never as duties:

- **Hospitering.** The word appears in no regulation. The duty is guidance and control (tof § 6-6 (1) c). Observing a colleague can support it, but SVV 2009 says the faglig leder must do the guidance personally.
- **Deviations (avvik) as cases**, severity scales, triage, meetings, follow ups, the leader deviation log. In the law, "avvik" only appears as a breach that Statens vegvesen orders corrected (tof § 5-12 (1)).
- **The twice yearly teaching plan attestation and the yearly summary.** Only the monthly backup of the student register is law (tof § 5-5 (3)). § 6-6 (1) b requires the teaching plan to be made, carried out and maintained, but sets no attestation schedule.
- **At most one faglig leder per school.** tof § 5-3 (1) requires a school to have one, and tlf § 2 (1) b defines the role as "person med det faglige, administrative og pedagogiske ansvaret". Spec 0002's "at most one" is a product rule that fits this, not a stated ban on two.
- **Five year retention of the faglig leder's documentation** (see Records).
- **Four eyes closing** of vehicle actions, and the student feedback method (feedback serves § 6-6 (1) e, but how it's gathered is up to the school).

## Known traps

- The domain research's § references have been wrong before (fixed in spec 0002). Check every § here before you use it.
- tof § 5-3 (1) still says "godkjent i samsvar med § 6-14", but § 6-14 is repealed. The faglig leder approval rule is tlf § 5.
- Older guidance and forum posts cite **§ 6-15** for the faglig leder's duties. Today that is **§ 6-6**, and the old "fjerde ledd" on the faglig medansvarlig is today's (5).
- SVV 2009 lists the faglig medansvarlig classes as AM146, A1, A2 and A. Today's § 6-6 (5) adds T.
- Guidance is not law. Label anything from statens-vegvesen.md as the authority's reading.

## Keeping it current

Lovdata refreshes the public data every night. Run `pnpm legal:refresh`, then `git diff docs/legal/` shows every change in the law since the last run. When a § in the topic map moves or changes meaning, update this file and statens-vegvesen.md by hand, since those two aren't generated. Refresh before a spec that leans on the law, and at least every quarter.
