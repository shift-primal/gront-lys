# 0005. Design system and UI foundation: tokens, app shell, and base components in `packages/ui`

**Date**: 2026-10-02
**Status**: Done

Condensed on 2026-10-18. The full original (build plan, API shapes, rationale, verify plan) is at [git 58181ff](https://github.com/shift-primal/gront-lys-app/tree/58181ff1248b1e781a7cc3a03b034c7948a3bc8a/docs/specs/0005-design-system-ui-foundation).

## Summary

This builds the look and the building blocks every screen uses: one set of colour, type and spacing values (tokens), a calm green brand with light and dark modes, an app shell that works on desktop and on a phone, and about 20 base components that work with the keyboard and meet WCAG 2.1 AA. The components live in `packages/ui` on shadcn/ui and Base UI, as [spec 0001](../0001-stack-architecture/index.md) decided. A development only styleguide page and automated checks (Playwright with axe) prove every component works at 390px wide and passes accessibility in both modes, so a feature page is built by composing tested parts and never by styling from scratch. `design.md` at the repo root is the living design system and has since moved past the starting values here; where they differ, `design.md` and `tokens.css` win.

## Decision

- **Option 1**: a `packages/ui` package of shadcn/ui components on Base UI, styled with Tailwind v4 from one hand written token file, with the shell and app specific patterns in `apps/web`.
- `packages/ui` imports no messages and no app code. It depends on React, Base UI, Tailwind (CSS only), Lucide and the small shadcn helpers (`class-variance-authority`, `clsx`, `tailwind-merge`). The app's CSS points Tailwind at the classes with `@source` on `packages/ui/src`. Stock shadcn `dark:` classes are replaced by token classes; the `dark` variant (`@custom-variant dark`) follows the `data-theme` attribute, or the device media query when there is no attribute.
- **Tokens**: CSS variables such as `--color-bg` in `tokens.css`, plain hex, light and dark. Colour roles: `bg`, `surface`, `text`, `text-muted`, `border` (decorative), `border-control` (3 to 1), `primary` (brand green), `on-primary`, `focus`, and `ok`, `warning`, `danger`, `info` (each a text colour on a tinted background). Also `on-danger`, `primary-hover`, `primary-active`, `danger-hover`, `disabled-bg`, `disabled-text` (disabled controls are exempt from contrast but stay readable), `link`, `link-visited`, `backdrop`, `nav-current-bg` and `focus-offset`, each with a pair in `contrast-pairs.ts`. Hover and active never carry meaning alone. Green is both the brand and the "ok" status, so a status is never told by colour alone.
- **Type**: Public Sans variable, self hosted through `@fontsource-variable/public-sans`. Scale in rem: `xs` 0.8125, `sm` 0.875, `base` 1, `lg` 1.125, `xl` 1.25, `2xl` 1.5, `3xl` 1.875. Weights 400 to 700; headings 600 with line height 1.25, body 1.5.
- **Layout**: Tailwind's 4px spacing scale and default breakpoints (`md` 768px, `lg` 1024px). Page gutter 16px below 768px, 24px from 768px, 32px from 1024px. Content max 72rem; text and forms max 40rem. Radius 6px on controls, 10px on cards and dialogs. Shadows only on popovers, drawers and dialogs. Motion 150ms ease, off under reduced motion.
- **Components** (`packages/ui/src/components/`, one file each, named exports): `Button` (primary, secondary, ghost, danger; icon only needs an aria label), `Input`, `Textarea`, `Select` (a styled native `<select>`, simplest and best on phones), `Checkbox`, `RadioGroup`, `Switch`, `Field` (label, hint, error), `Dialog`, `Drawer` (an edge anchored panel on Base UI Dialog, not shadcn's vaul drawer), `Menu`, `Tabs`, `Toast` (provider and `toast()`), `Badge`, `Card`, `Table`, `EmptyState`, `Section`, `PageHeader`, `Skeleton`, `VisuallyHidden`, `Icon` (Lucide wrapper, decorative by default). Shell in `apps/web/src/features/shell`: `AppShell`, `SkipLink`, `ThemeMenu`, `NavList`.
- **Theme without a server function**: `getTheme` is a `createIsomorphicFn`: on the server it reads the `theme` cookie with `getCookie`, in the browser `document.cookie`. It is not a server function, so no round trip on client navigation and the allow list of the guard test from [spec 0004](../0004-permission-model/index.md) stays empty. The root route calls it in `beforeLoad`, keeps the value in route context, and renders `<html data-theme>` only for `light` or `dark`. CSS: `:root` is light; `@media (prefers-color-scheme: dark) { :root:not([data-theme]) }` and `:root[data-theme='dark']` are dark. `ThemeMenu` writes or deletes the cookie in the browser, then calls `router.invalidate()`.
- **Section contract**: props `title`, `renderRead()`, `renderEdit()`, `isDirty`, `onSave(): Promise<{ ok: true } | { ok: false, kind: 'stale', renderTheirs(): ReactNode } | { ok: false, kind: 'error', message: string }>`, `onKeepMine()` (the caller re-sends the input with the version from the `stale` answer) and `onCancel()`. `Section` owns only the mode, focus and status display; the feature owns the form and the server call.
- **Value sources**: the nav's current item comes from the router location matched to `nav.ts`; nav labels are Paraglide message functions called at render; a `Badge` tone is mapped from a domain status by the feature, never inside `Badge`; Section conflict text comes from the `stale` result of [spec 0003](../0003-case-model/index.md); route change focus is set in the router's `onResolved` handler; styleguide labels are messages with the `styleguide_` prefix.
- **Playwright in CI**: the e2e job runs `vite dev` with the boot variables mapped from `TEST_DATABASE_URL*`, so the boot role check runs as in production; no mode skips the boot guard. Chromium only (`playwright install --with-deps chromium`, cached). One smoke test runs against the built `.output` for `/` and for the 404 on `/styleguide`. No new configuration or secrets.
- **Privacy**: no personal data is read or stored; the only cookie is `theme`; no third party request (fonts included). Toasts, inline status and the styleguide never carry real data.
- **Amended in build and later work** (recorded in `design.md`): the shell grew a collapsible desktop sidebar (state in `localStorage`) and, below 1024px, a bottom tab bar ("Snarveier") with the first four nav items plus "Meny", which opens the whole menu as a bottom sheet, in place of the top bar drawer alone. A `Tooltip` was added for icon only controls (the collapsed sidebar); it shows on hover and keyboard focus, repeats an accessible name the control already has, and never holds information of its own. The nav gained a role filter once auth landed (`roles` per entry in `nav.ts`). `packages/ui` also grew more components since (`InlineStatus`, `DescriptionList`, `Timeline`, `StatTile` and others).

## Rejected options

- **Every component on plain HTML and CSS**: menus, dialogs, selects and focus traps are the usual source of accessibility bugs; Base UI already tests them.
- **A full themed component library**: fights spec 0001, hard to restyle to a calm look, ships what we do not use.
- **Neutral slate brand with green only for status**: the name asks for a calm green.
- **Light mode only first**: users read for long stretches and want a dark choice.
- **Inter**: Public Sans is as clear and covers æ, ø and å.
- **localStorage theme with an inline script**: a server read cookie avoids the flash without inline scripts.
- **Tokens and shell only**: the first features need the components.
- **Unit tests only as proof**: only a real browser sees layout, focus and contrast.
- **Phosphor icons**: Lucide is the shadcn default and tree shakeable.
- **Always editable fields**: read view plus Rediger is calmer and fits the conflict handling of spec 0003.
- **Toasts for everything**: a toast can vanish before a screen reader or slow reader gets to it.
- **Disabled planned nav items**: the nav lists built routes only, so no dead links.
- **`packages/ui` importing Paraglide**: keeps the package free of i18n and the strings in one place.
- **A scroll container for tables on a phone**: stacked cards avoid sideways scroll and clipping.
- **Announcing only the title on route change**: moving focus to `main` lands keyboard and screen reader users on the new page.

## Acceptance criteria

- **AC-1** (tokens): One file, `packages/ui/src/styles/tokens.css`, defines every colour, type size, spacing step, radius, shadow and motion value as a CSS variable, for light and dark, in plain hex. Components and pages use only these tokens (no hex, rgb, hsl or oklch literal and no arbitrary value such as `w-[37px]` elsewhere; a Vitest test scans `packages/ui/src` and `apps/web/src`). Tailwind's default palette is off (`--color-*: initial` in `@theme`), so `text-white` or `bg-black/50` do not compile. A Vitest test computes the contrast of every pair in `contrast-pairs.ts` in both modes: at least 4.5 to 1 for text and 3 to 1 for control borders, focus rings and meaningful icons. A second test checks dark values exist for the same token set in the media query block and the `data-theme` block.
- **AC-2** (type): Public Sans (variable), served from our own origin, covering æ, ø and å. Body 16px, line height 1.5; the scale in Decision is the only set of sizes. A Playwright check, with Sentry off, asserts every request on every tested route goes to the app's own origin. Sentry's EU ingest is the one known exception in production.
- **AC-3** (theme): The user chooses Lys, Mørk or System in a menu in the shell; System is the default and follows the device. The choice is a cookie `theme` (`light` or `dark`, `Path=/`, one year, `SameSite=Lax`, `Secure` in production, no personal data); System deletes it (`Max-Age=0`). The server reads it so the first paint has the right theme with no flash. With no cookie and no JavaScript the page follows the device. `color-scheme` is set in CSS for light, dark and both overrides. Changing the theme re-renders the root, so it never snaps back after hydration.
- **AC-4** (shell): From 1024px a left sidebar holds the navigation; below 1024px a top bar has the app name, the theme menu and a menu button that opens the navigation in a drawer (since extended, see Decision). The first focusable element is a skip link ("Hopp til innhold") to `main`. Every page has one `h1`, a `header`, a `nav` with an accessible name, and one `main`; the current item has `aria-current="page"`. On desktop the `ThemeMenu` sits at the bottom of the sidebar and the brand block is the `header` landmark. Choosing a link in the drawer closes it. The navigation is one typed list in `apps/web/src/features/shell/nav.ts` holding only routes that exist, never `/styleguide`.
- **AC-5** (keyboard and focus): Every control works by keyboard alone in a logical order. Focus is always visible: a 2px ring with a 2px offset, drawn with `outline` so it shows in forced colors, at least 3 to 1 and never clipped. Escape closes a dialog, drawer, menu and select; an outside click closes a menu, select and drawer, and a dialog unless it holds unsaved input. Closing returns focus to the opener. Modals trap focus. After a route change to a different path, focus moves to `main` (`tabIndex={-1}`, `aria-labelledby` its `h1`), including when the drawer closes after a link; not on first load or on search or hash only changes. `main` is the one element exempt from the visible ring rule.
- **AC-6** (form controls): Every input, textarea, select, checkbox, radio group and switch sits in a `Field` with a visible label. Hint and error are linked with `aria-describedby`; an invalid control has `aria-invalid` and error text that begins with an icon and words, never colour alone; a required control says "Påkrevd" in text. Text inputs are at least 16px so phones do not zoom.
- **AC-7** (feedback): An action's result shows inline next to what changed, in a live region (`role="status"` for success, `role="alert"` for errors). A toast only for low importance or background results ("Utkast lagret automatisk"), never as the only place an error appears; it stays at least 8 seconds, pauses on hover or focus, is dismissable by keyboard, and sits in a polite live region.
- **AC-8** (section with one save): `Section` shows a read view with "Rediger"; editing happens in place with "Lagre" and "Avbryt", saving only that section. States: reading, editing, saving, saved (inline "Lagret", kept until the next edit), error, conflict. On conflict it keeps the input and shows the "someone changed this" message with "Se endringene" (the other version inline next to the input) and "Behold mine" (saves again against the version from the `stale` answer); Avbryt after a conflict shows the current data. Focus goes to the first field on Rediger and back to Rediger after Lagre or Avbryt. Leaving with unsaved input asks first through TanStack Router's `useBlocker` (its resolver driving our `Dialog`) plus `enableBeforeUnload`.
- **AC-9** (patterns): `EmptyState` requires a heading, one sentence and one action (the type refuses none). `Badge` takes a tone (`ok`, `warning`, `danger`, `info`, `neutral`) and always shows an icon and a text label. Below 768px `Table` shows each row as a stacked card, with real label elements per cell (hidden above 768px), never CSS generated text.
- **AC-10** (responsive): Every tested route works at 390px and 320px with no horizontal page scroll, no clipped text or control, and long Norwegian compound words wrapping. Controls are at least 44px high below 768px and 36px above. The layout survives 200 percent zoom and the WCAG 1.4.12 text spacing values; Playwright injects that spacing CSS and runs a 320px viewport.
- **AC-11** (strings): `packages/ui` holds no user visible text. Fixed strings ("Påkrevd", close buttons, "Laster", and Rediger, Lagre, Avbryt, Lagret, Se endringene, Behold mine) come from a typed `UiStrings` context that `apps/web` fills once from Paraglide messages; any use can override one by prop. A Vitest test, using the TypeScript compiler API, fails on JSX text nodes and literal `aria-label`, `placeholder` and `title` values in `packages/ui`.
- **AC-12** (motion and preferences): All animation is off or reduced under `prefers-reduced-motion: reduce`. Under `forced-colors: active` focus, borders and state stay visible; a Playwright run with `forcedColors: 'active'` asserts the focus outline and that buttons and inputs keep a border.
- **AC-13** (styleguide and proof): `/styleguide` shows every component in every state in the current mode, in development only: its `beforeLoad` throws `notFound()` unless `import.meta.env.DEV`, and the body is loaded lazily behind the same check so Vite drops it from a production build. The page carries `data-styleguide`, and a test greps the built `.output` for it and expects none. Playwright (Chromium) with `@axe-core/playwright` runs against `vite dev` on every route in `apps/web/e2e/routes.ts` at 390px and 1280px, light and dark, with no cookie under emulated device settings plus one run per mode with the cookie, failing on any WCAG 2.0 or 2.1 A or AA violation and any horizontal overflow. The `check` workflow runs it. A new page adds its route to that file in the same change.
- **AC-14** (documentation): `design.md` covers voice (plain bokmål, no role codes or spec IDs), colour, type, spacing, radius, motion, layout, and each component with when to use it, its states and its keyboard behaviour. A Vitest test fails when `design.md` names a token not in `tokens.css`.

## Key invariants

- No colour, size or spacing literal outside `tokens.css` and the Tailwind `@theme` mapping.
- No text in `packages/ui`; all of it arrives by props or `UiStrings`.
- A page never shows a status by colour alone, and never shows an error only in a toast.
- The styleguide never reaches production.
- The nav lists only routes that exist.

## Gotchas

- The tanstack-start skill describes the old Vinxi setup; check against current docs.
- `getTheme` must stay an isomorphic function, not a server function, or the spec 0004 guard test's allow list grows and every navigation pays a round trip.
- The theme change must go through `router.invalidate()` so the root re-renders; otherwise the attribute snaps back after hydration.
- Focus to `main` runs in `onResolved` and only when the path changes; filters and tabs (search or hash changes) must keep focus.
- No hover only tooltips: the one `Tooltip` repeats a name the control already has.
- Light and dark mean every colour pair is checked twice; a status colour that fails in one mode is fixed in that mode.
- The e2e job boots the real app, so it needs env and a database and is slower than unit tests; it runs on the push to `main` and on manual runs, not on PRs.
- shadcn components are copied in and owned by us; upgrades are manual.

## Where it lives

- Tokens and base CSS: `packages/ui/src/styles/tokens.css`, `base.css`, `contrast-pairs.ts`
- Strings: `packages/ui/src/strings.tsx`; the app fills it in `apps/web/src/features/shell/ui-strings.tsx`
- Components: `packages/ui/src/components/` (`Textarea` is in `input.tsx`); `packages/ui/components.json`
- Shell: `apps/web/src/features/shell/` (`app-shell.tsx`, `nav.ts`, `nav-list.tsx`, `tab-bar.tsx`, `theme.ts`, `theme-cookie.ts`, `theme-menu.tsx`, `route-focus.tsx`, `skip-link.tsx`, `unsaved-guard.tsx`, `editable-section.tsx`)
- Styleguide: `apps/web/src/routes/styleguide.tsx`, body in `apps/web/src/features/styleguide/styleguide.tsx`
- Tests: `packages/ui/tests/styles/` (contrast, tokens, no literals), `packages/ui/tests/no-text.test.ts`, `packages/ui/tests/design-md.test.ts`; Playwright in `apps/web/e2e/` (`routes.ts`, `a11y.spec.ts`, `prod.spec.ts`, `preferences.spec.ts`, `shell.spec.ts`), config `apps/web/playwright.config.ts`
- CI: the `e2e` job in `.github/workflows/check.yml`
- Docs: `design.md`, `packages/ui/AGENTS.md`

## Open

- [ ] A form error summary (a list of errors at the top of a long form) belongs to the first long multi field form that needs it; none is built yet.
