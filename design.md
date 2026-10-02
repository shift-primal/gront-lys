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

## Voice

Plain bokmål. Short sentences. Say what the person can do, not what the system is. No role codes, no spec IDs, no internal names in the UI. Every UI string is a Paraglide message in `packages/i18n/messages/nb.json`; components in `packages/ui` hold no text of their own and take it from props or from the `UiStrings` context.

## Colour

Colours come in pairs for light and dark, set on `:root`. The brand is a calm green. Green is also the "ok" status, so a status always carries an icon and a label.

| Role | Tokens |
|---|---|
| Page and card | `--c-bg`, `--c-surface` |
| Text | `--c-text`, `--c-text-muted` |
| Lines | `--c-border` for decoration, `--c-border-control` for inputs and anything that must be seen (3 to 1) |
| Brand | `--c-primary`, `--c-primary-hover`, `--c-primary-active`, `--c-on-primary` |
| Focus | `--c-focus`, `--c-focus-offset` |
| Status | `--c-ok` and `--c-ok-bg`, `--c-warning` and `--c-warning-bg`, `--c-danger` and `--c-danger-bg`, `--c-info` and `--c-info-bg` |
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

Built so far. The rest arrive with their slice and are added here when they do.

### Button

When: any action the person takes. One primary button per section.
Variants: `primary`, `secondary`, `ghost`, `danger`. States: rest, hover, active, focus, disabled.
Keyboard: Tab to reach, Enter or Space to press. A button with only an icon needs an `aria-label`; the type refuses it otherwise.

### PageHeader

When: the top of every page. It holds the one `h1` (with the id the `main` landmark points at), an optional lead sentence, and optional actions.

### Icon

When: any icon. A thin wrapper over Lucide, decorative by default (hidden from screen readers). Pass a label only when the icon stands alone. Import icons from `@gront-lys/ui/icons`, never from the icon library.

## Shell

The `AppShell` in `apps/web/src/features/shell` holds the skip link ("Hopp til innhold"), the header, and `main` with `tabIndex={-1}` so focus can land there after a route change. Every page has one `h1`, one `header`, one `main`.

## Styleguide

`/styleguide` shows every component in every state, in the current mode. It exists only in development and is not part of a production build. Playwright with axe checks it, and every route listed in `apps/web/e2e/routes.ts`, at 390px and 1280px in light and dark.
