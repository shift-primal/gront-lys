# 0036. Tilsyn printouts: the annual plan, one avvik or TEA avvik, and the approvals matrix as dated PDFs built in the web app

**Date**: 2026-10-24
**Status**: Proposed

## Summary

Statens vegvesen may ask a school at any time for its documents, and for a dated printout signed by the faglig leder (tof § 5-11 (5)). Today nothing in Grønt Lys prints. This spec adds three PDFs the faglig leder can download in one tap, also on a phone: the year's annual plan with what was actually done per teacher, one avvik or TEA avvik with its timeline, and the approvals matrix. A server route builds each PDF with React PDF (a library that turns React components into a PDF file) from the same reads the pages use, so a PDF never shows more than its reader may see on screen. Each download is recorded in the school's Logg. The archive with checksums stays in [#145](https://github.com/shift-primal/gront-lys-app/issues/145).

## Legal basis

From the faglig leder agent (2026-10-24), quoting [docs/legal](../../legal/). Law and judgement are kept apart.

- **Law**, tof § 5-11 (5): "Er opplysningene lagret elektronisk, kan Statens vegvesen kreve datert utskrift undertegnet av faglig leder." It covers every document "som angår trafikkopplæringen og virksomheten for øvrig", not only the plan. How it is signed is not regulated.
- **Law**, tof § 6-6 (2): the annual plan and "Gjennomført veiledning og kontroll skal dokumenteres skriftlig." Each execution must show its date and what was done.
- **Not regulated**: avvik records and hospitering. A school need not keep them, but once a record exists § 5-11 (5) obliges it to show it on demand.
- **Not regulated**: the teacher approvals as a school document (they sit in TSK). Practice (unconfirmed): tilsyn asks for the plan and its record first, then the teachers with their classes.
- **Judgement**: each page carries the school name and organisation number, the print time, the period covered, "Side x av y", and a signature block. Student data: elevnummer only (GDPR art. 5 (1) c); the risk is free text with names or health details, so the page warns before the download.
- **Open with Statens vegvesen**: whether an electronic signature is accepted ([#119](https://github.com/shift-primal/gront-lys-app/issues/119), question 3). Until then the PDFs carry a block for a hand signature.

## Requirements

**User stories**:
- As a faglig leder at a tilsyn, I want to download my annual plan and its record as one dated PDF from my phone, so that I can print, sign and hand it over without copying anything.
- As a faglig leder or medansvarlig, I want to download one avvik or TEA avvik as a PDF, so that I can show how the school handled it.
- As a faglig leder, I want the approvals matrix as a PDF, so that tilsyn sees who may teach which class on the day.
- As a faglig leder, I want each download in the Logg, so that I can tell later who took a copy out of the app.

**Acceptance criteria** (the contract):

*Milestone 1: the route and the annual plan*

- **AC-1** (one PDF route per document): three GET server routes under `/s/<slug>/utskrift/` answer a PDF (`content-type: application/pdf`, `content-disposition: attachment; filename="<name>"`, `cache-control: no-store`): `arsplan?ar=<år>`, `sak/<reference>` (with optional `?notater=med`) and `godkjenninger`. Each resolves the session and runs `runSchoolAction` with its school action before it reads anything, so a refusal never builds a PDF. Every refusal (`not_found`, `forbidden`, `paused`, signed out) answers the same plain 404; a member never learns a hidden document exists. The server function guard test lists the three routes as checked.
- **AC-2** (no cross site downloads): a route answers 404 unless the request's `Sec-Fetch-Site` is `same-origin` or `none` (a typed or bookmarked address), or the header is absent (an old browser). So a link on another site cannot start a download or write a Logg row for a signed in leader.
- **AC-3** (throttle): each member may build at most 20 PDFs per 10 minutes (`countThrottle` with key `utskrift:<member id>`, in its own short transaction before the read); the 21st answers 429 with the bokmål text "For mange utskrifter på kort tid. Prøv igjen om noen minutter." A refused request does not count.
- **AC-4** (the plan PDF, who): `arsplan` runs under `plan.view` (the active faglig leder only, and the last leader of a closed school, read only). The plan page (`/s/<slug>/arsplan`, the leader view) shows "Last ned PDF" for a year that has a plan, a plain link to the route with the same `?ar=`. "Min plan" has no download. A year without a plan answers 404.
- **AC-5** (the plan PDF, contents): A4 portrait. Page one: the title "Plan for veiledning og kontroll <år>", the school's display name and organisation number, the lock date, the state ("Avsluttet <dato>" or "Ikke avsluttet") and the method text ("Slik gjennomføres veiledning og kontroll", or "Ikke fylt ut"). Then one block per teacher with a line that is not removed, ordered as the plan page orders them (family name, given name, `nb-NO-x-icu`): name and role, then each line (period in words as the page shows it, kind, class, topic, purpose, comment, status from `lineStatus` with `now` taken once at the edge, the gap reason on a closed plan) and under it each execution (date, how, what was done, performed by, medansvarlig present, "Bekreftet av <navn> <dato>" or "Ikke bekreftet"). A withdrawn execution prints struck through with "Trukket tilbake <dato>: <grunn>" and does not count. After the teachers: "Lærere uten linje i planen" listing each active member in `planRoles` with no line (the same rule as readiness gap `plan_line_missing`), or the line "Alle lærere har minst én linje."
- **AC-6** (the plan PDF, changes after the lock date): an appendix "Endringer etter låsedatoen" lists every `plan_event` of the plan created after the end of `lock_on` (Europe/Oslo) that changes the plan (a line added, changed or removed, the method text saved, the plan closed or reopened, a gap reason set), oldest first by `plan_event.id`: date and time, who (name and role at the time, as the Logg shows roles), what changed in words with `{ from, to }` per field, and the reason. Executions, confirmations and withdrawals are the record, not changes, and stay out of the appendix. A redacted event prints "[Fjernet]" for its text. No such events: "Ingen endringer etter låsedatoen."
- **AC-7** (every PDF, frame): every page has a header with the school's display name, organisation number and the document's title, and a footer "Skrevet ut <dd.mm.yyyy HH:mm> av <navn>, <rolle> · Side <x> av <y>" (Europe/Oslo, the time taken once per request) and "Ikke arkivert utskrift". The last page ends with a signature block: "Dato", "Underskrift", and below the line "<navn på aktiv faglig leder>, faglig leder". When the downloader is not the faglig leder, the block still names the active faglig leder, and the footer names the downloader. Text is Figtree (self hosted), black on white, with no colour that carries meaning; a status is always a word.
- **AC-8** (privacy hint): beside every "Last ned PDF" the page shows the hint "PDF-en kan inneholde personopplysninger. Del den bare med Statens vegvesen eller andre som skal ha den." No confirm dialog, no step up.
- **AC-9** (file names): `arsplan-<slug>-<år>-<yyyy-mm-dd>.pdf`, `<referanse>-<yyyy-mm-dd>.pdf` (for example `AVV-12-2026-11-03.pdf`), `godkjenninger-<slug>-<yyyy-mm-dd>.pdf`, the date being the Oslo print day. ASCII only: `æ ø å` in a slug never reach the file name (a slug is already ASCII; spec 0008).

*Milestone 2: the case PDF and the approvals matrix*

- **AC-10** (the case PDF, who): `sak/<reference>` runs under `report.generate` (`faglig_leder`, `deputy_lead`), then reads the case with `readCase` as that member, then requires `isCaseLeader` on it (the faglig leder, or a medansvarlig with a current assignment for the case's area on a case that is not `restricted`); a deputy who sees the case but does not lead it gets 404. Only types `deviation` and `tea_deviation`; any other type answers 404 and its page shows no button. The case page shows "Last ned PDF" in its more menu when `canPrintCase(actor, view)` in core says so (same rule, so the button never leads to a 404).
- **AC-11** (internal notes, asked at download): "Last ned PDF" on a case opens a small dialog "Last ned saken som PDF" with the checkbox "Ta med interne notater" (off, offered only when the view holds notes, that is the actor is in the type's `notesReaders`), the privacy hint, and "Last ned" (the link, with `?notater=med` when ticked). `?notater=med` from someone who may not read notes is ignored, never an error.
- **AC-12** (the case PDF, contents): the reference and title ("AVV-12 Mobilbruk under kjøretime"), the type, the step in words, severity, category, class, owner, due date, created and closed dates, the audience; each section the reader may read, with the same labels and field words as the case page (`description`, `facts`, `parties`, `assessment`, `conclusion` for an avvik; the TEA sections at their steps, with elevnummer and never a name, as stored); the people list when the reader may read it; then "Hendelser", every event `caseView` gives the reader, oldest first, with time, actor (masked as "en kollega" where the view masks it) and the event in words, leaving out `note_added` unless notes were asked for and may be read. A redacted event or entry prints "[Fjernet]". Shared or unshared entries print as the reader sees them.
- **AC-13** (the approvals PDF): `godkjenninger` runs under `teacher.list` (the active faglig leder; `hideForbidden`), and prints `approvalsMatrix(facts, today)` as the Godkjenninger page shows it: one row per person still at the school with name and role, a column per class (the page's column rule, "(tilbys ikke)" in the header), each cell's state and date in words ("Gyldig til <dato>", "Utløper <dato>", "Utløpt <dato>", "Venter på kontroll", "Ingen"), the "Regodkjenning" date or "Ikke registrert", and "Uten undervisningsrett" with its reason in words. A4 landscape. The Godkjenninger page shows "Last ned PDF".

*Milestone 3: the Logg*

- **AC-14** (Logg kinds): `audit_event` gains the kinds `plan_printed`, `case_printed` and `approvals_printed`, and the nullable subjects `subject_plan_id` (FK `annual_plan`) and `subject_case_id` (FK `case_file`), each required exactly for its kind (`audit_event_subject_by_kind`). `audit_event_read_once` covers the new subjects, so one session records each document once. A route records its row through `recordAuditEvent` after `can` and before the read (spec 0016's "record before the body" pattern), and takes it back when the read refuses. A closed school records nothing (spec 0016 AC-5's rule); the download still works.
- **AC-15** (Logg words): under "Innsyn og tilgang": "Skrev ut årsplanen for <år>" (linked to the plan page of that year), "Skrev ut <referanse>" (linked to the case, or the reference alone when the reader cannot open it), "Skrev ut godkjenningene" (linked to the Godkjenninger page). Spec 0016 AC-12's words for every kind test passes. The rows are reads, kept one year like the others (spec 0016 AC-9).

*All milestones*

- **AC-16** (no personal data out of band): nothing about a PDF reaches pino or Sentry but ids, kinds, the byte size and the render time; a render error sends a stack trace only. A PDF is never stored on the server, in a cache or in the database.
- **AC-17** (quality): every word in a PDF and on the pages is a Paraglide message in `nb.json`; the buttons and the dialog meet WCAG 2.1 AA (keyboard, visible focus, labelled checkbox, works at 390px); axe passes on the three pages with the button; a PDF has its document title and language (`nb`) set and real text, never images of text.

## Decision

**Chosen option**: Option 1: React PDF in the web app, one GET server route per document, pure print models in core and the React PDF documents in a new `packages/print`.

- **Engine** (Kasper, 2026-10-24): `@react-pdf/renderer` renders on the web server, streamed straight to the response. No headless browser, no worker job, no storage. This replaces spec 0001's "Playwright in the worker" for these printouts; #145 decides whether its archive renders the same documents in the worker.
- **Package**: `packages/print` (like `packages/email`): one React PDF document per printout (`PlanDocument`, `CaseDocument`, `ApprovalsDocument`), a shared `PageFrame` (header, footer, page numbers, signature block), Figtree registered from `@fontsource/figtree` static files (400 and 600; React PDF reads TTF and WOFF, not WOFF2), and `renderPdf(element) → ReadableStream`. It takes a print model and the words, and imports nothing from `apps/web` or the database. Its colours come from the UI tokens through the `email:colors` generator, which gains a second output.
- **Print models in core** (`@gront-lys/core/print`, pure, `now` passed in): `planPrint(read, facts, now)` (the lines in page order with `lineStatus`, the teachers without a line, the changes after the lock date), `casePrint(view, { notes })`, `approvalsPrint(matrix)`, and `printFileName(kind, input, now)`. They read the same results the pages read: `readPlan` and the plan's events, `readCase`'s `CaseView`, `approvalsMatrix`.
- **Who** (Kasper): the plan and the approvals matrix are the faglig leder's (`plan.view`, `teacher.list`); a case is for its leaders (`report.generate` plus `isCaseLeader`). `canPrintCase` in `@gront-lys/core/access` is the one rule for the button and the route.
- **Contents** (Kasper): plan, one case, approvals matrix; changes after the lock date as an appendix; internal notes only when ticked at download; a hand signature block (an e-signature only if Statens vegvesen says yes on #119).
- **No step up, a hint instead** (Kasper): the PDF shows nothing the same person cannot already see; step up stays for the full ZIP export (spec 0029).
- **The Logg** (Kasper): each download is an `audit_event`, which needs a migration; it is milestone 3, so milestones 1 and 2 build now and the migration waits its turn in the queue.
- **Decided in the spec**: GET links with a `Sec-Fetch-Site` check (a plain link downloads on iOS Safari and Android without blob handling; the check stops cross site triggers); a 20 per 10 minutes throttle; only `deviation` and `tea_deviation` print for now; an open plan prints, marked "Ikke avsluttet"; a closed school's leader may download.

**Implementation skills**: `tanstack-start`, `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/`) · `shadcn` (user level) · `vitest` (`antfu/skills`, `.claude/skills/`). No skill exists for React PDF; use its docs.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (milestone 3 only; milestones 1 and 2 touch no schema):

| Table | Change |
|---|---|
| `audit_event` | `kind` check gains `plan_printed`, `case_printed`, `approvals_printed` |
| `audit_event` | `subject_plan_id uuid null`, composite FK `(school_id, subject_plan_id)` to `annual_plan`, `ON DELETE restrict` |
| `audit_event` | `subject_case_id uuid null`, composite FK `(school_id, subject_case_id)` to `case_file`, `ON DELETE restrict` |
| `audit_event` | `audit_event_subject_by_kind` becomes: `subject_member_id` set exactly for `teacher_card_viewed`, `subject_plan_id` exactly for `plan_printed`, `subject_case_id` exactly for `case_printed` |
| `audit_event` | `audit_event_read_once` on `(school_id, session_id, kind, coalesce(subject_member_id, 0…), coalesce(subject_plan_id, 0…), coalesce(subject_case_id, 0…))` |

`purgeOrder` already deletes `audit_event` before `annual_plan` and `case_file` (spec 0024), so the new FKs need no reorder; the retention test proves it.

**API surface**:

| Route | Method | Key inputs | Output | Auth | Key errors |
|---|---|---|---|---|---|
| `/s/<slug>/utskrift/arsplan` | GET | `slug`, `ar` (year, required) | PDF stream | `plan.view` | 404 (refused, no plan, cross site), 429 |
| `/s/<slug>/utskrift/sak/<reference>` | GET | `slug`, `reference`, `notater` (`med`, optional) | PDF stream | `report.generate` + `canPrintCase` | 404 (refused, hidden, not a leader, other type, cross site), 429 |
| `/s/<slug>/utskrift/godkjenninger` | GET | `slug` | PDF stream | `teacher.list` | 404, 429 |

Each route validates its input with a Zod schema (`slug`, a year inside `planYearSchema`, a reference matching `^[A-Z]{3}-\d+$`, `notater` as `z.literal('med').optional()`) before `runSchoolAction`. No new server function: the pages already have their reads, and the button is a link.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| every PDF | school name, organisation number | `school.display_name`, `school.org_number`, read in the same transaction |
| every PDF | print time, print day | `now` taken once at the route, formatted Europe/Oslo (`osloDay`) |
| every PDF | downloader's name and role | the actor's `member` row from `withSchool` |
| every PDF | the active faglig leder's name for the signature | the school's one active `faglig_leder` member (spec 0002) |
| every PDF | page numbers | React PDF's `render` prop on the footer (`pageNumber`, `totalPages`) |
| plan PDF | lines, executions, statuses, gap reasons | `readPlan` (spec 0025) and `lineStatus(line, executions, teacher, now)` |
| plan PDF | teachers without a line | the members in `planRoles` from the readiness facts, minus those with a line not removed (the `plan_line_missing` rule) |
| plan PDF | changes after the lock date | `plan_event` rows of the plan with `created_at` after the end of `lock_on` in Europe/Oslo, the change kinds of AC-6 |
| plan PDF | role at the time of a change | spec 0016's rule (first `role_changed` after the entry, else the current role) |
| case PDF | sections, people, events, masking | `readCase` as the member (`CaseView`, spec 0004 AC-14) |
| case PDF | notes | `CaseView` events of kind `note_added`, kept only when `notater=med` and the actor is a notes reader |
| case PDF | field words | the case page's words (`case-words.ts`, `labels.ts`), moved to Paraglide keys shared by the page and `packages/print` where they are not already |
| approvals PDF | rows and cells | `approvalsMatrix(facts, today)` (spec 0030 AC-11), `today` from `now` |
| Logg | subject ids | the plan's id from `readPlan`, the case's id from `readCase` |

**Key invariants**:
- A PDF is built only after `can` (and `canPrintCase` for a case) and only from reads that run as the downloader on the app role, so it can never hold more than the downloader sees on screen.
- A PDF is never stored: not on disk, not in the database, not in a cache.
- Screen and paper agree: every status, date and word in a PDF comes from the same core function and Paraglide message as the page.
- Every page of every PDF says when it was printed, by whom, and that it is not archived.

**Security model**:
- GDPR: the PDFs carry teachers' personal data and, through free text, possibly students' or health details (art. 9). Processing rests on art. 6 (1) c (tof § 5-11 (5), § 6-6 (2)). The hint warns before download; the Logg records each copy.
- Roles: plan and approvals for the active faglig leder; a case for its leaders; office and teachers never (404). A closed school's last leader may download (read only).
- Cross site: the `Sec-Fetch-Site` check (AC-2); `SameSite=Lax` cookies alone would let a cross site link start a download.
- Rate: the per member throttle (AC-3) caps CPU use and bulk copying.
- Logs: ids, kinds, sizes and timings only (AC-16).

**Configuration required**: none. No new env var, secret or service.

**Critical test scenarios**:
- Happy path: the faglig leder downloads the 2026 plan on a 390px phone; the file opens, every page has the header, footer and "Side x av y", the last has the signature block; text extracted from it holds each teacher, line and execution of the seed, verifies **AC-1**, **AC-5**, **AC-7**
- Changes: a line changed after the lock date with a reason appears in the appendix with who, when and why; a change before it does not; a redacted one prints "[Fjernet]", verifies **AC-6**
- Permission: a teacher, office and a medansvarlig get 404 on `arsplan` and `godkjenninger`; a medansvarlig gets the PDF of a case in their area and 404 on a `restricted` one and on one outside it; a hidden case answers the same 404 as a made up reference, verifies **AC-1**, **AC-4**, **AC-10**, **AC-13**
- Notes: unticked, no note in the file; ticked by the faglig leder, notes appear; `?notater=med` from a medansvarlig who is not a notes reader prints no note, verifies **AC-11**, **AC-12**
- Cross site and throttle: `Sec-Fetch-Site: cross-site` answers 404 and records no Logg row; the 21st request in 10 minutes answers 429, verifies **AC-2**, **AC-3**, **AC-14**
- Logg: two downloads of the same plan in one session give one row; another year gives a second; a closed school gives none and still downloads, verifies **AC-14**, **AC-15**

## Build plan

Tracer Bullet: milestone 1 runs one thin thread through every layer (core model, `packages/print`, the route, the button, the tests) with the plan, the document tilsyn asks for first. Milestones 2 and 3 thicken it. One draft PR per milestone. Milestones 1 and 2 touch no schema, so they need no migration slot; milestone 3 takes the next free migration number once 0041 (#210) and 0042 (spec 0035) have merged.

**Milestone 1: the route and the annual plan**
1. `packages/print`: the package, `@react-pdf/renderer`, Figtree from `@fontsource/figtree`, `PageFrame`, `renderPdf`; the `email:colors` generator writes `packages/print/src/colors.ts`; `.oxlintrc.json` exempts `packages/print` from `no-inline-styles` and `no-arbitrary-values` like `packages/email`; check that the Nitro build keeps React PDF server only (never in the client bundle), satisfies **AC-7**, **AC-17**
2. Core `print`: `planPrint`, `printFileName`, the change kinds list for AC-6; unit tests in `packages/core/tests/print/`, satisfies **AC-5**, **AC-6**, **AC-9**
3. Web: the shared route helper (`Sec-Fetch-Site`, Zod input, throttle, `runSchoolAction`, the 404 and 429 answers, the stream), `/s/<slug>/utskrift/arsplan`, the plan page button and hint, the words, the guard test entry, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-8**, **AC-16**
4. Tests: an integration test that downloads the seed's plan and checks its extracted text and headers; e2e on the phone viewport that the link downloads a PDF; axe on the plan page; amend spec 0001's PDFs row to point here, satisfies **AC-5**, **AC-17**

**Milestone 2: the case PDF and the approvals matrix**
5. Core: `casePrint`, `approvalsPrint`, `canPrintCase` with role table cases, satisfies **AC-10**, **AC-12**, **AC-13**
6. Print: `CaseDocument`, `ApprovalsDocument` (landscape); the case page words moved to shared Paraglide keys where needed, satisfies **AC-12**, **AC-13**
7. Web: the two routes, the case more menu item and its dialog with the notes checkbox, the Godkjenninger button, satisfies **AC-10**, **AC-11**, **AC-13**
8. Tests: integration for the case PDF per reader (leader, deputy in and out of area, restricted, notes), and the matrix; e2e for the dialog; axe, satisfies **AC-10**, **AC-11**, **AC-12**, **AC-13**

**Milestone 3: the Logg** (after 0041 and 0042 merge)
9. Migration: the kinds, the two subject columns with their FKs, the new `audit_event_subject_by_kind` and `audit_event_read_once`; `auditEventKinds` and `recordAuditEvent` gain the subjects, satisfies **AC-14**
10. Web: the three routes record their row (and take it back on a refusal), the Logg words and links, satisfies **AC-14**, **AC-15**
11. Tests: integration for once per session, the closed school, the retention purge with the new FKs; the words for every kind test, satisfies **AC-14**, **AC-15**

## Consequences

**Positive**:
- A school can meet § 5-11 (5) from its first day: the plan and its record, its avvik and its teachers' approvals, dated and ready to sign.
- No browser in any image, no job, no storage, no new secret: one dependency in one package.
- The PDFs reuse the pages' reads and `can`, so they cannot leak what the screen hides.

**Negative / tradeoffs**:
- React PDF has its own layout primitives (`View`, `Text`, flexbox), so the PDFs do not reuse `packages/ui` components or Tailwind; a change of design must be made in two places.
- A PDF renders on the web process; a large school's plan costs a burst of CPU and memory per download (the throttle caps it).
- Without a checksum or archive a printed PDF cannot be proven unchanged later; "Ikke arkivert utskrift" says so until #145.
- The hand signature means a printer; a phone only download still needs a print and a pen to be "undertegnet".
- Only two case types print; meetings, follow ups and hospitering wait for #145.

**Neutral**:
- Spec 0001's PDFs row changes for these printouts; spec 0016 gains three kinds and two subject columns; spec 0004's matrix is unchanged (`report.generate` already existed).

## Follow-up

Open work is tracked in GitHub Issues:
- [Tilsyn printouts](https://github.com/shift-primal/gront-lys-app/issues/212) (this spec)
- [Reports and archived PDF](https://github.com/shift-primal/gront-lys-app/issues/145) (the archive, checksums, more case types, whether the worker renders these documents)
- [Send Statens vegvesen our open questions](https://github.com/shift-primal/gront-lys-app/issues/119) (question 3: may the faglig leder sign electronically)
