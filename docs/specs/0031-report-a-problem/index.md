# 0031. Report a problem: a dialog in the account menu that sends to Sentry User Feedback

**Date**: 2026-10-21
**Status**: Done

Condensed on 2026-10-21. The full original (context, value sourcing, test scenarios, build plan) is at [git 809c978](https://github.com/shift-primal/gront-lys-app/blob/809c978dd0d4a1b919f68985658c39cb814cbf8f/docs/specs/0031-report-a-problem.md).

## Summary

Every signed in person gets "Meld fra om et problem" in the account menu. It opens a short form: what happened, and an optional box for a reply by email. The server sends the report to Sentry's User Feedback inbox (EU region) with the page and the school attached, and Sentry emails the operator each new one. Nothing is stored in our database, so there is no migration, and it works before production email is live. Kasper picked this over email to a support address and a database table on 2026-10-21.

## Decision

- **Sentry User Feedback, sent from the server**: `Sentry.captureFeedback` then `Sentry.flush(5000)` (`apps/web/src/features/support/sink.ts`). Feedback events skip `beforeSend`, so the body runs `scrubText` on the text itself; `sentryDataCollection` still keeps headers, cookies and the user out.
- **Two server functions** (`server.ts`) sharing one body (`actions.ts`): `reportProblemInSchool` under the new school action `support.report` (every role, not a write) and `reportProblem` through `accountHandler` with `requiresTwoFactor: false`.
- **Core** (`@gront-lys/core/support`): `problemReportSchema` (the dialog and the validators share it) and `reportAllowed(sent, now)`, 5 per account in any 10 minutes; the web process keeps the times in memory.
- **Sink choice**: Sentry when its client is set up (required outside development, spec 0012), else one log line of ids (development only).
- **UI**: `report-dialog.tsx` (TanStack Form, `Dialog`, `Textarea`, `Checkbox`, the shared `fieldMessage` words), opened from `AccountMenu`, which picks the school function when it has a `schoolSlug`.

## Rejected options

- **Email to a support address through the worker**: a migration for the template CHECK, breaks spec 0009's no free text rule, and reaches nobody in production until Mailjet is live (issue 126).
- **A `problem_report` table with an admin list**: a migration and an admin page, and no notification without email. It can take over later without changing the dialog.
- **Sentry's browser feedback widget**: its own English UI and styles against the strict CSP and the design system, screenshots can capture student data, and no permission check or throttle.

## Acceptance criteria

- **AC-1** (entry): the account menu on every signed in page (the app shell inside a school, `PageFrame` outside one: Konto, Velg skole, Administrasjon, the paused page) has "Meld fra om et problem" above "Logg ut"; it opens the dialog "Meld fra om et problem". Nothing signed out.
- **AC-2** (form): one required textarea "Hva skjedde?" with the hint "Skriv hva du gjorde og hva som gikk galt. Ikke skriv navn, elevnummer eller andre opplysninger om elever.", the checkbox "Jeg vil ha svar på e-post" (unchecked), the line "Vi sender med hvilken side du er på og hvilken skole du har åpen.", "Send" and "Avbryt". Trimmed; empty answers "Fyll ut dette feltet.", over 2000 characters "Teksten er for lang. Bruk høyst 2000 tegn.". A click outside does not close it once something is typed.
- **AC-3** (send and confirm): "Send" disables while sending; on success the dialog closes, focus returns to the account menu button, and a toast says "Takk! Meldingen er sendt." with "Vi ser på det så snart vi kan." (with a reply wanted: "Vi svarer deg på e-post."). A refusal stays inline with the text kept.
- **AC-4** (what is sent): one feedback event: `message` the text after `scrubText`, `url` the page path only (no query, no fragment), `source` `report_a_problem`, tags `area` (`school` or `account`), `account_id`, and in a school `school` (slug), `school_id`, `member_id`, `role`. `email` the account's own address only when the box is ticked; never a `name`.
- **AC-5** (permission): in a school `schoolHandler('support.report', …)`, every role, also in a closed school; outside `accountHandler(…, { requiresTwoFactor: false })`. Signed out answers `not_found` or `unauthenticated`, and nothing is sent.
- **AC-6** (throttle): the sixth report in any 10 minutes answers `too_many` ("Du har sendt mange meldinger på kort tid. Prøv igjen om litt.") and sends nothing.
- **AC-7** (delivery failure): `flush` false answers `unavailable` ("Meldingen kom ikke fram. Prøv igjen om litt."); any other refusal "Noe gikk galt. Prøv igjen.".
- **AC-8** (development): with no Sentry client, one `problem_report` info line with `area`, `schoolId`, `memberId`, `role`, the text's length and `wantsReply`, never the text, page or address, and success.
- **AC-9** (privacy on record): the art. 30 record, the privacy page and the shared processor table (also on the DPA page) say Sentry receives problem reports users send themselves, kept at most 90 days.
- **AC-10** (accessibility): spec 0005 dialog rules, labelled controls, the hint tied to the textarea, works at 390px; axe passes on the open dialog.

## Key invariants

- The report text reaches only the one feedback event: never a log line, the database or an error event.
- The address goes only when the person ticks the box, and only their own.
- The page is a path with no query or fragment, so filters and invite tokens never travel.

## Gotchas

- Sentry's "User Feedback" email notification must be on in the Sentry account, or reports wait unseen in its inbox.
- The throttle lives in the web process: it resets on restart and would count per instance if Railway ran two.
- `Sentry.flush` waits for everything queued, not only the report; it returns false only when the queue did not drain in 5 seconds.
- A new e2e spec file runs only once it is in the `dev` project's `testMatch` in `apps/web/playwright.config.ts`.

## Where it lives

- Core: `packages/core/src/support/report.ts`, `support.report` in `packages/core/src/access/school.ts`
- Web: `apps/web/src/features/support/` (`actions.ts`, `server.ts`, `sink.ts`, `report-dialog.tsx`), the menu item in `apps/web/src/features/shell/account-menu.tsx`
- Tests: `packages/core/tests/support/`, `apps/web/tests/features/support/`, `apps/web/e2e/report-problem.spec.ts`
- Privacy: [records of processing](../../privacy/records-of-processing.md), `privacy-page.tsx` and `legal.tsx` in `apps/web/src/features/public/`

## Open

Nothing open. Whether a report's free text about school records fits the DPA's existing sub processor approval is one of the points for the lawyer on [issue 196](https://github.com/shift-primal/gront-lys-app/issues/196).
