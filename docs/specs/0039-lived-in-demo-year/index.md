# 0039. A lived in demo year: the demo seed tells a real school's year at Trafikkskole Nord

**Date**: 2026-10-24
**Status**: Done

Condensed on 2026-10-25. The full original (user stories, the cast, the plan and case tables with every text, value sourcing, test scenarios, build plan, consequences, and the rationale with the options) is at [git d9e232e](https://github.com/shift-primal/gront-lys-app/tree/d9e232e/docs/specs/0039-lived-in-demo-year). Built in #226, no migration. The story's texts now live in `packages/db/src/seed/demo-story.ts`; that file, not this spec, is the record of what Nord's year holds.

Grows [spec 0017](../0017-demo-seed.md); its guards, fill in behaviour and edge cases stand.

## Summary

The demo used to look like a school that started that morning: every case dated the seed day, one or two steps each, every TEA error from one teacher, a thin plan with its lock date ahead, no medansvarlig. Now Trafikkskole Nord has a year that already happened: last year's plan finished and closed, this year's plan made and locked in January, a new teacher added after the lock with a reason, an MC medansvarlig, and avvik, TEA errors, tiltak, meetings and hospiteringer from several people that play out over weeks through the app's own flows, each step on its own day. Same command (`pnpm db:seed`), same guards, no migration, no new env variable. Nord is a dense showcase on purpose, about three to four times a normal school's avvik rate, so every inbox group and case state has something.

## Decision

Write the demo year through the app's own flows, each step with its own backdated `now`, from a fixed story with dates from one pure calendar function.

- **One calendar**: `demoCalendar(today)` returns `{ today, year, lastYear, seasonYear, jonasStart }`; `resolveDay` turns a story day (a fixed day in `last`, `this` or `season` year, `daysAgo`, or `fromJonas`) into an Oslo day with the weekend move; `at(day, 'HH:MM')` gives the `Date`.
- **Steps, not end states**: each case, plan and hospitering in `demo-story.ts` is a list of steps (report, describe, parties, statement, assess, note, due, move, conclude, close, tiltak, meeting, the TEA and hospitering steps), each with its day, time and actor. `seed-story.ts` walks them in order with `now = at(day, time)`, as the person who would do it in the app.
- **Plans through `plans.ts`**: `createPlanRecord`, `addPlanLineRecord`, `changePlanLineRecord`, `addPlanExecutionRecord`, `closePlanRecord`, and `countHospiteringRecord` for a counted hospitering.
- **People and the deputy area** in `fillIn` on the owner connection: Kristian's `deputy_area_assignment` backdated two years (the app's `assignDeputyArea` always assigns today). An authorisation may say `validTo: 'periodEnd'`.
- **Kept from spec 0017**: plain `readonly` data, fixed ids from `demoCaseId(key)`, a case or plan already there is skipped whole, so a replay never writes a step twice.

## Rejected options

- **Insert finished rows with SQL**: bypasses the append only guards and core rules, so the demo could show states the app never makes, and schema changes would break it quietly. Spec 0017 rejected it for the same reason.
- **A fixed calendar year**: the demo ages at once; next year the "current" plan would be last year's and I dag would show nothing due.

## Acceptance criteria

- **AC-1** (spec 0017 holds): the guards, the fill in behaviour, the passwords, two factor, the admins and the edge cases of spec 0012 (Ola, Kari, Nils, Per, Vest, Øst, Fjord) stay exactly as spec 0017 says. A second run adds nothing. No real person's data; every account is `@example.no`, every student is an elevnummer, never a name.
- **AC-2** (the calendar): every date comes from `demoCalendar(today)` (pure, in `packages/db/src/seed/demo-calendar.ts`), with today the Oslo day of `now`: the plan year (this year), last year, the MC season year (this year from 16 August, else last year), and Jonas's start day (75 days ago, moved back to 21 November when it falls on 22 November to 22 January, then off a weekend to the Friday before, or to the Monday after when that Friday is before 23 January, so his lines land in the plan of the year he starts, after its lock date, and his first hospitering, counted on start day + 19, is counted before that year is closed on 12 December, also when either day moves off a weekend). A step day on a Saturday or Sunday moves to the Monday after, unless that Monday is after today; when an item's first day moves, its later `daysAgo` days move by as many days first (never past today), so "the next morning" stays the next morning. Nothing is ever dated after today, and nothing in this year's plan is dated before 1 January.
- **AC-3** (history is written on its own day): each demo event goes through the app's own core flow and db function with its own `now`, the day and the time of day the story gives (`at(day, 'HH:MM')` in Oslo time), in story order. A case's timeline, Logg and the printouts read as if the people did it on those days.
- **AC-4** (the people at Nord): beside today's members, Nord gets Kristian Moen (`kristian@example.no`, faglig medansvarlig for MC), Jonas Moe (`jonas@example.no`, a new teacher from Jonas's start day) and Mats Eide (no login, MC summer substitute from 1 June to 15 August of the season year, employment `left`, and deactivated on his last day once the story has run; Silje checked his approvals on 25 May). Silje's card shows 24 years as a teacher and 14 at Nord, Anders's 11. Each new person has a card: Kristian with the class A extension, more than three years of teaching in A and A2, his approval period ending 31 December this year with the A and A2 part of etterutdanning still owed; Jonas with fresh teacher training; Mats with his period and the A extension. Nord also offers A2 (from three years ago, seen in TEA). Kari stays deactivated, Per stays without login.
- **AC-5** (the medansvarlig): Kristian holds the MC deputy area, assigned two years ago by Silje with the practice confirmed by her, so his role is `deputy_lead`. He has class authorisations in A and A2, checked by Silje, valid to the end of his approval period. Silje no longer holds A: the school teaches A and A2 because Kristian is medansvarlig (tof § 6-6 (5)). The readiness board at Nord shows B, B78 and BE ready, A and A2 "Bør sjekkes" within 90 days of 31 December (Kristian's period end, the etterutdanning worry of the autumn), and C1 "Må fikses" (only Per's waiting authorisation, and not seen in TEA). Maria's BE authorisation waits for its first check ("Kontroller senere"), since no approval period can have ended before 31 December 2026 (tlf § 35, § 36).
- **AC-6** (last year's plan): Nord's plan for last year was made on 9 January and locked on 15 January, with a line for every teacher who taught that year, every line carried out on its day with a concrete note, except one closed with a gap reason, and the year closed on 12 December by Silje. Mats's line is in it when the season year is last year.
- **AC-7** (this year's plan): when today is 8 January or later, Nord's plan for this year was made on 8 January (lock date 15 January) with a line per teacher; a line is carried out (an execution on its fixed day, with the line's note) only when that day is before today. Jonas's line is added seven days before his start day with the reason "Ny lærer fra <dato>", and one of Per's lines is moved with a reason, so the printout's "Endringer etter låsedatoen" lists them once those days have passed. Maria's control stays not done and is overdue from 1 July (task T3 records it).
- **AC-8** (deviations): Nord's avvik are reported by Anders, Maria, Jonas, Kristian, Line and Silje, each written through `deviationReport` and then, on their own days, the description fields (when it happened, how it was found, the vehicle), parties, statements, the assessment, notes, a tiltak or a meeting, the conclusion and the close. They cover a near miss where the teacher had to brake (an internal avvik, Kasper 2026-10-24), a technical fault on a car, a teacher without first aid instructor approval teaching first aid, a privacy slip, a parent's complaint that turned out unfounded, a substitute teaching a class he was not approved for, a booking error and a course booked before its trinnvurdering. The texts never hold a student's name or a health detail about anyone (absence is "borte" or "hadde forfall").
- **AC-9** (TEA errors): Nord's TEA errors span B, BE and A2, reported by teachers, Silje and Line (who takes the parent's call), and fixed in TSK by the teacher who held the lesson or by Silje, never by the office (Kasper's partner, 2026-10-24). No "Ikke meldt inn" is reported inside the four days (it is not an error yet). At least one error is new, one is past its four days and still being fixed, one waits for Silje's close, and two are closed with a final report shared with the reporter.
- **AC-10** (tiltak, meetings, hospitering): a staff meeting held with minutes, decisions and their tiltak, and read receipts from some participants; one meeting planned 12 days ahead; Silje's hospitering with Jonas done and counted on his line; Silje's MC hospitering with Anders, Kristian present, counted on his A line; and Maria's open hospitering waiting for her reflection.
- **AC-11** (what Silje's I dag shows): on the seed day, Silje's I dag holds about ten to fifteen items across its groups, at least one in each of "Må fikses", "Forfalt" and "Nye".
- **AC-12** (old ones go): the demo cases, the follow up, the hospitering, the TEA errors and the plan of spec 0017 whose story changes are removed from `demo-data.ts` (their keys are not reused). A database seeded before keeps them; a fresh one (`docker compose down -v`) has only the new story. Sør and Midt keep their data, and Midt stays thin on purpose (a new faglig leder, no plan this year).
- **AC-13** (quality): unit tests cover `demoCalendar` (season year either side of 16 August, Jonas's start day clamp, the weekend move, nothing after today), and the demo data's invariants (every reporter, owner and teacher is a member of the school; no TEA corrector is office; no case text holds a cast name as a student or a word from a short list of health words; every elevnummer is four digits). The integration test still runs the seed twice and the counts stay the same; it also checks that Nord's plan for last year is closed, that Kristian is `deputy_lead` with the MC area, and that Silje holds no A authorisation. `pnpm lint` and `pnpm typecheck` pass.

## Key invariants

- Nothing is dated after today. A step whose day is after today is skipped, and so is everything after it in that case or plan.
- Steps run in story order through the core flows, so every rule the app enforces holds for the demo too. A rule that refuses a demo step is a bug in the story, fixed in the data.
- The office is never a TEA corrector and never decides; Silje decides every case at Nord.
- No case text names a student or holds a health detail about anyone.
- A step that lands before the step before it (a Saturday report and its Sunday step both moved to Monday) follows a minute after, so a case's order always holds.

## Gotchas

- The case tables stamp `created_at` and `updated_at` with the database clock, so a flow's `now` alone does not date a timeline ([issue 228](https://github.com/shift-primal/gront-lys-app/issues/228)). The seed marks the clock after each app transaction, then in one owner transaction, with the case tables' triggers off inside it only, moves each transaction's rows to its moment and numbers each type's cases at Nord by date. Plans stamp with `now` already.
- Dates count back from the day the seed first ran on that database, so an old database has aged; a database seeded before this spec also keeps spec 0017's old cases. For a clean demo, `docker compose down -v` and seed again. Staging keeps both until Kasper resets it at release time.
- The MC story sits in last year's plan until 16 August (the season year).
- A member without login (Per, Mats) cannot be a party or suggested affected on an avvik, so the story names them as labels.
- Nord's routines (who fixes TSK, who closes avvik, where complaints go) are one plausible school's, from Kasper's partner. Schools differ, and the app must not assume them; the usertest personas are told so in `practice.md`.
- Whether a separate first aid session counts as "tilsvarende kurs" (tof § 7-4 (2)) is open with Statens vegvesen; the story sidesteps it (the students retake the part on the next regular trafikalt grunnkurs). Nothing in the app depends on it.
- The seed is slower: a few hundred transactions instead of about fifty.

## Where it lives

- Calendar: `packages/db/src/seed/demo-calendar.ts`
- Story (texts, steps, days): `packages/db/src/seed/demo-story.ts`
- Writer: `packages/db/src/seed/seed-story.ts` (steps through the app's flows, then the restamp), called from `packages/db/src/seed/seed-demo.ts`
- People, cards, authorisations, deputy area: `packages/db/src/seed/demo-data.ts`
- Tests: `packages/db/tests/seed/demo-calendar.test.ts`, `demo-story.test.ts`, `demo-data.test.ts`, `seed-demo.int.test.ts`
- Usertest, which names the story's facts: `.claude/skills/usertest/tasks.md`, `session.md`, `practice.md`

## Open

Open work is tracked in GitHub Issues:
- [Case tables stamp the database clock](https://github.com/shift-primal/gront-lys-app/issues/228)
- [A member without login as an avvik party](https://github.com/shift-primal/gront-lys-app/issues/225)
- [A second demo school with a typical year](https://github.com/shift-primal/gront-lys-app/issues/233)
