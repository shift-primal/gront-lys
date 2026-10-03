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
| 8 | [Core loop: first case through the inbox](inbox.md) | Slice 1 | in-progress |
| 9 | [Transactional email](access.md) | Slice 2 | planned |
| 10 | [School provisioning](access.md) | Slice 2 | planned |
| 11 | [Teacher and office accounts](access.md) | Slice 2 | planned |
| 12 | [Two factor, step up, and account settings](access.md) | Slice 2 | planned |
| 13 | [Audit log](access.md) | Slice 2 | planned |
| 14 | [One login across schools](access.md) | Slice 2 | planned |
| 15 | [School information and teaching offer](people.md) | Slice 3 | planned |
| 16 | [Teacher list and teacher card](people.md) | Slice 3 | planned |
| 17 | [Class authorisations and deputy areas](people.md) | Slice 3 | planned |
| 18 | [Compliance readiness board](people.md) | Slice 3 | planned |
| 19 | [General deviations](quality.md) | Slice 4 | planned |
| 20 | [TEA deviations](quality.md) | Slice 4 | planned |
| 21 | [Follow ups](planning.md) | Slice 4 | planned |
| 22 | [Meetings](planning.md) | Slice 4 | planned |
| 23 | [Annual plan](planning.md) | Slice 5 | planned |
| 24 | [Plan executions](planning.md) | Slice 5 | planned |
| 25 | [Hospitering](planning.md) | Slice 5 | planned |
| 26 | [Search and command palette](inbox.md) | Slice 6 | planned |
| 27 | [Link related cases](inbox.md) | Slice 6 | planned |
| 28 | [Scheduled checks](inbox.md) | Slice 7 | planned |
| 29 | [One inbox, full](inbox.md) | Slice 7 | planned |
| 30 | [Notifications and preferences](inbox.md) | Slice 7 | planned |
| 31 | [Fixed routines and attestations](inbox.md) | Slice 7 | planned |
| 32 | [Live inbox updates](inbox.md) | Slice 7 | planned |
| 33 | [Reports and archived PDF](evidence.md) | Slice 8 | planned |
| 34 | [Historical backfill and bulk import](evidence.md) | Slice 8 | planned |
| 35 | [Landing, privacy, and terms pages](launch.md) | Slice 9 | planned |
| 36 | [Error monitoring and usage stats](launch.md) | Slice 9 | planned |
| 37 | [Inspection package](evidence.md) | Next | planned |
| 38 | [Change notice to Statens vegvesen](people.md) | Next | planned |
| 39 | [Hospitering frequency rules and categories](planning.md) | Next | planned |
| 40 | [Approvals matrix](people.md) | Next | planned |
| 41 | [Office reports and handling](quality.md) | Next | planned |
| 42 | [Student feedback](quality.md) | Next | planned |
| 43 | [Leader deviation log](quality.md) | Next | planned |
| 44 | [Personal data access and deletion](access.md) | Next | planned |
| 45 | [Year wheel](planning.md) | Next | planned |
| 46 | [Phone capture for teachers and office](inbox.md) | Next | planned |
| 47 | [Guided school setup](people.md) | Next | planned |
| 48 | [Report a problem](launch.md) | Next | planned |
| 49 | [Secrets from Bitwarden Secrets Manager](foundations.md) | Foundation | done |

## Epics

- [Foundations](foundations.md): stack, tooling, data model and tenancy, case model, permissions, design system, secrets. 7 done.
- [Account and access](access.md): sign in, email, provisioning, accounts, two factor, audit log, school switching, personal data. 1 done, 7 planned.
- [Inbox and cases](inbox.md): core loop, search, linking, scheduled checks, the full inbox, notifications, routines, live updates, phone capture. 1 in progress, 8 planned.
- [People and readiness](people.md): school profile, teacher card, authorisations, readiness board, change notice, approvals matrix, guided setup. 7 planned.
- [Planning](planning.md): follow ups, meetings, annual plan, executions, hospitering, frequency rules, year wheel. 7 planned.
- [Quality](quality.md): general and TEA deviations, office reports, student feedback, leader deviations. 5 planned.
- [Reports and evidence](evidence.md): reports and archived PDF, backfill and import, inspection package. 3 planned.
- [Launch](launch.md): landing and legal pages, monitoring, report a problem. 3 planned.

## Phases

- **Foundation (1 to 6, 49):** the ground every slice stands on.
- **Slice 1 (7, 8):** the walking skeleton. A faglig leder signs in, reports a general deviation, sees it in the inbox, works it, and every step lands on the case timeline. Real tenancy, real permissions, real UI, narrow.
- **Slice 2 (9 to 14):** more people in the school, and the account security a SaaS needs.
- **Slice 3 (15 to 18):** is the school lawfully set up? One readiness answer.
- **Slice 4 (19 to 22):** the rest of the case types that deviations spin off.
- **Slice 5 (23 to 25):** the year's guidance and control.
- **Slice 6 (26, 27):** find anything, connect cases without typing IDs.
- **Slice 7 (28 to 32):** the inbox pulls every source together and keeps itself current.
- **Slice 8 (33, 34):** evidence for the inspection authority, and old records brought in.
- **Slice 9 (35, 36):** ready for the first real school.
- **Next (37 to 48):** the brief's Next list, numbered so you can pick them up in order after launch.

## Deferred (Later)

Kept so the plan stays honest. Enroll one with `/scope <feature>` when it is time.
- **Vehicles, vehicle actions, and critical incident decisions** (F-058 to F-062): fits the case model as another case type · needs a decision
- **Onboarding templates and flows** (F-039, F-040)
- **Sick leave periods** (F-036)
- **Teacher history timeline** (F-037)
- **Backup and restore** (F-066): server side encrypted backups vs local download · needs a decision
- **Source based assistant** (F-074): source based assistant over regulations · needs a decision
- **Time limited read access for inspectors** (F-091) · needs a decision · GA
- **Support session for the system admin**: you enter a school to help, and it shows in its audit log · needs a decision · GA
- **Billing and plans**: subscriptions once schools sign up on their own · needs a decision · GA
- **Purge closed schools** (from spec 0002): a worker job that deletes a closed school's data, never before 31 December five years after `closed_at` (tof § 5-5 (4), § 5-6 (4)) and later if #13 or #33 set longer; clears `last_school_id` first; deletes the case tables before `member`, in the order `case_event`, `case_section`, `case_person`, `case_file`, `case_counter` (spec 0003), with an integration test on a school that holds cases
- **Close out the second amendment of #3** (spec 0002, AC-19 to AC-22): `/check verify`, `/test` and `/document data model & tenancy`, left for later under tracer bullet (built, reviewed, and every AC already has an integration test). Known limits from the review's nits, fix when they bite: the catalog guard only checks the open school policies are present (by `NOT app_school_is_closed()` text and `school` policy names), not that they are correct; and `app_school_is_closed()` runs once per row, so wrap it as `(select app_school_is_closed())` if a bulk update ever shows it in a plan. See [the review](../reviews/2026-09-29-feat-data-model-tenancy-amendment-2.md)
- **Harden `db:rotate` from the PR #4 review** (#49): known limits, fix when they bite. If two secrets share a key, the save creates a third instead of updating one (`scripts/rotate-db-passwords.sh:79`); new connection strings and the Coolify token pass through argv, and the "never argv" comment there says otherwise (`:82`); the hint to clear the varlock cache after a rotation is gone (`:138`). See [the review](../reviews/2026-09-30-feat-secrets-manager.md)
- **Case model review nits** (#4, spec 0003): known limits, fix when they bite. The redaction trigger hard codes the redactable kinds, so add a test that it matches `redactableKinds` before a new free text kind lands (`packages/db/migrations/0012_case_event_redaction.sql:17`); the stale answer caps at 200 events and returns nothing for an unknown or foreign `seenEventId` (`packages/db/src/cases.ts:134`); core does not check the title, class code, or due date, so a bad one throws in the database instead of returning a result, so the edge schema must cover it when #8 lands (`packages/core/src/cases/case.ts:173`); create ignores the result of `applyCaseChange` (`packages/db/src/cases.ts:309`). See [the review](../reviews/2026-09-30-feat-case-model.md)
- **Permission model review limits** (#5, spec 0004): known limits, fix when they bite. `case_person` has no INSERT visibility policy, so an app role insert of a person makes a case visible to them and `can` is the only gate (`packages/db/src/schema/case.ts`); the child table policies run `app_case_visible` once per row, so measure when #26 or #29 list many cases. See [the review](../reviews/2026-09-30-feat-permission-model.md)
- **To do: turn production deploys back on** (#7, spec 0006): deploys are paused, since `deploy.yml` runs only while the repository variable `DEPLOY_ENABLED` is `true`, and everything merged since sign in waits to go out. Web and worker refuse to start without the new env. First, in the Secrets Manager project `gront-lys` add `PROD_BETTER_AUTH_SECRET` (`openssl rand -base64 48`), `PROD_BETTER_AUTH_URL=https://grontlys.haugestol.com` and `PROD_EMAIL_TRANSPORT=disabled`, and run `pnpm secrets:coolify` from your own machine (or paste the same values into both apps' env pages in Coolify). Then set `DEPLOY_ENABLED=true` (GitHub: Settings, Secrets and variables, Actions, Variables), run the Deploy workflow by hand ("Run workflow"), and set your own password with `pnpm auth:set-password <email> --env prod`
- **Sign in, what is still owed** (#7, spec 0006): every finding of [the review](../reviews/2026-10-03-claude-sync-sb35bj.md) is fixed. Left for later: two live checks in [verify.md](../specs/0006-sign-in-sessions/verify.md) that need the production server or the real Pwned Passwords API (a breached password refused live; Traefik replacing a spoofed `x-forwarded-for`, also in the [runbook](../runbooks/rebuild-server.md#6-deploy-and-check)); and the script and style rules of spec 0001's strict Content Security Policy, which need nonces for TanStack Start's inline hydration script (`apps/web/src/nitro/security-headers.ts` sends the rest)
- **To do: run the core loop's database tests** (#8, spec 0007): the milestones were built in a session without a database, so `apps/web/tests/features/cases/actions.int.test.ts` and `apps/web/e2e/core-loop.spec.ts` have never run, nor have the shell and pattern specs since Innboks replaced Oversikt. Run `pnpm db:migrate:test && pnpm test` and `pnpm e2e`, or open a PR so the `check` workflow runs both, and fix what fails before `/check verify`. The steps are in [verify.md](../specs/0007-core-loop-inbox/verify.md)
- **Owner role** (from spec 0002): an owner or daglig leder way in (tof § 5-3 (9), § 5-11 (5)); revisit before the first school closes, since it is the only way in to a closed school with no faglig leder

**Left out on purpose:** role shortcut cards (F-009), the module customiser (F-013), and the separate work list page (F-015). The inbox does their job.

## Legend

**The decision box.** Every feature carries exactly one, the sub task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

**Feature lifecycle:** the scope updates as a feature moves.

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | `/architect` at spec capture | `Design it` ticked; spec linked; `Build it: /develop <feature>` plus 2 to 5 milestones; the tier's closing boxes (`Verify it` Alpha and up, `Test it` Beta and up, `Review it` and `Document it` GA) |
| `in-progress` (building) | `/develop` | milestone boxes tick one by one; code pointer filled |
| `in-progress` (verified) | `/check verify` | `Build it` and milestones ticked; `Verify it` ticked |
| `done` | you, when you decide; `/sync` reconciles | the tier's last stage (Beta and GA: after `/test`) is the suggested point to call it done |

- **Next step** = the first unticked box.
- **needs a decision** = run `/architect` first; otherwise go straight to `/develop` (or `/audit` for standards & tooling).
- **Atomic build tasks live in the spec's `## Build plan`, not here.** The scope carries only the milestone rollup.
- **Status:** `planned` → `in-progress` → `done`, plus `existing` (before this workflow) and `dropped` (taken out of scope, kept for history).
- **Tier tag** beside a heading (`· GA`) raises that one feature above the Beta default. No tag means Beta.
- **Workflow:** Prototype = nothing after develop; Alpha = `/check verify`; Beta = `/check verify` then `/test`; GA = adds a fresh model `/check review` then `/document`. A feature built on an unratified (`Assumed`) spec stays flagged, but that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
