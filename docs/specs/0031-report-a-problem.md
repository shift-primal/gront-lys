# 0031. Report a problem: a dialog in the account menu that sends to Sentry User Feedback

**Date**: 2026-10-21
**Status**: Proposed

## Summary

Every signed in person gets "Meld fra om et problem" in the account menu. It opens a short form: what happened, and an optional box for a reply by email. The report goes to Sentry's User Feedback inbox with the page and the school attached, and Sentry emails you each new one. Nothing is stored in our database, so no migration is needed, and it works before production email is live. The form tells people not to write anything about students, and the privacy record and pages gain one line about it.

## Context

Scope row 48 ([launch.md](../scope/launch.md#48-report-a-problem), [issue 157](https://github.com/shift-primal/gront-lys-app/issues/157)) asks for a button that sends a short description, the page and the school to support, without personal data about students, from any signed in page, with a confirmation.

Three things shape where the report can go. Production email is not live yet (Mailjet, [issue 126](https://github.com/shift-primal/gront-lys-app/issues/126)). Spec 0009 lets an email template carry only named, typed fields, never free text, and a new template needs a migration that widens the `email_delivery.template` CHECK. And the migration slot is held by the annual plan work, so this feature should need none.

Sentry already runs in staging and production (spec 0012 requires `SENTRY_DSN` outside development), in its EU region, and is a listed processor. Its User Feedback inbox is made for exactly this: a message, a page, tags, an optional contact email, an email notification per report, and a link to the errors around it.

## Requirements

**User stories**:
- As anyone signed in (faglig leder, deputy lead, teacher, office, or a system admin), I want to tell Grønt Lys about a problem from the page I am on, so that it gets fixed without me hunting for a contact address.
- As the operator, I want each report to reach me with the page, the school and the role attached, so I can find and fix the problem, and reply when the person asked for it.

**Acceptance criteria**:
- **AC-1** (entry): the account menu, on every signed in page (inside a school through the app shell, outside one through `PageFrame`: Konto, Velg skole, Administrasjon, the invite and email link pages when signed in), has "Meld fra om et problem" above "Logg ut". Choosing it opens a dialog titled "Meld fra om et problem". Nothing is shown signed out.
- **AC-2** (form): the dialog has one required textarea "Hva skjedde?" with the hint "Skriv hva du gjorde og hva som gikk galt. Ikke skriv navn, elevnummer eller andre opplysninger om elever.", a checkbox "Jeg vil ha svar på e-post", unchecked by default, and the line "Vi sender med hvilken side du er på og hvilken skole du har åpen." Buttons: "Send" (main) and "Avbryt". The textarea is trimmed; empty answers "Fyll ut dette feltet." and more than 2000 characters answers "Teksten er for lang. Bruk høyst 2000 tegn." (the shared form words through `fieldMessage`; core's schema, the same one the server validates with). A click outside does not close the dialog once something is typed (`holdsUnsavedInput`).
- **AC-3** (send and confirm): "Send" disables itself while sending. On success the dialog closes, focus goes back to the account menu button, and a toast says "Takk! Meldingen er sendt." with "Vi ser på det så snart vi kan." (with the reply box ticked: "Vi svarer deg på e-post."). A refusal stays inline in the dialog with the text kept (AC-7).
- **AC-4** (what is sent): one Sentry feedback event with `message` = the text after `scrubText` (spec 0009's link scrubbing), `url` = the page path only (`location.pathname`: no query string, no fragment), `source` = `report_a_problem`, and tags `area` (`school` or `account`), `account_id` (the user id), and inside a school `school` (the slug), `school_id`, `member_id` and `role`. `email` is the account's own address only when the reply box is ticked; there is never a `name`. Environment and release come from the Sentry client as for errors. No request headers, cookies, body or IP travel with it (`sentryDataCollection`).
- **AC-5** (permission): inside a school the report goes through `schoolHandler('support.report', …)`, a new school action allowed for every role and not a write, so a closed school's last faglig leder can still report; outside a school through `accountHandler(…, { requiresTwoFactor: false })`, so someone stuck before two factor setup can still report. Signed out answers `not_found` (school) or `unauthenticated` (account), and nothing is sent.
- **AC-6** (throttle): at most 5 reports per account in any 10 minutes, counted in the web process's memory (core's `reportAllowed(sent, now)` decides, the edge keeps the times). The sixth answers `too_many`: "Du har sendt mange meldinger på kort tid. Prøv igjen om litt." Nothing is sent.
- **AC-7** (delivery failure): the server awaits `Sentry.flush(5000)` after capturing; `false` answers `unavailable`: "Meldingen kom ikke fram. Prøv igjen om litt." The text stays in the form. A refusal from the handler (`not_found`, `paused`, `forbidden`) answers the shared "Noe gikk galt. Prøv igjen." words.
- **AC-8** (development): with no Sentry client (development without `SENTRY_DSN`, the only place allowed to run without one), the report is not sent anywhere; the server logs one `problem_report` info line with `area`, `schoolId`, `memberId`, `role`, the text's length and `wantsReply`, never the text, path or address, and answers success so the flow can be tried and tested.
- **AC-9** (privacy on record): `docs/privacy/records-of-processing.md` and the privacy page (`nb.json`, spec 0027 AC-6) say that Sentry also receives the problem reports people send themselves (text, page, school, role, account id, and the address only when they ask for a reply), kept as long as the Sentry plan keeps events. Logs never hold the report text.
- **AC-10** (accessibility): the dialog meets spec 0005 (focus trap, Escape closes, focus returns), the textarea and checkbox are labelled, the hint is tied to the textarea with `aria-describedby`, errors are announced, and it works at 390px wide. The axe run covers the open dialog.

## Options considered

### Option 1: Sentry User Feedback, sent from the server (chosen)

The server function validates, checks the permission, then calls `Sentry.captureFeedback` and flushes.

**Pros**: no migration, no new processor, works in staging and production today, an email per report from Sentry, links to errors in the same release, and our own bokmål form with our accessibility rules.
**Cons**: the free text sits at Sentry (EU region, a US company under the Data Privacy Framework), so the "stack traces only" line gains an exception; Sentry's retention follows its plan, not our code.

### Option 2: Email to a support address through the worker

A new `problem_report` template queued with `queueEmail`.

**Pros**: lands in a normal mailbox; reply is one click with a Reply-To.
**Cons**: a migration for the template CHECK (the slot is taken), breaks spec 0009's no free text rule, and reaches nobody in production until Mailjet is live.

### Option 3: A `problem_report` table with a list in the admin area

**Pros**: the data stays in our database under our retention and deletion code.
**Cons**: a migration, an admin page to build, and no notification without email.

### Option 4: Sentry's browser feedback widget

**Pros**: almost no code; it can attach a screenshot.
**Cons**: its own English UI and styles (fights the strict CSP and the design system), a screenshot can capture student data, and the permission check and throttle would be skipped.

## Decision

**Chosen option**: Option 1: Sentry User Feedback, sent from the server.

Reports go to Sentry User Feedback from a server function, through a small sink the server function picks: Sentry when its client is set up, the log line in development.

**Implementation skills**: `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`) · `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-form/`) · `shadcn` (user level skill)

## Rationale

It is the only option that reaches you in production now, with no migration and no new company handling data. The worry with Sentry is the free text, but the same text would sit at Mailjet in Option 2, and the form steers people away from student data. Sending from the server, not the browser widget, keeps the permission check, the throttle, and our own form.

## Feature design

**Data model sketch**: none. No table, no migration. The throttle keeps `Map<userId, Date[]>` in the web process (lost on restart, one instance today, which is fine for a spam guard).

**API surface**:
| Server function | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `reportProblemInSchool` (`features/support/server.ts`) | POST | `slug`, `text` (1 to 2000 after trim), `path`, `wantsReply` | `{ ok: true }` | `schoolHandler('support.report')` | `not_found`, `paused`, `too_many`, `unavailable` |
| `reportProblem` | POST | `text`, `path`, `wantsReply` | `{ ok: true }` | `accountHandler`, `requiresTwoFactor: false` | `unauthenticated`, `too_many`, `unavailable` |

**Value sourcing**:
| Action | Value | Source |
|---|---|---|
| both | text | input, trimmed by core's `problemReportSchema`, then `scrubText` |
| both | page | input `path`, from `location.pathname` in the browser; the schema requires a leading `/`, at most 500 characters, and no `?` or `#` |
| both | account id | `userId` from the handler context |
| both | email | the account's own `user.email`, read in the handler's transaction, only when `wantsReply` |
| in school | school slug, school id, member id, role | input `slug`; `scope.schoolId`, `scope.memberId`, `scope.role` from `schoolHandler` |
| both | environment, release | the Sentry client's init (`APP_ENV`, `RAILWAY_GIT_COMMIT_SHA`) |
| both | now | `new Date()` once per request at the edge, passed to `reportAllowed` |
| dialog | which function to call | `AccountMenu`'s `schoolSlug` prop: set means the school function |

**Key invariants**:
- The report text never reaches a log line, the database, or an error event; only the one feedback event.
- The address is sent only when the person ticks the box, and only their own.
- The page is a path without query or fragment, so filters and invite tokens never travel.

**Security model**: every signed in person may report; inside a school only as a member who can open it (`support.report`, every role, not a write). The throttle limits a misbehaving account; Sentry's own quota is the outer limit.

**Configuration required**: none new. `SENTRY_DSN` already exists. In Sentry, turn on email notifications for User Feedback (account settings, Notifications) if they are off.

**Critical test scenarios**:
- Happy path: a teacher in a school sends a report; the sink gets the text, path, tags with the school and role, and no email, **AC-3**, **AC-4**, **AC-5**.
- Reply wanted: ticking the box adds the account's own address, **AC-4**.
- Outside a school: from Konto the account function sends with `area=account` and no school tags, **AC-1**, **AC-4**.
- Throttle: the sixth report in 10 minutes answers `too_many` and sends nothing; after 10 minutes it passes again, **AC-6**.
- Flush fails: answers `unavailable`, the text stays, **AC-7**.
- Validation: empty and 2001 characters are refused on the client and the server; a path with `?` is refused, **AC-2**, **AC-4**.
- Development: no Sentry client logs the ids line without the text, **AC-8**.
- e2e: open the menu, send, see the toast; axe on the open dialog at 390px, **AC-1**, **AC-3**, **AC-10**.

## Build plan

One milestone, one PR, Tracer Bullet: the thread is already thin.

1. Core `packages/core/src/support/`: `problemReportSchema` (text, path, wantsReply), `reportAllowed(sent, now)` with `reportLimit = 5` and `reportWindowMs = 10 minutes`, tests. Add `support.report` to `schoolActions`. Satisfies **AC-2**, **AC-5**, **AC-6**.
2. Web `apps/web/src/features/support/`: `sink.ts` (the Sentry sink with `captureFeedback` and `flush`, the development log sink), `actions.ts` (the shared body: throttle, email lookup, build the event, send), `server.ts` (the two server functions), tests through the existing handler test setup with a fake sink. Satisfies **AC-4** to **AC-8**.
3. Web UI: `report-dialog.tsx` (TanStack Form on the core schema, `Dialog`, `Textarea`, `Checkbox`, inline errors, the toast), the menu item in `account-menu.tsx`, Paraglide strings in `nb.json`. Satisfies **AC-1** to **AC-3**, **AC-10**.
4. e2e: `report-problem.spec.ts` (send from a school page and from Konto, the toast, axe on the open dialog). Satisfies **AC-1**, **AC-3**, **AC-10**.
5. Privacy: the records of processing and the privacy page text. Satisfies **AC-9**.

## Consequences

**Positive**:
- Reports reach you now, with the release and environment, next to the errors they are about.
- No schema change, no new processor, no new secret.

**Negative / tradeoffs**:
- Free text at Sentry. A person can still write a student's name despite the hint; deleting it means deleting the feedback in Sentry by hand.
- The throttle resets when the web process restarts, and would count per instance if Railway ever ran two.
- If Sentry's notification setting is off, reports wait unseen in its inbox.
- A reply goes from your own mailbox to the address in the report; there is no thread in the app.

**Neutral**:
- AGENTS.md's "Sentry sends stack traces only" gains the one exception (`/sync` updates it, and `packages/config/AGENTS.md`).
- If reports later need to live in the app (status, history per school), Option 3 can take over without changing the dialog.

## Follow-up

- None. A move to Option 3 would be its own issue when the need shows up.
