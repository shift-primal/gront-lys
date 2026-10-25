# 0039 rationale

## Context

Kasper (2026-10-24): "we need better demo data, we need better demo cases, and we need to get better test agents to test the app like REAL faglig leders." The first usertest (2026-10-24, its report is not committed) found that the personas judged thin data as often as the app: a plan with three lines for six teachers, every case dated the seed day, every TEA error from one teacher in one class, no medansvarlig, and a lock date still ahead, so the tilsyn printout's appendix ([spec 0036](../0036-tilsyn-printouts/index.md)) was always empty.

Spec 0017 made the seed fill in what is missing and write cases through the app's own code, all with the seed's `now`. That keeps every rule honest but makes every event happen on one day. The core flows take `now` as an input everywhere (AGENTS.md: pass `now` in), so the same code can write a history if each step gets its own `now`.

Kasper's partner, training as a faglig leder, confirmed on 2026-10-24: the leader work happens between lessons and at the office; TSK is registered by the faglig leder and the teacher, not the office; a car fault is a technical avvik in the school's internal avvik system; a near miss where the teacher steps in is an internal avvik (Kasper's pick on the decision card the same day); teachers report orally or on Messenger; the MC medansvarlig is in practice the faglig leder for those classes.

## Options considered

### Option 1: backdated steps through the app's flows (chosen)

Each demo case, plan event and execution is a step with its own day and time, run through the same core and db functions the app uses, with `now` set to that moment.

**Pros**: every rule the app enforces holds for the demo, so the demo can never show a state the app cannot reach; the timeline, Logg and printouts read true; a flow that breaks shows up in the seed.
**Cons**: more code in the seed and a slower run; a story step that a rule refuses must be fixed in the data.

### Option 2: insert finished rows with SQL

Write cases, events and plan rows straight into the tables with past timestamps.

**Pros**: fast, any state at all.
**Cons**: bypasses the append only guards and the core rules, so the demo could show states the app never makes; every schema change would break it quietly. Spec 0017 rejected this for cases for the same reason.

### Option 3: a fixed calendar year

Write the story in one named year (say 2026), whatever day the seed runs.

**Pros**: simplest dates.
**Cons**: the demo ages at once; in 2027 the "current" plan would be last year's, and I dag would show nothing due.

## Rationale

Option 1 is spec 0017's own principle (cases through the app's code) carried one step further, so it adds no new pattern. Dates relative to the seed day keep the demo current, and the few seasonal parts (MC bane days) use a season year so they never land in winter. The data stays plain values in `demo-data.ts`, which the usertest skill and Kasper can read and correct when the partner gives more answers.
