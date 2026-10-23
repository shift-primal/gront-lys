# 0032 verify: how to check each milestone

Run these against `pnpm dev` with the demo seed ([spec 0017](../0017-demo-seed.md)), signed in as each role, at 390px and 1280px, in light and dark. The automated part is `pnpm test` and `pnpm e2e`; the rest is by eye against [the prototype](../../design/sanntid/prototype.html).

## Every milestone

- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm e2e` pass; no test was loosened.
- The four named checks pass on every route (AC-26).
- `/impeccable audit`, `critique` and `polish` on the milestone's pages; no P0 or P1 left open.
- Keyboard only: every new control reachable, a visible ring that follows its shape, Escape closes menus and sheets, focus returns (AC-20, AC-27).
- Reduced motion on: nothing moves (AC-21).

## M1

- Tokens: `contrast.test.ts` lists the new pairs; no `--c-nav-current-bg`, `--fs-stat` or Public Sans left (AC-1, AC-2).
- Header on every signed in page: mark, wordmark, school and role, account menu with a working theme switch (AC-4, AC-5).
- Each role: the sidebar groups and the five tabs match AC-6 to AC-8; the current item is an outline, never a fill with a bar.
- I dag as the leader in each band state (make one case overdue, one due tomorrow, close them all): the band's word, sentence and counts match; the I dag count equals the rows in Neste (AC-9, AC-10).
- `/innboks` and `/s/<slug>` land on `/i-dag` (AC-23).

## M2

- Saker as leader, teacher and office: the same cases each role saw in the old five lists, no more; chips per role; Filtrer counts; "Vis flere" focus (AC-14).
- Open a case from I dag and from Saker on desktop: both land on `/saker/<ref>` (with `fra=i-dag` from I dag), the right list beside it, outline on the open row, the hint when none is open, a reload keeps both; a missing and a hidden reference read the same; an open edit asks before you leave (AC-16).
- Walk a TEA case to closed: the route advances, the sticky bar on a phone, the row folds out of Neste (AC-17, AC-18, AC-21).
- Each Meld form: only required fields visible, "Flere detaljer" opens on an error, the receipt band (AC-19, AC-20).
- Every old address in AC-23 with a filter lands on the mapped new one.

## M3

- Every school page in the row pattern or `Panel`; the matrices still compare across columns and stack on a phone (AC-11, AC-24).
- The teacher card beside Lærere on desktop (AC-16, AC-17).
- Phone test with the faglig leder in training; findings filed or fixed.

Steps added by `/develop` for M3 (2026-10-22):

- [ ] As the faglig leder at 1280px, open `/s/<slug>/laerere`, set Filtrer to Vikar and a class, open a row: the card sits beside the list, the row has the inset outline and `aria-current`, the URL keeps `status` and `klasse`, and "Lærere" stays the current tab and nav item. → AC-16
- [ ] With a card open, change the search or the filter: the card stays open; "Neste side" keeps it open too. → AC-16
- [ ] `/laerere` with nothing open shows "Velg en lærer for å se kortet her."; `/laerere/<unknown id>` shows "Fant ikke lærerkortet" in the right pane with the list beside it. → AC-16
- [ ] At 390px the card replaces the list, with a back link to Lærere that keeps the search. → AC-16
- [ ] As a teacher, `/laerere` is not found, `/laerere/<own id>` and Mitt kort show the card alone, with no back link. → AC-16
- [ ] The card has initials, name as `h1`, status chip, facts strip (Rolle, Klasser, Regodkjenning, the last only for the leader and the person), then every section as a closed fold; a readiness board link (`#kompetanse`, `#godkjenning`) opens that fold and scrolls to it. Editing a section and then clicking another row asks first. → AC-17, AC-16
- [ ] Klasser and Godkjenninger are full pages; their tables have capital headers and hairlines, and stack as edge to edge blocks at 390px with no sideways scroll. → AC-11, AC-27
- [ ] Årsplan (leader): the chips Linjer, Gjennomført, Forsinket and Ikke gjennomført show their counts and filter the lines, pressed while on; the lock date and method sit in a Panel; each teacher's lines are hairline rows under their name; "Uten linje" are rows with "Legg til linje". Min plan (teacher) has the same shapes. → AC-11, AC-24
- [ ] Personer: rows with initials, role and status in words, the invite's expiry under it, and the actions behind one menu button named "Valg for <name>". → AC-11
- [ ] Logg: one row per entry (what, then time and who, then "Gjelder:" with its link); filters and "Nyere"/"Eldre" work as before; the reads show only with "Vis innsyn" (spec 0016). → AC-11
- [ ] Skoleinformasjon and Konto (with `/konto/to-trinn`): section blocks one after another; Konto's sessions and account events are rows; "Logg ut" on another session still works. → AC-24
- [ ] `/meld/hospitering` as the faglig leder, kind "Faglig leders": the deputy who comes along sits behind "Flere detaljer", which opens by itself when a deputy is chosen. → AC-20
- [ ] Every page above in light and dark, at 390px and 1280px, with axe clean. → AC-27

## M4

- Sign in, admin and public pages in the new look; public pages have no tab bar (AC-24).
- `pnpm email:preview`: every template in the new layout, light, the button in the primary colour (AC-25).
- No import of `Card`, `StatTile` or `IconTile` remains; `design.md`, the handoff README, `screens.md` and `PRODUCT.md` updated (AC-28).
- A manual `Check` run passes before the promote.

Steps added by `/develop` for M4 (2026-10-22):

- [ ] Signed out, `/` at 390px and 1280px, light and dark: the header band with the mark, a public size title, what Grønt Lys covers as rows with icons, then "For hvem", "Skolens data" and "Ta kontakt" as hairline blocks; no tab bar. → AC-24
- [ ] `/personvern`, `/vilkar`, `/databehandleravtale`: the public title, the text as sections, the processor table stacked at 390px with no sideways scroll. → AC-24, AC-27
- [ ] `/logg-inn`, the two step code, `/glemt-passord`, `/tilbakestill-passord`, `/invitasjon`: the form in a `Panel`, "Glemt passordet?" as a link under it, a link styled as a button with no underline. → AC-24
- [ ] `/velg-skole` with two schools: one row per school with the role and the access chip, each opening that school's I dag. → AC-11
- [ ] `/admin` as a system admin: school rows with address, org number, the leader's state named ("Faglig leder: Invitert · …"), the status chip, and "Avtale mangler" where the agreement is missing; 50 a page. → AC-11
- [ ] `/admin/skoler/<id>`: a back link, the name as `h1` with the status chip, a facts strip (Adresse, Organisasjonsnummer), then Navn, Databehandleravtale, Faglig leder and Drift as blocks. `/admin/skoler/ny`: the agreement behind "Flere detaljer", which opens by itself on a value or an error. → AC-17, AC-20, AC-24
- [ ] `pnpm email:preview`: every template has the pale header band with the mark and "Grønt Lys", white body, one green button, the link written out, light only; the HTML loads no image. → AC-25, AC-4
- [ ] On a record, open Historikk, then save any section: Historikk stays open. → AC-17
- [ ] `grep -r "ui/card\|stat-tile\|icon-tile" apps packages` finds nothing. → AC-1, AC-11
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm e2e` pass; a manual `Check` run passes before the promote. → AC-27

## After the critique of 2026-10-23

- [x] A TEA case at Meldt with no assessment: the primary action is "Skriv vurderingen"; it opens "Vurdering av meldingen" first among the folds with focus in its first field; "Start undersøkelsen" sits among the secondary buttons, and after the save it is the primary action again. → AC-17
- [x] The record's chip says the step state (Nytt, Under behandling, Til kontroll, Lukket), never Forfalt or Snart frist; a hospitering at "Gjennomført, skrives" reads its date in the facts strip and on its row, never late. → AC-17, AC-13
- [x] I dag with nothing overdue or soon: the counts line reads "Venter på deg n", equal to the Neste heading; with a deadline it reads "… · Andre n"; zero counts are left out. → AC-9
- [x] At 1280px with a short list and record open: the hairline between the panes runs to the bottom of the screen, and the open row sits on the page's ground with the green outline. → AC-16

## After the polish of the other roles (2026-10-23)

- [x] At 390px, Mitt kort and an admin school's facts strip put the first fact on its own row with the rest under it, no word broken; a TEA record's Frist, Ansvarlig, Steg stays one row. → AC-17
- [x] As office, the sidebar and Meny show Møter under Saker with no "Plan og folk" label (`nav.test.ts`). → AC-6
- [x] As a teacher, `/s/<slug>/laerere` shows "Fant ikke siden" inside the school's header and nav, with "Til I dag"; an unknown school shows the plain not found page. → AC-5
