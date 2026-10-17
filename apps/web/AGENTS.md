# apps/web

## Overview

The TanStack Start app: routes, server functions, public pages, and the plain server routes (`/api/health`, `/api/auth/*` and Mailjet's `/api/email/events` now; `/api/events` SSE later). Built to a Nitro node server in `.output/` and shipped as the `web` Docker image.

## Stack

TanStack Start 1.168 + TanStack Router 1.170, React 19.3, Vite 8 with Nitro 3 (beta), Paraglide plugin, `@sentry/tanstackstart-react`, Better Auth 1.7, TanStack Form 1.33. Versions are pinned exactly; read release notes before bumping.

## Key files

| File | Owns |
|---|---|
| `src/nitro/startup.ts` | Boot: validates env, inits Sentry, checks both db roles stay under RLS (requests wait for it), logs "web ready". Bad env or a wrong role stops the process here |
| `src/server.ts` | Server entry wrapped with Sentry |
| `src/routes/` | File routes; `routeTree.gen.ts` is generated, never edit it |
| `src/features/access/school-fn.ts` | `schoolInput` and `schoolHandler`: every server function's validator and handler (opens the school, runs `can`, logs refusals by ids); deps come from `serverContext()`, and `configureSchoolFns` swaps them in tests |
| `src/features/access/account-fn.ts` | `accountInput` and `accountHandler`: the pair for server functions outside a school (runs inside `withAccount`, `unauthenticated` with no session) |
| `src/features/access/platform-fn.ts` | `platformInput` and `platformHandler`: the pair for admin server functions (checks `system_admin`, runs on the platform role, `not_found` for everyone else) ([spec 0008](../../docs/specs/0008-school-provisioning/index.md)) |
| `src/features/access/invite-fn.ts` | `inviteInput` and `inviteHandler`: the pair for the invite page only (looks the link up by its token hash, shares one IP throttle) |
| `src/features/admin/` | `/admin`, `/admin/skoler/ny` and `/admin/skoler/$schoolId`: the school list, creating a school, renaming it, the data processing agreement, the leader invite with resend and withdraw, and pause, resume and close (`school-running.tsx`); `words.ts` and `form-words.ts` turn core's states and refusals into Paraglide words |
| `src/features/invite/` | `/invitasjon`: reads the link, then sets a password and signs in, or accepts with "Godta" when signed in as the invited account (`actions.ts`, `server.ts`); `token.ts` checks a token's shape on the server (making and hashing tokens lives in `@gront-lys/db`, shared with the worker), `token-pattern.ts` is the shape check the browser may import, `stored-token.ts` keeps it in `sessionStorage`; `delivery.ts` (email or copied link, and the answer a leader sees) and `once-link.tsx` (the link shown once) are shared by the admin and people invites |
| `src/features/people/` | `/s/$schoolSlug/personer`, for the active faglig leder only ([spec 0010](../../docs/specs/0010-teacher-office-accounts/index.md)): the people list, invite by email or copied link, resend and withdraw, deactivate, reactivate, role change, and the reset email (`reset.ts` runs Better Auth's own `requestPasswordReset` for the person's address, which the leader never sees); `words.ts` turns states and refusals into Paraglide words |
| `src/features/school-info/` | `/s/$schoolSlug/skole`, for the active faglig leder only ([spec 0011](../../docs/specs/0011-school-information/index.md)): the school sections (each saved on its own, the org number confirm) and the classes offered with their TEA date and removal; `words.ts` turns refusals into Paraglide words |
| `src/features/teachers/` | `/s/$schoolSlug/laerere` (the list, for the active faglig leder only), `/s/$schoolSlug/laerere/$memberId` (a card: the leader on any, a teacher or deputy on their own) and `/s/$schoolSlug/mitt-laererkort` ([spec 0013](../../docs/specs/0013-teacher-list-card/index.md)): search, status and class filter (`klasse`) in the URL, the "Klasser" column, the card sections each saved on its own (`card-sections.tsx`, with the leaving confirm), the competence dialogs (`competences.tsx`), class authorisations (`authorisation-section.tsx`) and deputy areas (`deputy-section.tsx`) ([spec 0015](../../docs/specs/0015-class-authorisations-deputy-areas/index.md)); `words.ts` turns states and refusals into Paraglide words |
| `src/features/readiness/` | `/s/$schoolSlug/laerere/klasser`, the "Klasser" tab beside the teacher list (`teachers/teachers-tabs.tsx`, with the red count), and the Innboks line (`summary.tsx`) ([spec 0022](../../docs/specs/0022-compliance-readiness-board/index.md)): `getReadiness` and `readinessSummary` under `readiness.view` (leader only), the board with the confirm and TEA dialogs reused on it, card links landing on the section ids `klassegodkjenninger`, `kompetanse`, `helseattest` and `faglig-medansvarlig`; `words.ts` words every gap kind and rule |
| `src/features/auth/` | Sign in, forgot and reset pages; `auth.ts` (Better Auth config, the email throttle, hooks, account events), `server.ts` (`serverContext()`: env, logger, db, Better Auth, built on first use), `guard.ts` (`requireAccount`, `landingHref`), `breach.ts` (Pwned Passwords check) |
| `src/routes/api/auth/$.ts` | `/api/auth/*`: only the Better Auth endpoints in `allowedAuthPaths` get through (sign in and out, the reset, the two factor endpoints and `change-password`), every other path is 404 |
| `src/features/email/`, `src/routes/api/email/events.ts` | `POST /api/email/events`: Mailjet's event callback (basic auth `mailjet:<MAILJET_WEBHOOK_SECRET>`, 404 when the secret is unset), applied through core's move rule on the platform role; logs ids, kinds and codes only ([spec 0009](../../docs/specs/0009-transactional-email/index.md)) |
| `src/features/account/` | `/konto` (sessions, "Bytt passord", "Bytt e-post" in `email-change.ts`), `/konto/to-trinn` (two factor setup, new codes, set up again, turn off, remembered browsers), `/bekreft-epost` (the email change links, through `email-link.ts`), the step up dialog (`step-up.tsx`, `step-up-action.ts`) ([spec 0014](../../docs/specs/0014-two-factor-step-up-account/index.md)), `/velg-skole`, `/ingen-skole`, `accountLanding` (where sign in lands; `/admin` for a system admin with no school), and `system-admin.ts` (`amISystemAdmin`, kept out of `features/admin` so the shell bundle carries no admin code) |
| `src/features/school/` | `openSchool` for the `/s/$schoolSlug` layout and the paused notice; the school index redirects to `innboks` until Oversikt (#29) arrives |
| `src/features/inbox/` | `/s/$schoolSlug/innboks` and the nav count (`myInbox`, `myInboxCount`); `words.ts` turns core's groups, badges and reasons into Paraglide words ([spec 0007](../../docs/specs/0007-core-loop-inbox/index.md)) |
| `src/features/cases/` | `/meld-avvik` (report), `/sak/$reference` (case page, every type), `/tiltak` and `/tiltak/ny` (the follow up list and "Nytt tiltak" of [spec 0019](../../docs/specs/0019-follow-ups/index.md): `follow-up-list-page.tsx`, `follow-up-page.tsx`, bodies in `follow-up-actions.ts`, server functions `listFollowUps`, `followUpOptions` and `createFollowUp`; "Gjelder" is left out of the URL for the viewer's default, which the server takes from the role; "Nytt tiltak" also sits in the inbox header for the roles that create) and `/avvik` (the deviation list: `list-page.tsx`, `list-actions.ts`, `list-words.ts` for its words and its URL, filters in the search params and "Vis flere" kept out of it); `server.ts` (`listDeviations`, `reportDeviation`, `caseByReference`, `olderCaseLines` ("Vis eldre"), `moveCase`, `updateCaseFields` ("Ansvar og frist", the category included), `saveDeviationSection` (every document section of a deviation, the description first, [spec 0018](../../docs/specs/0018-general-deviations/index.md)), `reportOptions` (classes, the teachers a report may concern, and today in Europe/Oslo), `addDeviationEntry`, `shareCaseEntry` and `changeCasePerson` (bodies in `entry-actions.ts`: "Fakta" and "Uttalelser" entries, sharing one with the affected teacher, adding or removing the affected teacher)), `people-section.tsx` ("Personer" and the suggested teacher), `entries-section.tsx` ("Fakta" and "Uttalelser", corrected by a new entry, never edited), `work-sections.tsx` ("Parter", "Vurdering" and "Konklusjon"), `labels.ts` (type, step, section, category and "how found" words, `severityTerm` ("Prioritet" on a follow up) and `startLabel` (the first move into work), and `sectionRequiredLabels`, what the move dialog says while a required section is missing), `case-words.ts` (timeline lines, moves, refused writes), `form-errors.ts` (a Zod issue as words) |
| `scripts/admin-create.ts` | `admin:create`: finds or creates an account, sets its password and makes it a system admin; `build-bin.mjs` bundles it with `db-setup` and `seed` into `bin/` for the image |
| `src/features/shell/` | App shell: sidebar (collapsible), top bar (always names the open school, with the role from 1024px), phone tab bar and drawer, nav, theme cookie and menu, the account menu with the school switcher ("Bytt skole", from `mySchools`, asked on mount and on each open, only for two or more schools), focus on route change, `UiStrings` filled from Paraglide, `search-params.ts` (a list in the URL as a repeated param, `?severity=high&severity=critical`) |
| `src/features/styleguide/`, `src/routes/styleguide.tsx` | `/styleguide`: every `@gront-lys/ui` component in use, which the e2e and axe checks drive |
| `src/styles.css` | Imports `@gront-lys/ui/base.css` and points Tailwind's `@source` at `packages/ui/src` |
| `e2e/`, `playwright.config.ts` | Playwright plus axe, Chromium only, against `vite dev` on `E2E_PORT` (3000 by default) with the error overlay off; `E2E_PROD=1` also runs `prod.spec.ts` on the built server at `E2E_PROD_PORT` (3100 by default); `playwright.staging.config.ts` runs only `staging.spec.ts`, signed out, against `SMOKE_URL` (`pnpm --filter web e2e:staging`, CI's staging smoke after each staging deploy) |
| `vite.config.ts` | Plugins; local env comes from varlock through the root `pnpm dev`; `ERROR_OVERLAY=off` turns off Vite's error overlay (the e2e server sets it) |
| `Dockerfile` | Built from the repo root: `docker build -f apps/web/Dockerfile .` |

## Commands

```bash
pnpm dev:web                         # from root: compiles i18n, then vite dev on :3000
pnpm --filter web typecheck          # generates routes, then tsc
pnpm --filter web build
pnpm e2e                             # from root: compiles i18n, then Playwright through varlock
pnpm admin:create <email>            # from root, local only; staging and production run bin/admin-create.mjs in the container
```

## Conventions

- Import app code with the `#/` alias (`#/routes/...`), shared code via `@gront-lys/*`.
- Reads and writes go through server functions only; no public REST or GraphQL API.
- Every server function is a top level `createServerFn(...)` with `.validator(schoolInput(…))` and `.handler(schoolHandler('<action>', …))` (spec 0004), or outside a school `.validator(accountInput(…))` and `.handler(accountHandler(…))` (spec 0006). The Start compiler forbids wrapping `createServerFn` in a factory, and `tests/features/access/server-fn-guard.test.ts` fails CI on a chain without both.
- Two more pairs exist for narrow uses (spec 0008): `platformInput` and `platformHandler` for the admin area, and `inviteInput` and `inviteHandler`, allowed only in `src/features/invite/`. A fifth, `emailLinkInput` and `emailLinkHandler` (spec 0014), is allowed only in `src/features/account/email-link.ts`. The guard test accepts these five pairs and nothing else.
- `accountHandler` must say `requiresTwoFactor` (true refuses an account that still owes two factor setup with `two_factor_setup_required`). `stepUp: true` on `schoolHandler`, `accountHandler` or `platformHandler` asks a session not confirmed in the last 10 minutes to step up after the permission check and before the body. The guard test lists the spec 0014 AC-8 functions (and spec 0015's deputy area writes) and fails when one lacks it.
- The invite link carries its token in the URL fragment (`#t=`), so it never reaches a server log. The page moves it into `sessionStorage` (`gl_invite`) and clears the address bar; only its SHA-256 is stored, and `packages/config` scrubs `#t=` from anything sent to Sentry. Client code imports `token-pattern.ts`, never `token.ts` (it pulls in `node:crypto`).
- Features live in folders by domain under `src/features/<domain>/`; route files stay thin and import from there.
- A feature's server functions sit in its `server.ts` and their bodies in `actions.ts`, so integration tests drive the bodies through `runSchoolAction` (`src/features/access/school-fn.ts`).
- Form schemas live in core (`@gront-lys/core/cases`) and carry no words; the same schema feeds TanStack Form and the validator, and `form-errors.ts` maps each issue code to a message.
- A new case type, step, section or category needs its words in `src/features/cases/labels.ts`; `tests/features/cases/labels.test.ts` fails without them.
- `CasePageData.offered.moves` carries each move "Neste steg" offers with its stage, `missingSection` and `needsReason` (from core's `moveNeeds`), so the move dialog never reads the registry: while a section is missing it links to that section's anchor (`sectionAnchor`) in place of the move button. A new `sectionRequired` rule needs its words in `sectionRequiredLabels`.
- Relative times ("i dag kl. 08.12") use the `now` a server function returns with its data, never the browser clock, so the server and the browser render the same words.
- A new page adds its route to `e2e/routes.ts` in the same change, so the axe run covers it.
- A page that needs a signed in account calls `requireAccount(location)` in `beforeLoad`; school pages sit under `/s/$schoolSlug/`, whose layout opens the school first. A `til` return path always goes through `safeReturnPath` (spec 0006).
- Server code reads sessions through `auth.api` only. Adding a Better Auth endpoint to `allowedAuthPaths` in `src/features/auth/auth.ts` exposes it to the world, so it needs a spec (spec 0006, AC-17).
- Build pages from `@gront-lys/ui` parts and import icons from `@gront-lys/ui/icons`, never from `lucide-react` directly.

## Gotchas

- The client IP (sign in throttle, account events, sessions) comes from one header, `CLIENT_IP_HEADER`: Railway's `x-real-ip` by default, `cf-connecting-ip` on staging behind Cloudflare. Never add `x-forwarded-for`; its leftmost entry is whatever the client sent (spec 0012, AC-25).
- The web app reads `EMAIL_TRANSPORT` too (unset counts as `disabled`), only to disable the buttons that would queue an email; both apps read it from the same `.env.<env>` file.
- Env is read from `process.env` at runtime. Nothing reaches the browser at build time: the root route renders the runtime values it needs (the Sentry DSN, environment and release) as a JSON script tag (`features/shell/client-config.ts`, spec 0012 AC-9).
- Route files need a default export or `Route` export as TanStack demands; this is an allowed exception to named exports only.
- A package that `@gront-lys/ui` imports and that pulls in CommonJS calling `require('react')` (like `@base-ui/react`) must also be a dependency here. Otherwise Vite inlines it in the SSR build, leaves a runtime `require('react')`, and the production server loads a second React and answers 500 on every page (dev still works). `e2e/prod.spec.ts` checks for it.
- Vite shows every server error as an overlay on every open page, even a client that hung up mid request, and the overlay blocks clicks. So the e2e dev server runs with `ERROR_OVERLAY=off`. Locally Playwright reuses a `pnpm dev` already on the e2e port, overlay and all, so give e2e its own `E2E_PORT` when one is running.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
