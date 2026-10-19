# 0024. Redaction and retention, wired: "Fjern innhold" on the case page and a nightly retention job

**Date**: 2026-10-18
**Status**: Accepted

## Summary

Two privacy duties were built in core and the database but nothing called them (pre-ship review 2026-10-18, B5 and L2). Now the faglig leder can remove a student's name or a health remark typed into a case: "Fjern innhold" on a line in "Historikk" or an entry, with a reason, behind step up. The line then reads "Innhold fjernet" with who, when and why. And a nightly worker job pseudonymises leavers 31 December five years after they left and deletes a closed school's data 31 December five years after it closed. Kasper chose `apply` for production too (2026-10-18), since nothing is due before 2032. No rule sets these periods; five years is our product choice, and the data processing agreement (#35) must say so.

## Requirements

**User stories**:
- As a faglig leder, I want to remove a name or health detail someone typed into a case by mistake, so that the record holds only what it should (GDPR art. 5 (1)(c), art. 16).
- As a school (controller), I want leavers' names and a closed school's data gone once the agreed period is over, without anyone having to remember (GDPR art. 5 (1)(e), art. 28 (3) a and g).

**Acceptance criteria** (the contract):
- **AC-1** (server function): `redactCaseEvent` takes `caseId`, `eventId` and a non blank `reason` (`reasonForm`), runs under `schoolHandler('case.update', …, { stepUp: true })`, and calls `redactEvent` with core's `redact`, so only the active faglig leder passes (`forbidden` for anyone else, spec 0004 AC-7), a hidden case or an event of another case is `not_found`, a read only school is `read_only`, and a second try is `already_redacted`. The guard test lists it among the step up functions.
- **AC-2** (the button): `CasePageData.canRedact` is `offeredActions(view).case.includes('redact')`. Each "Historikk" line and each entry carries `redactable` from core's `redactable(event)` (unredacted, and a free text body of a `redactableKinds` kind or a reason). With both, the line or entry shows "Fjern innhold" (ghost). It opens "Fjerne innholdet?" saying the text is deleted for good, replaced by "Innhold fjernet" with who, when and why, and that text still in the case now is changed there first; "Grunn" is required, hint "Vises i stedet for teksten. Ikke gjenta det du fjerner." "Fjern innhold" (danger) sends it, steps up when asked, toasts "Innholdet er fjernet" and reloads; "Vis eldre" lines reload from the top.
- **AC-3** (after): every reader of the line or entry sees "Innhold fjernet" and under it "Fjernet av <name> <when>. Grunn: <reason>"; a reader who could not read the removed reason (spec 0021 AC-13, a TEA deviation's reporter) sees "Fjernet av <name> <when>." without the why. The database holds a null `body` for a free text kind and a null `reason` (spec 0003 AC-8).
- **AC-4** (closed cases): `offeredActions` keeps `redact` on a closed or cancelled case, beside reopen and the read receipt.
- **AC-5** (the job): the worker runs `retention` daily at 01:47 UTC (Graphile cron) on the owner connection, with `now` taken once at job start and a Sentry Crons check in (`retention` monitor). `RETENTION_MODE` (`off`, `report`, `apply`; default `report`) decides: `apply` writes, `report` only counts, `off` only checks in. Development, staging and production use `apply`; `report` is the dry run for a check before a change.
- **AC-6** (leavers): every `deactivated` member not yet anonymised, in any school (open, paused or closed), whose `memberTransition(…, 'anonymise')` passes (31 December of the fifth Oslo year after `deactivated_at` is past) loses `user_id`, `given_name` and `family_name`, gets `anonymised_at = now`, and their `member_invite` (a withdrawn one keeps its email), `teacher_profile`, `teacher_health`, `teacher_competence`, `teacher_approval_period` and `teacher_continuing_education` rows are deleted, in one transaction with the members locked. The query reads only members who left before 1 January five Oslo years ago; core decides each one. The row and its ids in cases, class authorisations and the logs stay (pseudonymised, spec 0002).
- **AC-7** (closed schools): every `closed` school whose `closed_at` retention is past is deleted in its own transaction: the school row locked and checked again, `app.purge` on, `user.last_school_id` cleared, then every table in `purgeOrder` (children first), then the school. A school whose purge fails rolls back alone, is logged by id and SQLSTATE, and the others still run. `email_delivery` goes by its cascade; `platform_event` (ids only) stays. A test fails when a table with `school_id` is missing from `purgeOrder` (`globalTablesWithSchoolId` aside).
- **AC-8** (logging): one `info` line per run: `event: 'retention'`, the mode, `membersAnonymised`, `schoolsPurged` (school ids) and `schoolsFailed` (ids and codes), never a name; any failed school makes the check in `error`. Production runs `apply` (Kasper, 2026-10-18); dropping back to `report` is one line in `.env.production`.
- **AC-9** (the legal anchor): `packages/core/src/tenancy/retention.ts` calls five years a product choice by analogy with tof § 5-5 (4) and § 5-6 (4), not a rule that applies.

## Decision

**Chosen option**: wire the existing pieces with the least new surface: one server function and one dialog for redaction; one owner connection cron task with a three way mode for retention, automatic once on.

The faglig-leder agent (2026-10-18) found no rule setting a period for veiledning og kontroll records or teacher records: tof § 6-6 (2) asks only that they be written down; § 5-5 (4) and § 5-6 (4) give five years for the elevfortegnelse and opplæringskort, which we do not hold. Automatic deletion is lawful under art. 28 (3) a when the DPA states it, and a button nobody presses (often nobody is left once a school closes) is the worse failure. The production switch stays with Kasper because a purge cannot be undone.

**Implementation skills**: `tanstack-start` (`.claude/skills/tanstack-start/`) · `tanstack-form` (`.claude/skills/tanstack-form/`) · `neon-postgres` (`.claude/skills/neon-postgres/`)

## Feature design

No migration: every column, trigger and grant exists (spec 0002, 0003, 0010, 0011, 0015). The owner role bypasses RLS and the open school rule, and the append only triggers let it delete with `app.purge` on.

## Gotchas

- `purgeOrder` lists `class_authorisation_check`, `member_event`, `school_event` and `audit_event` (spec 0016) first: they refuse a DELETE unless the owner has `app.purge` on. The self references (`member.invited_by_member_id`, `case_event.corrects_event_id`) delete fine in one statement.
- `anonymiseLeavers` runs across all schools on the owner role, so it never goes through `withSchoolJob` (which refuses a closed school).
- A new school owned table must join `purgeOrder` (the test says so), and #13's `audit_event` will too.

## Where it lives

- Core: `redactable` (`packages/core/src/cases/case.ts`), `frozenCaseKeys` (`packages/core/src/access/view.ts`), the comment in `packages/core/src/tenancy/retention.ts`.
- Db: `packages/db/src/retention.ts` (`anonymiseLeavers`, `purgeClosedSchools`, `purgeOrder`); test `packages/db/tests/retention.int.test.ts`.
- Worker: `apps/worker/src/tasks/retention.ts`, wired in `src/index.ts`; `RETENTION_MODE` in `retentionEnvSchema` (`packages/config/src/env.ts`) and `.env.*`.
- Web: `redactCaseEvent` (`features/cases/server.ts`), `redact-action.ts`, `redact-dialog.tsx`, used by `case-history.tsx` and `entries-section.tsx`; e2e `e2e/redaction.spec.ts`.

## Open

- [ ] Kasper: switch production to `RETENTION_MODE=apply` (nothing is due before 1 January 2032 for anyone who left in 2026).
- [ ] #35: the DPA and the art. 30 record state the five years, the automatic pseudonymisation and purge, and that the purge is the processor deleting on the controller's documented instruction (art. 28 (3) g).
- [ ] Before the first school closes: offer the closing school an export before its purge date (art. 28 (3) g), with #33's archived PDFs.
- [ ] #44: an account (`user`) whose every member is anonymised or purged keeps its name and email; delete it with the personal data feature.
- [ ] A free text health remark (a competence note) goes only at anonymise; consider an earlier rule if the card ever asks for health details (it does not today, spec 0023).
