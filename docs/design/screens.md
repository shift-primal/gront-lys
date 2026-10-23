# Screens and routes

Every screen of the Sanntid build ([spec 0032](../specs/0032-ui-rework-sanntid/index.md)) and the route it lives at. The look and the rules are in [design.md](../../design.md); the visual target is the [prototype](sanntid/prototype.html). The 2026-10 handoff in [handoff/](handoff/README.md) is history: its copy, screen inventory and GDPR rules still hold, its look does not.

Each route is in `apps/web/e2e/routes.ts`, so the axe run and the four named checks of `sanntid.spec.ts` visit it at 390px and 1280px in light and dark. A new page adds its route there and, inside a school, its entry to `apps/web/src/features/shell/nav.ts` in the same change.

## Inside a school

Every route sits under `/s/<slug>/`, in the `AppShell`: the header band, the grouped sidebar from 1024px, the tab bar by role below it.

| Screen | Route | Shape | Who |
|---|---|---|---|
| I dag | `i-dag` | status band, Neste rows, Senere fold | everyone |
| Saker | `saker` (`type`, `status`, `owner`, `class`, `after`) | kind chips, Filtrer sheet, rows, "Vis flere" | everyone, kinds by role |
| A case | `saker/<ref>` (`fra=i-dag` or `moter`) | record beside its list from 1024px: head, facts strip, route line, one action, folds | whoever may see it |
| Meld | `meld` | "Hva har skjedd?" rows | everyone, kinds by role |
| Meld forms | `meld/avvik`, `meld/tea`, `meld/tiltak`, `meld/hospitering`, `meld/mote` (`fra`, `vedtak`, `laerer`) | required fields, "Flere detaljer", receipt band | by create permission |
| Møter | `moter` (`fane`, filters in the sheet) | Kommende and Tidligere tabs, rows | everyone |
| Årsplan, Min plan | `arsplan` (`ar`, `laerer`, `status`) | lock date panel, count chips, rows under each teacher | all but office |
| Lærere | `laerere` (`sok`, `status`, `klasse`, `sorter`) | rows, Filtrer sheet | faglig leder |
| A teacher card | `laerere/<memberId>`, and `mitt-laererkort` | record shape beside the list from 1024px, every section a closed fold | the leader on any card, a teacher or deputy on their own |
| Klasser, Godkjenninger | `laerere/klasser`, `laerere/godkjenninger` | full page matrices (`Table`) | faglig leder |
| Personer | `personer` | rows, one menu per person | faglig leder |
| Skoleinformasjon | `skole` | section blocks | faglig leder |
| Logg | `logg` (`person`, `omrade`, `fra`, `til`, `side`) | rows, "Nyere" and "Eldre" | faglig leder |
| Meny | `meny` | the role's groups as rows, plus Konto | phone, everyone |

Old addresses only redirect, on the server, with their search params mapped (spec 0032, AC-23): `innboks` and the school root to `i-dag`; `avvik`, `tea-avvik`, `tiltak`, `hospitering` to `saker?type=…`; `sak/<ref>` to `saker/<ref>`; `meld-avvik` and the `*/ny` forms to `meld/<kind>`. Their removal is [#202](https://github.com/shift-primal/gront-lys-app/issues/202).

## Outside a school

In the `PageFrame`: the same header band with the mark and the wordmark, no tab bar, and the footer with the legal links.

| Screen | Route | Shape |
|---|---|---|
| Landing | `/` (signed out) | public title, what it covers as rows, section blocks |
| Personvern, Vilkår, Databehandleravtale | `/personvern`, `/vilkar`, `/databehandleravtale` | public title, the text as sections, tables of fact |
| Logg inn, two step code | `/logg-inn` | a `Panel` with the form |
| Glemt passord, Nytt passord | `/glemt-passord`, `/tilbakestill-passord` | a `Panel` with the form |
| Invitasjon | `/invitasjon` | a `Panel` with the password form, or "Godta" |
| Bekreft e-post | `/bekreft-epost` | one result line |
| Velg skole | `/velg-skole` | rows, one per school |
| Ingen skole | `/ingen-skole` | one line, Logg ut and Konto |
| Konto, two step setup | `/konto`, `/konto/to-trinn` | section blocks, sessions and events as rows |
| Administrasjon | `/admin` (`side`) | school rows, 50 a page |
| Ny skole | `/admin/skoler/ny` | form, the agreement behind "Flere detaljer" |
| A school | `/admin/skoler/<id>` | record shape: name and status, facts strip, section blocks |
| Stilguide | `/styleguide` | every component in every state, development only |

## Emails

Every template in `packages/email` has the same frame (spec 0032, AC-25): a band in the header colour with the mark and "Grønt Lys", the text on white, one button in the primary colour, the link written out, light only. `pnpm email:preview` shows them all.

## Not built yet

Rutiner (#31) and Rapporter og arkiv (#33) from the handoff wait on their scope features; they take the row pattern and the record shape when they come. A "Klar for tilsyn" view goes with [#147](https://github.com/shift-primal/gront-lys-app/issues/147), and search across Saker is [#138](https://github.com/shift-primal/gront-lys-app/issues/138).
