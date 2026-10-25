# 0036. Tilsyn printouts: the annual plan, one avvik or TEA avvik, and the approvals matrix as dated PDFs built in the web app

**Date**: 2026-10-24
**Status**: Done

Condensed on 2026-10-24. The full original (legal basis, user stories, feature design, value sourcing, test scenarios, build plan, consequences, and the rationale with the options, the faglig leder agent's legal notes and the cross check) is at [git 03c7422](https://github.com/shift-primal/gront-lys-app/tree/03c74228b917a4a71125b26ae377562ea34d15fb/docs/specs/0036-tilsyn-printouts). Built in #221 (migration 0043). [#236](https://github.com/shift-primal/gront-lys-app/issues/236) (after the usertest of 2026-10-25, migration 0046) made the plan alone the default printout, listed a past year's own staff under "Lærere uten linje", printed a late line's dates, and dropped "Ikke bekreftet" and "Ikke arkivert utskrift" from the paper.

Changes [spec 0001](../0001-stack-architecture/index.md)'s PDFs row for these printouts and [spec 0016](../0016-audit-log/index.md) (three kinds, two subjects, a notes flag, five years for printouts).

## Summary

Statens vegvesen may ask a school at any time for its documents, and for a dated printout signed by the faglig leder (tof § 5-11 (5)); the annual plan and its record must exist in writing (§ 6-6 (2)). The faglig leder can now download three PDFs in one tap, also on a phone: the year's annual plan with what was done per teacher, one avvik or TEA avvik with its timeline, and the approvals matrix. A POST route in the web app builds each PDF with React PDF from the same reads the pages use, so a PDF never shows more than its reader sees on screen. Every download is a row in the school's Logg, kept five years. The archive with checksums stays in [#145](https://github.com/shift-primal/gront-lys-app/issues/145).

## Decision

React PDF in the web app, one POST route per document through a shared helper, pure print models in core, the documents in `apps/web/src/features/print/` (Kasper, 2026-10-24).

- **Engine**: `@react-pdf/renderer` renders in the web process after the database work, one render at a time per process. No headless browser, no worker job, no storage. Figtree (400, 600) ships as full TTFs, inlined into the server bundle.
- **Routes**: a native `<form method="post">` downloads on every phone browser; Better Auth's `SameSite=Lax` cookie is never sent on a cross site POST, and `printRoute` also checks `Origin`.
- **Who**: the plan and the approvals matrix are the faglig leder's (`plan.view`, `teacher.list`); a case is for its leaders (`report.generate` plus `canPrintCase`).
- **Contents**: plan (alone by default, its executions when ticked, issue 236), one case, the approvals matrix; changes after the lock date as an appendix; internal notes only when ticked; a block for a hand signature (an e-signature only if Statens vegvesen says yes on #119).
- **No step up, a hint instead**: the PDF shows nothing the same person cannot already see; step up stays for the full export (spec 0029).
- **The Logg**: every download is a row, with a notes flag, kept five years.

## Rejected options

- **Chromium in the worker (spec 0001 as written)**: needs #145's split of env per service, a much heavier image, a job and somewhere to keep the file; far too much for a launch slice.
- **A print view and the browser's "Save as PDF"**: clumsy on iPhone, and the file differs per browser, so #145 could never checksum it.
- **pdfmake or pdf-lib**: JSON documents with their own styles, or drawing by coordinates; React PDF fits how the code is written.
- **A GET link, or a fetched blob**: a GET with side effects invites prefetch and cross site triggers; a blob download is awkward on iOS Safari.
- **A shared `packages/print`**: the words and section layouts it needs live in `apps/web`, which a package may not import.
- **Step up before each download**: friction at a tilsyn on a phone, for nothing the person cannot already see.
- **Logging only to pino**: the faglig leder could not see who took copies.
- **Every case type**: meetings, follow ups and hospitering wait for #145.

## Acceptance criteria

*Milestone 1: the route and the annual plan*

- **AC-1** (one POST route per document): `/s/<slug>/utskrift/arsplan` (form fields `ar` and optional `gjennomforinger=med`), `sak/<reference>` (optional `notater=med`) and `godkjenninger` answer a PDF with `content-type: application/pdf`, `content-disposition: attachment; filename="<name>"`, `content-length` and `cache-control: no-store`. The page's button is a native form post. GET and HEAD answer 405. Every route goes through `printRoute` in `apps/web/src/features/print/route.ts`: Zod, `Origin` (else 404), then `runSchoolAction` before any read.
- **AC-2** (refusals): signed out answers 303 to `/logg-inn` with a return to the page. Hidden, forbidden, paused, a year without a plan, a case of another type and a wrong `Origin` answer the plain not found page (404). Throttled or a failed render answers 303 back to the page with `?utskrift=for-mange` or `?utskrift=feil`, shown as an `InlineStatus` above the button.
- **AC-3** (throttle): at most 20 PDFs per member per 10 minutes, `countThrottle` with key `utskrift:<member id>` after `can`; the 21st gets `for-mange`.
- **AC-4** (render off the transaction, one at a time): read, build the model and commit, then render; never inside a transaction. One render at a time per web process; more than 10 seconds waiting for a turn, or over the 20 second budget, gives `feil` (the budget also logs a pino `warn`). A load test renders ten times the demo seed's teachers inside the budget.
- **AC-5** (the plan PDF, who): `plan.view` with `hideForbidden` (the active faglig leder, and the last leader of a closed school, read only). The leader view of the plan page shows "Last ned PDF" for a year with a plan; "Min plan" has none. A year with no plan answers 404.
- **AC-6** (the plan PDF, contents): A4 portrait from `readPlan(year)`. Page one: title, lock date, "Laget", the state, "Innhold" ("Planen, uten gjennomføringer" or "Planen med gjennomføringer"), the method text (or "Ikke fylt ut"). One block per teacher in the page's order, each line with period, kind, class, topic, purpose, comment, status (`lineStatus` with `now` taken once; "Forsinket per utskriftsdato", none on a closed plan; "Lagt inn etter perioden"; a line first carried out after its period "Gjennomført etter perioden. Planlagt <periode>, gjennomført <dato>." from `doneAfterPeriodOn`, with "Grunn: …" when the line keeps a reason, which then is not printed again as the gap reason) and the gap reason on a closed plan. Only with `gjennomforinger=med` (the box "Ta med gjennomføringer" beside the button, off, with the hint that executions can hold elevnummer) come its executions (date, how, what, who, "Medansvarlig til stede", "Bekreftet av <navn> <dato>" when confirmed and nothing when not; a withdrawn one struck through with its reason). The plan alone carries no execution and so no elevnummer, so it can go by email ahead of a tilsyn (GDPR art. 5 (1) c). "Fjernede linjer" when any; "Lærere uten linje i planen" as the page's "Uten linje" (spec 0025, AC-13): this year by today's staff, a past year by who worked there that year (`belongsInPlan`), noted "Lærere som var ansatt i <år>, etter lærerkortene.".
- **AC-7** (changes after the lock date): an appendix "Endringer etter låsedatoen" lists every plan changing `plan_event` whose `osloDay(created_at)` is after `lock_on`, oldest first, with time, who (role at the time through `roleChangesAfter` and `roleAt`), what changed (`planChangeWords`) and the reason; a redacted one prints "[Fjernet]". Executions stay out. None: "Ingen endringer etter låsedatoen."
- **AC-8** (every PDF, frame): every page has the school's `legal_name` (else `display_name`), organisation number and the title, and the footer "Skrevet ut <dd.mm.yyyy HH:mm> av <navn>, <rolle> · Side <x> av <y>" (Europe/Oslo). "Ikke arkivert utskrift" was dropped (issue 236): it meant only "not in #145's archive", and the inspector read it as a draft. The last page ends with "Dato", "Underskrift" and "<navn>, faglig leder" (or "Faglig leder" with no active or an anonymised one). Figtree, black on white, statuses as words, title and language set, real text. Not a tagged PDF.
- **AC-9** (privacy hint): beside every "Last ned PDF": "PDF-en kan inneholde personopplysninger. Del den bare med Statens vegvesen eller andre som skal ha den." No confirm, no step up.
- **AC-10** (file names): `<slug>-arsplan-<år>-<yyyy-mm-dd>.pdf`, `<slug>-<referanse>-<yyyy-mm-dd>.pdf`, `<slug>-godkjenninger-<yyyy-mm-dd>.pdf`, the Oslo print day, from core's `printFileName`.

*Milestone 2: the case PDF and the approvals matrix*

- **AC-11** (the case PDF, who): `parseReference`, `report.generate` with `hideForbidden`, the case read as the member, and `canPrintCase(actor, target)`: `isCaseLeader` (the faglig leder, or a medansvarlig with a current assignment for the case's area on a case that is not `restricted`) and a type in `printableCaseTypes` (`deviation`, `tea_deviation`). Else 404. The case loader's `canPrint` uses the same function, and "Flere valg" shows "Last ned PDF" only then. Must not widen to the owner representative of spec 0029.
- **AC-12** (internal notes, asked at download): a dialog "Last ned saken som PDF" with "Ta med interne notater" (off), the hint and "Last ned". Notes are the `note_added` events only; a reason on a step change, cancel, reopen or due date change always prints.
- **AC-13** (the case PDF, contents): `readCase` as the member, looping on `nextAfterEventId` until every readable event is read, with entries; names from the page loader's `names`. Reference and title, type, step, severity, category, class, owner, due date, created and closed dates, audience; each readable section as rows from `sectionRows` (elevnummer, never a name); the people; "Hendelser" oldest first in the page's words (`eventWords`, masked as the page masks), `note_added` only when ticked; "[Fjernet]" for a redacted event or entry.
- **AC-14** (the approvals PDF): `teacher.list` with `hideForbidden`, read through `getApprovalsMatrixAction`, so rows, order and cells are the page's, in the words of `teachers/matrix-words.ts`, with "Regodkjenning" and "Uten undervisningsrett". A4 landscape; more than 9 class columns split into groups of 9 that each repeat the name. The Godkjenninger page shows "Last ned PDF".

*Milestone 3: the Logg*

- **AC-15** (a Logg row for every download): `audit_event` gains `plan_printed`, `case_printed`, `approvals_printed`, the subjects `subject_plan_id` and `subject_case_id` (composite FKs, `restrict`) and `with_notes`, each subject set exactly for its kind; `with_notes` is set on every `case_printed` and, since migration 0046, on `plan_printed` for whether the executions came along (older plan rows hold null and all had them), and on no other kind; the kinds are left out of `audit_event_read_once`. The row is written after a successful render, in its own short transaction, before the first byte; a refused, throttled or failed request writes nothing, and a closed school records nothing while the download still works.
- **AC-16** (Logg words and retention): under "Innsyn og tilgang": "Skrev ut årsplanen for <år>" and "… med gjennomføringer" (a row with no flag reads as the latter; linked to that year's plan), "Skrev ut <referanse>" and "… med interne notater" (linked to the case), "Skrev ut godkjenningene" (linked to Godkjenninger). The print kinds are kept and pruned at five years, the other `audit_event` kinds at one.

*All milestones*

- **AC-17** (nothing out of band, nothing stored): pino and Sentry get ids, the kind, the byte size and the render time only; a render error sends a stack trace only. A PDF is never stored.
- **AC-18** (a guard for routes): a test fails when a file under `apps/web/src/routes/s/` declares `server.handlers` without calling `printRoute` or `runSchoolAction`, unless on its allow list (empty).
- **AC-19** (quality): every word is a Paraglide message; the buttons, the dialog and the messages meet WCAG 2.1 AA at 390px; axe passes on the three pages with the button.

## Key invariants

- A PDF is built only after `can` (and `canPrintCase` for a case), only from reads that run as the downloader on the app role, so it never holds more than the downloader sees on screen.
- A PDF is never stored, and its render never holds a transaction or a database connection.
- Screen and paper agree: every status, date and word comes from the same function and message the page uses.
- Every page says when it was printed and by whom.
- The plan's default printout holds no execution, so no student data.
- Every PDF that leaves an open school leaves a Logg row.

## Gotchas

- `pnpm test` compiles the Paraglide messages first since #221; before that it ran on whatever the last build compiled, so a new print message failed as "is not a function".
- React PDF: no `lineHeight` (it doubles the render time and blanks the page numbers); fewer text blocks render faster, so a block holds runs. Each PDF lists an unused, not embedded Helvetica (React PDF's default on empty runs); no glyph is drawn with it.
- The fonts are inlined as data URLs (`?inline`), so the server bundle carries them and the image needs no font files. The image smoke step of the original build plan was not added; a production build was checked by hand on 2026-10-24 (Figtree embedded).
- A route file under `utskrift/` has only server handlers, so the `$schoolSlug` layout's `beforeLoad` never runs; `runSchoolAction` carries every check. A hidden document falls through `next()` to the not found page.
- Route files may import only `print/notice` and `print/print-form` at the top level (client safe); everything else loads inside the handler, which the route guard test checks.
- A child route's `validateSearch` gets the parent's raw search, so `?utskrift=` parses on the case and Godkjenninger routes themselves.
- The throttle counts every request past `can`, including one that then answers 404 (a made up reference).
- The printouts are reads in the Logg's terms (source `a`), so they show under "Vis innsyn" or a person filter, not in the default list.
- The demo seed has no medansvarlig, so the deputy path of AC-11 is proven by `case-route.int.test.ts`, not by hand.

## Where it lives

- Core: `packages/core/src/planning/plan.ts` (`belongsInPlan`, `doneAfterPeriodOn`, issue 236), `packages/core/src/print/` (`planPrint`, `casePrint`, `printFileName`, `printableCaseTypes`), `packages/core/src/access/print.ts` (`canPrintCase`), `packages/core/src/audit/values.ts` (`printedAuditKinds`)
- DB: `packages/db/migrations/0043_print_log.sql`, `0046_plan_print_executions.sql`, `packages/db/src/audit.ts` (`recordPrintedAuditEvent`), `packages/db/src/print.ts`
- Web: `apps/web/src/features/print/`, `apps/web/src/routes/s/$schoolSlug/utskrift/`, `apps/web/src/features/cases/section-rows.ts`, `apps/web/src/features/teachers/matrix-words.ts`
- Tests: `packages/core/tests/print/`, `apps/web/tests/features/print/`, `packages/db/tests/audit-print.int.test.ts`, `apps/web/e2e/printouts.spec.ts`

## Open

- [Reports and archived PDF](https://github.com/shift-primal/gront-lys-app/issues/145): the archive, checksums, more case types, whether the worker renders these documents.
- [Send Statens vegvesen our open questions](https://github.com/shift-primal/gront-lys-app/issues/119): question 3, may the faglig leder sign electronically.
