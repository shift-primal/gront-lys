# Design system

source: spec 0032 (`docs/specs/0032-ui-rework-sanntid/index.md`), on the behaviour rules of spec 0005 (`docs/specs/0005-design-system-ui-foundation/index.md`)
character: Sanntid. Light, calm and plain, like a well kept timetable: square rows that run edge to edge, a countdown on each, a soft status band that says whether the school is in order. A tool a faglig leder opens between lessons, on a phone or a desk, and trusts at a glance.

The token values live in `packages/ui/src/styles/tokens.css` (they came from the token table in spec 0032's original, linked from its index). This file holds the art direction and the rules. It never repeats a value; it names the token.

## Build mandate

- Build a page by composing the parts in `packages/ui`. Never style from scratch.
- Use tokens only. No hex, rgb or hsl value and no arbitrary Tailwind value such as `w-[37px]` outside `tokens.css`. A test scans for them.
- Light and dark are both first class. Check every page in both.
- A status is never told by colour alone. Pair it with an icon and a word. A kind colour never stands for a status.
- Every control works with the keyboard, shows a visible focus ring that follows its own shape, and is `--control-h` high.
- Every page works at 390px wide with no sideways scroll.
- Lists are rows, not cards. Records are a head, a facts strip, the route line, one action, then folds.

The visual target is the Sanntid prototype in [docs/design/sanntid/prototype.html](docs/design/sanntid/prototype.html); where it and spec 0032 differ, the spec wins. [docs/design/screens.md](docs/design/screens.md) maps each screen to its route. The 2026-10 handoff in `docs/design/handoff` is history: its copy, screen inventory and GDPR rules still hold, its look does not.

## Voice

Plain bokmål. Short sentences. Say what the person can do, not what the system is. No role codes, no spec IDs, no internal names in the UI. Numbers up to six are words in a sentence ("To frister nærmer seg"), digits in counts. Every UI string is a Paraglide message in `packages/i18n/messages/nb.json`; components in `packages/ui` hold no text of their own and take it from props or from the `UiStrings` context.

## Colour

Colours come in pairs for light and dark, set on `:root`. Green (`--c-primary`) is the main colour and marks actions and the current place only: main buttons, pressed chips, the current nav item, links and the Meld button (`--c-meld`). In light mode the neutrals lean faintly toward the green; in dark mode no surface carries green at all: the ground, panels, lines and header are a neutral charcoal, and green appears only on accents.

Red, amber and green fills belong to status (`--c-danger-bg`, `--c-warning-bg`, `--c-ok-bg`). The status green is a different, yellower shade than the main green, and a status always carries its icon and word, so the two never get mixed up. Kinds (`--c-kind-avv`, `--c-kind-tea`, `--c-kind-til`, `--c-kind-hos`, `--c-kind-mot`, `--c-kind-plan`) use hues that are never a status: TEA is berry, not the danger red, and PLAN is slate, not the ok green. Badge text on every kind is `--c-on-kind`.

| Role | Tokens |
|---|---|
| Page, panel, hover, note | `--c-bg`, `--c-surface`, `--c-hover`, `--c-note` |
| Text | `--c-text`, `--c-text-muted` |
| Lines | `--c-border` for hairlines, `--c-border-control` for inputs and anything that must be seen (3 to 1) |
| Main colour | `--c-primary`, `--c-primary-hover`, `--c-primary-active`, `--c-on-primary`; the Meld button `--c-meld`, `--c-on-meld` |
| Checked controls | `--c-checked`, `--c-on-checked` |
| Focus | `--c-focus` (blue, so it never blends into a green button), `--c-focus-offset` |
| Header band | `--c-head`, `--c-head-text`, `--c-head-text-muted`, `--c-head-border`, `--c-head-hover` |
| Brand mark | `--c-mark-tile`, `--c-lens`, `--c-lens-glow` (decoration, never text) |
| Status | text `--c-ok`, `--c-warning`, `--c-danger`, `--c-info`; fill `--c-ok-bg` and the rest; hairline `--c-ok-bd`, `--c-warning-bd`, `--c-danger-bd`, `--c-info-bd` |
| Kinds | `--c-kind-avv` and the rest, with `--c-on-kind` |
| Danger button | `--c-danger`, `--c-danger-hover`, `--c-on-danger` |
| Disabled | `--c-disabled-bg`, `--c-disabled-text` (exempt from contrast, still readable) |
| Links and overlay | `--c-link`, `--c-link-visited`, `--c-backdrop` |

Text pairs reach 4.5 to 1. Borders of controls, focus rings and meaningful icons reach 3 to 1. The pairs are listed in `packages/ui/src/styles/contrast-pairs.ts` and a test checks them in both modes. Tune a colour only through that test.

In Tailwind the roles are classes: `bg-bg`, `bg-surface`, `bg-hover`, `text-text`, `text-text-muted`, `border-border`, `bg-primary`, `text-on-primary`, `bg-kind-tea`, and so on. The default Tailwind palette is switched off, so `text-white` does not compile.

## Type

Figtree, a variable font, served from our own origin (`--font-body`). It covers æ, ø and å. Body text is `--fs-base` with line height `--leading-body`; headings use `--fw-semibold` and `--leading-heading`, and the page `h1` is `--fs-2xl` with `--ls-heading`.

Seven sizes, and only these: `--fs-xs` (countdown prefixes, tab labels, stop labels), `--fs-sm` (second lines, hints, counts), `--fs-base` (body, row titles, inputs), `--fs-lg` (the wordmark, sheet titles, a countdown that is a word), `--fs-xl` (the status band's lead sentence, the big Frist in a facts strip), `--fs-2xl` (page `h1`, the countdown number), `--fs-3xl` (public page titles and the landing page's headings). The landing page's headline alone takes `--fs-display`, which grows with the screen. One label style, `--fs-label` at `--fw-bold`: section labels in capitals with `--ls-label`, and kind badges. Counts and countdowns use tabular figures (`tabular-nums`). Inputs stay at 16px or more so phones do not zoom in. Long Norwegian compound words wrap instead of overflowing.

## Space and layout

Spacing uses Tailwind's 4px step (`--space-unit`) as one rhythm: 4, 8, 12, 16, 20, 24, 32, 40, 48. Fields sit 24px apart (`gap-6`), a form's submit row 32px below the last field. The page gutter is `--gutter`. Rows, bands, folds and panels run edge to edge: they pull out of the gutter (`-mx-gutter`) and keep their text the gutter in from their edges (`px-gutter`), so they must sit straight in a column padded by it. A list row is at least `--row-h` high. Controls are `--control-h` high. Rows, bands and panels fill the whole content column at any screen width, so they never stop short of its edges; forms are at most `--width-text` wide, and a paragraph of running text at most `--width-prose` (65 characters). In a column narrower than the page (`data-framed`, the text column outside a school) they cannot reach the screen's edges, so they close their sides with the same hairline (the `framed` variant) instead of stopping open. The sidebar from 1024px is `--size-sidebar` wide and `--size-sidebar-h` high, under a header that stays in view.

## Shape, elevation and motion

Rows, panels, bands and folds are square. Kind badges and status chips use `--r-badge`; buttons, inputs, chips and menu items `--r-control`; menus, dialogs and a sheet's top corners `--r-overlay`; the mark's tile `--r-mark`. Avatars and the Meld button are round.

Flat is the default: rows, panels and bands use hairlines and no shadow. Four shadows, and only these: `--sh-raised` for the Meld button and a pressed row, `--sh-bar` (cast upward) for the tab bar and the sticky action bar, `--sh-overlay` for menus, sheets, dialogs and toasts (and the framed stills of the app on the landing page), and `--sh-pane`, the list's edge shading a record open beside it (`pane-under`), so the record lies under the list while the list keeps the look of its own page.

Motion is calm and light, one ease out curve (`--motion-ease`) in three durations: `--motion-fast` for hover, press and colour, `--motion-base` for a fold opening and closing (its body grows and fades in, its chevron turns), menus, chips and a toast arriving, `--motion-slow` for the route line advancing and a row folding away when it leaves a list. All motion is off under `prefers-reduced-motion: reduce`.

## Focus and keyboard

Focus is a ring of `--focus-width` in `--c-focus` with a gap of `--focus-gap`, drawn with `outline`, so it follows the element's own radius and also shows in forced colors mode. No rule changes a radius on focus. The ring is never clipped: inside a row or a scrolling strip it is drawn inside the element. `main` is the only element exempt, because it is a programmatic target after a route change, not a control. The first focusable element on every page is the skip link.

## Themes

The person picks Lys, Mørk or System under Tema in the account menu (outside an account, the theme menu in the header). System follows the device. The choice is the `theme` cookie (`light` or `dark`, no personal data), read on the server so the first paint has the right theme. With no cookie and no JavaScript the page still follows the device through `prefers-color-scheme`.

## Components

Every component lives in `packages/ui` and holds no text of its own: words come from props or from the `UiStrings` context that `apps/web` fills from the Paraglide messages. Build a page by composing these, never by styling from scratch.

### BrandMark

The Grønt Lys mark: a dark tile (`--c-mark-tile`, `--r-mark`, `--size-mark`) with one lit green lens and its glow. Decorative, so it is hidden from screen readers; the wordmark beside it carries the name. `favicon.svg` and `social-card.png` are drawn from it, and the emails draw it in markup (a table cell and a round block), since an email loads no image.

### ListRow and ListRows

The one list pattern. `ListRows` is the list: hairlines between rows, edge to edge from the gutter (`nested` inside something that already runs edge to edge, like a Fold). `ListRow` is one row, at least `--row-h` high: a leading slot (a `KindBadge` or an `Avatar`), a title on one line (two below 768px, so a phone still shows enough of it), a muted second line, an optional `detail` that wraps for a fact too long for that line (an invite's expiry, what a log entry concerns), and a trailing slot (a `Countdown`, a status, a chevron or one button, such as a row's menu of actions).
A row that opens something is one link: pass the router's `Link` as `render` (or `onClick` for a button) and `label`, its accessible name holding the reference, title, second line and countdown text. `selected` marks the record open beside the list: sunk to the page's ground (`--c-bg`), the level the record sits on, with an inset outline in `--c-primary` and `aria-current`. `leaving` folds the row away in `--motion-slow`; the list keeps the removed row that long before it drops it.
States: rest, hover, pressed (raised), focus (ring drawn inside), selected, leaving. Keyboard: Tab reaches each row, Enter opens it.

### KindBadge

The kind's code and number, like a line number ("TEA 3", "AVV 4", or "PLAN" alone), white on the kind colour, `--r-badge`, `--fs-label` bold. Hidden from screen readers: the row's name says the reference in its stored form ("TEA-3"). The badge is the only place the reference has a space.

### Countdown

A due date on a row, from core's `countdownView`, counted in Oslo days: "frist" over "N dager over" in danger once it has passed, "i dag", "i morgen", "om" over the number and "dager" for 2 to 13, the short date from 14, "ingen frist" muted. Within a week it takes the warning colour. A meeting or a hospitering says "dato", not "frist". Closed, cancelled and a backfilled TEA case read as words, muted, never red. The visual parts are hidden; `text` says the same on one line.

### StatusBand

The band at the top of I dag: the state's icon and word in capitals (I orden, Snart frist, Forfalt), one lead sentence in `--fs-xl`, a counts line, and a link to the fix when the school's setup has gaps. It runs edge to edge in the status fill with its hairline under it, and its text keeps the gutter from the fill's edges. Never told by colour alone.

### Fold

What can wait (Senere, Historikk, a record's sections), folded: a native `details`, so Enter or Space opens it with no script. The summary holds a title and a muted meta line; the chevron turns in `--motion-base`. Edge to edge, hairlines above and below; two folds in a row share one line.

### Disclosure

A small fold under a line ("Hvorfor?" on the readiness board and the matrix, a plan line's "Historikk"), where the edge to edge `Fold` would be too much: a native `details` with the same turning chevron, the summary muted and quiet. Its text takes the width it is given, so opening it inside a table cell never widens the column.

### Panel and SectionLabel

`Panel` is a square group on `bg-surface` with hairlines, edge to edge from the gutter, with an optional label heading (the retired Card, stat tile, icon tile and TEA day segments are gone: the status band, the kind badge and the countdown carry what they did). A caller may arrange its content (layout, `gap-*`, `max-w-*`). `SectionLabel` is the `h2` over a group: `--fs-label` bold in capitals, muted, with an optional count or note at its right ("3 venter på deg"). In flow it keeps 28px above and 10px below; inside a column that spaces its children by `gap` (Min plan, Årsplan, the readiness board), `stacked` drops those margins to a small top nudge, so the space above it matches I dag's instead of adding to the gap.

### PaneHint

The right pane of the split view with nothing open: one quiet muted line, centred ("Velg en sak for å se den her.").

### FactsStrip

A record's two or three facts (Frist or Dato, Ansvarlig, Steg) in a band edge to edge, hairlines between the cells, each label in the capital label style and the first value large. A tone (`warning`, `danger`, `ok`, `muted`) colours a value, never alone: the words say it too. Its text keeps the gutter from the band's edges (`data-band`). On a phone (below 640px) a word too long for its cell would break mid word ("Trafikk-lærer"), so then the strip turns into rows instead: the first fact alone on the first row, the others under it, hairlines between; it stays one row when everything fits, and from 640px it is always one row.

### RouteLine

A case's steps from the case registry as a line of stops: the first on the content's left edge, the last on its right edge, the rest evenly between (`route-line` and `route-stop` in `base.css`, sized by `--size-stop` and `--w-route`). Passed stops are filled in `--c-text`, the current one ringed, bold and `aria-current="step"`; the line fills up to it and advances in `--motion-slow`. A cancelled case marks no stop (its status chip says Avbrutt). A named ordered list, read as such.

### ActionBar

The record's one main action. Below 1024px it is fixed above the tab bar, raised with `--sh-bar`, and the record keeps clear of it with `pb-actionbar`; from 1024px it sits inline under the route line. The other moves sit under it as secondary buttons.

### SectionBlock and SectionFold

`SectionBlock` is one group on a record or card: a hairline block edge to edge, its title as the capital label, one action (Rediger) as a quiet button on the title line. Two blocks in a row share one line. Inside a `SectionFold` the title is a disclosure button (`aria-expanded`) and the body hides, never unmounts, so input being typed survives a fold; `defaultOpen` is the record's call (the sections of the current step). `Section` is built on it.

### FieldMore

"Flere detaljer valgfritt": the one fold in a create form that holds every optional field, closed on load. It opens by itself when one of its fields has a value or an error, and the person may close it again. A disclosure button, the fields stay mounted.

### ReceiptBand

What a Meld form shows after a save: a band in the ok fill, edge to edge, with the new case's kind badge, a heading that takes focus, one sentence and the links on ("Åpne saken", "Se Saker", "Meld noe annet").


### Button

When: any action the person takes. One primary button per section.
Variants: `primary`, `secondary`, `ghost`, `danger`, `nav` (a sidebar entry that is a button), `meld` (the round Meld button, `--size-meld`, raised) and `avatar` (the round account button). A `ghost` with words reads as an action in `--c-primary`, like a link; an icon only ghost stays in the text colour. Standing alone under text, a ghost takes `-ms-4` so its words line up with the text edge. States: rest, hover, active, focus, disabled.
Keyboard: Tab to reach, Enter or Space to press. A button with only an icon needs an `aria-label`; the type refuses it otherwise. A link that looks like a button takes `buttonStyles`, which drops the link underline.

### PageHeader

When: the top of every page. It holds the one `h1` (with the id the `main` landmark points at), an optional lead sentence, and optional actions. `size="public"` gives the public pages their larger title (`--fs-3xl`) and lead (`--fs-lg`); `level={2}` makes it the `h2` of a list beside an open record.

### Icon

When: any icon. A thin wrapper over Lucide, decorative by default (hidden from screen readers). Pass a label only when the icon stands alone. Import icons from `@gront-lys/ui/icons`, never from the icon library.

### Dialog

When: a decision or a short task that must be finished or cancelled before going on. Not for showing a result.
Holds a title, an optional sentence, content, and buttons at the bottom (the safe choice first, the main one last). A dialog that holds unsaved input sets `holdsUnsavedInput`, so a click outside does not close it and lose the text.
States: closed, open. Keyboard: Tab stays inside while it is open, Escape closes it, a click outside closes it (unless it holds unsaved input), and focus returns to the button that opened it.

### Drawer

When: a side panel, or the Filtrer sheet. Built on the same base as Dialog, anchored to the left or right edge, or `side="bottom"`: a sheet from the bottom on a phone, a centred dialog from 1024px.
Keyboard: the same as Dialog. A click outside closes it. After a link inside it, focus goes to `main` instead.

### Menu

When: a short list of actions behind one button, or a choice between a few options. `MenuHeading` names whose menu it is (not an item); `MenuChoices` with `MenuChoice` shows a few choices side by side as pressed buttons (Tema: Lys, Mørk, System), each a radio item, so the arrows still move and it says which is chosen.
Keyboard: Enter or the arrow keys open it, the arrows move between items, Escape or a click outside closes it, and focus returns to the button.

### Tabs

When: a few views of the same thing, where only one is needed at a time. Not for steps in a process.
The chosen tab has a 3px line under it in `--c-primary` and bold text, never colour alone. The tab list always has an accessible name.
Keyboard: Tab reaches the list, the left and right arrows move between tabs, Enter or Space chooses the tab, and the next Tab goes to the panel.

### TabNav

When: tabs that are separate pages, each with its own address (Lærere and Klasser), so a reload and the back button keep the tab. Links in a named `nav`; the current one has `aria-current="page"` and looks like a chosen tab. A count beside a tab (`TabCount`, a square danger badge) is hidden from screen readers and said in the link's name instead ("Klasser, 2 må fikses").
Keyboard: each tab is a link, reached with Tab and followed with Enter.

### InlineStatus

When: the result of an action, shown next to what changed. Tones: `ok`, `info`, `warning`, `danger`. It always shows an icon and words, on the tone's fill with its hairline, square like a status chip (`--r-badge`).
Success, info and warning are announced politely (`role="status"`); an error is announced at once (`role="alert"`). The container stays in the page and the message is put into it, so screen readers announce the change. An error is never shown only in a toast.

### Callout

When: a fixed note that belongs to the page, not the result of an action, such as a part of a legal page that is still missing. A bold label (`label`, "Mangler:") and the words, with an icon, in the warning colours. It is no live region, so many on one page are never read out on load. For the result of an action use InlineStatus.

### Toast

When: only low importance or background results, such as "Utkast lagret automatisk". Call `toast({ title, description })`; one `ToastRegion` sits near the root.
A toast stays at least 8 seconds, waits while it is hovered or focused, is announced politely, and has a close button. F6 moves focus to the toasts.

### Field

When: around every input, textarea, select, checkbox, radio group and switch. A control never stands without one.
It holds a visible label, an optional hint and an optional error. Hint and error are linked to the control with `aria-describedby`. A required control says "Påkrevd" in words. An error begins with an icon and then the words, never colour alone, and the control gets `aria-invalid`.
Layouts: `stacked` (label above, for inputs and selects), `inline` (label after the control, for checkbox and switch), `group` (a labelled group, for radio buttons).

### Input, Textarea and Select

When: free text, longer text, and a choice from a list. Select is a styled native select, which is the simplest and best choice on a phone.
States: rest, hover, focus, filled, invalid, disabled. Text is at least 16px so phones do not zoom in on focus; the border uses `--c-border-control` so it can be seen.
Keyboard: Tab to reach. Select opens with Space or the arrow keys and chooses with Enter.

### Checkbox, RadioGroup and Switch

When: a checkbox for a yes or no that is saved with the form, radio buttons for one choice from a few, a switch for something that takes effect at once.
Keyboard: Space toggles a checkbox or switch. In a radio group Tab reaches the group, the arrow keys move and choose.

### Badge

When: a short status next to a name, a row or a record's title: the square status chip. The caller maps its own status to a tone (`ok`, `warning`, `danger`, `info`, `neutral`); Badge knows nothing about statuses.
It always shows an icon and words on the tone's fill, never colour alone, because green is both the main colour and the "ok" status.

### Table

When: rows of the same kind of thing that people compare, in a grid: only the Klasser and Godkjenninger matrices (and tables of fact on the legal pages). A list is rows, not a table. Square, with hairlines; the column headers use the capital label style. From 768px it is a normal table. Below 768px every row becomes a stacked block edge to edge from the gutter, hairlines between, with a label beside each value, so nothing scrolls sideways.
The labels are real elements in each cell (hidden from 768px), never generated by CSS, so screen readers read them. Give the table a caption; it is read aloud and not shown. Make the first cell of a row the row header with `header`. A value with more than a word in it (a status with its button) takes `stack`, so on a phone it sits on its own line under its label, lined up on the left; a short column name takes `nowrap` on its header cell.
Keyboard: Tab reaches the links and buttons inside, nothing else.

### EmptyState

When: a list, a table or a page with nothing in it yet. It needs a heading, one sentence and one action, and the type refuses it without them, so an empty list always leads somewhere. It sits where the rows would: a quiet block edge to edge from the gutter, hairlines above and below, never a dashed box.

### Skeleton

When: content is on its way and the shape is known. It tells screen readers "Laster" once and moves only if the person allows motion. `SkeletonRows` draws three rows shaped like real list rows; the router shows them when a route takes more than 300ms (`PagePending`), and keeps them 300ms, so they never flash.

### Section

When: a group of facts the person can change, with its own save. This is how pages are built instead of one giant form.
A `SectionBlock`: it shows a read view and "Rediger" on its title line. Editing happens in place with "Lagre" and "Avbryt" inside the section, and only that section is saved.
States: reading, editing, saving, saved ("Lagret", stays until the next edit begins), error, and conflict. An error shows inline in an alert and the input stays. On a conflict the input also stays, and the person chooses "Se endringene" (shows the other version beside the input) or "Behold mine" (saves again against the other version). "Avbryt" after a conflict shows the current data.
Focus: Rediger moves focus to the first field; Lagre and Avbryt move it back to Rediger.
Leaving the page with unsaved input asks first. In `apps/web` use `EditableSection`, which is `Section` plus that check, so a feature cannot forget it; inside a record's `UnsavedScope` every section reports to one check, asked once. The edit view must not hold its own `form`; Section wraps it in one, so Enter in a field saves.

### ToggleChip

When: narrowing a list (the kind chips in Saker, a status). A square toggle button with `aria-pressed` and an optional count. Pressed is filled with `--c-primary` in weight 600 against the outlined rest state, a difference of shape and contrast, never colour alone. Hide a chip whose count is 0, except Alle.

### ProgressBar

How much is done (the årsplan). A named `progressbar` with its numbers; a track in `bg-border`, filled with `bg-primary`.

### Avatar

Initials in a circle outlined in the text colour, an inset ring of `--w-outline` (a border that thin snaps to whole pixels and draws an uneven circle): `sm` in rows, `md` inside the account button (smaller than the button, which keeps its full touch target), `lg` on a person's card. Decorative; the name always sits next to it (the account button carries "Konto" as its name). `initialsOf(name)` takes the first letters of the first and last word.

### Timeline

The history of a case: an ordered list, a 10px ring dot, a muted "{when} · {who}" line, and what happened, with a hairline between the entries.

### DescriptionList

Facts as label and value pairs (Ansvarlig, Frist, Sak, Type): stacked on a phone, side by side from 640px (label a third, value the rest), a hairline between the pairs.

### RadioGroup cards

`RadioGroup variant="cards"` with `Radio description`: each choice is a bordered box with a title and a line under it, two side by side from 768px. The chosen one gets the checked border, a thin inset line and `bg-hover` as well as the filled radio.

### StatusBadge (apps/web)

`features/status/status-badge.tsx` holds the one word per tone: I orden, Snart frist, Forfalt, Venter på deg, Planlagt. Pass a more precise word as children when a screen has one ("Forfalt for 17 dager").

### Tooltip

A short label on hover and on keyboard focus, for icon only controls. The control keeps its own accessible name; the tooltip repeats it for sighted users and is hidden from screen readers. Never put information only in a tooltip.

### VisuallyHidden

When: text for screen readers that has no place on screen. Use it rarely; most things should be visible.

## Shell

The `AppShell` in `apps/web/src/features/shell` holds the skip link ("Hopp til innhold"), the header band, and `main` with `tabIndex={-1}` so focus can land there after a route change. Every page has one `h1`, one `header`, one `main`, and one `nav` named Hovedmeny in view at a time.

- **Header:** a band in `--c-head` with a hairline (`--c-head-border`) under it, on every page. Left: the `BrandMark`, the wordmark "Grønt Lys" (`--fs-lg`, bold) and a muted line "<school> · <role>"; the brand leads to I dag. Right: the account button, the member's initials in a round avatar, which opens their menu: name and role, Konto, Tema, Bytt skole (two or more schools), Administrasjon (system admins), Meld fra om et problem, Logg ut. Pages outside a school (`PageFrame`) carry the same band with the mark and wordmark. A page under an open school that is missing or not for the role stays inside this shell (`SchoolNotFound`: "Fant ikke siden", a link "Til I dag"), so it never looks signed out.
- **Navigation:** `nav.ts` holds `navGroups` (top: I dag with its count, Saker; "Plan og folk"; "Skolen") and `tabsFor(role)`. Each item lists the roles that see it and only routes that exist; a group with nothing for the role is hidden, and a group left with one item for the role joins the top group (office's Møter), so no label stands over a single entry. "Konto" (Innstillinger, Meld fra om et problem) sits apart. The count beside I dag is the number of rows in Neste, the annual plan's row included, so it always matches the page.
- **Desktop (from 1024px):** a sidebar (`w-sidebar`) on `bg-surface` with the Meld button on top, then the groups under their capital labels, and Konto at the foot. The current item is bold in `--c-primary` with a thin inset outline (`--w-outline`) at the control radius: never a fill, never a bar on its edge.
- **Phone (below 1024px):** a tab bar of five tabs chosen by role (faglig leder: I dag, Saker, Meld, Årsplan, Meny; deputy lead: Min plan in Årsplan's place; teacher: Mitt kort; office: Møter), raised with `--sh-bar`. The current tab is bold in `--c-primary` with a short line above it. Meld is a round button in `--c-meld` that rises out of the bar, ringed in the bar's colour and raised, its label under it. Meny is its own page listing the role's groups as rows, plus Konto and the line about tracking cookies. Pages keep clear of the tab bar (`pb-tabbar`), and toasts sit above it (`bottom-toast`).

## I dag

The school opens on I dag (`/s/<slug>/i-dag`). The status band comes first, flush under the header. Then "Neste": what asks something of the viewer now, most urgent first, as rows with a kind badge, the title, the reason as the second line and the countdown. The annual plan sits there as one PLAN row. Then "Senere", folded and closed on load: what is planned or the viewer is invited to within the next 30 days. With nothing in Neste the list says so in one row.

## Saker, the record and Meld

**Saker** (`/s/<slug>/saker`) is one list of every case the member may see. Kind chips narrow it (a chip is hidden for a kind the role never sees); "Filtrer (n)" opens the sheet with Status, Ansvarlig and Klasse; everything lives in the URL (`type`, `status`, `owner`, `class`). Open cases come most urgent first. 50 rows load, "Vis flere" loads the next 50 and moves focus to the first new row. An empty filter offers to reset it.

**One address per case**, `/saker/<ref>`. Rows on I dag and Møter add `?fra=i-dag` or `?fra=moter`, which picks the list beside the record from 1024px (5 parts list, 6 parts record, a hairline between), the back link on a phone, where the record replaces the list, and the current item in the sidebar and tab bar (I dag or Møter, not Saker; `NavItemLink`). The open row sinks to the page's ground with the inset outline and `aria-current`, and the two panes fill the screen's height; the list's heading becomes an `h2`. A chip, tab or filter change in the list keeps the record open (`sakerTarget`, `moterTarget`), and an unsaved edit in the record does not ask, since only the search changes. With nothing open the right pane shows the `PaneHint`; a missing or hidden case reads "Fant ikke saken" in the pane.

**The record** is a head (kind badge, type, `h1`, a status chip that says where the case stands, never the deadline the facts strip already gives), the `FactsStrip`, the `RouteLine`, one sentence on what happens next, the `ActionBar` with the other moves under it (its main action writes the section the next move still needs, when there is one, and that section opens first), then the sections as folds (the ones for the current step open), then Ansvar og frist, Personer, Koblede saker and Historikk, folded.

**Meld** (`/s/<slug>/meld`) asks "Hva har skjedd?" and lists, as rows, the kinds the member may create; each opens its form at `/meld/<kind>`. A form shows the fields the server requires, 24px apart, and puts every optional one behind `FieldMore`. After a save the page shows the `ReceiptBand`.

**Old addresses** only redirect, on the server, mapping their search params (spec 0032, AC-23).

## The other school pages

**Lærere** (`/s/<slug>/laerere`) is a list of rows (initials, name, role, classes and what they teach; on the right the status when it is not plain Aktiv, else when the approval period ends) with a search and a Filtrer sheet (status, class, order), all in the URL. A teacher's card opens at `/laerere/<id>` beside the list from 1024px, as a record opens beside Saker: the open row outlined, the list's search kept, a quiet line when nothing is open, "Fant ikke lærerkortet" in the pane. Klasser and Godkjenninger are full pages, their matrices a `Table`. **The teacher card** (also Mitt kort) has the record shape: initials, name as `h1`, the status chip, a facts strip (Rolle, Klasser, Regodkjenning), the shortcuts to Meld, then every section as a closed fold; a link to a section (`#kompetanse` from the readiness board) opens it.

**Årsplan** puts the plan's lock date and method in a `Panel`, the counts as chips that filter the lines, and each teacher's lines as hairline rows under their name. **Personer** and **Logg** are rows (a person's actions behind one menu button; a log entry says what, when and who, and what it concerns). **Skoleinformasjon** and **Konto** are `SectionBlock`s, one after another.

## Outside a school

Pages outside a school sit in the `PageFrame`: the same header band with the mark and the wordmark (the account button when signed in, the theme menu when not), one `main`, and a footer with the legal links. There is no tab bar and no sidebar. Text and forms keep to `--width-text`; the admin area uses the page width, and the landing page lays out its own bands in a centred column of `--width-page`.

- **The public pages** (landing, Personvern, Vilkår, Databehandleravtale). The landing page is persuasion, not a list screen, so it composes the same parts at the page's width (`PageFrame bare`), as a tour of the product, on twelve columns from 1024px. The whole page keeps one ground under the header band, so the header stays its own layer, and green appears only on the buttons, the status band and the lens; a hairline separates the sections. The hero is one column: the headline on two lines, the second muted, the lead, "Ta kontakt" as the main button (to the closing band, or a `mailto:` once the address is set) and "Logg inn" beside it, then I dag as a desk shows it, sidebar and all, in the "I orden" state. Four stops follow, each a promise in `--fs-3xl` beside the real part that keeps it, sides swapping: I dag on a phone with a deadline near, a TEA case with its facts strip and route line, the annual plan with its progress and lines, and a case's history. Every part is a still built from the real components in a frame lifted with `--sh-overlay`, with a made up school and cases, marked "Eksempel", so it never claims a user. "Skolens data" puts its facts as capital labels over values, a hairline between them. The closing band, on `--c-surface`, shows how a school gets started as stops on a line down beside the steps, the first holding the contact address, with "Logg inn" for a school that already has Grønt Lys. The legal pages use `PageHeader size="public"` and are prose under their own headings, with tables of fact and a "Mangler" `Callout` where a text or fact is still missing.
- **Sign in, the two step code, forgot and new password, and the invite** put their form in a `Panel`, with the way on ("Glemt passordet?") as a plain link under it. **Velg skole** is rows, one per school, with the role and its access as a status chip.
- **Administrasjon** lists the schools as rows (name, address and org number, the leader's state, the status chip and a missing agreement on the right), 50 a page. **A school** has the record shape: a back link, the name as `h1` with its status chip, a facts strip (address, org number), then Navn, Databehandleravtale, Faglig leder and Drift as `SectionBlock`s. **Ny skole** asks the required fields and puts the agreement behind `FieldMore`.

## Emails

Every email has one frame, light only, its colours generated from the light tokens (`pnpm email:colors`): a band in `--c-head` with a hairline, the mark and "Grønt Lys" in `--c-head-text`; the text on `--c-surface` over the `--c-bg` ground; one button in `--c-primary`; the link written out under it; a hairline and the footer. Figtree when the reader has it, else the system font. The words are the template's own; the frame never adds any.

## Styleguide

`/styleguide` shows every component in every state, in the current mode, the Sanntid parts in their own group. It exists only in development and is not part of a production build. Playwright with axe checks it, and every route listed in `apps/web/e2e/routes.ts`, at 390px and 1280px in light and dark; `sanntid.spec.ts` runs the four named checks (brand in the header, text clear of a band's edges, route stops on the content edges, focus keeps the radius and fields stay 24px apart) on the same routes.
