# /check verify follow ups · spec 0019 · PASS

**Verified on**: 2026-10-17, branch `feat/follow-ups-list` (milestones 1 to 5, with the two review fixes of milestone 5)
**Verdict**: PASS. All 13 acceptance criteria met, every specced surface built.
**Build approach**: Tracer Bullet, so the bar is the whole path, real request to real result: browser, server function, core, Postgres under RLS, and back.

Next: `Test it` is already ticked for #21, so the feature can be marked `done`.

## How it ran

- Postgres 18 in a throwaway container on port 54349, mounted like `docker-compose.yml` (with `ops/postgres/init.sql`), every `*DATABASE_URL*` pointed at it, then `pnpm db:setup`.
- The web app and the worker through varlock, as Playwright's own `webServer` starts them (`vite dev` on port 3032, `APP_URL` and `BETTER_AUTH_URL` on `http://localhost:3032`), Chromium from `/opt/pw-browsers/chromium-1194`.
- The whole e2e suite (375 tests, `apps/web/e2e/follow-ups.spec.ts` among them, with axe at 390px and 1280px), then a throwaway spec outside the suite for what the suite does not drive: the live schema on the owner connection, and server side rules probed by rewriting a real request in flight (`page.route`) and reading the server's own answer. Every person signs in through the real form, two factor included for leaders.
- The Vitest suite, the integration tests on the same Postgres included, for the refusals no page can send.

Screenshots and the ledger stayed in the session scratch folder, not in the repo.

## Per criterion

| AC | Verdict | Evidence |
|---|---|---|
| AC-1 type | met ✅ | Live schema: `case_file`'s type CHECK holds `follow_up` and its steps (`for_control` among them), `case_person_role_valid` lists `controller`, and the `case_event` kind CHECK holds `link_added`. Cases number as `TIL-1`, `TIL-2`. "Ansvar og frist" on a follow up reads Ansvarlig, Frist, Hva slags, "Prioritet"; the list shows "Høy" and the steps "Åpen", "Under arbeid", "Til kontroll", "Lukket"; "Hva slags" offers "Teknisk eller utstyr" and "Dokumentasjon". A teacher who opens `/tiltak/ny` gets no form (e2e). |
| AC-2 create | met ✅ | "Nytt tiltak" from the inbox header and the list, for leaders only (e2e). The form reads Tittel, Ansvarlig, Frist, and under "Flere detaljer" Beskrivelse, "Når ble behovet oppdaget?", Hva slags, Prioritet, Klasse and the teachers to tick. The owner defaults to the creator ("Liv Leder"; for the deputy lead "Dag Deputy"). A past date shows "Fristen kan ikke være før i dag." in the browser, and a create rewritten in flight to yesterday answered `due_in_past` from the server. A deputy lead created `TIL-1` they own with no class; a leader created one owned by office with no class. The teacher it concerns was written as `person_added` ("La til Tor Lærer som berørt lærer"). |
| AC-3 sections | met ✅ | "Beskrivelse", "Deloppgaver" and "Fremdrift" written by the owner and read by the controller, who adds progress but has no edit (e2e). The affected teacher reads all three, has no button at all on the page, and "Personer" names only themself; the creator reads as "en kollega". The health hint shows on the description (e2e). |
| AC-4 subtasks | met ✅ | Two added and reordered by keyboard, one ticked: done today by the server's clock and no longer marked late; the controller cannot tick (e2e). |
| AC-5 deadline | met ✅ | Moving "Frist" asks "Hvorfor flyttes fristen?", and the timeline then reads "Flyttet fristen fra … til …: Venter på nøkkel". The same save with the reason stripped in flight answered `reason_required` from the server. Clearing it is refused in the browser ("Fyll ut dette feltet.", with "Et tiltak har alltid en frist."); the server's `field_required` for a cleared date ran in the integration suite. The overdue badge shows on the list rows and the phone card (e2e). |
| AC-6 control | met ✅ | "Send til kontroll" asks for "Kontrollør", does not offer the owner, and moves the case with "Satte Kari Kontroll som kontrollør"; the owner then has no "Godkjenn og lukk", "Send tilbake" or "Lukk saken"; "Send tilbake" asks "Hva må gjøres?" and takes the controller off ("Kari Kontroll er ikke lenger kontrollør"); "Godkjenn og lukk" closes it (e2e). A close from `in_progress` rewritten in flight to `for_control` answered `invalid_transition`. The refusals with no button (`changeCasePerson` with `controller`, `changeOwner` to the controller, removing the controller in control) ran in the integration suite. |
| AC-7 close without control | met ✅ | The office owner started the work and closed it straight from "Under arbeid" with "Lukk saken"; the page reads "Saken er lukket.". |
| AC-8 inbox | met ✅ | The controller finds it under "Til kontroll" with "Sendt til deg for kontroll" (e2e). The owner (a teacher, and office) finds an open follow up in their inbox. The faglig leder's inbox stays empty for a teacher's open follow up and the deputy's own: "Ingen saker her". |
| AC-9 case links | met ✅ | Live schema: `case_link` with forced RLS, `case_link_unique`, `case_link_not_self`, `case_link_kind_valid` (`created_from`, `related`), both composite FKs to `case_file`, the index on `(school_id, to_case_id)`, the open school policies and the restrictive `case_link_app_visible_select`, `_insert` and `_delete`; the app role holds SELECT, INSERT and DELETE, no UPDATE. `case_person_member_role_idx` on `(school_id, member_id, role)`. The link lines on both timelines, and none for the reporter who cannot see the follow up (e2e). |
| AC-10 create from a case | met ✅ | The reporter, who leads nothing, is offered no follow up; the leader's "Opprett tiltak" in "Konklusjon", by keyboard at 390px, opens the form naming the deviation, with its class and the teacher it concerns ("<Navn> får se saken") and an empty title; saving links them (e2e). |
| AC-11 links on the page | met ✅ | "Koblede saker" with "Laget fra" on the follow up and "Tiltak laget herfra" on the deviation, each with reference, type, title and status; the reporter sees neither link nor line (e2e). A follow up with none reads "Ingen koblede saker."; no count anywhere. |
| AC-12 list | met ✅ | `/s/<slug>/tiltak` in the menu for every role; columns as specced, at 390px a card. The presets are exactly `?frist=overdue`, `?ansvarlig=meg`, `?status=for_control` for a leader and `?status=for_control&kontroll=meg` for a teacher, the current one `aria-current="page"`. Every filter combines in the URL, survives a reload, and bad values fall back to their defaults; "Forfalt" and "Neste 7 dager" list only open follow ups; the leader's default is "Alle", the teacher's "Gjelder meg"; the filter empty state resets, and a teacher on nothing reads "Ingen tiltak gjelder deg ennå." (e2e). Changing "Status" off "Til kontroll" now drops `kontroll=meg` (`?status=all`). Deviation: "Ansvarlig" offers the member roster only to those who may create a follow up; see the review. |
| AC-13 permissions | met ✅ | The affected teacher reads the follow up and writes nothing (no move, no section edit, no person), and gets "Fant ikke siden" on the deputy's follow up they are not on. Office owns a follow up with no class and moves it to closed. The controller writes progress only (e2e). |

## Specced surfaces

All present: the `follow_up` type and its CHECK values, the `case_link` table with its keys, policies and grants, the `case_person` index, the routes `/s/<slug>/tiltak` and `/s/<slug>/tiltak/ny` and the nav entry, the case page sections, "Send til kontroll", "Koblede saker", "Opprett tiltak", and the server functions `createFollowUp`, `followUpOptions`, `sendFollowUpToControl` and `listFollowUps`.

Missing surfaces: none. Not applied: none.

## Accessibility

axe (WCAG 2.1 A and AA) found no violations on any follow up page the suite opens (the form and its errors, the case page in each step, the dialogs, the list with its presets and empty states, the inbox), at 390px and 1280px, all without sideways scroll.

## Found while verifying (fixed in this branch)

- A follow up's first timeline line read "Meldte avviket" and its fact "Meldt av", the deviation's words. They now read "Opprettet tiltaket" and "Opprettet av" (`createdLine` and `createdTerm` in `labels.ts`, with tests); the run above saw the new words.

## For /check review

- The inbox line for a new follow up still reads "Meldt av Liv Leder … Venter på din vurdering.", and the toast after "Start arbeidet" says "Saken er under behandling", both the deviation's words. Words only.
- Not exercised in the browser: "Vis flere" on a filtered follow up list (more than 50 rows); the same keyset is driven on the deviation list.
