# Scope: Faglig leder (new version)

A compliance cockpit for the faglig leder at a Norwegian driving school, sold as a SaaS to many schools. It covers what the law asks of the faglig leder (the annual guidance and control plan and its documentation, confirmed class authorisations, reporting mandatory training within four days) and the school's own quality routines (hospitering, deviations, fixed routine attestations, archived PDF evidence), and organises everything around one inbox, one case model, and one compliance status. Teachers, deputy leads, and office staff log in too and write their own part.

**Domain research:** [docs/domain-research/index.md](../domain-research/index.md). Feature IDs like F-085 point into it.
**Build approach:** Tracer Bullet (one thin, real thread through every layer first, then thicken it one strand at a time).
**Workflow:** Beta (after `/develop`: `/check verify`, then `/test`). Features tagged `· GA` also get a fresh model `/check review` and `/document`. `/architect` is the recommended first stop for a feature with a real decision, but skippable when you already know the build.

**Product decisions from planning:**
- SaaS for many schools. You create each school and its first faglig leder yourself; billing comes later.
- First release = the brief's full must have list, plus one login across schools, live inbox updates, and bulk backfill import.
- All four roles log in from the first release: faglig leder, deputy lead (faglig medansvarlig), teacher, office.
- Bokmål only, with every string kept in one place so more languages can come later.
- WCAG 2.1 AA and GDPR by design (pseudonymous students, health data guards, you as data processor).
- Error monitoring plus privacy friendly usage stats, no tracking cookies, no cookie banner.
- A simple public landing page with basic SEO, plus privacy and terms pages. Everything else is behind the login.
- Solo builder, no hard deadline.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | [Stack & architecture](foundations.md) | Foundation | done |
| 2 | [Coding standards & tooling](foundations.md) | Foundation | done |
| 3 | [Data model & tenancy](foundations.md) | Foundation | done |
| 4 | [One case model](foundations.md) | Foundation | done |
| 5 | [Permission model](foundations.md) | Foundation | done |
| 6 | [Design system & UI foundation](foundations.md) | Foundation | done |
| 7 | [Sign in and sessions](access.md) | Slice 1 | done |
| 8 | [Core loop: first case through the inbox](inbox.md) | Slice 1 | done |
| 9 | [Transactional email](access.md) | Slice 2 | done |
| 10 | [School provisioning](access.md) | Slice 2 | done |
| 11 | [Teacher and office accounts](access.md) | Slice 2 | done |
| 12 | [Two factor, step up, and account settings](access.md) | Slice 2 | done |
| 13 | [Audit log](access.md) | Slice 2 | done |
| 14 | [One login across schools](access.md) | Slice 2 | done |
| 15 | [School information and teaching offer](people.md) | Slice 3 | done |
| 16 | [Teacher list and teacher card](people.md) | Slice 3 | done |
| 17 | [Class authorisations and deputy areas](people.md) | Slice 3 | done |
| 18 | [Compliance readiness board](people.md) | Slice 3 | done |
| 19 | [General deviations](quality.md) | Slice 4 | done |
| 20 | [TEA deviations](quality.md) | Slice 4 | done |
| 21 | [Follow ups](planning.md) | Slice 4 | done |
| 22 | [Meetings](planning.md) | Slice 4 | done |
| 23 | [Annual plan](planning.md) | Slice 5 | done |
| 24 | [Plan executions](planning.md) | Slice 5 | done |
| 25 | [Hospitering](planning.md) | Slice 5 | done |
| 26 | [Search and command palette](inbox.md) | Slice 6 | planned |
| 27 | [Link related cases](inbox.md) | Slice 6 | planned |
| 28 | [Scheduled checks](inbox.md) | Slice 7 | planned |
| 29 | [One inbox, full](inbox.md) | Slice 7 | planned |
| 30 | [Notifications and preferences](inbox.md) | Slice 7 | planned |
| 31 | [Fixed routines and attestations](inbox.md) | Slice 7 | planned |
| 32 | [Live inbox updates](inbox.md) | Slice 7 | planned |
| 33 | [Reports and archived PDF](evidence.md) | Slice 8 | planned |
| 34 | [Historical backfill and bulk import](evidence.md) | Slice 8 | planned |
| 35 | [Landing, privacy, and terms pages](launch.md) | Slice 9 | done |
| 36 | [Error monitoring and usage stats](launch.md) | Slice 9 | planned |
| 37 | [Inspection package](evidence.md) | Next | planned |
| 38 | [Change notice to Statens vegvesen](people.md) | Next | planned |
| 39 | [Hospitering frequency rules and categories](planning.md) | Next | planned |
| 40 | [Approvals matrix](people.md) | Next | done |
| 41 | [Office reports and handling](quality.md) | Next | planned |
| 42 | [Student feedback](quality.md) | Next | planned |
| 43 | [Leader deviation log](quality.md) | Next | planned |
| 44 | [Personal data access and deletion](access.md) | Next | planned |
| 45 | [Year wheel](planning.md) | Next | planned |
| 46 | [Phone capture for teachers and office](inbox.md) | Next | planned |
| 47 | [Guided school setup](people.md) | Next | planned |
| 48 | [Report a problem](launch.md) | Next | done |
| 49 | [Secrets from Bitwarden Secrets Manager](foundations.md) | Foundation | done |
| 50 | [Local development and Railway environments](foundations.md) | Foundation | done |
| 51 | [Faglig leder handover and leaving](people.md) | Next | planned |
| 52 | [Demo data for development and staging](foundations.md) | Foundation | done |
| 53 | [Approval period and etterutdanning](people.md) | Slice 3 | done |
| 54 | [Redaction and retention, wired](foundations.md) | Foundation | done |
| 55 | [Strict Content Security Policy](launch.md) | Slice 9 | done |
| 56 | [Owner representative and final export](access.md) | Next | planned |
| 57 | [UI rework (Sanntid)](launch.md) | Slice 9 | in-progress |
| 58 | [Tilsyn printouts](evidence.md) | Slice 8 | in-progress |
| 59 | [Attachments on cases](evidence.md) | Next | planned |
| 60 | [School document library](evidence.md) | Next | planned |

## Epics

- [Foundations](foundations.md): stack, tooling, data model and tenancy, case model, permissions, design system, secrets, demo data, Railway environments, redaction and retention. 10 done.
- [Account and access](access.md): sign in, email, provisioning, accounts, two factor, audit log, school switching, personal data, owner representative and final export. 7 done, 2 planned.
- [Inbox and cases](inbox.md): core loop, search, linking, scheduled checks, the full inbox, notifications, routines, live updates, phone capture. 1 done, 8 planned.
- [People and readiness](people.md): school profile, teacher card, authorisations, readiness board, approval period and etterutdanning, change notice, approvals matrix, guided setup, handover. 6 done, 3 planned.
- [Planning](planning.md): follow ups, meetings, annual plan, executions, hospitering, frequency rules, year wheel. 5 done, 2 planned.
- [Quality](quality.md): general and TEA deviations, office reports, student feedback, leader deviations. 2 done, 3 planned.
- [Reports and evidence](evidence.md): tilsyn printouts, reports and archived PDF, backfill and import, inspection package, attachments on cases, the school document library. 1 in progress, 5 planned.
- [Launch](launch.md): landing and legal pages, monitoring, the content security policy, report a problem, the UI rework. 3 done, 2 planned.

## Phases

- **Foundation (1 to 6, 49, 54):** the ground every slice stands on.
- **Slice 1 (7, 8):** the walking skeleton. A faglig leder signs in, reports a general deviation, sees it in the inbox, works it, and every step lands on the case timeline. Real tenancy, real permissions, real UI, narrow.
- **Slice 2 (9 to 14):** more people in the school, and the account security a SaaS needs.
- **Slice 3 (15 to 18, and 53):** is the school lawfully set up? One readiness answer.
- **Slice 4 (19 to 22):** the rest of the case types that deviations spin off.
- **Slice 5 (23 to 25):** the year's guidance and control.
- **Slice 6 (26, 27):** find anything, connect cases without typing IDs.
- **Slice 7 (28 to 32):** the inbox pulls every source together and keeps itself current.
- **Slice 8 (33, 34, 58):** evidence for the inspection authority, and old records brought in. 58 (the first printouts) is needed for launch; 33 and 34 build on it.
- **Slice 9 (35, 36, 55, 57):** ready for the first real school.
- **Next (37 to 48, 51, 56, 59, 60):** the brief's Next list, numbered so you can pick them up in order after launch.

## Deferred (Later)

Parked ideas, known limits and review nits are GitHub issues labelled `after launch`: [ideas parked for later](https://github.com/shift-primal/gront-lys-app/issues/162), [small fixes from the reviews](https://github.com/shift-primal/gront-lys-app/issues/161), and each known limit inside the issue of the feature it gates.

## Declined on purpose

**In review:**
- The app role keeps full access to `user` and `auth_credential` because Better Auth needs it. Already in spec 0002's Consequences and spec 0010's known limit.
- Teacher records stay per school, not per account: competences and health dates are entered twice for a teacher at two schools (spec 0013 Consequences).
- One current holder per deputy area, grouped as MC, AM146 and Traktor, is a product choice, not the law (spec 0015).
- `teacher_profile` keeps its leader only DELETE grant for the purge. The self read policy has no member status check (an inactive member cannot open the school). There is no cap on competences, and a teacher may pad their own `contact_changed` events.
- The admin menu asks `amISystemAdmin` once per page load, and `invalid_transition` reuses the `dpa_stale` words.
- `reportDeviation`, `createFollowUp` and `createTeaDeviation` read the named teachers' status before `can`. That reveals nothing `reportOptions` doesn't already show every member.
- Saving values equal to the stored ones succeeds even against a stale version (school info, and `sameContent` on every section). A stale answer comes only when the content differs.
- An unchanged TEA re-save writes a new version (`resaveCounts`) instead of a new event kind with its own button.
- "Ansvarlig" on "Tiltak" offers the member list only to roles that create follow ups (GDPR minimisation).
- Docker base images stay on their major tag (`postgres:18`, `rclone:1.71`), as AGENTS.md says.
- `facts-section.tsx` sets `baseRef` during render on purpose (commented).
- No commit while e2e runs: the pre-commit typecheck recompiles Paraglide and reloads every open page.

**Left out on purpose:** role shortcut cards (F-009), the module customiser (F-013), and the separate work list page (F-015). The inbox does their job.

## Legend

- **needs a decision** = run `/architect` first; otherwise go straight to `/develop`.
- **Status:** `planned` → `in-progress` → `done`, plus `existing` (before this workflow) and `dropped` (taken out of scope, kept for history).
- **Tier tag** beside a heading (`· GA`) raises that one feature above the Beta default. No tag means Beta.
- **Workflow:** Prototype = nothing after develop; Alpha = `/check verify`; Beta = `/check verify` then `/test`; GA = adds a fresh model `/check review` then `/document`. A feature built on an unratified (`Assumed`) spec stays flagged, but that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
