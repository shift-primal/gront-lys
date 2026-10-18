# 0023. Rationale

Back to [the spec](./index.md).

## Context

The pre-ship review on 2026-10-18 found that the readiness board (spec 0022) treated the health certificate as a free "gyldig til" date the teacher owns, shown only in yellow, and did not check etterutdanning at all. Both are conditions for keeping the approval as trafikklærer and faglig leder: without them the approval is lost when the approval period ends (trafikklærerforskriften § 19 and § 20), and the faglig leder must see to it that only qualified staff teach (trafikkopplæringsforskriften § 6-6 (1) f). PR #102 made an expired health date red and reworded the hints as a stopgap; this spec replaces the model.

The regulation is new (FOR-2024-10-15-2556, in force 2026-07-01). Everyone registered at a school is in an approval period from 1 January 2025, split into five groups whose first periods end on 31 December 2026 to 2030 (§ 35, § 36); later periods are five years from 1 January after the previous end (§ 18 (6)). Group 1's first period ends on 31 December 2026, so its health window opened on 1 July 2026.

Course providers report etterutdanning to SVV (§ 29), and the approval shows in TSK-registeret (§ 18 (6)). Nothing in the law makes the school collect proof, so what Grønt Lys stores is the leader's own tracker, and it should store as little as possible: the health certificate is special category data (GDPR art. 9).

## Options considered

Kasper chose each fork on 2026-10-18, in three rounds of decision cards in the project thread.

### Where the period end comes from

1. **From class approvals**: the earliest current "gyldig til" of the person's class approval checks (spec 0015). No new field, but a person with no class approval (a faglig leder who does not teach) gets no period, and the class dates may drift apart.
2. **New field per person** (chosen): one "Godkjenningsperioden slutter" date on the card, typed from SVV. One fact per person, works for everyone.
3. **Group 1 to 5**: pick the § 36 group and compute the end. Only right for the first period.

### What the health certificate records

1. **Delivery date** (chosen): the date it went to SVV, checked against the last six months of the period, which is exactly what § 18 (5) asks.
2. **Keep "gyldig til"**: no change, but a validity date says nothing about delivery in the window.
3. **A tick per period**: nothing to check it against.

### How detailed etterutdanning is

1. **Each part separately** (chosen): general, each class group held, leader. The consequences differ by part (§ 19 (1) to (3)), so a single tick would hide a lost class approval.
2. **One tick per period**: cannot warn about a class part.
3. **Hours per part**: more typing for what providers already report.

### Smaller forks

- Etterutdanning turns yellow **12 months** before the end (chosen) rather than 6 months or the whole period: courses fill up, and the three fixed days of the general part must come before the class and leader parts (§ 23 (5)).
- The old "gyldig til" dates are **dropped** (chosen) rather than kept as history: a date with a different meaning invites wrong reads, and no real school has any.
- Class group parts come **from class approvals** (chosen) rather than a second list the leader ticks, which would drift.
- When a period ends, **the leader types the new end date** (chosen) rather than the app adding five years: only SVV grants reapproval, and an automatic jump would hide a refusal.
- A person with no period end shows a **yellow gap** (chosen), not red (a gap in our data is not a proven lost approval) and not a single summary line.
- The free "Etterutdanning" competence kind is **removed** (chosen) rather than hidden or kept next to the parts.
- **Board only** for reminders (chosen) rather than teacher emails or a leader digest: keeps this small before group 1's deadline.
- **Spec now, build after #102** (chosen): keeps both PRs reviewable and the migrations in order.

## Rationale

The period end is the one fact everything else hangs off, and it is SVV's to decide, so the app asks for it once and derives the rest. That keeps the board honest: it never guesses an approval exists, never moves a date, and turns red only when the law's own consequence has happened. Dates are the minimum the board needs, and they keep health details and course paperwork out of the product.

The derived period start avoids a second date per person. It is exact for § 36 first periods and for five year renewals. It is one year late for a § 30 (2) extension, which errs on the strict side and stays visible; an optional start date can be added if a school meets it.

## Legal basis

From `docs/legal/trafikklaererforskriften.md` (tlf, FOR-2024-10-15-2556) and `docs/legal/trafikkopplaeringsforskriften.md` (tof), read by the faglig leder agent on 2026-10-18.

- tlf § 18 (1): "For å kunne regodkjennes som trafikklærer, herunder også i tilleggsklassene og som faglig leder, skal etterutdanning gjennomføres hvert femte år."
- tlf § 18 (5): "Helseattesten skal leveres i løpet av de siste 6 månedene av godkjenningsperioden. Den må ikke være eldre enn 3 måneder."
- tlf § 18 (6): "Når vilkårene i første til sjette ledd er oppfylt gis fornyet godkjenning med fem år fra utløpet av gjeldende godkjenningsperiode (fra 1. januar påfølgende kalenderår). Godkjenningen fremgår i TSK-registeret."
- tlf § 18 (7): "Ansvaret for å gjennomføre etterutdanning … tillegges den enkelte trafikklærer."
- tlf § 19 (1) to (3): without the general part (§ 23) the teacher "mister … godkjenningen"; without a class part (§ 24) "godkjenningen i de aktuelle klassene"; without the leader part (§ 25) the faglig leder "mister … godkjenningen".
- tlf § 20 (1): "Dersom trafikklærer ikke oppfyller kravene til helseattest, se § 18 femte ledd, mister vedkommende godkjenningen som trafikklærer. Det samme gjelder for faglig leder."
- tlf § 21 (1): a teacher who lost the approval "må regodkjennes før vedkommende kan virke som trafikklærer igjen". No grace period is written anywhere.
- tlf § 22 (5): no etterutdanning while an approval is withdrawn.
- tlf § 23 (2): "fem dager á sju undervisningstimer, 35 timer totalt", within the period. § 23 (5): the three fixed days come before § 24 and § 25.
- tlf § 24 (2) and (3): class groups "A1, A2 og A", "AM 146", "BE", "C1, C1E, C, CE, D1, D1E, D og DE", "S", "T", each "to dager á sju undervisningstimer, 14 timer totalt". B and AM147 need only § 23 (§ 18 (2)).
- tlf § 25 (1) and (2): the faglig leder takes "tre dager á sju undervisningstimer, 21 timer totalt" on top of § 23 and § 24. The text names "faglig leder" only, so a faglig medansvarlig (`deputy_lead`) owes no leader part.
- tlf § 29: course providers report to SVV through TSK-registeret within three working days.
- tlf § 30 (2): parental leave or long illness, documented, extends the period by one year.
- tlf § 35 (1) and § 36: everyone is in a period from 1 January 2025, in five groups ending 31 December 2026 to 2030.
- tof § 6-6 (1) d and f: the faglig leder sees to "nødvendig faglig utvikling" and that "bare kvalifisert undervisningspersonell gir undervisning".

Not in the text, so left open in the spec: who exactly receives the health certificate (SVV is implied by § 18 (6) and § 31), how a person is put in a § 36 group, and whether a January renewal decision leaves a gap.
