# Handoff: Grønt Lys, app shell and compliance screens

> **Superseded** by [spec 0032](../../specs/0032-ui-rework-sanntid/index.md) (the Sanntid rework, 2026-10). This is the designer's handoff as it arrived, kept as history. Its copy, screen inventory and GDPR rules still hold; its look (palette, shell, screens) does not. The rules live in [design.md](../../../design.md), the token values in `packages/ui/src/styles/tokens.css`, and the screens and their routes in [screens.md](../screens.md).

## Overview
Grønt Lys is a compliance tool for the faglig leder (professional lead) at Norwegian driving schools. This handoff covers:
- the new colour palette
- the app shell (sidebar, top bar, phone tab bar)
- the main screens: Oversikt, Innboks, Sak, Årsplan, Lærere, Avvik og oppfølging, Meld avvik, Rutiner, Rapporter og arkiv and Stilguide.

Target repo: `shift-primal/gront-lys-app` (TanStack Start + React 19, Tailwind v4, `@gront-lys/ui`, Paraglide i18n).

## About the design files
The files in `prototype/` are **design references built in HTML**. They show the intended look and behaviour. They are not production code to copy. Rebuild them in `apps/web` and `packages/ui` with the repo's existing patterns:
- Use `@gront-lys/ui` components, Tailwind token classes, feature folders under `src/features/<domain>/`, thin route files and server functions through `schoolInput` / `schoolHandler`.
- Put every visible string in Paraglide messages (`m.*`). Do not hard-code it.

Open `prototype/Gront Lys.dc.html` in a browser to click through the design. Use "Vis som" in the sidebar or menu to switch role. All data is made up (`prototype/gl-data.js`).

## Fidelity
**High fidelity.** Colours, type, spacing, states and copy are final. Match them with the existing components, and only add component variants where noted.

## Step 0: Palette (do this first)
Follow `PALETTE.md`:
1. Replace `packages/ui/src/styles/tokens.css` with `tokens.css`.
2. Add the four `--color-*-bd` lines to `@theme inline` in `base.css`.
3. Switch the Badge border classes to `border-*-bd`.

Brand values: primary `#4cbc9a`, warning `#fec64f`, danger `#fb6c58`.
- In light mode these three are fills and borders only. Text uses `--c-ok` `#1f7a60`, `--c-warning` `#8a5a00` and `--c-danger` `#b4321f`, so it passes AA.
- `--c-on-primary` is `#08261d` (dark text on teal buttons) in both themes.

## Variants to build
The prototype shows options. Unless the product owner says otherwise, build:
- **Oversikt: 1a** "Én stor status med tall". Alternatives: 1b (status per area, with charts) and 1c (prioritised list).
- **Innboks: 1d**, grouped by urgency. 1e (table) is the alternative.
- **Lærere: 1f**, the matrix. On a phone it becomes stacked cards. 1g (cards) is the alternative.

## Global rules
- A status always shows an **icon and a word**, never colour alone, because green is both the brand colour and "I orden". Use `Badge` with a tone:

  | Tone | Word | Icon |
  |---|---|---|
  | ok | I orden | Check |
  | warning | Snart frist | TriangleAlert |
  | danger | Forfalt | CircleAlert |
  | info | Venter på deg | Info |
  | neutral | Planlagt | Circle |

- **Flat cards:** `Card` with a 1px `border-border` and `rounded-card` (10px). Use shadows only on Menu/Toast (`shadow-popover`) and Dialog/Drawer (`shadow-dialog`).
- **Controls:** `min-h-control`, which is 44px on a phone and 36px from 768px. Focus ring is 2px `--c-focus` with a 2px offset (already in base.css).
- **Editing:** pages are made of `Section`s (Rediger → Lagre / Avbryt), one save each. The saved state shows "Lagret" with a check icon, next to the Rediger button.
- **Phone tables:** below 768px, every table becomes a stacked card list. Every screen must work at 390px wide.
- **GDPR:** students appear only as an elev-ID (for example `E-4821`). Free-text fields that could hold a name have the hint "Skriv elev-ID, ikke navn." No tracking cookies.
- **Copy:** Norwegian bokmål, plain words, no internal codes. Use the copy in the prototype as written.

## App shell (`features/shell/app-shell.tsx`, `nav.ts`, `nav-list.tsx`)
**Desktop (≥1024px)**
- Left sidebar, `w-sidebar` (256px), `bg-surface`, `border-r`. It can collapse to 72px, icons only, each with a tooltip and `aria-label`. Toggle at the bottom: "Skjul menyen" / "Vis hele menyen" with the PanelLeft icon.
- Brand row, 56px high:
  - logo: a 28px rounded square (radius 8) in `bg-primary` with a 10px white dot
  - "Grønt Lys" in 16px bold
  - the school name under it in 13px `text-muted`
- Nav items:
  - 40px high, radius 6, icon 20px, 15px text
  - current item: `bg-nav-current-bg`, weight 600, `aria-current="page"`
  - other items: `text-muted`, weight 500
  - Innboks shows a count pill: 13px, weight 600, `border-border`, `bg-bg`.
- **Top bar** (56px, `bg-surface`, `border-b`):
  - search field (max 420px, 36px high, `bg-bg`, Search icon inset). Placeholder "Søk etter sak, lærer eller rutine". Submitting goes to Innboks filtered by the query.
  - right side: theme toggle (36px icon button, Moon/Sun), then an avatar (34px circle, `bg-nav-current-bg`, initials 13px bold) with the name (14px, 600) and role (13px, muted).

**Phone (<1024px; the prototype shows 390px)**
- Top bar, 56px: logo, page title (17px bold, truncated), theme toggle (44px).
- **Bottom tab bar:** the first four nav items plus "Meny".
  - Each tab is 56px high: a 52×30 pill behind a 20px icon, 12px label under it.
  - Current tab: pill `bg-nav-current-bg`, weight 600.
  - Innboks shows a count dot: 20px, `bg-text`, `text-bg`.
- "Meny" opens the existing `Drawer` as a bottom sheet (radius 16 at the top), with:
  - every nav item (48px rows)
  - the user line, and the line "Grønt Lys bruker ingen sporingskapsler. Elever vises bare med elev-ID."

**Nav per role** (add each entry to `nav.ts` only when its route exists):

| Role | Nav items |
|---|---|
| Faglig leder | Oversikt, Innboks, Årsplan, Lærere, Avvik og oppfølging, Rutiner, Rapporter og arkiv |
| Faglig medansvarlig | Oversikt, Innboks, Årsplan, Lærere, Avvik og oppfølging, Rutiner |
| Trafikklærer | Innboks, Meld avvik, Min side |
| Kontor | Innboks, Meld avvik, Rutiner |

Stilguide stays out of the nav.

## Shared case model (`features/cases/`)
Every item that needs attention is one **case**:
- id, `ref` (for example `2026-041`), `kind`, `zone`, `area`, `title`
- `reason` (one sentence: why it is here)
- `tone`, `status` (short label, for example "Forfalt for 17 dager"), `action` (verb, for example "Registrer kurs")
- `owner`, `due`, `for` (roles that see it), `timeline[]`

Kinds: TEA-avvik, Avvik, Lærer, Veiledning, Hospitering, Rutine, Godkjenning, Klasse, Tiltak, Møte, Kurs.

Zones: `teachers`, `plan`, `dev`, `meet`, `routines`, `classes`.

**Overall status** is computed from the open cases a role can see:
- **danger** if any case is danger. Title "N saker er forfalt". Text "Skolen oppfyller ikke alle krav i dag. Start med sakene øverst i innboksen."
- **warning** if any case is warning. Title "N frister nærmer seg". Text "Skolen oppfyller kravene i dag. Noen frister kommer de neste 30 dagene."
- **ok** otherwise. Title "Alt er i orden". Text "Skolen oppfyller alle krav i dag."

The status of each area is the worst tone among its open cases (neutral counts as ok).

When a case is closed, everything derived from it updates: the inbox, Oversikt, the area cards, the teacher matrix cells and the årsplan cells. The case gets a timeline entry, and where noted, a PDF in the archive.

## Screens
All pages:
- H1 is 30px (26px on a phone), bold, line-height 1.25, letter-spacing -0.01em, with a muted lead under it. Use `PageHeader`.
- Page padding is the gutter. Content is capped at `max-w-page`.
- Vertical gap between blocks is 24px (20px on dense pages).

### Oversikt (`/`) – variant 1a
1. H1 "God morgen, {fornavn}". Lead "{Ukedag} {dato} · {skolenavn}".
2. **Status card** (Card, padding 20, flex-wrap, gap 16/24):
   - a 56px square icon tile (radius 12) in the tone's colours (bg, border and fg from the tone tokens)
   - the Badge with the tone word
   - the title, 24px bold
   - the text, muted
   - the primary button "Åpne innboksen →"
3. **Four stat tiles** (grid `repeat(auto-fit,minmax(150px,1fr))`, gap 16; 2 columns on a phone). Each tile is a button Card, padding 16/20:
   - a tone icon and label (14px, 600, tone colour)
   - the number (36px bold, tabular-nums)
   - a sub line (14px, muted)

   | Label | Sub line | Opens |
   |---|---|---|
   | Forfalt | Må ordnes nå | Innboks, filter Forfalt |
   | Snart frist | Innen 30 dager | Innboks, filter Snart frist |
   | Venter på deg | Nye saker og godkjenninger | Innboks, filter Venter på deg |
   | I orden | "av 54 krav" | Innboks, all cases |

4. Grid 2fr / 1fr (one column on a phone):
   - **"Gjør nå"**: the top 5 cases as inbox rows (below), with a "Se alle {n}" link button in the header.
   - **"Senere"**: an icon list of title and date.

Variant 1b replaces 2–4 with:
- a status line card
- six area cards, each a button: icon tile, name, chevron, Badge, the top case title or the ok line, and "N åpne saker"
- "Årsplan 2026" quarter progress bars (8px track `bg-border`, fill `bg-primary`)
- a bar chart "Avvik siste 12 måneder": stacked TEA bars (`bg-text`) and other deviations (`bg-border-control`), with a legend and an `aria-label` summary.

### Innboks (`/innboks`)
- H1 "Innboks". Lead "Alt som trenger oppmerksomhet, med det som haster mest øverst." Secondary button "Meld avvik" (Plus icon).
- **Filter chips:** `aria-pressed`, pill shape, `min-h-control`.
  - Chips: Alle, Forfalt, Snart frist, Venter på deg, Planlagt, each with its count. Hide a chip when its count is 0.
  - Pressed: `bg-nav-current-bg`, `border-primary`, weight 600, plus a check icon (so it is not colour alone).
- **Search:** the notice "Viser saker som inneholder «q»" with "Fjern søket".
- **Groups**, in order Forfalt, Snart frist, Venter på deg, Planlagt. Each group:
  - H2 (16px, 600, tone colour) with the tone icon and the count in muted.
  - A Card list of rows. Each row:
    - a 36px icon tile for the kind (radius 8, `bg-bg`, `border-border`)
    - meta "{kind} · {area}" (13px, muted)
    - the title as a button (16px, 600, underline on hover). It opens the case.
    - the reason (14px, muted)
    - on the right: the Badge and a secondary button with the action verb, `aria-label="{action}: {title}"`

    Rows flex-wrap, so on a phone the badge and button drop to a right-aligned second line.
- **Empty state:** "Ingen saker her" / "Alt du har ansvar for, er i orden." Use `EmptyState` with the ok icon.
- Routine cases open the routine confirm dialog directly. All other cases open the case page.

### Sak (`/sak/$id`)
- Breadcrumb: back link to where the case was opened from, then "/ Sak {ref}". Kind chip (neutral) and status Badge. H1 is the title.
- Grid 2fr / 1fr.
- **Main column:**
  - **TEA only**, a warning panel (`bg-warning-bg`, `border-warning-bd`):
    - Clock icon and "Dag 3 av 4: må meldes til Statens vegvesen" (600, `text-warning`)
    - four 8px segments; days used are filled `bg-warning-bd`
    - the line "Avviket ble oppdaget 29. september. Fristen er 3. oktober kl. 23.59."
  - Section "Hva det gjelder": a textarea for the description.
  - Section "Vurdering og notat":
    - empty state "Ingen notat ennå. Skriv hva du har vurdert og hva som skal skje."
    - field hint "Skriv elev-ID, ikke navn."
  - "Historikk": an ordered list with a 10px ring dot, "{når} · {hvem}" (14px, muted) and the text.
- **Side column:**
  - "Neste steg" card: the reason and the primary action button.
  - Section "Ansvar og frist":
    - read view: a list of Ansvarlig, Frist, Sak, Type, Gjelder and any extra facts
    - edit view: a Select for owner and a text field for the deadline
- **Action dialog** (`Dialog`; a step checklist where the case has one, an optional comment, "Avbryt" and the primary verb):
  - TEA: title "Registrer at avviket er meldt". Checklist "Avviket er meldt i TEA" and "Eleven har fått beskjed". Confirming archives the PDF "Avviksrapport, sak {ref} (TEA)".
  - Other cases: title is the case title. Text "Når du bekrefter, er saken ferdig og flyttes ut av innboksen. Den lagres i historikken."
  - Confirm is blocked until every step is checked, with the info line "Kryss av alle punktene før du bekrefter."
  - After confirming, a Toast and a return to the previous page.

### Årsplan (`/arsplan`)
- H1 "Årsplan 2026". Lead "Veiledning og kontroll av lærerne, og hva som er gjort." Neutral badge with the Lock icon: "Låst 31. januar".
- Two cards side by side:
  - "Fremdrift": "15 av 21 gjennomført" (28px bold), a 10px bar, and four quarter counts.
  - Section "Mål for året".
- Hint: "Velg en planlagt aktivitet for å registrere at den er gjennomført."
- **Table**, columns Lærer, 1.–4. kvartal:
  - Lærer column: avatar (32px initials) and a name link.
  - Each cell lists entry buttons: type (14px, 600), "· dato" in muted, and a small Badge.

    | Tone | Badge word |
    |---|---|
    | ok | Gjennomført |
    | neutral | Planlagt |
    | danger | Forfalt |
    | warning | Frist {dato} |

  - On a phone: one card per teacher, listing the entries.
- Clicking an entry:
  - with an open case: opens the case
  - planned: opens the dialog "Registrer {type} av {navn}"
  - done: shows a Toast

### Lærere (`/laerere`) – variant 1f
- H1 "Lærere". Lead "Klassegodkjenninger, kurs og frister for hver lærer." `Tabs`: Lærere | Klasser.
- **Matrix** (`Table`):
  - first column: avatar, name and "Klasse B, BE".
  - status columns: Klassegodkjenning, Oppfriskning, Helseattest, Førstehjelp, Veiledning 2026. Each cell holds a small Badge, for example "Forfalt 15. sep", "Utløper 1. nov", "Ikke krav" (neutral) or "BE venter" (info).
  - On a phone: a card per teacher with a list of label + Badge.
- **Klasser tab:** rows with:
  - a 48×36 class chip
  - "Klasse X", then "{n} lærere · Ansvarlig: {navn}"
  - a Badge ("I orden" / "Ikke bekreftet i TEA" / "Én godkjenning venter")
  - "Åpne sak" when there is one

### Lærer (`/laerere/$id`) and Min side (teacher role)
- Header: a 56px avatar (`bg-nav-current-bg`), H1 with the name (or "Min side"), the line "{tittel} · Ansatt siden {dato}", and the overall Badge.
- Grid 2fr / 1fr.
- **Main column**, three sections:
  - "Kurs og attester": each row shows a label, a value and a Badge. Edit with four text fields.
  - "Klassegodkjenninger": chips with a check icon. Edit with a checkbox grid of B, BE, B96, A, A2, C, CE, D. On Min side the teacher cannot edit this. Show "Faglig leder bekrefter klassegodkjenninger. Last opp kursbevis hvis noe mangler."
  - "Kontakt": E-post and Telefon.
- **Side column:**
  - "Status": the five checks with Badges, and an "Åpne sak" link where there is one.
  - "Veiledning 2026": the entries.

### Avvik og oppfølging (`/avvik`)
- H1, lead "Avvik, tiltak, lærermøter og hospitering.", primary button "Meld avvik". `Tabs`: Avvik, Tiltak, Møter, Hospitering.
- **Avvik tab:**
  - Info line: "TEA-avvik må meldes til Statens vegvesen innen fire dager etter at avviket ble oppdaget."
  - Chip groups: "Åpne (n) / Lukket (n)" and "Alle / TEA / Generelt".
  - Table: Sak, Hva skjedde (with "{gjelder} · {dato}" under it), Type, Fase, Status, Ansvarlig. Cards on a phone.
  - The "Avvik siste 12 måneder" chart.
- **Other tabs:** a list of title and meta, a Badge, and "Åpne" where there is an open case.

### Meld avvik (`/meld-avvik`)
- H1 "Meld avvik". Lead "Faglig leder får beskjed med en gang. Skriv elev-ID, ikke navn." Max width 640.
- The form card has:
  - **Type:** `RadioGroup` as two cards, "Generelt avvik / Noe gikk galt på skolen" and "TEA-avvik / Feil i registreringen i TEA".
    - Selected card: `border-primary`, `bg-nav-current-bg`.
    - When TEA is chosen, show the note "TEA-avvik må meldes til Statens vegvesen innen fire dager. Faglig leder gjør meldingen."
  - **"Hva skjedde?":** required.
    - Error: "Skriv kort hva som skjedde." in danger, with an icon, `aria-invalid`, and focus moves to the field.
  - **"Når skjedde det?":** default "I dag".
  - **"Gjelder (valgfritt)":** placeholder "E-4821 eller EV 40312", hint "Elev-ID eller kjøretøy. Ikke skriv navn."
  - Buttons "Send avvik" and "Avbryt".
- Submitting creates a new case for faglig leder and medansvarlig:
  - Generelt: info "Nytt".
  - TEA: warning "4 dager igjen".
  - Toast: "Avviket er sendt til faglig leder."

### Rutiner (`/rutiner`)
- H1, lead "Faste rutiner som må bekreftes. Hver bekreftelse lagres som PDF i arkivet."
- One list card. Each row:
  - the name (600)
  - "{hvor ofte} · {ansvarlig}" and the last confirmation, both muted
  - desktop only: a 12-month strip (`aria-hidden`; due months filled `bg-border-control`, the current month outlined `border-text`)
  - a Badge with "Neste frist {dato}" under it
  - "Bekreft": primary when the routine is due soon, otherwise secondary
- "Bekreft" opens a checklist dialog. Confirming:
  - sets the status to "Bekreftet i dag"
  - closes the linked case
  - archives "{rutine}, {måned}"
  - shows the Toast "Rutinen er bekreftet og arkivert."
- Section "Påminnelser" with two Selects: Når (3/7/14 dager før) and Hvordan.

### Rapporter og arkiv (`/rapporter`)
- H1. Lead "Lag rapporter som PDF. Det som er arkivert, kan ikke endres, og kan brukes som dokumentasjon ved tilsyn."
- **"Lag rapport":** a grid of four cards (Årsoppsummering 2026, Lærerstatus, Avvikslogg, Rutinelogg). Each has a File icon, a title, one line of text and "Lag PDF". It opens a confirm dialog and adds the report to the archive.
- **"Arkiv · N dokumenter":**
  - Year chips (Alle år / 2026 / 2025) and a type Select.
  - Table: Dokument, Type, Arkivert, Av, Størrelse, and "Last ned" (ghost button with the Download icon).
  - On a phone: rows with a 44px download icon button.

### Stilguide (`/styleguide`, extend the existing page)
Add:
- token swatches showing the new values
- the five status Badges, with the line "Status vises alltid med ikon og ord. Grønt er både merkevarefarge og «i orden», så farge alene betyr aldri noe."
- the type scale
- buttons: primary, secondary, ghost, danger, disabled, and the focus ring
- form fields, including the error state
- a Section demo
- the three surface levels
- the icon grid

## Interactions and state
- **Section:** use the existing `Section` (reading → editing → saving → saved, with stale and error handling).
- **Dialogs:** focus the first control on open, Escape closes, and focus returns to the trigger. Use `Dialog`, which handles this.
- **Toast:** the existing `ToastRegion`. It sits bottom centre, above the phone tab bar.
- **Theme:** the existing `ThemeMenu` and cookie. The prototype uses a simple toggle, but keep the menu (system, light, dark).
- **Motion:** none beyond 150ms ease on hover and colour.
- **Server state:** cases, the plan, teachers, routines and documents come from server functions per school, with permissions checked through `can`. Closing a case, confirming a routine and generating a PDF are writes that return the updated case list, so the overall status updates right away.

## Design tokens
See `tokens.css` for the full set. Key values:

| Token | Value |
|---|---|
| Type | Public Sans; 13 / 14 / 16 / 18 / 20 / 24 / 30 px; weights 400 / 500 / 600 / 700; line-height 1.5 body, 1.25 headings |
| Radius | 6px controls, 10px cards, 12px status icon tile, 999px chips and pills |
| Spacing | 4px base; card padding 20 (16 on a phone); gutter 16 / 24 / 32 |
| Shadows | popover `0 4px 12px #0f1a1626`, dialog `0 12px 32px #0f1a1640` (dark: `#00000099` / `#000000b3`) |

## Assets
- Icons are Lucide (already in `@gront-lys/ui/icons`): House, Inbox, Calendar, Users, Flag, ListChecks, FileText, Archive, LayoutGrid, Search, Moon, Sun, Menu, X, ChevronLeft, ChevronRight, Plus, Clock, Download, Eye, ShieldCheck, ArrowRight, User, MessageSquare, Lock, PanelLeft, plus the five status icons.
- No images. The logo is a CSS mark (a teal square with a white dot). Replace it with the real logo when it exists.

## Files
- `tokens.css`: drop-in replacement for `packages/ui/src/styles/tokens.css`
- `PALETTE.md`: the palette steps (`base.css` and `badge.tsx`)
- `prototype/Gront Lys.dc.html`: canvas with the clickable prototype (desktop and phone) and every variant
- `prototype/Gront Lys App.dc.html`: the app itself. All screens, logic and copy are in this one file.
- `prototype/gl-data.js`: sample data (school, teachers, cases, plan, routines, documents)
- `prototype/support.js`: runtime needed to open the prototype in a browser
