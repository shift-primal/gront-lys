# 0036. Tilsyn printouts: the annual plan, one avvik or TEA avvik, and the approvals matrix as dated PDFs built in the web app

**Date**: 2026-10-24
**Status**: In Progress (all three milestones built)

## Summary

Statens vegvesen may ask a school at any time for its documents, and for a dated printout signed by the faglig leder (tof § 5-11 (5)). Today nothing in Grønt Lys prints. This spec adds three PDFs the faglig leder can download in one tap, also on a phone: the year's annual plan with what was actually done per teacher, one avvik or TEA avvik with its timeline, and the approvals matrix. A route in the web app builds each PDF with React PDF (a library that turns React components into a PDF file) from the same reads the pages use, so a PDF never shows more than its reader sees on screen. Every download is recorded in the school's Logg. The archive with checksums stays in [#145](https://github.com/shift-primal/gront-lys-app/issues/145).

## Legal basis

From the faglig leder agent (2026-10-24), quoting [docs/legal](../../legal/). Law and judgement are kept apart.

- **Law**, tof § 5-11 (5): "Er opplysningene lagret elektronisk, kan Statens vegvesen kreve datert utskrift undertegnet av faglig leder." It covers every document "som angår trafikkopplæringen og virksomheten for øvrig", not only the plan. How it is signed is not regulated.
- **Law**, tof § 6-6 (2): the annual plan and "Gjennomført veiledning og kontroll skal dokumenteres skriftlig." Each execution must show its date and what was done.
- **Not regulated**: avvik records and hospitering. A school need not keep them, but once a record exists § 5-11 (5) obliges it to show it on demand.
- **Not regulated**: the teacher approvals as a school document (they sit in TSK). Practice (unconfirmed): tilsyn asks for the plan and its record first, then the teachers with their classes.
- **Judgement**: each page carries the school's name and organisation number, the print time, the period covered, "Side x av y", and a signature block. Student data: elevnummer only (GDPR art. 5 (1) c); the risk is free text with names or health details, so the page warns before the download.
- **Open with Statens vegvesen**: whether an electronic signature is accepted ([#119](https://github.com/shift-primal/gront-lys-app/issues/119), question 3). Until then the PDFs carry a block for a hand signature.

## Requirements

**User stories**:
- As a faglig leder at a tilsyn, I want to download my annual plan and its record as one dated PDF from my phone, so that I can print, sign and hand it over without copying anything.
- As a faglig leder or medansvarlig, I want to download one avvik or TEA avvik as a PDF, so that I can show how the school handled it.
- As a faglig leder, I want the approvals matrix as a PDF, so that tilsyn sees who may teach which class on the day.
- As a faglig leder, I want each download in the Logg, so that I can tell later who took a copy out of the app and when.

**Acceptance criteria** (the contract):

*Milestone 1: the route and the annual plan*

- **AC-1** (one POST route per document): three POST server routes under `/s/<slug>/utskrift/` answer a PDF (`content-type: application/pdf`, `content-disposition: attachment; filename="<name>"`, `content-length`, `cache-control: no-store`): `arsplan` (form field `ar`), `sak/<reference>` (optional form field `notater=med`) and `godkjenninger`. The page's button is a native `<form method="post">` (no script, no blob), so the browser downloads the answer itself, on iOS Safari and Android too. GET and HEAD answer 405 with no side effect. Every route goes through one shared helper, `printRoute` in `apps/web/src/features/print/route.ts`, which validates the form with Zod, checks `Origin` against the app's own origin (else 404), and runs `runSchoolAction` with the route's school action before it reads anything.
- **AC-2** (refusals at a tilsyn): signed out, the route answers 303 to `/logg-inn` with a return to the page the form was on. Hidden, forbidden, paused, a year without a plan, a case of another type and a wrong `Origin` all answer the app's plain not found page (404), so nobody learns a hidden document exists. Throttled (AC-3) or a failed render (AC-4) answers 303 back to the page with `?utskrift=for-mange` or `?utskrift=feil`, and the page shows "For mange utskrifter på kort tid. Prøv igjen om noen minutter." or "Vi fikk ikke laget PDF-en. Prøv igjen." as an `InlineStatus` above the button.
- **AC-3** (throttle): each member may build at most 20 PDFs per 10 minutes. `countThrottle` with key `utskrift:<member id>` runs in the handler's transaction after `can`, so only an allowed request counts; the 21st gets AC-2's `for-mange`. Someone refused by `can` never reaches the throttle (they get 404 anyway).
- **AC-4** (render off the transaction, one at a time): the handler reads, builds the print model and commits; the PDF renders after the commit, never inside a transaction or holding a database connection. At most one render runs at a time per web process (a small in memory queue; a request waiting more than 10 seconds for its turn gets AC-2's `feil`), with a 20 second budget per render (over it, `feil` and a pino `warn` with the kind and duration). The finished bytes go out in one response with `content-length`. A load test renders the demo seed's plan with ten times the teachers inside the budget.
- **AC-5** (the plan PDF, who): `arsplan` runs under `plan.view` with `hideForbidden` (the active faglig leder only, and the last leader of a closed school, read only). The leader view of `/s/<slug>/arsplan` shows "Last ned PDF" for a year that has a plan, posting that year. "Min plan" has no download. A year with no plan answers 404.
- **AC-6** (the plan PDF, contents): A4 portrait, read with `readPlan(year)` (spec 0025) as the leader.
  - Page one: "Plan for veiledning og kontroll <år>", the lock date, "Laget <dato>" (spec 0033), the state ("Avsluttet <dato>" or "Ikke avsluttet"), and the method text under "Slik gjennomføres veiledning og kontroll" (or "Ikke fylt ut").
  - Then one block per teacher with a line that is not removed, in the plan page's order (`readPlan.people`, family name then given name, `nb-NO-x-icu`): name and role ("Sluttet" after the role for a teacher who left; an anonymised member is "Slettet bruker"). Under it each line: period in the page's words (`periodText`), kind, class, topic, purpose, comment, status, the gap reason on a closed plan. Under each line its executions: date, how, what was done, "Utført av <navn>", "Medansvarlig til stede: <navn>" when set, and "Bekreftet av <navn> <dato>" or "Ikke bekreftet". A withdrawn execution prints struck through with "Trukket tilbake <dato>: <grunn>" and does not count. Names come from `readPlan.people`.
  - Status is `lineStatus(line, executions, teacher, now, plan)` with `now` taken once at the route, in words: "Gjennomført", "Planlagt", "Forsinket per utskriftsdato" (no day count on a dated printout), "Sluttet", plus "Lagt inn etter perioden" where the page shows it (spec 0033). A closed plan has no "Forsinket".
  - "Fjernede linjer": each removed line with its teacher, period, topic, the removal reason, and any withdrawn executions it held. Nothing removed: the section is left out.
  - "Lærere uten linje i planen": each member in `readPlan.people` with a role in `planRoles`, not deactivated, profile not `left`, and no line that is not removed; or "Alle lærere har minst én linje." For a past year this uses today's membership, and the section says so ("Etter hvem som er ansatt i dag").
- **AC-7** (the plan PDF, changes after the lock date): an appendix "Endringer etter låsedatoen" lists every `plan_event` of the plan whose `osloDay(created_at)` is after `lock_on` (spec 0025 AC-4's own test) and whose kind changes the plan: a line added, changed or removed, the method text saved, the plan closed or reopened, a gap reason set. Oldest first by `plan_event.id`. Each shows date and time, who (name and role at that time, through a shared `roleChanges` read and core's `roleAt`, as the Logg does; "Slettet bruker" for an anonymised member), what changed in words from `planChangeWords(event)` (`{ from, to }` per field, the full line for a line added), and the reason. A redacted event prints its time and actor, and "[Fjernet]" for its text and reason. Executions, confirmations and withdrawals are the record, not changes, and stay out. None: "Ingen endringer etter låsedatoen."
- **AC-8** (every PDF, frame): every page has a header with the school's name (`legal_name`, else `display_name`), organisation number and the document's title, and a footer "Skrevet ut <dd.mm.yyyy HH:mm> av <navn>, <rolle> · Side <x> av <y>" (Europe/Oslo, the time taken once per request) with "Ikke arkivert utskrift" on the next line. The last page ends with a signature block: "Dato", "Underskrift", and under the line "<navn>, faglig leder" for the school's active faglig leder; with no active faglig leder, or an anonymised one, it reads "Faglig leder" alone. When the downloader is not the faglig leder, the footer names the downloader and the block still names the faglig leder. Names and roles come from a `member` read in the handler (the school scope holds ids only). Text is Figtree, black on white, statuses always as words; the document's title and language (`nb`) are set and its text is real text, not images. React PDF makes no tagged (PDF/UA) document, and the spec does not claim one.
- **AC-9** (privacy hint): beside every "Last ned PDF" the page shows "PDF-en kan inneholde personopplysninger. Del den bare med Statens vegvesen eller andre som skal ha den." No confirm dialog, no step up.
- **AC-10** (file names): `<slug>-arsplan-<år>-<yyyy-mm-dd>.pdf`, `<slug>-<referanse>-<yyyy-mm-dd>.pdf` (for example `nord-AVV-12-2026-11-03.pdf`), `<slug>-godkjenninger-<yyyy-mm-dd>.pdf`, the date being the Oslo print day, built by a pure `printFileName` in core. A slug is already ASCII (spec 0008).

*Milestone 2: the case PDF and the approvals matrix*

- **AC-11** (the case PDF, who): `sak/<reference>` parses the reference with core's `parseReference`, runs under `report.generate` with `hideForbidden` (`faglig_leder`, `deputy_lead`; redundant with the next check, kept so a teacher or office gets the same 404 as on every leader feature), reads the case as that member, and requires `canPrintCase(actor, target)` in `@gront-lys/core/access`: `isCaseLeader` on the case target (the faglig leder, or a medansvarlig with a current assignment for the case's area on a case that is not `restricted`) and a type in `printableCaseTypes` (`deviation`, `tea_deviation`). Anything else answers 404. The case loader computes `canPrint` with the same function, and the more menu shows "Last ned PDF" only when it is true. The owner representative of spec 0029 gets no print right here, and `canPrintCase` must not widen to them.
- **AC-12** (internal notes, asked at download): "Last ned PDF" on a case opens a small dialog "Last ned saken som PDF" with the checkbox "Ta med interne notater" (off), the privacy hint, and "Last ned" (the form, with `notater=med` when ticked). Every printer is a case leader, and both printable types give `notesReaders: ['leader', 'owner']`, so a printer always reads notes. "Interne notater" means the `note_added` events only; a reason on a step change, cancel, reopen or due date change is part of the record and always prints.
- **AC-13** (the case PDF, contents): read with `readCase` as the member, looping on `nextAfterEventId` until every readable event is read (200 per call) and with entries. Names come from the case page loader's `names` read. The PDF shows the reference and title ("AVV-12 Mobilbruk under kjøretime"), the type, the step in words, severity, category, class, owner, due date, created and closed dates and the audience; each section the reader may read, as labelled rows from `sectionRows(type, key, content, names)`, the same pure function the case page uses (avvik: `description`, `facts`, `parties`, `assessment`, `conclusion`; TEA avvik: its sections at their steps, elevnummer and never a name); the people list; then "Hendelser", every readable event oldest first with time, actor (masked as "en kollega" where the view masks it) and the event in the page's words (`eventWords`), leaving out `note_added` unless notes were ticked. A redacted event or entry prints "[Fjernet]". Shared and unshared entries print as the reader sees them.
- **AC-14** (the approvals PDF): `godkjenninger` runs under `teacher.list` with `hideForbidden` (the active faglig leder) and reads through `getApprovalsMatrixAction`, so rows, order and cells are the page's. It prints one row per person still at the school with name and role, a column per class with the page's column rule ("(tilbys ikke)" in the header), each cell's state and date in words ("Gyldig til <dato>", "Utløper <dato>", "Utløpt <dato>", "Venter på kontroll", "Ingen"), "Regodkjenning" (the date, or "Ikke registrert"), and "Uten undervisningsrett" with its reason in words. A4 landscape; with more than 9 class columns the table splits into groups of 9 that each repeat the name column. The Godkjenninger page shows "Last ned PDF".

*Milestone 3: the Logg* (merges before the release, #130)

- **AC-15** (a Logg row for every download): `audit_event` gains the kinds `plan_printed`, `case_printed` and `approvals_printed`; the subjects `subject_plan_id` (FK to `annual_plan`) and `subject_case_id` (FK to `case_file`), each set exactly for its kind; and `with_notes boolean` (set exactly for `case_printed`). The three kinds are left out of `audit_event_read_once`, so every download writes a row (the throttle caps the count). The row is written after a successful render, in its own short transaction, before the first byte is sent (spec 0029's pattern for the export); a refused, throttled or failed request writes nothing. A closed school records nothing (spec 0016 AC-5's rule) and the download still works.
- **AC-16** (Logg words and retention): under "Innsyn og tilgang": "Skrev ut årsplanen for <år>" (linked to that year's plan), "Skrev ut <referanse>" and "Skrev ut <referanse> med interne notater" (linked to the case), "Skrev ut godkjenningene" (linked to Godkjenninger). The Logg reads `subject_plan_id` (with the plan's year) and `subject_case_id` for these links. Spec 0016 AC-12's words for every kind test passes. A print is a disclosure, so the three kinds are kept five years like changes; the retention function deletes them at five years, the other `audit_event` kinds at one.

*All milestones*

- **AC-17** (no personal data out of band, nothing stored): pino and Sentry get ids, the kind, the byte size and the render time only; a render error sends a stack trace only. A PDF is never stored on the server, in a cache or in the database.
- **AC-18** (a guard for routes): a test fails when a file under `apps/web/src/routes/s/` declares `server.handlers` without calling `printRoute` (or `runSchoolAction` directly), unless it is on that test's allow list (empty to start).
- **AC-19** (quality): every word in a PDF and on the pages is a Paraglide message in `nb.json`; the buttons, the dialog and the messages meet WCAG 2.1 AA (keyboard, visible focus, labelled checkbox, works at 390px); axe passes on the three pages with the button.

## Decision

**Chosen option**: Option 1: React PDF in the web app, one POST route per document through a shared helper, pure print models in core, the documents in `apps/web/src/features/print/`.

- **Engine** (Kasper, 2026-10-24): `@react-pdf/renderer` renders in the web process after the database work, one render at a time. No headless browser, no worker job, no storage. This replaces spec 0001's "Playwright in the worker" for these printouts; #145 decides whether its archive renders the same documents in the worker.
- **Where the code lives**: `apps/web/src/features/print/` holds `route.ts` (`printRoute`, the queue), `frame.tsx` (header, footer, page numbers, signature block), `plan-document.tsx`, `case-document.tsx`, `approvals-document.tsx` and `fonts.ts`. These are server only modules imported only from the route files' server handlers, so React PDF never reaches the client bundle. They reuse the existing word modules in place (`planning/words.ts`, `cases/labels.ts`, `cases/case-words.ts`). The matrix cell words move from `matrix-page.tsx` to `teachers/matrix-words.ts`, and the plan history wording from `plan-page.tsx` to `planChangeWords` in `planning/words.ts`, shared by page and PDF. The "section to labelled rows" logic for avvik and TEA avvik moves out of the section components into `sectionRows` in `cases/section-rows.ts`, also shared. `.oxlintrc.json` exempts `apps/web/src/features/print/**` from `no-inline-styles` and `no-arbitrary-values`, since React PDF styles through `style`.
- **Fonts**: one full Figtree TTF per weight (400 and 600, covering Latin and Latin Extended, so "Dvořák" and "Łukasz" render), OFL licensed, checked into `apps/web/src/features/print/fonts/` and imported as assets so Nitro emits them into `.output`. The `@fontsource` packages ship WOFF2 and split subsets, which React PDF cannot use as one family.
- **Print models in core** (`@gront-lys/core/print`, pure, `now` passed in): `planPrint(read, now)` (blocks per teacher in page order, statuses, removed lines, teachers without a line, the changes after the lock date), `casePrint(view, { notes })`, `printFileName(kind, input, now)`, `printableCaseTypes`. `canPrintCase` lives in `@gront-lys/core/access`.
- **POST forms**: a native form post downloads on every phone browser; Better Auth's `SameSite=Lax` cookie is never sent on a cross site POST, and `printRoute` also checks `Origin`, so a foreign page cannot start a download or write a Logg row.
- **Who** (Kasper): the plan and the approvals matrix are the faglig leder's (`plan.view`, `teacher.list`); a case is for its leaders (`report.generate` plus `canPrintCase`).
- **Contents** (Kasper): plan, one case, the approvals matrix; changes after the lock date as an appendix; internal notes only when ticked; a hand signature block (an e-signature only if Statens vegvesen says yes on #119).
- **No step up, a hint instead** (Kasper): the PDF shows nothing the same person cannot already see; step up stays for the full ZIP export (spec 0029).
- **The Logg** (Kasper; the cross check's fixes applied 2026-10-24): every download is a row, with a notes flag, kept five years. It needs a migration, so it is milestone 3, after the TEA short path's 0042; production has no real school yet, so milestones 1 and 2 may reach `main` first, and milestone 3 merges before the release (#130).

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
| `audit_event` | `with_notes boolean null` |
| `audit_event` | `audit_event_subject_by_kind`: `subject_member_id` set exactly for `teacher_card_viewed`, `subject_plan_id` exactly for `plan_printed`, `subject_case_id` and `with_notes` exactly for `case_printed` |
| `audit_event` | `audit_event_read_once` becomes partial: `where kind not in ('plan_printed', 'case_printed', 'approvals_printed')` |
| retention function | deletes `audit_event` rows of the three print kinds at five years, every other kind at one (spec 0016 AC-9) |

`purgeOrder` already deletes `audit_event` before `annual_plan` and `case_file` (spec 0024), so the new FKs need no reorder; the retention test proves it on a closed school.

**API surface**:

| Route | Method | Form fields | Output | Auth | Answers |
|---|---|---|---|---|---|
| `/s/<slug>/utskrift/arsplan` | POST | `ar` (year, required) | PDF | `plan.view` | 303 sign in, 404, 303 `?utskrift=for-mange` or `feil` |
| `/s/<slug>/utskrift/sak/<reference>` | POST | `notater` (`med`, optional) | PDF | `report.generate` + `canPrintCase` | as above |
| `/s/<slug>/utskrift/godkjenninger` | POST | none | PDF | `teacher.list` | as above |

Each validates its form with Zod (`ar` through `planYearSchema`, `notater` as `z.literal('med').optional()`; the reference through `parseReference`) inside `printRoute`. GET and HEAD answer 405. No new server function: the pages already have their reads, and the button is a form.

**Order inside `printRoute`**: `Origin` check → Zod → `runSchoolAction` (session, `withSchool`, the two factor gate, `can`) → in the handler: throttle, read, build the print model, commit → wait for the render queue → render → the Logg row in its own short transaction (milestone 3) → send. A route file under the `$schoolSlug` layout with only server handlers does not run the layout's `beforeLoad`; `runSchoolAction` carries every check itself.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| every PDF | school name, organisation number | `school.legal_name` (else `display_name`), `school.org_number`, read in the handler |
| every PDF | print time, print day | `now` taken once in `printRoute`, formatted Europe/Oslo (`osloDay`) |
| every PDF | downloader's name and role | a `member` read for the actor's member id in the handler |
| every PDF | the faglig leder's name for the signature | the school's active `faglig_leder` member, if any (spec 0002), anonymised read as none |
| every PDF | page numbers | React PDF's `render` prop on the footer (`pageNumber`, `totalPages`) |
| every PDF | the page to return to on a refusal | the route's own page path, fixed per route (`/s/<slug>/arsplan?ar=<år>`, the case page, Godkjenninger) |
| plan PDF | lines, executions, people, statuses, gap reasons, "Laget" | `readPlan(year)` (spec 0025, 0033) and `lineStatus(…, now, plan)` |
| plan PDF | period and status words | `planning/words.ts` (`periodText`, the status words) |
| plan PDF | teachers without a line | `readPlan.people` filtered as AC-6 says, today's membership |
| plan PDF | changes after the lock date | the plan's `plan_event` rows, `osloDay(created_at) > lock_on`, the change kinds of AC-7 |
| plan PDF | change words | `planChangeWords(event)` in `planning/words.ts`, moved from the plan page history |
| plan PDF | role at the time of a change | a shared `roleChanges(tx, memberIds)` read (out of `auditPageFacts`) and core's `roleAt` |
| case PDF | case, sections, people, events, masking | `readCase` as the member, looped on `nextAfterEventId`, with entries |
| case PDF | the case target for `canPrintCase` | `readCase`'s `target` (kept on the server, never sent to the browser) |
| case PDF | names | the case page loader's `names` read |
| case PDF | section rows | `sectionRows(type, key, content, names)` in `cases/section-rows.ts` |
| case PDF | event words | `eventWords` in `cases/case-words.ts` |
| approvals PDF | rows, cells, order | `getApprovalsMatrixAction` (spec 0030), cell words from `teachers/matrix-words.ts` |
| Logg | subject ids, notes flag | the plan id from `readPlan`, the case id from `readCase`, `notater` |
| Logg | the plan's year for its link | `annual_plan.year` joined on `subject_plan_id` in `auditPageFacts` |

**Key invariants**:
- A PDF is built only after `can` (and `canPrintCase` for a case), only from reads that run as the downloader on the app role, so it can never hold more than the downloader sees on screen.
- A PDF is never stored, and its render never holds a transaction or a database connection.
- Screen and paper agree: every status, date and word in a PDF comes from the same function and Paraglide message the page uses.
- Every page of every PDF says when it was printed, by whom, and that it is not archived.
- From milestone 3, every PDF that leaves an open school leaves a Logg row.

**Security model**:
- GDPR: the PDFs carry teachers' personal data and, through free text, possibly students' or health details (art. 9). Handing them to Statens vegvesen rests on art. 6 (1) c (tof § 5-11 (5), § 6-6 (2)). The hint warns; the Logg records each copy for five years.
- Roles: plan and approvals for the active faglig leder; a case for its leaders; office, teachers and the owner representative never (404). A closed school's last leader may download (read only, no Logg row).
- Cross site: POST forms with `SameSite=Lax` cookies and the `Origin` check.
- Load: the per member throttle and the one at a time render queue.
- Logs: ids, kinds, sizes and timings only.

**Configuration required**: none. No new env var, secret or service.

**Critical test scenarios**:
- Happy path: the faglig leder downloads the 2026 plan on a 390px phone; the file opens, every page has the header, footer and "Side x av y", the last has the signature block; its extracted text holds each teacher, line and execution of the seed, verifies **AC-1**, **AC-6**, **AC-8**
- Changes: a line changed after the lock date with a reason is in the appendix with who, when and why; a change on the lock date itself is not; a redacted one prints "[Fjernet]", verifies **AC-7**
- Plan edges: a year with no plan answers 404; a closed plan shows no "Forsinket"; a removed line with a withdrawn execution is under "Fjernede linjer"; a teacher who left prints "Sluttet", verifies **AC-5**, **AC-6**
- Permission: a teacher, office and a medansvarlig get 404 on `arsplan` and `godkjenninger`; a medansvarlig gets a case in their area and 404 on a `restricted` one and one outside it; a hidden case gives the same 404 as a made up reference; a hospitering case gives 404, verifies **AC-2**, **AC-5**, **AC-11**, **AC-14**
- Notes: unticked, no `note_added` in the file but step reasons are; ticked, the notes appear, verifies **AC-12**, **AC-13**
- Long case: a case with 250 events prints all 250, verifies **AC-13**
- Refusals: a wrong `Origin` gives 404 and no Logg row; a GET gives 405; an expired session gives the sign in redirect; the 21st request in 10 minutes redirects with `for-mange` and writes no Logg row, verifies **AC-1**, **AC-2**, **AC-3**, **AC-15**
- Load: ten times the seed's teachers render inside 20 seconds; two requests at once render one after the other, verifies **AC-4**
- Closed school: its last leader downloads all three and no Logg row is written; the retention purge runs with the new FKs, verifies **AC-5**, **AC-15**, **AC-16**
- Logg: two downloads of the same plan in one session give two rows; a case with notes reads "med interne notater"; a print row of 13 months survives the cleanup, one of five years and a day does not, verifies **AC-15**, **AC-16**
- Image: the built web image (CI's manual run) answers a plan PDF with Figtree embedded, verifies **AC-8**

## Build plan

Tracer Bullet: milestone 1 runs one thin thread through every layer (core model, the document, the route helper, the form, the tests, the image) with the plan, the document tilsyn asks for first. Milestones 2 and 3 thicken it. One draft PR per milestone. Milestones 1 and 2 touch no schema; milestone 3 takes the next free migration number after the TEA short path's 0042 and merges before #130.

**Milestone 1: the route and the annual plan**
1. Fonts and frame: `@react-pdf/renderer`, the Figtree TTFs as assets, `frame.tsx`, the `.oxlintrc.json` exemption; a check that the client bundle holds no React PDF, satisfies **AC-8**, **AC-19**
2. Core `print`: `planPrint`, `printFileName`; unit tests in `packages/core/tests/print/`, satisfies **AC-6**, **AC-7**, **AC-10**
3. Shared words: `planChangeWords` out of the plan page; `roleChanges` out of `auditPageFacts`; the page keeps working on them, satisfies **AC-7**
4. Web: `printRoute` (Origin, Zod, `runSchoolAction`, throttle, the render queue and budget, the answers of AC-2), `/s/<slug>/utskrift/arsplan`, `plan-document.tsx`, the plan page form, hint and `?utskrift=` message, the words, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-9**, **AC-17**
5. The route guard test, satisfies **AC-18**
6. Tests: integration that downloads the seed's plan and checks its text and headers; the load test; e2e on the phone viewport (download, the throttle message, the sign in redirect); axe; a smoke step in the manual image run that fetches a plan PDF, satisfies **AC-4**, **AC-6**, **AC-8**, **AC-19**
7. Docs: amend spec 0001's PDFs row; `docs/privacy/records-of-processing.md` gains the disclosure to Statens vegvesen (art. 6 (1) c); `apps/web/AGENTS.md` gains the print folder, satisfies **AC-17**

**Milestone 2: the case PDF and the approvals matrix**
8. Core: `casePrint`, `printableCaseTypes`, `canPrintCase` with role table cases, satisfies **AC-11**, **AC-13**
9. Shared words: `sectionRows` for avvik and TEA avvik out of the section components; the matrix cell words out of `matrix-page.tsx`, satisfies **AC-13**, **AC-14**
10. Web: the two routes, `case-document.tsx`, `approvals-document.tsx` (landscape, column groups of 9), `canPrint` in the case loader, the more menu item and its dialog, the Godkjenninger form, satisfies **AC-11**, **AC-12**, **AC-13**, **AC-14**
11. Tests: integration per reader (leader, deputy in and out of area, restricted, other type, notes on and off, 250 events) and for the matrix (more than 9 classes); e2e for the dialog; axe, satisfies **AC-11**, **AC-12**, **AC-13**, **AC-14**

**Milestone 3: the Logg** (after 0042 merges; before #130)
12. Migration: the kinds, `subject_plan_id`, `subject_case_id`, `with_notes`, the new checks, the partial `audit_event_read_once`, the retention function's five years for the print kinds; `auditEventKinds` and `recordAuditEvent` gain the subjects and the flag, satisfies **AC-15**, **AC-16**
13. Web: `printRoute` writes the row after the render in its own transaction; the Logg reads the subjects and the plan year, its words and links; spec 0016's kinds and retention amended, satisfies **AC-15**, **AC-16**
14. Tests: integration for a row per download, the notes flag, the closed school, the retention cutoffs and the purge with the new FKs; the words for every kind test, satisfies **AC-15**, **AC-16**

## Consequences

**Positive**:
- A school can meet § 5-11 (5) from its first day: the plan and its record, its avvik and its teachers' approvals, dated and ready to sign.
- No browser in any image, no job, no storage, no new secret: one dependency, in the web app.
- The PDFs reuse the pages' reads, words and `can`, so they cannot leak what the screen hides, and moving the words out of the components makes them testable on their own.

**Negative / tradeoffs**:
- React PDF has its own layout primitives (`View`, `Text`, flexbox), so the PDFs reuse no `packages/ui` components or Tailwind; a change of look is made in two places.
- Rendering runs in the web process; one render at a time keeps the event loop free for everyone else, but a second leader at the same moment waits.
- Without a checksum or archive a printed PDF cannot be proven unchanged later; "Ikke arkivert utskrift" says so until #145.
- The hand signature means a printer; a phone only download still needs a print and a pen.
- Only two case types print; meetings, follow ups and hospitering wait for #145.
- Five years of print rows keep the ids of who printed what; that is the point, but it is personal data the records of processing must name.

**Neutral**:
- Spec 0001's PDFs row changes for these printouts; spec 0016 gains three kinds, two subjects, a flag and a second retention period; spec 0004's matrix is unchanged (`report.generate` already existed).
- Three section and word modules move out of page components, with no change on screen.

## Follow-up

Open work is tracked in GitHub Issues:
- [Tilsyn printouts](https://github.com/shift-primal/gront-lys-app/issues/212) (this spec)
- [Reports and archived PDF](https://github.com/shift-primal/gront-lys-app/issues/145) (the archive, checksums, more case types, whether the worker renders these documents, whether the archive replaces these routes)
- [Send Statens vegvesen our open questions](https://github.com/shift-primal/gront-lys-app/issues/119) (question 3: may the faglig leder sign electronically)
