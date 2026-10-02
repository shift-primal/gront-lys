# 0005. Design system and UI foundation: tokens, app shell, and base components in `packages/ui`

**Date**: 2026-10-02
**Status**: In Progress

## Summary

This builds the look and the building blocks every screen will use: one set of colour, type and spacing values (called tokens), a calm green brand with light and dark modes, an app shell (sidebar on desktop, a menu drawer on a phone), and about 20 base components that work with the keyboard and meet WCAG 2.1 AA (the accessibility level the law asks for). The components live in `packages/ui` on shadcn/ui and Base UI, as spec 0001 decided. A development only styleguide page and automated checks (Playwright with axe) prove every component works at 390px wide and passes accessibility in both modes, before any real feature depends on it.

## Requirements

**User stories**:
- As a faglig leder, I want a calm, plain looking tool in bokmål that I can use on my phone between lessons, so that I trust it and can act without hunting.
- As a faglig leder who uses a keyboard or a screen reader, I want every control reachable, labelled and announced, so that nothing in the tool is out of reach.
- As a faglig leder who prefers a dark screen, I want a dark mode I can switch on once and that stays, so that I am not blinded and the choice is remembered.
- As the builder of later slices, I want a tested set of tokens, shell and components, so that a feature page is built by composing them and never by styling from scratch.

**Acceptance criteria**:
- **AC-1** (tokens): One file, `packages/ui/src/styles/tokens.css`, defines every colour, type size, spacing step, radius, shadow and motion value as a CSS variable, for light and for dark. Components and pages use only these tokens (no hex, rgb, hsl or oklch literal and no arbitrary value such as `w-[37px]` outside that file; a Vitest test scans `packages/ui/src` and `apps/web/src` for them). Tailwind's default palette is switched off (`--color-*: initial` in `@theme`), so classes like `text-white` or `bg-black/50` do not compile. Colour values in `tokens.css` are plain hex only. The pairs to check live in `packages/ui/src/styles/contrast-pairs.ts`; a Vitest test computes the contrast of every pair in both modes: at least 4.5 to 1 for text and 3 to 1 for borders of controls, focus rings and icons that carry meaning. A second test checks the dark values are defined for the same token set in the media query block and the `data-theme` block.
- **AC-2** (type): The typeface is Public Sans (variable), served from our own origin, covering æ, ø and å. Body text is 16px with line height 1.5; the scale in the Decision section is the only set of sizes. A Playwright check, run with Sentry switched off, asserts every request on every tested route goes to the app's own origin (no third party font or script call). Sentry's EU ingest is the one known exception in production.
- **AC-3** (theme): The user can choose Lys, Mørk or System in a menu in the shell. System is the default and follows the device. The choice is kept in a cookie named `theme` (value `light` or `dark`, `Path=/`, one year, `SameSite=Lax`, `Secure` in production, no personal data). Choosing System deletes the cookie (`Max-Age=0`). The cookie is read on the server so the first paint already has the right theme with no flash. With no cookie and no JavaScript, the page still follows the device setting. `color-scheme` is set in CSS for light, dark and both overrides, so native controls and scrollbars follow the theme. Changing the theme re-renders the root, so it never snaps back after hydration.
- **AC-4** (shell): From 1024px wide, a left sidebar holds the navigation. Below 1024px, a top bar has the app name, the theme menu and a menu button that opens the navigation in a drawer. The first focusable element is a skip link ("Hopp til innhold") to `main`. Every page has one `h1`, a `header`, a `nav` with an accessible name, and one `main`. The current item has `aria-current="page"`. On desktop the `ThemeMenu` sits at the bottom of the sidebar, and the sidebar's brand block is the `header` landmark. `/styleguide` is not in `nav.ts`. Choosing a link in the drawer closes it. The navigation is one typed list in `apps/web/src/features/shell/nav.ts`, holding only routes that exist, so no item ever leads to a dead page.
- **AC-5** (keyboard and focus): Every control works with the keyboard alone, in a logical order. Focus is always visible: a 2px ring with a 2px offset, drawn with `outline` so it also shows in forced colors mode, at least 3 to 1 against its surroundings and never clipped. Escape closes a dialog, drawer, menu and select; a click outside closes a menu, select and drawer, and closes a dialog unless the dialog is marked as holding unsaved input. Closing returns focus to the control that opened it. Modals trap focus while open. After a route change to a different path, focus moves to `main` (which has `tabIndex={-1}` and `aria-labelledby` pointing at its `h1`) so screen reader and keyboard users start at the new page; this includes closing the nav drawer after a link, where focus goes to `main` and not back to the menu button. It does not run on first load or on search or hash only changes (filters and tabs keep focus). `main` is the one element exempt from the visible ring rule, because it is a programmatic target, not a control.
- **AC-6** (form controls): Every input, textarea, select, checkbox, radio group and switch sits in a `Field` with a visible label. Hint and error text are linked with `aria-describedby`; an invalid control has `aria-invalid` and error text that begins with an icon and the words of the error, never colour alone; a required control says "Påkrevd" in text. Text inputs are at least 16px so phones do not zoom in on focus.
- **AC-7** (feedback): The result of an action shows inline next to what changed, in a live region (`role="status"` for success, `role="alert"` for errors). A toast is allowed only for low importance or background results (for example "Utkast lagret automatisk"), never as the only place an error appears. A toast stays at least 8 seconds, pauses while hovered or focused, can be dismissed with the keyboard, and sits in a polite live region.
- **AC-8** (section with one save): The `Section` component shows a read view with a "Rediger" button. Editing happens in place, with "Lagre" and "Avbryt" inside the section, and only that section is saved. States: reading, editing, saving, saved (inline "Lagret"), error, and conflict. On conflict the section keeps the user's input and shows the "someone changed this" message with the actions "Se endringene" and "Behold mine", fed by the `stale` view of spec 0003. Focus moves to the first field on Rediger and back to Rediger after Lagre or Avbryt. Leaving the page with unsaved input asks first, through TanStack Router's `useBlocker` (with its resolver driving our `Dialog`) plus `enableBeforeUnload` for closing the tab. "Lagret" stays until the next edit begins. "Behold mine" saves the user's input again against the version from the `stale` answer; "Se endringene" shows the other version inline next to the input; Avbryt after a conflict shows the current data. The props are in Feature design.
- **AC-9** (patterns): `EmptyState` requires a heading, one sentence and one action, so an empty list always leads somewhere (the type refuses no action). `Badge` takes a tone (`ok`, `warning`, `danger`, `info`, `neutral`) and always shows an icon and a text label, never colour alone. Below 768px, `Table` shows each row as a stacked card with a label per value instead of scrolling sideways. The card layout is real label elements per cell (hidden from view above 768px), never CSS generated text, so screen readers read it.
- **AC-10** (responsive): Every tested route works at 390px and at 320px wide with no horizontal page scroll, no clipped text or control, and long Norwegian compound words wrapping instead of overflowing. Controls are at least 44px high below 768px (a choice beyond AA, for fingers on a phone) and at least 36px above it. The layout survives 200 percent zoom and the WCAG 1.4.12 text spacing values; Playwright checks them by injecting that spacing CSS and by running a 320px wide viewport.
- **AC-11** (strings): `packages/ui` holds no user visible text. Fixed strings that components need ("Påkrevd", close buttons, "Laster", and the Section words Rediger, Lagre, Avbryt, Lagret, Se endringene, Behold mine) come from a typed `UiStrings` context that `apps/web` fills once from Paraglide messages in `packages/i18n/messages/nb.json`; any single use can override a string by a prop. A Vitest test, using the TypeScript compiler API, scans the `packages/ui` source for JSX text nodes and for literal `aria-label`, `placeholder` and `title` values and fails on any.
- **AC-12** (motion and preferences): All animation is off or reduced under `prefers-reduced-motion: reduce`. Under `forced-colors: active`, focus, borders and state stay visible; a Playwright run with `forcedColors: 'active'` asserts the focus outline is present and that buttons and inputs keep a border.
- **AC-13** (styleguide and proof): A route `/styleguide` shows every component in every state in the current mode. It exists only in development: the route file stays, its `beforeLoad` throws `notFound()` unless `import.meta.env.DEV`, and the page body is loaded lazily behind that same check so Vite drops it from a production build. The page carries the marker `data-styleguide`, and a test greps the built `.output` for it and expects none. Playwright (Chromium only) with `@axe-core/playwright` runs against `vite dev` on every route in `apps/web/e2e/routes.ts` (today `/` and `/styleguide`) at 390px and 1280px, in light and dark, with no cookie under emulated light and dark device settings, plus one run per mode with the cookie, and fails on any WCAG 2.0 A, 2.0 AA, 2.1 A or 2.1 AA violation and on any horizontal overflow. A job in the `check` workflow runs it. A new page adds its route to that file in the same change.
- **AC-14** (documentation): `design.md` at the repo root covers voice (plain bokmål, no role codes or spec IDs), colour, type, spacing, radius, motion, layout, and each component with when to use it, its states and its keyboard behaviour. A Vitest test fails when `design.md` names a token that is not in `tokens.css`.

## Decision

**Chosen option**: Option 1: a `packages/ui` package of shadcn/ui components on Base UI, styled with Tailwind v4 from one hand written token file, with the shell and app specific patterns in `apps/web`.

**Implementation skills**: `shadcn` (user level skill, `~/.agents/skills/shadcn/`) · `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`, describes the old Vinxi setup, check against current docs) · `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-router/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

The options, each sub decision with its runner up, and the reasoning: see [rationale.md](rationale.md).

## Feature design

### Where things live

| Place | Holds |
|---|---|
| `packages/ui/src/styles/tokens.css` | Every token, light and dark (AC-1) |
| `packages/ui/src/styles/contrast-pairs.ts` | The text and background pairs the contrast test checks (AC-1) |
| `packages/ui/src/strings.ts` | `UiStrings` type and context provider (AC-11) |
| `packages/ui/src/styles/base.css` | Tailwind v4 import, `@theme` mapping of the tokens (palette off), `@custom-variant dark` for both the media query and `data-theme`, font faces, base element styles, reduced motion and forced colors rules |
| `packages/ui/src/components/` | One file per base component, named exports (AC-5 to AC-9, AC-11) |
| `packages/ui/components.json` | shadcn config (Base UI flavour, `cssVariables: true`) |
| `apps/web/src/features/shell/` | `AppShell`, `ThemeMenu`, `nav.ts`, `getTheme`, focus on route change (AC-3, AC-4, AC-5) |
| `apps/web/src/routes/styleguide.tsx` | Dev only proof page (AC-13) |
| `apps/web/e2e/` | Playwright config, `routes.ts`, `a11y.spec.ts` (AC-10, AC-13) |
| `design.md` | The written design system (AC-14) |

`packages/ui` imports no messages and no app code. It depends on React, Base UI, Tailwind (CSS only), Lucide and the small shadcn helpers only. The app's CSS tells Tailwind where the classes live with `@source` pointing at `packages/ui/src`. Components use tokens only: stock shadcn `dark:` classes are replaced by token classes, and the `dark` variant follows the user's choice (attribute) or the device (media query when there is no attribute).

### Tokens (starting values, tuned only through the contrast test)

Colour roles, each with a light and a dark value. Names are CSS variables such as `--color-bg`. Hex values are the starting point; AC-1's test is the authority.

| Role | Light | Dark |
|---|---|---|
| `bg` page | `#fafaf9` | `#0c0a09` |
| `surface` cards, popovers | `#ffffff` | `#1c1917` |
| `text` | `#1c1917` | `#fafaf9` |
| `text-muted` | `#57534e` | `#a8a29e` |
| `border` decorative | `#e7e5e4` | `#292524` |
| `border-control` inputs, 3 to 1 | `#78716c` | `#a8a29e` |
| `primary` brand green | `#15803d` | `#4ade80` |
| `on-primary` | `#ffffff` | `#052e16` |
| `focus` | `#1d4ed8` | `#93c5fd` |
| `ok` | `#15803d` on `#f0fdf4` | `#86efac` on `#052e16` |
| `warning` | `#92400e` on `#fffbeb` | `#fcd34d` on `#2a1a05` |
| `danger` | `#b91c1c` on `#fef2f2` | `#fca5a5` on `#2a0a0a` |
| `info` | `#1d4ed8` on `#eff6ff` | `#93c5fd` on `#0a1a33` |

Also defined, each with a light and a dark value and a pair in `contrast-pairs.ts`: `on-danger` (`#ffffff` light, `#2a0a0a` dark, so text on a danger button passes), `primary-hover`, `primary-active`, `danger-hover`, `disabled-bg` and `disabled-text` (disabled controls are exempt from contrast but stay readable), `link` and `link-visited`, `backdrop` (dialog and drawer overlay, opaque enough that text behind it is not an issue), `nav-current-bg`, and `focus-offset`. Hover and active never carry meaning alone.

Green is the brand and also the "ok" status, so a status is never told by colour alone (AC-9).

Type: Public Sans variable. Scale in rem: `xs` 0.8125, `sm` 0.875, `base` 1, `lg` 1.125, `xl` 1.25, `2xl` 1.5, `3xl` 1.875. Weights 400, 500, 600, 700. Headings use 600. Body line height 1.5, headings 1.25.

Spacing: Tailwind's 4px scale. Page gutter 16px below 768px, 24px from 768px, 32px from 1024px. Page content max width 72rem; text and forms max 40rem. Radius: 6px controls, 10px cards and dialogs. Shadows only on popovers, drawers and dialogs. Motion: 150ms ease for state changes, off under reduced motion. Breakpoints: Tailwind defaults (`md` 768px, `lg` 1024px).

### Components

`packages/ui` (base): `Button` (primary, secondary, ghost, danger; icon only needs an aria label), `Input`, `Textarea`, `Select` (a styled native `<select>`, which is simplest and best on phones), `Checkbox`, `RadioGroup`, `Switch`, `Field` (label, hint, error), `Dialog`, `Drawer` (built on Base UI Dialog, as an edge anchored panel; not shadcn's vaul based drawer), `Menu`, `Tabs`, `Toast` (provider and `toast()`), `Badge`, `Card`, `Table`, `EmptyState`, `Section`, `PageHeader`, `Skeleton`, `VisuallyHidden`, `Icon` (Lucide wrapper, decorative by default). No hover only tooltips: they fail keyboard and touch users.

`apps/web/src/features/shell`: `AppShell`, `SkipLink`, `ThemeMenu`, `NavList`.

### Theme without a server function

`getTheme` is a `createIsomorphicFn`: on the server it reads the `theme` cookie with `getCookie`, in the browser it reads `document.cookie`. It is not a server function, so no network round trip on client navigation and the allow list of the guard test from spec 0004 stays empty. The root route calls it in `beforeLoad` and keeps the value in route context. The root renders `<html data-theme>` only for `light` or `dark`. CSS: `:root` is light, `@media (prefers-color-scheme: dark) { :root:not([data-theme]) }` and `:root[data-theme='dark']` are dark. `ThemeMenu` writes or deletes the cookie in the browser, then calls `router.invalidate()` so the root re-renders with the new value.

### Section contract

`Section` props: `title`, `renderRead()`, `renderEdit()`, `isDirty`, `onSave(): Promise<{ ok: true } | { ok: false, kind: 'stale', renderTheirs(): ReactNode } | { ok: false, kind: 'error', message: string }>`, `onKeepMine()` (the caller re-sends the input with the version from the `stale` answer), and `onCancel()`. `Section` owns only the mode, focus and status display; the feature owns the form (TanStack Form later) and the call to the server function.

### Playwright in CI

The e2e job runs `vite dev` and maps the existing `TEST_DATABASE_URL*` variables to the boot variables (`DATABASE_URL`, the platform URL and the rest), so the boot role check runs and passes as in production. Chromium only: `playwright install --with-deps chromium`, cached. One extra smoke test runs against the built `.output` for `/` and for the 404 on `/styleguide`. No mode skips the boot guard.

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| First paint | Theme | `theme` cookie via `getTheme` (isomorphic), else the device setting via CSS |
| Nav | Which item is current | The router location, matched to `nav.ts` entries |
| Nav | Item label | A Paraglide message function in `nav.ts`, called at render |
| Page | Document title and `h1` | The route's `head` and component, from messages |
| Badge | Tone | A prop from the caller, mapped from a domain status by the feature, never inside `Badge` |
| Section | Conflict text and the other person's changes | The `stale` result and its `CaseView` from spec 0003, passed in as props |
| Section | Dirty state | The form state of the caller (TanStack Form, later) via an `isDirty` prop |
| Route change | Focus target | `main` with `tabIndex={-1}`, focused in the router's `onResolved` handler |
| Styleguide | Every label | Paraglide messages with the `styleguide_` prefix |

### Key invariants

- No colour, size or spacing literal outside `tokens.css` and the Tailwind `@theme` mapping.
- No text in `packages/ui`.
- A page never shows a status by colour alone, and never shows an error only in a toast.
- The styleguide never reaches production.

### Security and privacy

No personal data is read or stored. The only cookie is `theme`. No third party request is made (fonts included). The toast, inline status and styleguide never carry real data.

### Configuration required

None. The Playwright job reuses the `TEST_DATABASE_URL*` secrets the integration tests already have (see Playwright in CI).

### New dependencies (versions pinned exactly at install)

`@base-ui/react`, `tailwindcss`, `lucide-react`, `@fontsource-variable/public-sans`, `class-variance-authority`, `clsx`, `tailwind-merge` in `packages/ui`, and `@tailwindcss/vite` in `apps/web`; `@playwright/test` and `@axe-core/playwright` as root dev dependencies.

### Critical test scenarios

- Contrast: every pair in `design.md` passes in both modes, verifies **AC-1**.
- No flash: with cookie `theme=dark`, the server HTML has `data-theme="dark"`; with no cookie, no attribute, verifies **AC-3**.
- Keyboard: tab through the shell; open the drawer, menu and a dialog; Escape and outside click close them and focus returns, verifies **AC-4**, **AC-5**.
- Forms: submit an invalid field; the error is linked, announced and has text, verifies **AC-6**.
- Section conflict: save with a `stale` result; the input stays and both actions work by keyboard, verifies **AC-8**.
- Overflow: at 320px and 390px no route scrolls sideways, in both modes, verifies **AC-10**.
- Production: a built `.output` answers 404 on `/styleguide` and holds no `data-styleguide` marker, verifies **AC-13**.
- Preferences: forced colors, 320px, text spacing and both device schemes with no cookie, verifies **AC-3**, **AC-10**, **AC-12**.
- Axe: zero WCAG A and AA violations on every listed route, verifies **AC-13**.

## Build plan

Approach: Tracer Bullet (project default). First a thin real thread through every layer, then thicken it.

1. **Thin thread**: add Tailwind v4 and `tokens.css`, self hosted Public Sans, `Button`, a minimal `AppShell` with the skip link, `getTheme` and the `theme` cookie, the `/` page restyled, Playwright with axe on `/` at 390px and 1280px in both modes, and the CI job. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-13** (first route), **AC-14** (first draft of `design.md` and its token test).
2. **Shell**: sidebar and drawer, `nav.ts`, `ThemeMenu`, focus on route change, `PageHeader`. Satisfies **AC-4**, **AC-5**, **AC-10**.
3. **Form controls**: `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`, `Switch`. Satisfies **AC-6**, **AC-5**, **AC-11**.
4. **Overlays and feedback**: `Dialog`, `Drawer`, `Menu`, `Tabs`, `Toast`, inline status. Satisfies **AC-5**, **AC-7**, **AC-12**.
5. **Display and patterns**: `Badge`, `Card`, `Table`, `EmptyState`, `Skeleton`, `Section`. Satisfies **AC-8**, **AC-9**, **AC-10**.
6. **Styleguide and proof**: the full `/styleguide` with every state, the production exclusion test, the strings scan, the forced colors and reduced motion checks, finish `design.md`. Satisfies **AC-11**, **AC-12**, **AC-13**, **AC-14**.

## Consequences

**Positive**:
- Every later page is built by composing tested parts, and accessibility is checked in CI on every route.
- One token file makes a later rebrand, or a new mode, a small change.
- Tracer Bullet slice 1 proves Tailwind, Base UI, fonts, cookies and Playwright work end to end early.

**Negative / tradeoffs**:
- Light and dark both mean every colour pair is checked twice, and a status colour that fails in one mode must be fixed there.
- About 20 components are built and tested before a real feature needs them; unused ones may need rework.
- Playwright in CI needs the web app to boot, which needs the env and the database, so the job is slower than unit tests.

**Neutral**:
- shadcn components are copied into the repo and owned by us; upgrades are manual.
- Components take all text as props, so feature code wraps them with messages.
- Slice 1 changes the placeholder home page and its messages.

## Follow-up

- [ ] Cross check kept the engineer's scope (about 20 components) over a smaller first set; if the first features need fewer, `/develop` may defer Tabs, Switch and Skeleton to the slice that needs them.
- [ ] A form error summary (a list of errors at the top of a long form) belongs to the first multi field form feature, not here.
- [ ] Add a nav role filter when auth (Better Auth) lands and the member role is available to the shell.
- [ ] `/sync` records `packages/ui`, `design.md` and the new commands in `AGENTS.md`, adds `packages/ui/AGENTS.md`, and adds the Tailwind and Base UI rules.
- [ ] Revisit a bottom navigation bar for phones if the nav list stays at five items or fewer once features ship (runner up to the drawer).
