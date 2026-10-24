# 0037. New case email: the faglig leder gets one email when someone else reports an avvik or a TEA avvik

**Date**: 2026-10-24
**Status**: Done

Condensed on 2026-10-24. The full original (user stories, feature design, value sourcing, test scenarios, build plan, consequences, and the rationale with the options) is at [git cef9977](https://github.com/shift-primal/gront-lys-app/tree/cef9977/docs/specs/0037-new-case-email). Built in #224 (migration 0044). The thin slice of [#142](https://github.com/shift-primal/gront-lys-app/issues/142), pulled into launch as #223.

Widens [spec 0009](../0009-transactional-email/index.md)'s content rule (AC-3) for this one template.

## Summary

Every role can report an avvik or a TEA avvik, but until now nothing told the faglig leder, so the four day deadline of tof § 7-6 (1) could run out before they opened I dag. Now, when a teacher, the office or a deputy reports one, the active faglig leder gets one email at once with the kind, the reference, the deadline when there is one, the school and a button to the case. It is queued in the report's own transaction, so a rolled back report sends nothing, and it carries no names, no text and nothing else from the case. At most 20 a day per school.

## Decision

Queue from the two report actions, decided by a pure rule in core, with typed fields and the link built by the worker. Only avvik and TEA avvik notify (Kasper, 2026-10-24).

- **Core**: `notifiesLeader?: true` on `CaseTypeDefinition` (`deviation`, `tea_deviation`); `newCaseNotice({ type, reporter, leaderMemberId, replayed, dueOn })` returns `{ leaderMemberId, dueOn? }` or `undefined`; `newCaseEmailsPerDay = 20`.
- **Db**: `queueNewCaseNotice(tx, { schoolId, caseId, type, number, replayed, reporter, deliveryId, now })` reads the school's active faglig leder (`member` joined to `user`) and the case's `due_on` in the reporter's transaction, asks core, counts the daily cap with `countThrottle`, then calls `queueEmail` with the school's display name and slug.
- **Web**: `reportDeviationAction` and `createTeaDeviationAction` take `NewCaseNoticeDeps` (`emailEnabled`, `newDeliveryId`) as a second argument and call `queueReportNotice` after a successful create. Left out, nothing is queued; the server functions pass `newCaseNoticeDeps()`.
- **Email**: template `new_case`, fields `schoolName`, `slug`, `caseType`, `reference`, optional `dueOn`, strict, with the reference tied to the kind. The worker builds `<APP_URL>/s/<slug>/saker/<reference>`.
- **Migration 0044**: widens `email_delivery_template_valid`. Nothing else.

## Rejected options

- **Inside `createCaseRecord` for every type**: it also runs in seeds and jobs, and has no school name, slug or email switch.
- **A scheduled job scanning for new cases**: delay and a cursor to keep; it belongs to #142's digests.
- **A second `withSchool` as the leader to check visibility**: cannot share the create's commit. The faglig leder sees every case by `app_case_visible`, proven once by an integration test.
- **A ready link in the payload**: typed fields keep every URL on the worker's own origin, like the two factor notice.
- **Every case type, or TEA only**: meetings, hospitering and follow ups are planned work and would be noise until preferences exist; a plain avvik also needs the leader.
- **The reporter's role in the email**: in a small school the role names the person.

## Acceptance criteria

- **AC-1** (who triggers it): creating a case whose type `notifiesLeader` (`deviation`, `tea_deviation`) queues exactly one `new_case` email to the school's active faglig leder when the reporter is any other active member (deputy, teacher or office). Follow ups, meetings and hospitering never queue one.
- **AC-2** (skips): nothing is queued when the reporter is the faglig leder, the school has no active faglig leder or that member has no account, the create is a replay (`replayed: true`), the create was refused, or `EMAIL_TRANSPORT=disabled`.
- **AC-3** (one transaction): the `email_delivery` row and the `send_email` job are written by `queueEmail` inside the reporter's `withSchool` transaction after `createCaseRecord` succeeded; a rollback leaves neither. The row has `template = 'new_case'`, `user_id` = the leader's account and `school_id` = the school.
- **AC-4** (the recipient can read it): the email only ever goes to the school's active faglig leder, whom `app_case_visible` admits for every case; an integration test opens the new case through `withSchool` as that leader.
- **AC-5** (the fields): strict `schoolName` (1 to 120), `slug`, `caseType`, `reference` (of that kind) and `dueOn` (`YYYY-MM-DD`) only when the case has one and the type's `dateKind` is `deadline`. No title, text, class, severity, category, student number, or any person's name or role.
- **AC-6** (the link): `<APP_URL>/s/<slug>/saker/<reference>`, URL encoded, on the app's own origin; signed out, sign in returns to the case.
- **AC-7** (the email): `Layout`, every word from Paraglide (`nb`). Subject "Ny sak: TEA-avvik, frist 28. oktober" or "Ny sak: Avvik" with no deadline. Body "Det er meldt et nytt TEA-avvik (TEA-12) ved Eksempel Trafikkskole.", then "Fristen er 28. oktober." when there is one, then "Åpne saken for å se hva som er meldt." Button "Åpne saken". Footer "Ikke svar på denne e-posten. Du får den fordi du er faglig leder ved Eksempel Trafikkskole." The date reads as written, no time zone shift.
- **AC-8** (the template list): `new_case` in `emailTemplates`, `emailFieldSchemas`, `sendEmailPayloadSchema`, `EmailPayload`, `renderEmail` and `preview-data.ts`; migration 0044 widens the CHECK, generated by `pnpm db:generate`.
- **AC-9** (a daily cap per school): at most `newCaseEmailsPerDay` (20) per school in 24 hours, counted with `countThrottle` on `new-case-email:<school id>` in the report's transaction. Over it, nothing is queued and the report still saves.

## Key invariants

- One reported case gives at most one email, and only to the active faglig leder.
- The email holds the kind, the reference, the deadline, the school and the link, nothing more.
- No case, no email: both commit together.
- The recipient is fixed by role, never by input; the reporter never sees the leader's address.

## Gotchas

- The report actions default to no email, so a new report path (or a test) must pass `NewCaseNoticeDeps` on purpose; `apps/web/tests/features/cases/new-case-notice.test.ts` checks both server functions do.
- The cap shares the `rate_limit` table with sign in throttles; `auth_cleanup` deletes rows a day old.
- Mailjet keeps each email for its own retention, now with a case reference and a date (no personal data). The free plan (about 200 a day, all schools together) still fits; digests in #142 need the upgrade.
- The leader cannot turn it off yet; preferences come with #142.

## Where it lives

- Core: `packages/core/src/cases/new-case-notice.ts`, `notifiesLeader` in `packages/core/src/cases/types/deviation.ts` and `tea-deviation.ts`, `packages/core/src/email/values.ts`
- Db: `packages/db/src/new-case-notice.ts`, `packages/db/src/jobs.ts`, migration `packages/db/migrations/0044_new_case_email.sql`
- Web: `queueReportNotice` in `apps/web/src/features/cases/actions.ts`, `apps/web/src/features/cases/new-case-notice.ts`, `apps/web/src/features/tea/actions.ts`
- Email: `packages/email/src/templates/new-case.tsx`, `packages/email/src/render.tsx`
- Worker: `linkFor` in `apps/worker/src/tasks/send-email.ts`
- Tests: `apps/web/tests/features/cases/new-case-notice.int.test.ts`, `packages/core/tests/cases/new-case-notice.test.ts`

## Open

Open work is tracked in GitHub Issues:
- [Notifications and preferences](https://github.com/shift-primal/gront-lys-app/issues/142)
