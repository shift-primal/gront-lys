# apps/web

## Overview

The TanStack Start app: routes, server functions, public pages, and the plain server routes (`/api/health` now; `/api/auth/*`, `/api/events` SSE, and webhooks later). Built to a Nitro node server in `.output/` and shipped as the `web` Docker image.

## Stack

TanStack Start 1.168 + TanStack Router 1.170, React 19.3, Vite 8 with Nitro 3 (beta), Paraglide plugin, `@sentry/tanstackstart-react`. Versions are pinned exactly; read release notes before bumping.

## Key files

| File | Owns |
|---|---|
| `src/nitro/startup.ts` | Boot: validates env, inits Sentry, checks both db roles stay under RLS (requests wait for it), logs "web ready". Bad env or a wrong role stops the process here |
| `src/server.ts` | Server entry wrapped with Sentry |
| `src/routes/` | File routes; `routeTree.gen.ts` is generated, never edit it |
| `src/features/access/school-fn.ts` | `schoolInput` and `schoolHandler`: every server function's validator and handler (opens the school, runs `can`, logs refusals by ids), and `configureSchoolFns` for boot |
| `src/features/shell/` | App shell: sidebar (collapsible), top bar, phone tab bar and drawer, nav, theme cookie and menu, focus on route change, `UiStrings` filled from Paraglide |
| `src/features/styleguide/`, `src/routes/styleguide.tsx` | `/styleguide`: every `@gront-lys/ui` component in use, which the e2e and axe checks drive |
| `src/styles.css` | Imports `@gront-lys/ui/base.css` and points Tailwind's `@source` at `packages/ui/src` |
| `e2e/`, `playwright.config.ts` | Playwright plus axe, Chromium only, against `pnpm dev`; `E2E_PROD=1` also runs `prod.spec.ts` on the built server at :3100 |
| `vite.config.ts` | Plugins; local env comes from varlock through the root `pnpm dev` |
| `Dockerfile` | Built from the repo root: `docker build -f apps/web/Dockerfile .` |

## Commands

```bash
pnpm dev:web                         # from root: compiles i18n, then vite dev on :3000
pnpm --filter web typecheck          # generates routes, then tsc
pnpm --filter web build
pnpm e2e                             # from root: compiles i18n, then Playwright through varlock
```

## Conventions

- Import app code with the `#/` alias (`#/routes/...`), shared code via `@gront-lys/*`.
- Reads and writes go through server functions only; no public REST or GraphQL API.
- Every server function is a top level `createServerFn(...)` with `.validator(schoolInput(…))` and `.handler(schoolHandler('<action>', …))` (spec 0004). The Start compiler forbids wrapping `createServerFn` in a factory, and `tests/features/access/server-fn-guard.test.ts` fails CI on a chain without both.
- Features live in folders by domain under `src/features/<domain>/`; route files stay thin and import from there.
- A new page adds its route to `e2e/routes.ts` in the same change, so the axe run covers it.
- Build pages from `@gront-lys/ui` parts and import icons from `@gront-lys/ui/icons`, never from `lucide-react` directly.

## Gotchas

- Env is read from `process.env` at runtime. Only `VITE_` prefixed vars reach the browser, and they are baked in at build time (see `VITE_SENTRY_DSN` in CI).
- Route files need a default export or `Route` export as TanStack demands; this is an allowed exception to named exports only.
- A package that `@gront-lys/ui` imports and that pulls in CommonJS calling `require('react')` (like `@base-ui/react`) must also be a dependency here. Otherwise Vite inlines it in the SSR build, leaves a runtime `require('react')`, and the production server loads a second React and answers 500 on every page (dev still works). `e2e/prod.spec.ts` checks for it.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
