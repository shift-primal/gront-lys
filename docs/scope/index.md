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
| 13 | [Audit log](access.md) | Slice 2 | in-progress |
| 14 | [One login across schools](access.md) | Slice 2 | done |
| 15 | [School information and teaching offer](people.md) | Slice 3 | done |
| 16 | [Teacher list and teacher card](people.md) | Slice 3 | done |
| 17 | [Class authorisations and deputy areas](people.md) | Slice 3 | done |
| 18 | [Compliance readiness board](people.md) | Slice 3 | done |
| 19 | [General deviations](quality.md) | Slice 4 | done |
| 20 | [TEA deviations](quality.md) | Slice 4 | done |
| 21 | [Follow ups](planning.md) | Slice 4 | done |
| 22 | [Meetings](planning.md) | Slice 4 | done |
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
| 50 | [Local development and Railway environments](foundations.md) | Foundation | in-progress |
| 51 | [Faglig leder handover and leaving](people.md) | Next | planned |
| 52 | [Demo data for development and staging](foundations.md) | Foundation | done |
| 53 | [Approval period and etterutdanning](people.md) | Slice 3 | in-progress |

## Epics

- [Foundations](foundations.md): stack, tooling, data model and tenancy, case model, permissions, design system, secrets, demo data. 8 done.
- [Account and access](access.md): sign in, email, provisioning, accounts, two factor, audit log, school switching, personal data. 4 done, 4 planned.
- [Inbox and cases](inbox.md): core loop, search, linking, scheduled checks, the full inbox, notifications, routines, live updates, phone capture. 1 done, 8 planned.
- [People and readiness](people.md): school profile, teacher card, authorisations, readiness board, approval period and etterutdanning, change notice, approvals matrix, guided setup, handover. 4 done, 5 planned.
- [Planning](planning.md): follow ups, meetings, annual plan, executions, hospitering, frequency rules, year wheel. 2 done, 5 planned.
- [Quality](quality.md): general and TEA deviations, office reports, student feedback, leader deviations. 2 done, 3 planned.
- [Reports and evidence](evidence.md): reports and archived PDF, backfill and import, inspection package. 3 planned.
- [Launch](launch.md): landing and legal pages, monitoring, report a problem. 3 planned.

## Phases

- **Foundation (1 to 6, 49):** the ground every slice stands on.
- **Slice 1 (7, 8):** the walking skeleton. A faglig leder signs in, reports a general deviation, sees it in the inbox, works it, and every step lands on the case timeline. Real tenancy, real permissions, real UI, narrow.
- **Slice 2 (9 to 14):** more people in the school, and the account security a SaaS needs.
- **Slice 3 (15 to 18, and 53):** is the school lawfully set up? One readiness answer.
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
- **Purge closed schools** (from spec 0002): a worker job that deletes a closed school's data, never before 31 December five years after `closed_at` (tof § 5-5 (4), § 5-6 (4)) and later if #13 or #33 set longer; clears `last_school_id` first; deletes the case tables before `member`, in the order `case_event`, `case_section`, `case_person`, `case_file`, `case_counter` (spec 0003), `member_invite` before `member` (spec 0008), and `member_event` before `member` with `app.purge` set to `on` in the transaction (spec 0010), `class_offered` and `school_event` (append only, so with `app.purge` on) before `member` (spec 0011), `audit_event` (append only, with `app.purge` on) before `member` (spec 0016), `case_link` before `case_event` (its `source_event_id` points at an event; spec 0019), `teacher_profile`, `teacher_health` and `teacher_competence` before `member` (spec 0013), `class_authorisation_check` (append only, with `app.purge` on) then `class_authorisation`, and `deputy_area_assignment` (spec 0015), with an integration test on a school that holds cases
- **Clean up withdrawn invites** (from spec 0008 and spec 0010): an owner job that deletes the unused account (no password, no other member) and the `no_login` leader row a withdrawn first invite leaves behind, after a grace period. The same goes for teacher and office invites that were withdrawn, expired or deactivated before anyone accepted: the account keeps a typed name and email of a person who never agreed to anything. Consider a cap on copied link invites per school then too ([the review](https://github.com/shift-primal/gront-lys-app/blob/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/reviews/2026-10-05-feat-member-running.md))
- **Opening hours** (from spec 0011): a school must notify Statens vegvesen of its opening hours in writing (tof § 5-3 (3)); decide whether Grønt Lys tracks them
- **Owner role** (from spec 0002): an owner or daglig leder way in (tof § 5-3 (9), § 5-11 (5)); revisit before the first school closes, since it is the only way in to a closed school with no faglig leder

### Known limits

Small gaps the reviews found and left on purpose. Each names when it starts to matter; the one marked `needs a decision` wants `/architect` before that point. Everything else the reviews found is fixed: checked against the code on 2026-10-18, when the review files left the repo (they stay in git history at [58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/reviews)).
- **Open school rule** (#3, spec 0002, [the review](https://github.com/shift-primal/gront-lys-app/blob/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/reviews/2026-09-29-feat-data-model-tenancy-amendment-2.md)): the catalog guard checks the open school policies are present (by `NOT app_school_is_closed()` text and the `school` policy names), not that they are correct. `app_school_is_closed()` runs once per row; wrap it as `(select app_school_is_closed())` if a bulk update ever shows it in a plan.
- **A person added outside `updateCase`** (#5, spec 0004, [the review](https://github.com/shift-primal/gront-lys-app/blob/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/reviews/2026-09-30-feat-permission-model.md)) · needs a decision: `case_person` has no INSERT visibility policy, so an app role insert of a person makes a case visible to them and `can` is the only gate. A policy needs a "created in this transaction" test that survives the create's savepoint. Decide before any server function inserts people some other way.
- **Visibility cost on long lists** (#5): the child table policies run `app_case_visible` once per row. Measure when #26 or #29 list many cases.
- **Inbox paging** (#8, spec 0007, [the review](https://github.com/shift-primal/gront-lys-app/blob/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/reviews/2026-10-04-feat-core-loop-inbox.md)): `listInboxCases` (`packages/db/src/inbox.ts`) has no upper bound and runs a correlated subquery per row for the step time and the reporter. Fine at pilot size; page it with #29 or when a school's inbox grows.
- **Leader reset and the person's own budget** (#11, spec 0010, [the review](https://github.com/shift-primal/gront-lys-app/blob/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/reviews/2026-10-05-feat-member-running.md)): a leader's "Send e-post for nytt passord" spends the same per email budget (3 an hour) as the person's own "Glemt passord", so a leader can use it up for an hour. The leader's reset also holds the school lock while Better Auth makes the token, and `password_reset_sent` records that the leader's request passed both limits, not that the mail went (a reset racing the person's own can be dropped by Better Auth's hook). Fine at pilot size; give leader resets their own budget if a school reports it.
- **Strict Content Security Policy** (spec 0001): the script and style rules need nonces for TanStack Start's inline hydration script, which `apps/web/src/nitro/security-headers.ts` does not send yet (it sends the rest). Needs its own small spec; do it before #35 puts the first public page live.
- **Every service resolves every secret** (spec 0012): varlock resolves all of `.env.production` (and `.env.staging`) in each service, so the worker and the backup cron both hold `BETTER_AUTH_SECRET` (the session signing key), the web app holds the backup bucket keys, and so on. The table in spec 0012 says the secret goes to web only, and `docs/runbooks/backups.md` admits the problem only for the backup keys. Fine while the worker runs only our code. Split the env per service before #33 runs headless Chromium in the worker for PDFs, since a page that escapes Chromium could then sign sessions.
- **The platform audit trail trusts its caller** (#10, spec 0008): `platform_event_platform_insert` is `WITH CHECK (true)` (`packages/db/src/schema/platform-event.ts`), so the platform connection can write any `actor_user_id`, and nothing binds it to the signed in admin. The platform role also holds table level SELECT on `member_invite`, `token_hash` included (migration 0016). Fine with one system admin. Bind the actor (`app.user_id` set by `platformHandler`, checked by the policy) and narrow the SELECT to columns before a second admin or the support session (Deferred) arrives.
- **A database error can carry content into a log** (spec 0001): the pino `err` serializer (`packages/config/src/logger.ts`) keeps every field of a `pg` error, `detail` ("Failing row contains (...)") included, and only scrubs tokens. An unexpected constraint error on `case_section` or `teacher_*` would log the row: an elevnummer, a description, a health date. No CHECK on those rows reads the content today, so nothing triggers it. Drop `detail` (and `where`) in the serializer before a CHECK on section content is added, and before #36.
- **The email change link is used on page load** (#12, spec 0014): `/bekreft-epost` spends the link in a `useEffect` (`apps/web/src/features/account/confirm-email-page.tsx`), so a mail scanner that runs scripts (Safe Links and similar) can confirm or spend it before the person clicks. Swap in a button before production email goes live (spec 0009's Mailjet switch).
- **Reopen fails open without a trail** (#20, spec 0021): `can`'s reopen passes when `target.leftStep` is undefined (`packages/core/src/access/can.ts:217`), so a `CaseTarget` built without the trail would let a deputy reopen a TEA deviation closed from `verifying`. Every target today comes from `loadCase`, which loads the trail (`readsTrail`). Fail closed (refuse reopen on a type with `stepMovers` when a frozen target has no `leftStep`) before a second loader builds targets (#26 search, #29, #34 import).
- **Inbox and case page query cost** (#8, #21, #22, #20): beyond the missing paging, `picked()` in `packages/db/src/inbox.ts` is an `or` of the owner branch and the controller and meeting subqueries, so a teacher's count no longer uses `case_file_open_owner_idx` alone; the two minutes subqueries run for every inbox row, not only meetings. On the case page, `listCaseLinks` runs twice (`readCase`'s `loadAccessFacts` and `actions.ts`), and meeting and TEA pages run `loadCase` again after `readCase`. Fine at a school's size. Measure with #29 and fold them in then: a `union` for the pick, `case when type = 'meeting'` for the subqueries, one load per page.
- **Links and #27** (#21, spec 0019): a link line shows only while its link exists (`linkedCaseIds` in `packages/core/src/access/view.ts`), so deleting a `related` link would hide both `link_added` and `link_removed` from everyone. `case_link_unique` is directional (`school_id, from_case_id, to_case_id`), so a `related` pair could be stored once each way. `writeCaseLink` maps `42501` and `23503` but not a `23505` from `case_link_source_event_unique` (a 500 if the meeting lock is ever skipped). Decide all three when #27 is built: check link events against "the viewer sees the other case", order `related` pairs, map `23505` to `invalid_source`.
- **Live updates and private sections** (#32, spec 0020): every write sends `pg_notify` for the case, a leader note save included, so once `/api/events` exists a participant's open page would learn "something changed" right when a leader wrote a note they cannot read. Spec 0004's follow-up covers recipients who cannot see the case, not sections they cannot read. Notify per audience, or skip writes to sections a viewer cannot read, when #32 is designed.
- **Core trusts the edge for a case title** (#4, spec 0003): `createCase` checks `caseTitleSchema` only for a `derived` title (`packages/core/src/cases/case.ts:353`), so a non derived blank or over long title from a caller without the server function's Zod would hit `case_file_title_length` and throw. Today the only other caller is the seed. Return `invalid_content` from core before #34 imports cases.
- **Words borrowed from deviations** (#21, #22, #20): a new follow up's inbox line reads "Meldt av … Venter på din vurdering." and "Start arbeidet" toasts "Saken er under behandling"; a meeting's organiser is "· Meldte saken"; "Møter" says "Ingen kommende møter" on `?fane=tidligere` for someone with no meetings; a TEA case the faglig leder moved to `verifying` reads "Sendt til deg for kontroll"; a deputy lead who sees no follow up reads "Ingen tiltak er opprettet ennå."; a follow up save refused with `not_found` shows the generic "Prøv igjen"; at 390px the TEA list shows "Elevnummer" and "Innmeldt" labels with nothing after them on masked rows. Words only. Do one pass of per type words before the first real school.
- **Keyboard focus after a move or a confirm** (#21, #22, WCAG): "Flytt punkt n opp/ned" on the agenda (`meeting-sections.tsx`, `new-meeting-page.tsx`) and on follow up subtasks removes the pressed button at the ends, and "Jeg har lest referatet" (`minutes-receipts.tsx`) leaves the page, so focus falls to the document. Every agenda item also repeats the health hint (up to 30 times for a screen reader). Not a hard AA failure; fix before the first real school.
- **Admin and invite rough edges** (#10, #11, spec 0008): the leader withdraw dialog can be dismissed while the request is in flight (`apps/web/src/features/admin/school-page.tsx:412`); `accountLanding` throws when the platform connection fails instead of treating it as "not admin" and landing on `/ingen-skole` (`apps/web/src/features/account/landing.ts`); a link into a closed school reads as ready and fails only on the button (`readInviteView`); "Navnet fra forrige invitasjon beholdes" shows on every reuse, while AC-8 says only when the names differ; the same tab hash change on `/invitasjon` (`hashchange` in `invite-page.tsx`) has no e2e. Rare. Fix if support reports one.
- **Case redaction has no button** (spec 0003, pre-ship review 2026-10-18) · before the first real school: `redactEvent` (`packages/db/src/cases.ts`) and core `redact` have no caller in `apps/web`, so a student's name or a health remark typed into a note can't be removed from the UI. Wire a `redactEntry` server function behind `can(…, 'redact')`, or state the gap in the DPA.
- **Retention isn't run, and its legal anchor is wrong** (spec 0002, pre-ship review 2026-10-18) · before the first real school: `anonymise` (`packages/core/src/tenancy/member.ts`) and `listSchoolIds` have no caller and there is no closed school purge, so leavers' data stays. `packages/core/src/tenancy/retention.ts` cites tof § 5-5 (4) and § 5-6 (4), which cover records Grønt Lys doesn't hold; call the five years a product choice by analogy. Build the anonymise and purge job, or put the interim retention in the DPA and the art. 30 record.
- **Etterutdanning and the approval period** (#18, pre-ship review 2026-10-18) · being designed as spec 0023: the board checks no etterutdanning (tlf § 19, § 23 to § 25) and the health date is a free "gyldig til", not the delivery window of tlf § 18 (5). Group 1's first period ends 31 December 2026 (tlf § 36). Until it ships, the board's scope note tells the leader to follow it up.
- **Test and spec drift** (several): `packages/db/tests/seed/seed-demo.int.test.ts:153` still compares `due_on < current_date` (the database clock), which can flake at Oslo midnight; a malformed "Vis flere" cursor makes the list append page one again (the deviation list). These specs no longer match the build: spec 0019 AC-12 ("Ansvarlig" members only for creators) and AC-11 (groups by type since spec 0020); spec 0020's `leaderNote` versus `leader_note` and its `caseActionKeys` CHECK that no table has; spec 0021's first derived due (written in `created`, not `due_set`); spec 0010's `memberActions(…, now)` signature; spec 0014 AC-5 ("Slå på" versus "Sett opp to-trinns innlogging") and AC-12 (the phone note sits in the dialog); spec 0008 AC-8 (the kept name note). Fix the test now, and the spec text the next time `/architect` touches each spec.

**Small nits from the reviews** (fix when you next touch the file): `caseColumns` turns `undefined` into `null` for non nullable columns (`packages/db/src/cases.ts:117`); the catalog's append only trigger check ignores `tgtype` and accepts `tgenabled = 'R'`; `err` in core no longer requires string codes for `Result`; `redactEvent` locks only the event row, with no comment; `Boolean(seen) && … seen ?? ''` in `cases.ts:444`; `updateCase`'s comment "nothing else was written with it" is stale for `id_taken` after a move with a note; `canSpawn` throws on an unknown type through `caseTypeOf`; `validateCaseType` doesn't refuse `creatorCategories` on a type whose category is optional; nothing enforces `CaseChange.sections` keys being unique; `case_fact_meeting_kind` is unused, and "Møter" reuses `deviations_more`; `saveDeviationSection` now saves every type (rename it to `saveCaseSection`); the view comment on own notes names only the controller; `registrationTypeOf` in `inbox.ts` leaves out `school_id`; a non leader keeps `?laerer=` in the TEA list URL; `inviteLink` drops a path prefix on `BETTER_AUTH_URL`; the school identity save sends `value`, not `parsed`; the backup step passes the connection string to `pg_dump` as an argument; the backup code check uses `codes.includes` (not constant time; the plugin does the same); the `email-change.ts` savepoint has no "why" comment; the `landing.ts` comment is one very long line; the "Behold mine" and subtask tick naming notes; the "Vis flere" on filtered follow up and meeting lists is not driven in e2e.

**Declined in review, on purpose:**
- The app role keeps full access to `user` and `auth_credential` because Better Auth needs it. Already in spec 0002's Consequences and spec 0010's known limit.
- Teacher records stay per school, not per account: competences and health dates are entered twice for a teacher at two schools (spec 0013 Consequences).
- One current holder per deputy area, grouped as MC, AM146 and Traktor, is a product choice, not the law (spec 0015).
- `teacher_profile` keeps its leader only DELETE grant for the purge. The self read policy has no member status check (an inactive member cannot open the school). There is no cap on competences, and a teacher may pad their own `contact_changed` events.
- The admin menu asks `amISystemAdmin` once per page load, and `invalid_transition` reuses the `dpa_stale` words.
- `reportDeviation`, `createFollowUp` and `createTeaDeviation` read the named teachers' status before `can`. That reveals nothing `reportOptions` doesn't already show every member.
- Saving values equal to the stored ones succeeds even against a stale version (school info, and `sameContent` on every section). A stale answer comes only when the content differs.
- An unchanged TEA re-save writes a new version (`resaveCounts`) instead of a new event kind with its own button.
- "Ansvarlig" on "Tiltak" offers the member list only to roles that create follow ups (GDPR minimisation). Record it in spec 0019 AC-12.
- Docker base images stay on their major tag (`postgres:18`, `rclone:1.71`), as AGENTS.md says.
- `facts-section.tsx` sets `baseRef` during render on purpose (commented).
- No commit while e2e runs: the pre-commit typecheck recompiles Paraglide and reloads every open page.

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
