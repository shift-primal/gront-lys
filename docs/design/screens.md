# Screens from the 2026-10 design

The handoff in [handoff/](handoff/README.md) is the target design. The clickable prototype is in `handoff/prototype/Gront Lys.dc.html`; all of its copy and logic is in `handoff/prototype/Gront Lys App.dc.html`. Its data is made up.

**Built now:**
- the palette
- the app shell
- the shared components
- the styleguide

**Not built yet:** the screens. Each one waits for the scope feature that brings its data. This page records what each screen needs, so that feature can build it straight from the design.

Variants chosen (unless the product owner says otherwise):
- Oversikt 1a, "Én stor status med tall"
- Innboks 1d, grouped by urgency
- Lærere 1f, the matrix

## What exists to build with

| Need | Use |
|---|---|
| Status with icon and word | `StatusBadge` (`apps/web/src/features/status`), or `Badge` with a precise word |
| Flat card | `Card` (16px padding on a phone, 20px from 768px, no shadow) |
| Page title, lead, actions | `PageHeader` (26px on a phone, 30px from 768px, bold) |
| Filter chips | `ToggleChip` |
| Count tiles on Oversikt | `StatTile` |
| Kind tile in a list, status tile | `IconTile` (`md` plain, `lg` in a tone) |
| Årsplan progress, quarter bars | `ProgressBar` |
| TEA day countdown | `Segments` |
| People | `Avatar` with `initialsOf` |
| Case history | `Timeline` |
| Ansvarlig, Frist, … | `DescriptionList` |
| Meld avvik type | `RadioGroup variant="cards"` |
| Edit with one save | `EditableSection` |
| Action dialogs, checklists | `Dialog`, `Checkbox` in a `Field` |
| Phone tables | `Table` (stacked cards below 768px) |
| Tabs (Lærere, Avvik) | `Tabs` |
| Results | `InlineStatus`, and `toast` for low importance results |
| Icons | every icon the design lists is exported from `@gront-lys/ui/icons` |

## Screens

Each screen adds its entry to `apps/web/src/features/shell/nav.ts` in the same change. `nav.ts` already records which roles see which item.

| Screen | Route | Built with | Data it needs | Waits on |
|---|---|---|---|---|
| Oversikt (1a) | `/` (replaces today's placeholder) | `PageHeader`, a status `Card` with `IconTile lg`, `StatusBadge` and a primary button; four `StatTile`s; "Gjør nå" inbox rows; "Senere" list | the open cases the role can see, the overall status, the count of requirements, the user's first name, the school name | #7 (user, school), #8 (cases), #29 (all case kinds) |
| Innboks (1d) | `/innboks` | `ToggleChip` filters, H2 group headings in the tone colour, `Card` list rows with `IconTile`, `StatusBadge` and the action button; `EmptyState` | open cases with kind, area, reason, tone, status word and action verb; a search query from the top bar | #8, then #29; search #26 |
| Sak | `/sak/$id` | breadcrumb, kind chip, `StatusBadge`; TEA panel with `Segments`; `EditableSection` × 3; `Timeline`; "Neste steg" `Card`; `DescriptionList`; action `Dialog` with a checklist | one case, its timeline and its allowed actions (`CaseView.allowed`, spec 0004) | #8; TEA panel with #20 |
| Årsplan | `/arsplan` | `PageHeader` with a neutral `Badge` (Lock); a progress `Card` with `ProgressBar`; `EditableSection` "Mål for året"; `Table` of teachers × quarters with entry buttons and `Badge`s | plan entries per teacher and quarter, the lock date, the goals | #23, #24 |
| Lærere (1f) | `/laerere` | `Tabs` (Lærere, Klasser); a matrix `Table` with `Avatar` and a `Badge` per cell | teacher status per requirement, classes and their approvals | #16, #17, #18 |
| Lærer, Min side | `/laerere/$id`, Min side for the teacher | `Avatar lg`, `EditableSection` × 3, a checkbox grid for classes, a status side card | one teacher's courses, certificates, class approvals and contact | #16, #17 |
| Avvik og oppfølging | `/avvik` | `Tabs` (Avvik, Tiltak, Møter, Hospitering), `ToggleChip` groups, `Table`, the 12 month chart | deviations, follow ups, meetings and hospitering | #19, #20, #21, #22, #25 |
| Meld avvik | `/meld-avvik` | `RadioGroup variant="cards"`, `Field`s with `Textarea` and `Input`, the TEA note `InlineStatus` | a server function that creates a deviation case | #19, #20 |
| Rutiner | `/rutiner` | a list `Card`, a 12 month strip, `StatusBadge`, a confirm `Dialog` with a checklist; `EditableSection` "Påminnelser" with two `Select`s | routines, their schedules and confirmations | #31; reminders #30 |
| Rapporter og arkiv | `/rapporter` | four report `Card`s with a confirm `Dialog`; `ToggleChip` years, a type `Select`, `Table` with Download buttons | archived documents and PDF generation in the worker | #33 |

## Shell parts that wait on data

- **Search field** in the desktop top bar ("Søk etter sak, lærer eller rutine"). It sends you to Innboks filtered by the query. Waits on #26.
- **Avatar, name and role** on the right of the top bar, and the user line in the Meny sheet. Waits on #7.
- **School name** under "Grønt Lys" in the sidebar brand row. Waits on #7 and #10.
- **Innboks count**: the pill in the sidebar and the dot on the phone tab. Waits on #8.
- **Nav per role**: `shellRole` is fixed to faglig leder until #7 gives the session's role.

## Decisions owed before these screens

- **Case fields.** The design's case has `zone`, `area`, `reason`, `action` and `for`. Spec 0003's case has types, steps, owners, audiences and sections. Decide in `/architect` for #8 how each design field maps onto the case model, or which ones are new.
- **Overall status.** "danger if any open case is danger, else warning if any is warning, else ok", and each area takes the worst tone of its open cases (neutral counts as ok). This belongs in `packages/core` as a pure function when #8 builds Oversikt.
- **Innboks empty state.** The design shows "Ingen saker her" with no action. Spec 0005 AC-9 requires an action on every empty state. Either add one (for example "Meld avvik") or amend the spec.
- **The 12 month deviation chart.** It needs a choice: CSS bars with an `aria-label` summary, or a chart library. Decide with #19.

## Where the build differs from the handoff

- **`--c-primary-active` is `#399e80`, not `#36967a`.** The handoff shade gives 4.44:1 under the dark button text, below AA. `#399e80` is the nearest shade that passes.
- **A checked radio uses the ok shade (`#1f7a60`), not the brand teal.** The teal is only 2.3:1 against white, and the selected state must reach 3:1.
- **Tab bar labels are 13px (`text-xs`), not 12px.** 13px is the smallest size in the type scale.
- **The theme control opens the existing menu (Lys, Mørk, System).** The prototype shows a simple toggle; the README says to keep the menu.
- **The collapsed sidebar shows tooltips on hover and on keyboard focus.** Each link keeps its own name, so a tooltip never holds information on its own.
