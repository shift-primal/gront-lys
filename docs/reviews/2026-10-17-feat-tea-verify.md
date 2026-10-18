# /check verify TEA deviations · spec 0021 · PASS

**Verified on**: 2026-10-17 (past midnight in Oslo, so the app's "today" was 18.10.2026), branch `feat/tea-list` (milestones 1 to 3, with milestone 3's review fixes)
**Verdict**: PASS. All 14 acceptance criteria met, every specced surface built.
**Build approach**: Tracer Bullet, so the bar is the whole path, real request to real result: browser, server function, core, Postgres under RLS, and back.

Next: `Test it` is already ticked for #20, so the feature can be marked `done`.

## How it ran

- Postgres 18 in a throwaway container on port 54365, mounted like `docker-compose.yml` (with `ops/postgres/init.sql`), every `*DATABASE_URL*` pointed at it, then `pnpm db:setup`.
- The web app and the worker through varlock, as Playwright's own `webServer` starts them (`vite dev` on port 3048, `APP_URL` and `BETTER_AUTH_URL` on `http://localhost:3048`), Chromium from `/opt/pw-browsers/chromium-1194`.
- The whole e2e suite (427 tests in 11.7 minutes, all passed, the three tests of `apps/web/e2e/tea-deviations.spec.ts` among them, with axe at 390px, and `/tea-avvik/ny` and `/tea-avvik` in the a11y run at 390px and 1280px in four themes), then two throwaway specs outside the suite for what the suite does not drive: the live schema on the owner connection; a school with no faglig leder; a deputy lead (area MC) working a case in class A from "Meldt" to "Kontrolleres i TEA"; the faglig leder's inbox; a failed check, the send back and the re save it then needs; the reporter's and an affected teacher's views; "Ta opp i møte" from a TEA case; the category change refused; the teacher card's prefill; the chips; cancel and reopen at "Meldt". Every person signs in through the real form, two factor included for leaders.
- The Vitest suite (191 files, 2804 tests), the integration tests on the same Postgres included, for the refusals no page can send.

Screenshots and the ledger stayed in the session scratch folder, not in the repo.

## Per criterion

| AC | Verdict | Evidence |
|---|---|---|
| AC-1 type | met ✅ | Live schema: `case_file_type_valid` and `case_counter_type_valid` hold `tea_deviation`; `case_file_type_step` and `case_file_type_category` hold its steps (`verifying` …) and error types (`not_registered` …); `case_event_reason_required` lets a `due_changed` with `derived: true` go without a reason. Cases number `TEA-1`, `TEA-2`, `TEA-3`. The page showed "Meldt", "Rettes i TSK" after "Send tilbake til retting" with a reason, and "Lukket". Cancelled at "Meldt" with "Ikke en TEA-feil", "Åpne saken igjen" put it back at "Meldt" ("Venter på din vurdering", "Start undersøkelsen"; Historikk "Avbrøt saken: Ikke en TEA-feil", "Åpnet saken igjen: Likevel en TEA-feil"). Reopen to `correcting` and to `investigating` ran in the integration suite (`handling.int.test.ts`). |
| AC-2 report form | met ✅ | e2e 1: "Meld TEA-avvik" from the inbox header at 390px, eleven digits refused with "Skriv elevnummeret, bare tall", no TSK date field for "Ikke meldt inn", the title "Ikke meldt inn, B, <dato>" with no elevnummer. Probe: "Meld TEA-avvik for læreren" on Tor's card opened `/tea-avvik/ny?laerer=<id>` with "Tor Lærer" chosen; a found date before the training answered "Datoen kan ikke være før opplæringen"; in a school with no faglig leder the send answered "Skolen har ingen aktiv faglig leder. TEA-avvik kan ikke meldes før skolen har det." The deputy's "Ansvar og frist" offered "Ansvarlig", "Hva slags" and "Alvorlighet", no title and no date field. |
| AC-3 receipt | met ✅ | e2e 1: "Takk, TEA-avviket er meldt.", "Referanse: TEA-1", "Faglig leder følger det opp.", focus on the heading; the reporter's page shows "Meldingen" with 40213 and no "Vurdering av meldingen". e2e 2: the reporter reads the shared "Sluttrapport" and none of the five handling headings. |
| AC-4 one step at a time | met ✅ | At "Meldt" the page sends "Meldingen" and "Vurdering av meldingen" only, no later heading (probe). e2e 2 edits each step's section only at its step, in order. `section_closed` for a save at another step ran in the integration suite (no page offers such a save). |
| AC-5 deadline | met ✅ | e2e 1: "3 dager igjen", "Beregnet fra opplæringsdatoen" and the cautious help text. Probe: training four days ago "Frist i dag", six days ago "2 dager over fristen" in red (`rgb(180, 50, 31)`, grouped under "Forfalt" in the inbox), "Registrert dobbelt" "Ingen frist", a training reported in TSK and only wrong in its date no chip. e2e 3: a historic registration past its deadline reads "Etterregistrering" in the list and the inbox. |
| AC-6 late flags | met ✅ | Probe: TSK date nine days after the training reads "Innmeldt: For sent" on the report; e2e 2 and the probe: a correction the day after reads "I tide". The list's "Innmeldt" read "I tide" for the deputy's case and "Ukjent" for training never reported. Changing the error type to "Ikke meldt inn" on a report with a TSK date answered "Opplæringen er ikke meldt inn, så den har ingen innmeldingsdato". A spoofed timing from a client ran in the integration suite. |
| AC-7 moves | met ✅ | Probe: a "no" triage blocks "Start undersøkelsen" with "Meldingen er vurdert som ikke en TEA-feil. Avbryt saken med en begrunnelse."; the deputy moved the case from "Meldt" to "Kontrolleres i TEA" and then had no "Lukk saken", "Send tilbake til retting", no "Rediger" on "Kontroll i TEA" and no "Avbryt saken"; "Fortsatt feil" blocks "Lukk saken" with "Kontrollen viser at det fortsatt er feil. Send saken tilbake til retting."; after the send back "Gå til varsling" said "Lagre rettingen i TSK i dette steget før du går videre." until the correction was saved again. Cancel and reopen at `verifying` for the faglig leder only ran in the integration suite. |
| AC-8 faglig leder audience | met ✅ | The deputy, a leader of the case, could not write "Kontroll i TEA" or leave `verifying` (probe); the faglig leder could (probe, e2e 2). The role matrix and `validateCaseType` tests ran in the Vitest suite. |
| AC-9 final report | met ✅ | e2e 2: "Sluttrapport" on the closed case, "Del med den som meldte nå", "Delt med den som meldte", and the reporter reads it. |
| AC-10 list | met ✅ | e2e 3 at 390px: "TEA-avvik" for the reporter with their elevnummer and no leader filters, for the faglig leder with "Lærer" (`laerer=<id>` in the URL) and "Oppdaget til" (empty state, no 40213 in the URL). Probe: the deputy's row at 1280px "TEA-1 · 40213 · Tor Lærer · Klasse A · 18. oktober · Feil dato · Lukket · I tide"; the affected teacher sees the row with no elevnummer and no "Lærer" filter, and `?laerer=…&oppdaget_fra=2099-01-01` in the URL still shows the row. "Vis flere" and the deputy's filter outside their area ran in the integration suite. axe and no sideways scroll at 390px (e2e 3) and 1280px (a11y). |
| AC-11 inbox | met ✅ | Probe: the deputy's inbox has "Vurder: Feil dato, A, …"; the reporter's has nothing of it; at "Kontrolleres i TEA" the faglig leder's inbox has "Til kontroll · 1 sak" with "Kontroller" and the nav count 1. A deputy owning the case and still counting once for the faglig leder ran in the integration suite. |
| AC-12 from the case | met ✅ | e2e 3: "Opprett tiltak" from "Flere valg" made `TIL-1` linked back to `TEA-1`. Probe: "Ta opp i møte" from "Flere valg" opened "Nytt møte" with "Tas opp fra TEA-1: Feil dato, A, 16.10.2026" and the affected teacher ticked; the saved `MØT-1` names `TEA-1`, and the teacher, a participant, sees no elevnummer on it. |
| AC-13 permissions | met ✅ | Probe: "Personer" showed only the reporter after a report naming Tor as the teacher; the leader added him by hand ("Legg til berørt lærer"); Tor then reads the title and status only, no "Meldingen", no 40213. The reporter sees "Begrunnelse skjult" in place of the send back reason and none of the handling text. Nobody was offered a title or due field. |
| AC-14 errors | met ✅ | Seen on pages: "Skriv elevnummeret, bare tall", "Datoen kan ikke være før opplæringen", "Opplæringen er ikke meldt inn, så den har ingen innmeldingsdato", "Meldingen er vurdert som ikke en TEA-feil. …", "Kontrollen viser at det fortsatt er feil. …". `section_closed` ran in core and the integration suite (no page sends it). |

## Specced surfaces

All present: the `tea_deviation` type and its CHECK values, migration `0031_tea_deviations` (32 migrations applied); the routes `/s/<slug>/tea-avvik/ny` (with `?laerer=`), `/s/<slug>/tea-avvik` and its nav entry; the case page's "Meldingen", "Vurdering av meldingen", "Undersøkelse", "Retting i TSK", "Varsling", "Kontroll i TEA" and "Sluttrapport"; the server functions `createTeaDeviation`, `teaReportOptions`, `addTeaEntry` and `listTeaDeviations`.

Missing surfaces: none. Not applied: none.

## Accessibility

axe (WCAG 2.1 A and AA) found no violations on any TEA page the suite opens (the form and its errors, the receipt, each step at 390px, the closed case, the reporter's page, both lists and the empty filter), and `/tea-avvik/ny` and `/tea-avvik` passed in the a11y run at 390px and 1280px in four themes, all without sideways scroll.

## For /check review

- At 390px a masked report cell shows its label with nothing after it (see the review beside this file).
- The "Til kontroll" row reads "Sendt til deg for kontroll …" also when the faglig leder moved it there.
