# 0017. Demo seed: a filled in product to show, grown from the existing seed, safe to run again on a database it already seeded

**Date**: 2026-10-16
**Status**: In Progress

## Summary

`pnpm db:seed` today makes four bare schools and three accounts: enough for the edge cases (a suspended school, a closed one, an invited successor), too little to show anyone. This spec grows the same script into a demo: two system admins, an active faglig leder in every active school, teachers and office staff, filled in school information and classes, teacher cards with a few warnings, and deviation cases in every inbox group. Nothing new in the schema, no migration, no new env variable. The script stops being "seed once, then only reset passwords" and instead fills in whatever is missing on every run, so a database seeded by the old script grows into the demo, and anything you change while you demo stays as you left it.

## Requirements

**User stories**:
- As Kasper, I want to run one command on my machine and get a product that looks lived in, so that I can demo every built page without clicking data in first.
- As Kasper, I want to sign in as an admin, a faglig leder, a teacher and office staff with one password, so that I can show each role's view.

**Acceptance criteria**:
- **AC-1** (same guards): the seed still refuses `APP_ENV=production` and any database holding a school whose slug is not one of its own, both before it writes anything (spec 0012, AC-17). Every seeded account uses `@example.no` and a made up name; no real person's data.
- **AC-2** (runs again safely): every run inserts only what is missing and resets the demo passwords. Schools are found by slug, accounts by email, members by school and account (or school and name for a person without login), cards and health by member, classes by school and class, competences by member and kind, cases by a fixed id per demo case. School information columns are filled only where they are null. A second run changes nothing but the passwords and logs that. A database seeded by the old script grows into the full demo on the next run.
- **AC-3** (the edge cases stay): the four existing schools, Ola, Kari, Nils and Per keep exactly their current story (spec 0012, AC-17), so nothing that knows them breaks.
- **AC-4** (admins): `admin@example.no` (Ingrid Solberg) and `drift@example.no` (Henrik Dahl) are system admins, with no school, so sign in lands on `/admin`.
- **AC-5** (schools): Nord, Sør and a new Trafikkskole Midt are active and filled in (legal name, approval reference, place of business, postal address, contact). A new Trafikkskole Fjord is active with the agreement recorded and no faglig leder, so the admin can show the leader invite live. Vest stays suspended, Øst closed.
- **AC-6** (people): Nord gets Silje Hauge as active faglig leder, Anders Lie and Maria Bakke as teachers, Jonas Moe as an invited teacher and Line Strand as office (plus Ola, Per and Kari as today). Sør gets Emma Johansen as teacher and Tor Eriksen without login. Midt gets Erik Lunde as faglig leder, Ida Larsen as teacher and Sander Berg without login. Every account with a login signs in with `DEMO_PASSWORD`.
- **AC-7** (classes): each filled in school offers a few classes from `licence_class`; at least one class in Nord has no TEA date, so the page shows "Ikke bekreftet i TEA".
- **AC-8** (teacher cards): every teacher and leader in Nord, Sør and Midt has a card. In Nord one health certificate ends within six months and one has ended (both show the warning), one teacher is a substitute, one teaches no first aid, and one teaches first aid without the instructor competence (the card warns); everyone else who teaches first aid has it, so the warnings stand out; each card carries one or two competences. Dates are counted from the day the seed first runs.
- **AC-9** (cases): Nord has five deviation cases written through the same core flows and `createCaseRecord` the app uses (so the timeline reads true): one new and due in a few days, one in handling and overdue, one in handling with a later due date, one closed, and one new with no due date. Sør and Midt get one open case each. Reporters are the school's own members.
- **AC-10** (two factor): every account that needs two factor (the admins and the active faglig ledere, spec 0014 AC-4) gets it switched on with one shared demo authenticator key, derived from `DEMO_PASSWORD`, so development and staging each have their own key (staging's password is a Bitwarden secret). The seed prints the key, in the form an authenticator app takes, only in development or when it runs in a terminal (`railway ssh`), never into a deploy log. You add "Grønt Lys demo" to your authenticator app once per environment. An account that already has two factor keeps its own.
- **AC-10a** (staging): staging gets the same demo by running the seed in the web container (`railway ssh --environment staging --service web`, then `varlock run -- node bin/seed.mjs`). The bootstrap runbook says so. It is not added to the pre deploy command: a school made by hand on staging would then make every deploy fail on the guard.
- **AC-11** (quality): the logic that is not SQL (the demo data, the key derivation) is covered by unit tests, an integration test runs the seed twice on the test database and checks the counts stay the same, and `pnpm lint` and `pnpm typecheck` pass.

## Decision

**Chosen option**: grow the existing `packages/db/src/scripts/seed.ts` into a fill in what is missing seed, with the demo data kept as plain values in its own module and cases written through the app's own case code.

Kasper asked for a demo on dev. The seed already has the right guards and runs in dev and staging, so the simplest real answer is to give it more data and make it safe to run again, rather than a second command or a reset that has to fight the append only logs.

**Defaults picked here** (say if you want another):
- Fill in, never reset. A reset would have to delete from `member_event`, `case_event` and the other append only tables, which refuse it by design.
- Staging uses the same data (Kasper, 2026-10-16), run by hand in the container (AC-10a). The authenticator key is printed only to a terminal, so it never lands in Railway's deploy log.
- No deputy lead and no class authorisations yet: #17 is building those tables now. Its own build can add them to the seed.

## Design

`packages/db/src/seed/demo-data.ts` holds the data as `readonly` values: schools (slug, names, org number, status, info), accounts (email, name, whether two factor is needed), members (school, email or name, role, status), classes, cards (profile, health months from today, competences) and cases (a fixed key, school, reporter, title, text, severity, class, due in days, final step). Dates are written as day offsets and turned into dates with `osloDay` and `addDays` from `@gront-lys/core/oslo`, with `now` passed in.

`packages/db/src/seed/demo-key.ts` derives the authenticator key: HMAC SHA256 of `DEMO_PASSWORD` over a fixed label, the first 32 hex characters (the same shape the e2e helper stores), and its base32 form for the authenticator app. The key is stored as Better Auth stores it: `symmetricEncrypt` with `BETTER_AUTH_SECRET`, plus ten random recovery codes.

`packages/db/src/scripts/seed.ts` keeps the guards, then in one transaction on the owner connection ensures schools, accounts, system admins, members, school information, classes, cards and two factor, each with `insert ... where not exists` or `on conflict do nothing`. Passwords are set as today. After that commit, it opens a Drizzle client on the same owner URL and writes each case inside `withSchool` as its reporter: `deviationReport` through `createCaseRecord` with the case's fixed id (a UUID made from a hash of its key), then `changeFields` for the due date and `moveWithNote` to its final step, each as the faglig leder through `updateCase`. A replayed create skips the follow ups, so a second run adds no events.

The case dates come from the first run. On a later day, "due in 3 days" has moved closer or gone overdue; that is what a real inbox does, and `docker compose down -v` plus `pnpm dev` and `pnpm db:seed` starts fresh.

## Build plan

1. Demo data and key modules with unit tests (AC-3 to AC-8, AC-10).
2. The fill in seed: guards, schools, accounts, admins, members, information, classes, cards, two factor (AC-1, AC-2, AC-4 to AC-8, AC-10).
3. Cases through the case code (AC-9).
4. Integration test running the seed twice, the runbook and AGENTS.md lines (AC-2, AC-11).

## Consequences

- One command gives a demo in development and, through the same pre deploy line, on staging.
- Staging already holds the old seed, so its next seed run grows it into the demo.
- The case dates age; a fresh database resets them.

## Follow-up

- #17 adds a deputy lead with an area and class authorisations to the demo data when it lands.
- Later features (#18 onwards) add their own demo rows to `demo-data.ts`.
