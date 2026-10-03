# Verify: Core loop, first case through the inbox · spec 0007 · updated 2026-10-03
_Steps derived from spec 0007 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Milestones 1 (the thin thread) and 2 (the full report form and the designed inbox) so far; later milestones append their steps._

## UI / manual
- [ ] As a teacher, open `/s/<slug>/meld-avvik`, fill "Kort tittel" and "Hva skjedde?", press "Meld avvik" → you land on `/s/<slug>/sak/AVV-<n>`, the toast says "Avvik AVV-<n> er meldt", and both fields showed the hint "Skriv elev-ID, ikke navn." → AC-1
- [ ] Press "Meld avvik" with both fields empty → each field shows "Fyll ut dette feltet." and no case is made → AC-2
- [ ] As the teacher, look at the new case → "Saken er meldt, og faglig leder følger den opp.", no "Start behandling" button, description and timeline visible → AC-9, AC-14
- [ ] As the faglig leder, open `/s/<slug>` → you land on `/s/<slug>/innboks`; the nav shows Innboks and Meld avvik, no Oversikt → AC-8
- [ ] The report sits under "Venter på deg" with "Avvik · Hele skolen", the title as a link, "Meldt av {navn} i dag kl. HH.MM. Venter på din vurdering.", the badge "Nytt" and a "Vurder" button named "Vurder: {tittel}" → AC-3, AC-5
- [ ] Press "Vurder" → the case page, document title "Sak AVV-<n>", breadcrumb back to Innboks, kind chip "Avvik", badge "Nytt", "Hva det gjelder", "Ansvar og frist", "Neste steg" with "Start behandling" and "Lukk uten behandling", and "Historikk" newest first → AC-9, AC-10
- [ ] "Start behandling" with a note → the timeline shows "Flyttet saken til Under behandling", then above it "Notat: …"; the toast confirms → AC-10
- [ ] Back in Innboks → the item sits under "Planlagt" with "Under behandling siden …" and a "Behandle" button → AC-3, AC-5
- [ ] "Lukk saken" → the dialog says "Når du bekrefter, er saken ferdig og flyttes ut av innboksen. Den lagres i historikken."; after confirming, the badge is "Lukket", the timeline shows "Lukket saken", and Innboks shows "Ingen saker her" with a "Meld avvik" button → AC-6, AC-10, AC-16
- [ ] Open `/s/<slug>/sak/avv-<n>` (lower case) → the same case; open `AVV-0<n>`, `AVV-1e3`, `AVV-99999999999`, `XYZ-1` → each shows "Fant ikke siden", never an error page → AC-9
- [ ] As the faglig leder of a second school → their Innboks is empty, and both `/s/<their slug>/sak/AVV-<n>` and `/s/<first slug>/sak/AVV-<n>` show "Fant ikke siden" → AC-16

### Milestone 2
- [ ] On Meld avvik, "Hvor alvorlig er det?" offers Ikke satt, Lav, Middels, Høy and Kritisk, and "Klasse" offers Hele skolen plus the licence classes in their own order; a report with Høy and Klasse B shows "Alvorlighet Høy" and "Klasse B" on the case, and "Avvik · Klasse B" in the inbox → AC-1, AC-5
- [ ] Send a forged report with a class code that does not exist → it answers an error and writes nothing → AC-1, AC-2
- [ ] Give cases due dates (set them on the owner connection until milestone 3): yesterday, today, in 7 days, in 8 days, none → "Forfalt for 1 dag" under Forfalt, "Frist i dag" and "Frist {dato}" under Snart frist, the 8 day one and the undated new one under Venter på deg; groups appear only when they have items, in the order Forfalt, Snart frist, Venter på deg, Planlagt → AC-4, AC-5
- [ ] Within a group: kritisk before høy before middels before lav before no severity, then the earliest due date, then the newest case → AC-4
- [ ] As a deputy lead, a new case in your area that the faglig leder owns reads "Meldt av {navn} {når}. Ingen har tatt den ennå."; your own report never shows → AC-3, AC-5
- [ ] With one item, the sidebar shows "1" in a pill beside Innboks and screen readers hear "Innboks, 1 sak"; at 390px the Innboks tab shows a dot with the number; after closing the last case the pill and dot are gone without a reload → AC-7
- [ ] With the sidebar collapsed, Innboks shows a small dot and keeps the count in its name → AC-7
- [ ] Every inbox has a "Meld avvik" button in its header, and the empty inbox has one too → AC-6

## Value sourcing
- [ ] Reporter: the timeline's "Meldte avviket" line and "Meldt av" name the member who reported, never the viewer → reporter from `scope.memberId`
- [ ] Owner: in a school with an active faglig leder, "Ansvarlig" is the leader; in a school without one, it is the reporter → owner from the type's default
- [ ] Case id: double click "Meld avvik" (or replay the same request) → one case, and both answers point at it; a second report from the page after success is a new case → case id from the browser
- [ ] Inbox scope: a teacher's own report never shows in their own inbox; a deputy lead sees new cases they may read but did not report; RLS hides cases they may not read → `listInboxCases` with `includeNewUnowned`
- [ ] Now: report a case at 23.59 and look at it after 00.01 Oslo time → the reason reads "i går kl. 23.59" (not "i dag"), with the server set to UTC → now from the server clock, words in Europe/Oslo
- [ ] Viewer: as the faglig leder the reason reads "Venter på din vurdering"; as a deputy lead on a case they do not own it reads "Ingen har tatt den ennå" → viewer from `scope.memberId` and `scope.role`
- [ ] Case page: `AVV-<n>` resolves through type and number, and a case the viewer may not read is the same not found as an unknown one → `parseReference` then `findCaseByReference`
- [ ] Timeline order: newest first, at most 50 lines → `readCase` with `newestFirst` and `limit: 50`
- [ ] Names: only the reporter, owner and actors on screen get names; a member without a name shows "Tidligere medlem"; a teacher who reads a case sees others as "en kollega" where the type hides people → names only for shown ids
- [ ] Reported when: "Meldt av" uses the time of the `created` event → the created event
- [ ] Stale: open the case in two tabs, start handling in one, then "Lukk uten behandling" in the other → "Noen andre har endret saken mens du skrev.", and a second try goes through → `expectedVersion` and `seenEventId` from the loaded page
- [ ] Class options: the classes on Meld avvik are the `licence_class` rows in `sort_order`, label as shown → class options from `licence_class`
- [ ] Count: the pill always equals the number of items Innboks lists, for a faglig leder, a deputy lead and a teacher → count from the same rule as the list
- [ ] Note id: double click the confirm button in "Start behandling" with a note → one note on the timeline → note id made when the dialog opens

## Commands
- [ ] `pnpm db:migrate:test && pnpm test` with the Neon test branch vars set → `apps/web/tests/features/cases/actions.int.test.ts` passes: teacher report under RLS, double submit, inbox picks, references, forged move, note atomicity, repeated close, second school → AC-1, AC-2, AC-3, AC-9, AC-10, AC-14, AC-16
- [ ] `pnpm e2e` → `core-loop.spec.ts` passes (the whole thread plus the second school), the shell and pattern specs pass with Innboks as the first nav item, and the axe run covers `/s/<slug>/innboks` and `/s/<slug>/meld-avvik` at 390px and 1280px, light and dark → AC-8, AC-15, AC-16

## Acceptance-criteria coverage
- AC-1: report steps, teacher report integration test · AC-2: empty submit, double submit · AC-3: inbox steps, inbox scope · AC-5: inbox row step (badges beyond "Nytt" and "Under behandling" come with milestone 2) · AC-6: empty inbox after close · AC-8: landing and nav · AC-9: case page, references · AC-10: start and close with a note, repeated close, note id · AC-14: teacher view, forged move · AC-16: the whole thread and the second school
- AC-4: groups and ranking steps (milestone 2) · AC-7: pill, dot and count steps (milestone 2)
- Owed by later milestones: AC-11 (cancel and reopen), AC-12 (Ansvar og frist editing), AC-13 (stale answer with newer lines), AC-15 (the case page route in the axe run)
