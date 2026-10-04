# Verify: Core loop, first case through the inbox · spec 0007 · updated 2026-10-03
_Steps derived from spec 0007 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Milestones 1 (the thin thread), 2 (the full report form and the designed inbox), 3 (case page editing) and 4 (finish and prove)._

## UI / manual
- [x] As a teacher, open `/s/<slug>/meld-avvik`, fill "Kort tittel" and "Hva skjedde?", press "Meld avvik" → you land on `/s/<slug>/sak/AVV-<n>`, the toast says "Avvik AVV-<n> er meldt", and both fields showed the hint "Skriv elev-ID, ikke navn." → AC-1
- [x] Press "Meld avvik" with both fields empty → each field shows "Fyll ut dette feltet." and no case is made → AC-2
- [x] As the teacher, look at the new case → "Saken er meldt, og faglig leder følger den opp.", no "Start behandling" button, description and timeline visible → AC-9, AC-14
- [x] As the faglig leder, open `/s/<slug>` → you land on `/s/<slug>/innboks`; the nav shows Innboks and Meld avvik, no Oversikt → AC-8
- [x] The report sits under "Venter på deg" with "Avvik · Hele skolen", the title as a link, "Meldt av {navn} i dag kl. HH.MM. Venter på din vurdering.", the badge "Nytt" and a "Vurder" button named "Vurder: {tittel}" → AC-3, AC-5
- [x] Press "Vurder" → the case page, document title "Sak AVV-<n>", breadcrumb back to Innboks, kind chip "Avvik", badge "Nytt", "Hva det gjelder", "Ansvar og frist", "Neste steg" with "Start behandling" and "Lukk uten behandling", and "Historikk" newest first → AC-9, AC-10
- [x] "Start behandling" with a note → the timeline shows "Flyttet saken til Under behandling", then above it "Notat: …"; the toast confirms → AC-10
- [x] Back in Innboks → the item sits under "Planlagt" with "Under behandling siden …" and a "Behandle" button → AC-3, AC-5
- [x] "Lukk saken" → the dialog says "Når du bekrefter, er saken ferdig og flyttes ut av innboksen. Den lagres i historikken."; after confirming, the badge is "Lukket", the timeline shows "Lukket saken", and Innboks shows "Ingen saker her" with a "Meld avvik" button → AC-6, AC-10, AC-16
- [x] Open `/s/<slug>/sak/avv-<n>` (lower case) → the same case; open `AVV-0<n>`, `AVV-1e3`, `AVV-99999999999`, `XYZ-1` → each shows "Fant ikke siden", never an error page → AC-9
- [x] As the faglig leder of a second school → their Innboks is empty, and both `/s/<their slug>/sak/AVV-<n>` and `/s/<first slug>/sak/AVV-<n>` show "Fant ikke siden" → AC-16

### Milestone 2
- [x] On Meld avvik, "Hvor alvorlig er det?" offers Ikke satt, Lav, Middels, Høy and Kritisk, and "Klasse" offers Hele skolen plus the licence classes in their own order; a report with Høy and Klasse B shows "Alvorlighet Høy" and "Klasse B" on the case, and "Avvik · Klasse B" in the inbox → AC-1, AC-5
- [x] Send a forged report with a class code that does not exist → it answers an error and writes nothing → AC-1, AC-2
- [x] Give cases due dates (set them on the owner connection until milestone 3): yesterday, today, in 7 days, in 8 days, none → "Forfalt for 1 dag" under Forfalt, "Frist i dag" and "Frist {dato}" under Snart frist, the 8 day one and the undated new one under Venter på deg; groups appear only when they have items, in the order Forfalt, Snart frist, Venter på deg, Planlagt → AC-4, AC-5
- [x] Within a group: kritisk before høy before middels before lav before no severity, then the earliest due date, then the newest case → AC-4
- [x] As a deputy lead, a new case in your area that the faglig leder owns reads "Meldt av {navn} {når}. Ingen har tatt den ennå."; your own report never shows → AC-3, AC-5
- [x] With one item, the sidebar shows "1" in a pill beside Innboks and screen readers hear "Innboks, 1 sak"; at 390px the Innboks tab shows a dot with the number; after closing the last case the pill and dot are gone without a reload → AC-7
- [x] With the sidebar collapsed, Innboks shows a small dot and keeps the count in its name → AC-7
- [x] Every inbox has a "Meld avvik" button in its header, and the empty inbox has one too → AC-6

### Milestone 3
- [x] As the faglig leder, "Ansvar og frist" has "Rediger"; change Alvorlighet to Høy and set a first Frist → no reason asked; after "Lagre" the section reads the new values, "Lagret" shows, and the timeline has "Endret alvorlighet fra Ikke satt til Høy" and "Satte frist {dato}" → AC-12
- [x] Move that Frist (or clear it) → the field "Hvorfor flyttes fristen?" appears; saving without it shows "Fyll ut dette feltet." under it and sends nothing; with a reason the timeline shows "Flyttet fristen fra {fra} til {til}: {grunn}" → AC-12
- [x] Change only the owner → exactly one line, "Ga saken til {navn}"; the owner list holds the school's active members by name → AC-12
- [x] Save with nothing changed → no new timeline line → AC-12
- [x] As the teacher who reported, "Hva det gjelder" has "Rediger" and saves as "Oppdaterte beskrivelsen"; there is no "Rediger" on "Ansvar og frist" and no "Flere valg" → AC-9, AC-14
- [x] "Flere valg" → "Avbryt saken" asks for a reason ("Fyll ut dette feltet." when blank); after confirming the timeline reads "Avbrøt saken: {grunn}", the badge is "Avbrutt", nothing is editable, and the item leaves Innboks → AC-11, AC-14
- [x] On the cancelled or closed case, "Flere valg" offers only "Åpne saken igjen"; with a reason the timeline reads "Åpnet saken igjen: {grunn}", the case is under behandling, and "Lukk saken" is back → AC-11, AC-14
- [x] Open the case in two sessions. In one, give it to someone else; in the other, change Alvorlighet and save → "Noen andre har endret saken mens du skrev.", your choice stays in the field, the timeline shows "Ga saken til …", and "Se endringene" lists the newer lines under "Endret siden du åpnet saken" → AC-13
- [x] Then "Behold mine" → it saves; the timeline has one "Ga saken til" line and one "Endret alvorlighet" line (the owner change is not undone) → AC-13
- [x] The same in "Hva det gjelder": two people edit the description, the second save is refused, then "Behold mine" writes the second text → AC-13
- [x] A case with more than 50 timeline lines shows the newest 50 and "Vis eldre"; pressing it adds the next older lines below, and the button goes away at the first line → AC-9
- [x] Every timeline kind reads as the table in the spec: "Meldte avviket", "Oppdaterte beskrivelsen", "Flyttet saken til {steg}", "Lukket saken", "Avbrøt saken: {grunn}", "Åpnet saken igjen: {grunn}", "Notat: {tekst}", the four field lines, else "Endret saken"; a redacted line reads "Innhold fjernet" → AC-9
- [x] Forge an `updateCaseFields` call as the reporting teacher (a severity or owner change) → `forbidden`, nothing written → AC-14
- [x] Forge an owner change to a member who is not active → `owner_not_active`, nothing written → AC-12

### Milestone 4
- [x] Open a case page at 390px and use only the keyboard: Tab reaches the breadcrumb, every "Rediger", the "Neste steg" buttons, "Flere valg" and "Vis eldre", each with a visible focus ring, and every dialog closes with Escape → AC-15
- [x] Look over the case page, Innboks and Meld avvik: no word on them is English or a raw key (like `case_step_deviation_reported`); an unknown event kind reads "Endret saken" → AC-15

## Value sourcing
- [x] Reporter: the timeline's "Meldte avviket" line and "Meldt av" name the member who reported, never the viewer → reporter from `scope.memberId`
- [x] Owner: in a school with an active faglig leder, "Ansvarlig" is the leader; in a school without one, it is the reporter → owner from the type's default
- [x] Case id: double click "Meld avvik" (or replay the same request) → one case, and both answers point at it; a second report from the page after success is a new case → case id from the browser
- [x] Inbox scope: a teacher's own report never shows in their own inbox; a deputy lead sees new cases they may read but did not report; RLS hides cases they may not read → `listInboxCases` with `includeNewUnowned`
- [ ] Now: report a case at 23.59 and look at it after 00.01 Oslo time → the reason reads "i går kl. 23.59" (not "i dag"), with the server set to UTC → now from the server clock, words in Europe/Oslo
- [x] Viewer: as the faglig leder the reason reads "Venter på din vurdering"; as a deputy lead on a case they do not own it reads "Ingen har tatt den ennå" → viewer from `scope.memberId` and `scope.role`
- [x] Case page: `AVV-<n>` resolves through type and number, and a case the viewer may not read is the same not found as an unknown one → `parseReference` then `findCaseByReference`
- [x] Timeline order: newest first, at most 50 lines → `readCase` with `newestFirst` and `limit: 50`
- [ ] Names: only the reporter, owner and actors on screen get names; a member without a name shows "Tidligere medlem"; a teacher who reads a case sees others as "en kollega" where the type hides people → names only for shown ids
- [x] Reported when: "Meldt av" uses the time of the `created` event → the created event
- [x] Stale: open the case in two tabs, start handling in one, then "Lukk uten behandling" in the other → "Noen andre har endret saken mens du skrev.", and a second try goes through → `expectedVersion` and `seenEventId` from the loaded page
- [x] Class options: the classes on Meld avvik are the `licence_class` rows in `sort_order`, label as shown → class options from `licence_class`
- [x] Count: the pill always equals the number of items Innboks lists, for a faglig leder, a deputy lead and a teacher → count from the same rule as the list
- [x] Note id: double click the confirm button in "Start behandling" with a note → one note on the timeline → note id made when the dialog opens
- [x] Owner options: only someone offered `changeOwner` gets the list (a teacher's case read carries none), and it is the active members by name → owner options only when `changeOwner` is offered
- [x] Stale after a field save: the second save goes against the newer `version` and newest event, and sends only what you changed from where you started → `expectedVersion` and `seenEventId` from the reloaded page, the diff from the form's start
- [x] All times on the case page (timeline, "Meldt av") read "i dag kl. HH.MM", "i går kl. HH.MM", "3. oktober" or with a year, in Europe/Oslo → `formatWhen(at, now)`

_Left unticked on purpose (`/check verify`, 2026-10-04), accepted for `done`: **Now** can't be run in the app because the timeline is append only, so no event can be backdated across midnight. With the server on UTC, times did read in Oslo time, and `packages/core/tests/inbox/items.test.ts` covers the boundary (a run at 23.59 and 00.01 Oslo time). **Names** passed for "Tidligere medlem", but "en kollega" needs people added to a case, which no surface in this slice does yet. The masking is covered by `packages/core/tests/access/view.test.ts`._

## Commands
- [x] `pnpm db:migrate:test && pnpm test` with the Neon test branch vars set → `apps/web/tests/features/cases/actions.int.test.ts` passes: teacher report under RLS, double submit, inbox picks, references, forged move, note atomicity, repeated close, second school → AC-1, AC-2, AC-3, AC-9, AC-10, AC-14, AC-16
- [x] `pnpm e2e` → `case-editing.spec.ts` passes (fields, due date reason, description by the reporter, cancel and reopen, the two session stale save) → AC-9, AC-11, AC-12, AC-13, AC-14
- [x] `pnpm e2e` → `core-loop.spec.ts` passes (the whole thread plus the second school), the shell and pattern specs pass with Innboks as the first nav item, and the axe run covers `/s/<slug>/innboks` and `/s/<slug>/meld-avvik` at 390px and 1280px, light and dark → AC-8, AC-15, AC-16

### Milestone 4
- [x] `pnpm e2e --grep sak` → the axe and layout run covers `/s/<slug>/sak/AVV-1` (a case the worker's faglig leder reports in a school of its own): no violations at 390px and 1280px, light and dark, no sideways scroll at 320px and 390px, also with text spacing, and it survives 200 percent zoom → AC-15
- [x] `pnpm test apps/web/tests/features/cases/labels.test.ts` → every registered type, step and section has its Paraglide words → AC-15
- [x] `pnpm db:migrate:test && pnpm test apps/web/tests/features/cases/actions.int.test.ts` → 16 pass, the new ones being: a teacher gets no owner options and their forged severity, owner and due writes answer `forbidden` with nothing written; an owner who is not active answers `owner_not_active`; an empty change writes nothing, two fields write two events, and moving or clearing a set due date needs a reason; a stale field save answers with the newer lines and names, keeps the other change, and the second save goes through; the same for the description; a stale move answers `stale`, and a repeated note id writes one note; a closed case offers only reopen, cancel and reopen need a reason, and a cancelled case refuses field saves with `case_frozen` → AC-2, AC-10, AC-11, AC-12, AC-13, AC-14
- [x] `pnpm e2e` → the whole suite passes, with the shared leader's Innboks still empty for the shell tests → AC-15

## Acceptance-criteria coverage
- AC-1: report steps, teacher report integration test · AC-2: empty submit, double submit · AC-3: inbox steps, inbox scope · AC-5: inbox row step (badges beyond "Nytt" and "Under behandling" come with milestone 2) · AC-6: empty inbox after close · AC-8: landing and nav · AC-9: case page, references · AC-10: start and close with a note, repeated close, note id · AC-14: teacher view, forged move · AC-16: the whole thread and the second school
- AC-4: groups and ranking steps (milestone 2) · AC-7: pill, dot and count steps (milestone 2)
- AC-11: cancel and reopen steps (milestone 3) · AC-12: field, due date reason and owner steps (milestone 3) · AC-13: two session stale steps (milestone 3) · AC-9: description, event lines and "Vis eldre" (milestone 3) · AC-14: reporter view and forged field write (milestone 3)
- AC-15: the case page in the axe and layout run, the labels test, keyboard and wording steps (milestone 4) · AC-2, AC-10, AC-13, AC-14: closed out by the milestone 4 integration tests (note replay, stale fields, description and moves, forged field writes) · AC-11, AC-12: also proved on the app role (milestone 4)
