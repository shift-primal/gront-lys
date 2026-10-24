# 0036. Rationale: tilsyn printouts

## Context

Statens vegvesen may ask a school, without delay, for any document about its training, and for a dated printout signed by the faglig leder when the records are electronic (tof § 5-11 (5)). The annual plan and the written record of guidance and control are required by law (§ 6-6 (2)); avvik records are the school's own choice, but once they exist they must be shown too. Grønt Lys holds all of this, and until now could only show it on screen. Issue #145 planned official archived PDFs after launch, so a school on Grønt Lys at launch would have had nothing to hand over. On 2026-10-24 Kasper moved a slim part of it to launch (#212).

Forces:
- Phones and tablets carry about 95 percent of use (Kasper, 2026-10-24). A leader at a tilsyn may have only a phone, and a download must work there in one tap.
- Spec 0001 decided headless Chromium in the worker for PDFs, but that path first needs #145's split of env per service (today the worker holds every secret, including `BETTER_AUTH_SECRET`), a much heavier worker image, a queued job and somewhere to keep the file until it is fetched.
- The PDFs carry teachers' personal data and, through free text, possibly students' or health details (GDPR art. 9). They must never show more than the reader sees on screen, and must not be kept on the server.
- The migration queue is busy (0041 in #210, 0042 for spec 0035), and #212 is a launch issue.
- One person builds and runs this; no new service should appear.

## Options considered

### Option 1: React PDF in the web app (chosen)

A POST server route per document reads as the downloader, builds a print model in core, commits, and renders it with `@react-pdf/renderer` after the database work, one render at a time.

**Pros**: a real file in one tap on any phone; no browser anywhere, no job, no storage, no secret; the same reads and `can` as the pages; React and TypeScript like the rest of the code; page headers, footers and "Side x av y" are built in.
**Cons**: its own layout primitives, so no reuse of `packages/ui` or Tailwind; rendering costs CPU on the web process; one more dependency to keep current.

### Option 2: Chromium in the worker (spec 0001 as written)

The worker renders React print components to HTML and prints them with Playwright, then the web hands the file over.

**Pros**: the same components and CSS as the screen; the path #145's archive was going to use; heavy work off the web process.
**Cons**: needs the env split first, several hundred MB more in the worker image, a job, a place to hold the file and a way to tell the page it is ready; far more moving parts for a launch slice.

### Option 3: a print view and the browser's "Save as PDF"

A clean print page with print CSS; the person prints or saves it themselves.

**Pros**: the least code; reuses the UI components.
**Cons**: clumsy on iPhone (Share, Print, pinch to save); the file differs per browser, so #145 could never checksum the same output; headers, footers and page numbers depend on browser settings.

### Smaller choices

- **pdfmake or pdf-lib instead of React PDF**: pdfmake describes documents as JSON with good tables but its own style system; pdf-lib draws by coordinates and leaves every table and page break to us. React PDF fits how the code is written.
- **A GET link with a `Sec-Fetch-Site` check, or a fetched blob (spec 0029's export), instead of a native form POST**: a GET with side effects (a throttle count, a Logg row) invites prefetch and cross site triggers and needs special cases for the header; a blob download is awkward on iOS Safari. A native `<form method="post">` downloads the answer on every phone browser, and the `SameSite=Lax` cookie is never sent on a cross site POST.
- **A shared `packages/print`**: kept React PDF apart, but the words and the section layouts it needs live in `apps/web`, which a package may not import. The documents live in `apps/web/src/features/print/` as server only modules instead.
- **Step up before each download**: the export of everything (spec 0029) needs it; a PDF of what the same person already sees does not, and friction at a tilsyn on a phone is the wrong place (Kasper's pick).
- **Logging only to pino now**: no migration and no wait, but the faglig leder could not see who took copies; Kasper chose the Logg entry and the wait for the migration slot, so it is its own milestone.
- **Every case type**: meetings, follow ups and hospitering each need their own layout; avvik and TEA avvik are what a tilsyn asks about, the rest waits for #145.
- **A wider teacher list (names and classes only)**: simpler, but drops the dates and warnings tilsyn checks; the matrix already exists and is tested.

## Rationale

Option 1 is the only one that gives a real file on a phone (the force that matters most for a tilsyn) without first building #145's prerequisites. It adds one dependency and no infrastructure, which fits a solo builder. Reading as the downloader through `runSchoolAction`, `readPlan`, `readCase` and `approvalsMatrix` reuses the permission model as it stands, so the PDFs inherit spec 0004's guarantees instead of restating them. Keeping the print models pure in core (with `now` passed in) follows the project's functional core rule and makes the contents testable without rendering. Keeping the documents in server only modules of `apps/web` lets them reuse the pages' word modules in place, and keeps React PDF out of the client bundle.

The price is a second layout system. That is acceptable because the documents are plain (black text, tables, no interaction) and change rarely; the words are shared through Paraglide, so the language never drifts. Whether #145's archive renders the same documents in the worker is left to #145.

## Legal notes from the faglig leder agent (2026-10-24)

- § 5-11 (5) covers any electronically stored information about the training and the business; Statens vegvesen may ask for the printout, nothing says it must exist in advance.
- The form of "undertegnet" is not regulated. A hand signed page always holds; an e-signature needs Statens vegvesen's word (#119, question 3).
- Required in writing: the annual plan and its record (§ 6-6 (2)); the elevfortegnelse and opplæringskort (§ 5-5, § 5-6, kept by the school's own systems, not Grønt Lys). Not regulated: hospitering and avvik as a quality system.
- Class authorisations: not required in the plan; the medansvarlig should show per line and execution (spec 0025 records "present"), and the full matrix is a separate document.
- Student data: no rule says to leave it out, but data minimisation (art. 5 (1) c) applies; elevnummer alone fits. The risk is free text, hence the hint.
- Each page should carry the school's name and organisation number, the print time, the period, "side x av y" and a signature block, and say who printed it when it was not the faglig leder.
- Not confirmed: what tilsyn asks for today; Statens vegvesen's tilsyn pages were not fetched and belong in `docs/legal/statens-vegvesen.md`.

## Cross check (another model, 2026-10-24)

A read only pass checked the draft against the code and found 22 gaps; Kasper applied every recommended fix the same day. The ones that changed the design:
- The documents moved from a new `packages/print` into `apps/web/src/features/print/`, because the words and section layouts live in the web app.
- GET links with a `Sec-Fetch-Site` check became native form POSTs.
- Refusals became a sign in redirect, the not found page, or a message back on the page, never bare text.
- Rendering moved after the commit, one at a time per process, with a time budget and a load test.
- The Logg records every download (not once per session), with a notes flag, kept five years.
- Exact sources were named for teachers without a line (the year's own plan, not readiness), change wording, role at the time, the case read's paging and names, the approvals words, the school's legal name and the signature when no faglig leder is active.
- Figtree ships as full TTFs inside the app (the `@fontsource` files are WOFF2 subsets React PDF cannot join), with an image smoke test.
- A guard test now covers route handlers, which the server function guard cannot see.
