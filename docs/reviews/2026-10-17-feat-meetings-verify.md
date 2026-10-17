# /check verify meetings · spec 0020 · PASS

**Verified on**: 2026-10-17, branch `feat/meetings-list` (milestones 1 to 5, with milestone 5's review fix `79ae6c8`)
**Verdict**: PASS. All 15 acceptance criteria met, every specced surface built.
**Build approach**: Tracer Bullet, so the bar is the whole path, real request to real result: browser, server function, core, Postgres under RLS, and back.

Next: `Test it` is already ticked for #22, so the feature can be marked `done`.

## How it ran

- Postgres 18 in a throwaway container on port 54359, mounted like `docker-compose.yml` (with `ops/postgres/init.sql`), every `*DATABASE_URL*` pointed at it, then `pnpm db:setup`.
- The web app and the worker through varlock, as Playwright's own `webServer` starts them (`vite dev` on port 3042, `APP_URL` and `BETTER_AUTH_URL` on `http://localhost:3042`), Chromium from `/opt/pw-browsers/chromium-1194`.
- The whole e2e suite (402 tests, the five tests of `apps/web/e2e/meetings.spec.ts` among them, with axe at 390px and 1280px), then a throwaway spec outside the suite for what the suite does not drive: the live schema on the owner connection, office and deputy organisers, a create rewritten in flight (`page.route`) to read the server's own answer, cancel and reopen, a second follow up for one decision, and "Ta opp i møte" from a restricted deviation. Every person signs in through the real form, two factor included for leaders.
- The Vitest suite (184 files, 2692 tests), the integration tests on the same Postgres included, for the refusals no page can send.

Screenshots and the ledger stayed in the session scratch folder, not in the repo.

## Per criterion

| AC | Verdict | Evidence |
|---|---|---|
| AC-1 type | met ✅ | Live schema: `case_event_kind_valid` holds `minutes_read`; the type, step and category CHECKs hold `meeting` and `escalated_deviation`; `case_person` roles hold `participant`. Meetings number as `MØT-1`, `MØT-2`, `MØT-3`. The page shows "Planlagt", "Gjennomført, referat skrives", "Lukket" and "Avlyst" (e2e and the probe); "Dato" is the term in "Ansvar og frist". A cancelled meeting dated ten days ahead reopened to "Planlagt" (probe); a closed one reopens to held (integration suite). `caseActionKeys` lives in core only: no table stores an action, so no CHECK holds `confirmMinutes`. |
| AC-2 who creates | met ✅ | Office's "Hva slags møte?" offered exactly "Personalmøte" and "Annet"; a create rewritten in flight from `all_staff` to `guidance` answered "Du har ikke lov til å gjøre dette med saken." (`forbidden`) and stayed on the form; the plain save made `MØT-1` owned by "Ole Kontor". A deputy lead's "Veiledning" with no class answered "Feltet må fylles ut." (`field_required`) from the server; their "Personalmøte" with no class saved, owned by "Dag Deputy". The faglig leder changing office's meeting to "Veiledning" got "Ta over som ansvarlig før du endrer hva slags møte det er." (`owner_category_mismatch`). |
| AC-3 create | met ✅ | "Nytt møte" from the inbox header, by keyboard at 390px: "Velg minst én deltaker." with none chosen, "Varighet i minutter" at 60, the title filled in as "Veiledning <dato>" or "Avvik tatt opp i møte 04.05.2020", a date in the past accepted (e2e). |
| AC-4 sections | met ✅ | "Tid og sted", "Dagsorden", "Vedtak" and "Referat" written by the leader and read by the participant, who has no "Rediger" (e2e and probe); the hint against health data on each text field (seen on the form); unchanged saves write nothing (integration suite). |
| AC-5 leader note | met ✅ | The leader reads "Leders notat" on office's meeting; office as organiser and the teacher participant have no such region and no word of it in the page (probe, and the second meetings e2e). |
| AC-6 templates | met ✅ | Guidance fills "Hvordan har det gått siden sist", "Observasjoner", "Hva vi blir enige om", "Neste steg"; the escalated kind fills its own template (the deputy form in the probe, and the second meetings e2e). |
| AC-7 dates | met ✅ | "Flytt møtet": a new time with no reason, a new date asks "Hvorfor flyttes møtet?" (e2e). Cancel reads "Avlys møtet" and asks for a reason ("Fyll ut dette feltet." when empty), then "Avlyste møtet: Flyttet til neste uke" and "Møtet er avlyst." (probe, after the fix). `meeting_in_future` for a held or closed meeting ran in the integration suite. |
| AC-8 open decisions | met ✅ | A decision with "Trenger tiltak" shows "Opprett tiltak", which opens "Nytt tiltak" with its text as the description; afterwards "Tiltak opprettet" with "TIL-1" (e2e). |
| AC-9 one follow up per decision | met ✅ | Live schema: `case_event_case_id_unique (school_id, case_id, id)`, `case_link_source_event_fk` to it, `case_link_source_kind`, the partial unique `case_link_source_event_unique … WHERE source_event_id IS NOT NULL`, and `app_decision_linked` SECURITY DEFINER with `search_path=pg_catalog, public, pg_temp`, owned by `gront_lys_owner`, executable by the app role only. Two tabs on one decision's "Opprett tiltak": the first made `TIL-1`, the second answered "Vedtaket kan ikke få et nytt tiltak." (`invalid_source`), and the school holds one link with its source (probe). |
| AC-10 closing | met ✅ | "Lagre referat og lukk" with the decision open saved the minutes and said "Opprett tiltak for 1 vedtak før møtet lukkes."; after the follow up the meeting closed; with no open decision it saved and closed in one go (e2e). |
| AC-11 receipts | met ✅ | The participant confirmed "Jeg har lest referatet" on the closed meeting and "Lest av" read "Lest i dag kl. …" (e2e); older versions, `stale` and later participants ran in the integration suite. |
| AC-12 inbox | met ✅ | "Invitert til møte" for the participant, "Planlagt" with "Åpne" for the organiser, "Bekreft referat" after the close, gone after the confirm, with the nav count (e2e). |
| AC-13 escalate | met ✅ | "Ta opp i møte" by keyboard from "Konklusjon" (e2e) and from "Flere valg" (probe) opened "Nytt møte" with "Tas opp fra AVV-1: Bremset sent", kind "Avvik tatt opp i møte", the affected teacher ticked with "Tor Lærer får se møtet"; the reporter had no such link. Saved, "Koblede saker" groups by type ("Avvik" with "Laget fra" on the meeting, "Møter" with "Laget herfra" on the deviation, the line "Møte MØT-1 laget herfra"), and the reporter sees "Ingen koblede saker." (e2e). From a restricted deviation the form adds "Avviket forblir skjult for deltakerne.", and the row reads `audience restricted`, `escalated_deviation`, one `created_from` link and two `link_added` events (probe). |
| AC-14 list | met ✅ | "Møter" in the menu for every role; "Kommende" with "Referat mangler" (e2e 1); "Tidligere" as a tab with `aria-current`, `?fane=tidligere`, the closed meeting with "Lest av" "0 av 1"; "Status" `Avlyst` in the URL with its empty state and "Nullstill filter" keeping the tab; "Deltaker" "Meg" and a member; the tab carrying "Deltaker" back; the participant sees the count and the reporter no meeting (e2e 5). Live index `case_file_type_due_idx (school_id, type, due_on, number)`. |
| AC-15 permissions | met ✅ | The teacher participant has no "Rediger", "Flytt møtet" or "Flere valg" and no leader note (probe); office owns its meeting and has no leader note (probe); the leader writes (e2e). The role rules for each action ran in the integration suite. |

## Specced surfaces

All present: the `meeting` type and its CHECK values, `minutes_read`, the `case_event` unique key, `case_link.source_event_id` with its FK, CHECK and partial unique index, `app_decision_linked`, `case_file_type_due_idx`; the routes `/s/<slug>/moter`, `/s/<slug>/moter/ny` (with `?fra=`) and the nav entry; the case page sections, "Flytt møtet", "Lagre referat og lukk", "Lest av", "Ta opp i møte"; and the server functions `createMeeting`, `meetingOptions`, `moveMeeting`, `saveMinutesAndClose`, `confirmMinutes` and `listMeetings`.

Missing surfaces: none. Not applied: none.

## Accessibility

axe (WCAG 2.1 A and AA) found no violations on any meeting page the suite opens (the form and its errors, the prefilled form, the case page in each step, the dialogs, both tabs, the empty tab and empty filter, the participant's view, the inbox), at 390px and 1280px, all without sideways scroll.

## Found while verifying (fixed in this branch)

- A meeting's cancel read "Avbryt saken", "Avbrøt saken: …" and "Saken er avbrutt.", the case words, where AC-7 names "Avlys møtet". It now reads "Avlys møtet", "Avlyste møtet: …" and "Møtet er avlyst." (`79ae6c8`, see the review beside this file); the probe above saw the new words.

## For /check review

- The whole page empty state reads "Ingen kommende møter" also on `?fane=tidligere` for a viewer with no meeting at all.
- "Personer" names a meeting's organiser "· Meldte saken", the reporter's word on every type.
- Not exercised in the browser: "Vis flere" on "Møter" (more than 50 meetings); the integration suite pages "Tidligere" on the same keyset.
