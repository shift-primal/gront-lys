# 0032 rationale: UI rework (Sanntid)

## Context

The app works, but it looks and reads like an interchangeable admin shell. An Impeccable critique on 2026-10-22 scored it 23 of 40: no school level status on the first screen, "green light" absent from a product named for it, one case model shown as five menu entries, a flat 13 item leader menu, a tab bar that is just the first four menu items, about nine filter controls before the first row of a list on a phone, and a case page whose next action sits some 1300px down on a phone. The look came from a 2026-10 designer handoff applied on top of [spec 0005](../0005-design-system-ui-foundation/index.md).

The faglig leder opens the tool between lessons, often on a phone in the car. They need to know in one glance whether the school is in order and what is next, and to report something in under a minute. Inspection is the moment of truth, so everything must also read as a sober record.

Forces: no school uses the product yet, so this is the cheapest moment to change addresses and the look; the release ([#130](https://github.com/shift-primal/gront-lys-app/issues/130)) waits on it by the user's choice ("all of it first"); one builder; `packages/ui` and the `no-restyle` lint mean a look settled in tokens and components spreads to every page; WCAG 2.1 AA, light and dark, 390px and desktop are non negotiable; the strict CSP rules out third party fonts and scripts.

## Options considered

### Option 1: rework in place to Sanntid, end to end milestones (chosen)

New tokens and components in `packages/ui`, a regrouped shell, the five case lists merged into one, four pull requests that each finish a thin slice through every layer.

**Pros**: one system settled once; every milestone visible on real pages, so token mistakes surface in M1; addresses can change now at no cost to users.
**Cons**: staging looks mixed between milestones; production waits for all four; many files change.

### Option 2: restyle only, keep the information architecture

Apply new tokens and components, keep the five lists, the flat menu and the routes.

**Pros**: less routing work, no redirects, smaller pull requests.
**Cons**: leaves the critique's three P1 findings (no status, flat menu, case page length) unsolved; a later IA change would rework the same pages twice.

### Option 3: a parallel token set and page by page switch

Add the new tokens beside the old, move pages one at a time, delete the old set last.

**Pros**: every page looks whole at every step.
**Cons**: two systems, two sets of contrast pairs and literal tests to keep in step; drift between pages is exactly what the rework removes.

### Option 4: layer by layer milestones

M1 tokens and type, M2 components, M3 shell and core loop, M4 the rest (the first plan).

**Pros**: clean diffs per layer.
**Cons**: nothing is seen on a real page until M3, so a wrong token or component contract is found late; it goes against the project's Tracer Bullet approach.

## Rationale

Option 1 is the only one that fixes what the critique and the user named while the product has no users to disturb. Settling the look once in tokens and components, and the structure once in `nav.ts` and the routes, is what stops page by page drift and keeps the `no-restyle` lint meaningful. Slicing by end to end milestones (Option 1 over Option 4) puts the riskiest guesses (the palette, the row pattern, the band) on a real page in the first pull request.

The direction itself came out of a long prototype loop with the user (below). What the user liked is v8's light, square base; what they called "unpolished" was missing finish, not a missing idea. So this spec defines the finish as tokens (a type scale with clear steps, three elevation levels, tinted neutrals, one spacing rhythm, three motion durations) rather than adding a new metaphor.

The main colour was the last call. Navy kept green free for status, which is the safer rule; the user tried green `#007450` in the prototype, liked it in light, and asked that green stay on accents only (so dark surfaces turned neutral charcoal). Green fits a product named "green light", and the spec keeps the risk in check: status green is a different shade, status always carries an icon and a word, and the focus ring stays blue so it never vanishes against a green button.

Single Saker list over five: every kind already shares one spine and one visibility function ([spec 0003](../0003-case-model/index.md), [spec 0004](../0004-permission-model/index.md)), so one query (`listSaker`) is simpler than keeping five in step. For the split view, one record address under `/saker` with a `fra` param beat a nested record route under each list: it keeps one canonical link per case for emails and one not found pane, with the same reload behaviour. Route redirects with mapped search params keep links in already sent emails working.

## Evidence: prototype history and user feedback

- **Critique (2026-10-22)**: `.impeccable/critique/2026-10-22T06-48-25Z__apps-web.md`, 23 of 40, three P1 findings as in Context.
- **Directions**: three explored (warm and plain, precise record, a mix), all anchored on the school status as a "green light". Sanntid (real time departures) chosen after one reroll.
- **v1**: "too generic SaaS (rounding, feel) and too much at once". v3 answered with square rows edge to edge, 4px badges, 6px controls, a status band, the route line, progressive disclosure.
- **v4**: the user locked the direction ("lets go with this"). The Meld tab stays a round button rising out of the tab bar.
- **v7**: rejected as "terrible": too dark and heavy, condensed type, too loud, and the departure board metaphor itself (navy board fields, signage yellow, Barlow Condensed, a 104px countdown hero, a live clock). None of that returns.
- **v8**: back to v4's light look plus desktop split and the Årsplan, Lærere, teacher card and Meny screens. The user likes this base.
- **v9 (2026-10-22)**: this spec's answers applied; feedback taken: the current item as a rounded fill with a bar on its edge is "AI slop" (now an outline); the navy header was too dark in both themes (now a light band); the Meld button was too dark in light; then green as the main colour, with neutral dark surfaces. Saved as [docs/design/sanntid/prototype.html](../../design/sanntid/prototype.html).
- **The user's four named checks** (from the prototype): the header carries the Grønt Lys brand, not a plain bar; text in a filled strip never touches the fill's edge; the route line's first and last stops line up with the content edges; the focus ring follows the control's shape and fields have room before the next control. They are AC-26.
- **Logo**: four options drawn (Én linse, Signal, Linse i ramme, Ordmerke med linse); A chosen because it still reads at 16px.
- **Contrast**: every pair in [0032-tokens.md](0032-tokens.md) was computed with the WCAG formula before the prototypes were published.
- **Cross check (2026-10-22, a second model)**: found 19 load bearing gaps against the existing code (band counting, undated items, the nav count's SQL, the Innboks plan line, backfilled TEA, meeting dates, old status and filter values, the Tiltak "Gjelder meg" default, closed sort, dropped filters and prefills, the receipt link, hidden after move, unsaved edits in the split, the Lærere layout, the primary action source, the problem report dialog, the `listCases` name clash, Møter tabs) and six soundness points; all fixes applied as recommended.
- **Not done yet**: a phone test with the faglig leder in training (build plan step 17).

## Decisions taken in the interview (2026-10-22)

One `/saker` with the kind as a filter (old lists redirect); Møter both a Saker filter and its own page; I dag at `/i-dag`; nested child routes for the split (later narrowed to one record address, `/saker/$reference?fra=`, after the cross check); `/meld` plus `/meld/<kind>`; tab bar by role; the prototype's menu groups; the tilsyn view out of scope; every surface reworked, emails redesigned light only; kind hues away from status; header with the green lens; seven step Figtree scale; three elevation levels; CSS motion in three durations; Lucide stays; band from readiness plus deadlines; Neste and Senere by inbox group; countdown words near, number mid, date far; required fields first; controls 48 and 40px; Playwright checks for the four rules plus Impeccable per milestone; kind chips plus "Filtrer (n)"; a quiet empty pane; the account menu in the header; one Saker query (`listSaker`); 50 rows then "Vis flere"; the kind's own steps on the route line; a space only in the badge; `Card` to `Panel`; `StatTile` and `IconTile` retired; round avatars; `Section` as a hairline block; route redirects with filters kept; not found inside the pane; skeletons after 300ms; email header as a pale band; mark A; green main colour with neutral dark surfaces.

## Changes after the critique of 2026-10-23

- **The primary action writes the missing section.** A move whose section was unwritten opened a dialog that only refused it, at the busiest moment (a TEA case due tomorrow). Making the step's task the primary action, and putting its section first, removes that dead end; the move still sits one tap away. Rejected: hiding the move until the section is saved (the leader decides, checks only explain).
- **The chip says the step state.** design.md already said so; the M4 chip repeated the deadline the facts strip shows. A deadline now appears once on a record.
- **Held events read their date.** A hospitering or meeting is moved to its writing step only after its date, so a past date there is normal; red "Forfalt" on a finished observation blamed a person for nothing.
- **Band counts.** Zero counts are left out; "Andre" only beside the deadlines, so the band and the Neste heading never show two numbers for one thing.
- **Split view and full width.** The user's call: rows and panels never stop short of the column's edges, so `--width-page` is retired, the split fills the screen height, and the open row sinks to the record's level.

## Changes after the polish of the other roles (2026-10-23)

- **Facts strip rows on a phone.** At 390px a three cell strip broke "Faglig medansvarlig", "Trafikklærer" and "Organisasjonsnummer" mid word. Rows only when a word does not fit keep the short strips (most records) on one row. Rejected: smaller type in the cells (the first value is the point of the strip).
- **No group label over one entry.** Office saw "Plan og folk" over Møter alone. The rule folds any such group into the top group, so a new role or item cannot bring it back.
- **Not found inside the school.** A page outside the viewer's role showed the bare public shell, with the theme toggle where the avatar was, which read as being signed out.
