# Design system

source: spec 0005 (`docs/specs/0005-design-system-ui-foundation/index.md`)
character: calm, plain, trustworthy. A tool a faglig leder opens between lessons, on a phone or a desk, and trusts at a glance.

The token values live in `packages/ui/src/styles/tokens.css`. This file holds the art direction and the rules. It never repeats a value; it names the token.

## Build mandate

- Build a page by composing the parts in `packages/ui`. Never style from scratch.
- Use tokens only. No hex, rgb or hsl value and no arbitrary Tailwind value such as `w-[37px]` outside `tokens.css`. A test scans for them.
- Light and dark are both first class. Check every page in both.
- A status is never told by colour alone. Pair it with an icon and a word.
- Every control works with the keyboard, shows a visible focus ring, and is at least 44px high on a phone.
- Every page works at 390px wide with no sideways scroll.

The target design for the screens is the 2026-10 handoff in [docs/design/handoff](docs/design/handoff/README.md). [docs/design/screens.md](docs/design/screens.md) maps each screen to its route, its components and the scope feature it waits on.

## Voice

Plain bokmål. Short sentences. Say what the person can do, not what the system is. No role codes, no spec IDs, no internal names in the UI. Every UI string is a Paraglide message in `packages/i18n/messages/nb.json`; components in `packages/ui` hold no text of their own and take it from props or from the `UiStrings` context.

## Colour

Colours come in pairs for light and dark, set on `:root`. The brand is teal green (`#4cbc9a`), with warm yellow (`#fec64f`) for warning and coral (`#fb6c58`) for danger. In light mode those three bright shades are fills and borders only (the `-bd` tokens); text and icons use darker shades (`--c-ok`, `--c-warning`, `--c-danger`) so they pass AA. Buttons on `--c-primary` use dark text (`--c-on-primary`) in both themes. Green is also the "ok" status, so a status always carries an icon and a label.

| Role | Tokens |
|---|---|
| Page and card | `--c-bg`, `--c-surface` |
| Text | `--c-text`, `--c-text-muted` |
| Lines | `--c-border` for decoration, `--c-border-control` for inputs and anything that must be seen (3 to 1) |
| Brand | `--c-primary`, `--c-primary-hover`, `--c-primary-active`, `--c-on-primary` |
| Checked controls | `--c-checked`, `--c-on-checked`: a checked checkbox, switch and radio (the brand teal is under 3 to 1 on white) |
| Focus | `--c-focus`, `--c-focus-offset` |
| Status | text `--c-ok`, `--c-warning`, `--c-danger`, `--c-info`; fill `--c-ok-bg` and the rest; border, bar and segment `--c-ok-bd`, `--c-warning-bd`, `--c-danger-bd`, `--c-info-bd` |
| Danger button | `--c-danger`, `--c-danger-hover`, `--c-on-danger` |
| Disabled | `--c-disabled-bg`, `--c-disabled-text` (exempt from contrast, still readable) |
| Links | `--c-link`, `--c-link-visited` |
| Overlay and navigation | `--c-backdrop`, `--c-nav-current-bg` |

Text pairs reach 4.5 to 1. Borders of controls, focus rings and meaningful icons reach 3 to 1. The pairs are listed in `packages/ui/src/styles/contrast-pairs.ts` and a test checks them in both modes. Tune a colour only through that test.

In Tailwind the roles are classes: `bg-bg`, `bg-surface`, `text-text`, `text-text-muted`, `border-border`, `bg-primary`, `text-on-primary`, and so on. The default Tailwind palette is switched off, so `text-white` does not compile.

## Type

Public Sans, a variable font, served from our own origin (`--font-body`). It covers æ, ø and å. Body text is 16px with line height `--leading-body`. Headings use `--fw-semibold` and `--leading-heading`.

Sizes, and only these: `--fs-xs`, `--fs-sm`, `--fs-base`, `--fs-lg`, `--fs-xl`, `--fs-2xl`, `--fs-3xl`. Weights: `--fw-normal`, `--fw-medium`, `--fw-semibold`, `--fw-bold`. Inputs stay at 16px or more so phones do not zoom in. Long Norwegian compound words wrap instead of overflowing.

## Spacing and layout

Spacing uses Tailwind's 4px step (`--space-unit`). The page gutter is `--gutter`: 16px on a phone, 24px from 768px, 32px from 1024px. Page content is at most `--width-page` wide; text and forms at most `--width-text`. The sidebar from 1024px is `--size-sidebar` wide. Controls are `--control-h` high: 44px below 768px, 36px above.

## Radius, shadow and motion

Controls use `--r-control`, cards and dialogs use `--r-card`. Shadows (`--sh-popover`, `--sh-dialog`) appear only on popovers, drawers and dialogs, and on nothing else. State changes take `--motion-duration` with `--motion-ease`. All motion is off under `prefers-reduced-motion: reduce`.

## Focus and keyboard

Focus is a ring of `--focus-width` with a gap of `--focus-gap`, drawn with `outline` so it also shows in forced colors mode. The ring is never clipped. `main` is the only element exempt, because it is a programmatic target after a route change, not a control. The first focusable element on every page is the skip link.

## Themes

The user picks Lys, Mørk or System. System follows the device. The choice is the `theme` cookie (`light` or `dark`, no personal data), read on the server so the first paint has the right theme. With no cookie and no JavaScript the page still follows the device through `prefers-color-scheme`.

## Components

Every component lives in `packages/ui` and holds no text of its own: words come from props or from the `UiStrings` context that `apps/web` fills from the Paraglide messages. Build a page by composing these, never by styling from scratch.

### Button

When: any action the person takes. One primary button per section.
Variants: `primary`, `secondary`, `ghost`, `danger`. States: rest, hover, active, focus, disabled.
Keyboard: Tab to reach, Enter or Space to press. A button with only an icon needs an `aria-label`; the type refuses it otherwise.

### PageHeader

When: the top of every page. It holds the one `h1` (with the id the `main` landmark points at), an optional lead sentence, and optional actions.

### Icon

When: any icon. A thin wrapper over Lucide, decorative by default (hidden from screen readers). Pass a label only when the icon stands alone. Import icons from `@gront-lys/ui/icons`, never from the icon library.

### Dialog

When: a decision or a short task that must be finished or cancelled before going on. Not for showing a result.
Holds a title, an optional sentence, content, and buttons at the bottom (the safe choice first, the main one last). A dialog that holds unsaved input sets `holdsUnsavedInput`, so a click outside does not close it and lose the text.
States: closed, open. Keyboard: Tab stays inside while it is open, Escape closes it, a click outside closes it (unless it holds unsaved input), and focus returns to the button that opened it.

### Drawer

When: a side panel for navigation on a phone, or a filter. Built on the same base as Dialog, anchored to the left or right edge.
Keyboard: the same as Dialog. A click outside closes it. After a link inside it, focus goes to `main` instead.

### Menu

When: a short list of actions behind one button, or a choice between a few options (the theme menu).
Keyboard: Enter or the arrow keys open it, the arrows move between items, Escape or a click outside closes it, and focus returns to the button.

### Tabs

When: a few views of the same thing, where only one is needed at a time. Not for steps in a process.
The chosen tab has a thick line under it and heavier text, never colour alone. The tab list always has an accessible name.
Keyboard: Tab reaches the list, the left and right arrows move between tabs, Enter or Space chooses the tab, and the next Tab goes to the panel.

### TabNav

When: tabs that are separate pages, each with its own address (Lærere and Klasser), so a reload and the back button keep the tab. Links in a named `nav`; the current one has `aria-current="page"` and looks like a chosen tab. A count beside a tab (`TabCount`) is hidden from screen readers and said in the link's name instead ("Klasser, 2 må fikses").
Keyboard: each tab is a link, reached with Tab and followed with Enter.

### InlineStatus

When: the result of an action, shown next to what changed. Tones: `ok`, `info`, `warning`, `danger`. It always shows an icon and words.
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

When: a short status next to a name or a row. The caller maps its own status to a tone (`ok`, `warning`, `danger`, `info`, `neutral`); Badge knows nothing about statuses.
It always shows an icon and words, never colour alone, because green is both the brand and the "ok" status.

### Card

When: one group of things that belong together. A plain surface with a thin border. No shadow: shadows are only for popovers, drawers and dialogs.

### Table

When: rows of the same kind of thing that people compare. From 768px it is a normal table with column headers. Below 768px every row becomes a stacked card with a label beside each value, so nothing scrolls sideways.
The labels are real elements in each cell (hidden from 768px), never generated by CSS, so screen readers read them. Give the table a caption; it is read aloud and not shown. Make the first cell of a row the row header with `header`.
Keyboard: Tab reaches the links and buttons inside, nothing else.

### EmptyState

When: a list, a table or a page with nothing in it yet. It needs a heading, one sentence and one action, and the type refuses it without them, so an empty list always leads somewhere.

### Skeleton

When: content is on its way and the shape is known. It tells screen readers "Laster" once and moves only if the person allows motion.

### Section

When: a group of facts the person can change, with its own save. This is how pages are built instead of one giant form.
It shows a read view and a "Rediger" button. Editing happens in place with "Lagre" and "Avbryt" inside the section, and only that section is saved.
States: reading, editing, saving, saved ("Lagret", stays until the next edit begins), error, and conflict. An error shows inline in an alert and the input stays. On a conflict the input also stays, and the person chooses "Se endringene" (shows the other version beside the input) or "Behold mine" (saves again against the other version). "Avbryt" after a conflict shows the current data.
Focus: Rediger moves focus to the first field; Lagre and Avbryt move it back to Rediger.
Leaving the page with unsaved input asks first. In `apps/web` use `EditableSection`, which is `Section` plus that check, so a feature cannot forget it. The edit view must not hold its own `form`; Section wraps it in one, so Enter in a field saves.

### ToggleChip

When: filtering a list by status (Alle, Forfalt, Snart frist, …). A pill shaped toggle button with `aria-pressed` and an optional count. Pressed shows a check icon, `border-primary`, weight 600 and the nav tint, so the state is never colour alone. Hide a chip whose count is 0, except Alle.

### StatTile

When: a count that opens the list behind it (Oversikt). One button card: the tone icon and label in the tone's text colour, the number (36px bold, tabular), and a sub line. Grid them with `repeat(auto-fit, minmax(150px, 1fr))`, two columns on a phone.

### IconTile

When: a square behind an icon. 36px plain (`bg-bg`, radius 8) for the kind of a case in a list; 56px in the tone's fill, bright border and text shade (radius 12) for the overall status. Decorative; the words beside it carry the meaning.

### ProgressBar and Segments

`ProgressBar`: how much is done (the årsplan, a quarter). A named `progressbar` with its numbers; an 8px or 10px track in `bg-border`, filled with `bg-primary`. `Segments`: equal steps, some used (the four days to report a TEA deviation), filled with the tone's bright shade. Segments are hidden from screen readers, so the words next to them must say the same.

### Avatar

Initials in a circle on `bg-nav-current-bg`: 32px in tables, 34px in the top bar, 56px on a person's page. Decorative; the name always sits next to it. `initialsOf(name)` takes the first letters of the first and last word.

### Timeline

The history of a case: an ordered list, a 10px ring dot, a muted "{when} · {who}" line, and what happened.

### DescriptionList

Facts as label and value pairs (Ansvarlig, Frist, Sak, Type), stacked so they fit a side column and a phone.

### RadioGroup cards

`RadioGroup variant="cards"` with `Radio description`: each choice is a bordered card with a title and a line under it, two side by side from 768px. The chosen card gets `border-primary` and the nav tint as well as the filled radio.

### StatusBadge (apps/web)

`features/status/status-badge.tsx` holds the one word per tone: I orden, Snart frist, Forfalt, Venter på deg, Planlagt. Pass a more precise word as children when a screen has one ("Forfalt for 17 dager").

### Tooltip

A short label on hover and on keyboard focus, for icon only controls such as the collapsed sidebar. The control keeps its own accessible name; the tooltip repeats it for sighted users and is hidden from screen readers. Never put information only in a tooltip.

### VisuallyHidden

When: text for screen readers that has no place on screen. Use it rarely; most things should be visible.

## Shell

The `AppShell` in `apps/web/src/features/shell` holds the skip link ("Hopp til innhold"), the header, and `main` with `tabIndex={-1}` so focus can land there after a route change. Every page has one `h1`, one `header`, one `main`.

- **Desktop (from 1024px):** a left sidebar (`w-sidebar`, 256px) with the brand row (the teal mark and "Grønt Lys"), the nav (40px rows, 15px text, the current item on `bg-nav-current-bg` in weight 600), and "Skjul menyen" at the bottom. Collapsed it is 72px, icons only; each link keeps its name for screen readers and shows a tooltip on hover and keyboard focus. The choice is kept in `localStorage`. The top bar (56px, the one `header`) holds the theme menu on the right.
- **Phone (below 1024px):** the top bar shows the mark and the page title. A bottom tab bar ("Snarveier") holds the first four nav items and "Meny", which opens the whole menu as a bottom sheet with 48px rows and the line about tracking cookies. Pages keep clear of the tab bar (`pb-tabbar`), and toasts sit above it (`bottom-toast`).
- **Nav:** `nav.ts` is the one list, with the roles that see each item. An item is added only when its route exists. Until sign in exists the shell shows the faglig leder's menu (`shellRole`).

## Styleguide

`/styleguide` shows every component in every state, in the current mode. It exists only in development and is not part of a production build. Playwright with axe checks it, and every route listed in `apps/web/e2e/routes.ts`, at 390px and 1280px in light and dark.
