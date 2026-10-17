# Epic: Foundations

The ground every slice stands on. Back to [the scope index](./index.md).

## Foundation

### 1. Stack & architecture · done
Decide the whole stack once (framework, language, database, hosting in Norway or the EU, how background jobs and PDFs will run) and scaffold a runnable project. Install only what Slice 1 needs; each later feature adds its own libraries.
**Done when:** the stack is recorded in a spec, data residency fits GDPR, and the empty scaffold boots locally and passes build.
spec [0001](../specs/0001-stack-architecture/index.md) · code in `apps/`, `packages/`
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Scaffold from the decision: `/develop stack & architecture`
- [x] Verify it: `/check verify stack & architecture`
- [x] Test it: `/test stack & architecture`

### 2. Coding standards & tooling · done
Capture conventions and tooling from the real scaffolded project, then install lint, format, type strictness, pre commit hooks, and CI.
**Done when:** root `AGENTS.md` reflects the real stack, and lint, format, and pre commit run clean.
code in `biome.json`, `lefthook.yml`, `vitest.config.ts`, `.github/workflows/`
- [x] Capture conventions and tooling choices: `/audit`

### 3. Data model & tenancy · done · GA
Core entities (school, person, membership, teacher profile, class, class offered) and how each school's data, roles, and audit trail stay separate while one person keeps one login across schools (F-080). The costliest thing to redo, so it comes first.
**Done when:** one person can hold memberships in two schools with different roles, no query can read across schools, and later slices (cases, plans, reports) fit without a breaking migration.
spec [0002](../specs/0002-data-model-tenancy/index.md) · code in `packages/core/src/tenancy/`, `packages/db/src/`, `packages/db/migrations/`
- [x] Design it (spec): `/architect data model & tenancy`
- [x] Build it: `/develop data model & tenancy`
  - [x] Thin thread: core tenancy rules, school and member tables, app role with RLS, Neon test branch with the first leak test in CI (AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-11, AC-12)
  - [x] `schoolTable` recipe, constraint error mapping, and the tenancy helpers (`withSchool`, `withAccount`, `withSchoolJob`) (AC-1, AC-3, AC-5, AC-6, AC-8, AC-10, AC-11, AC-14)
  - [x] Platform role with the `platform_member` view, `system_admin`, seeded licence classes, and the boot guard (AC-9, AC-13)
  - [x] Catalog guard, the remaining integration tests, and the dev seed script (AC-1, AC-4, AC-5, AC-6, AC-7, AC-9, AC-10, AC-12, AC-13)
- [x] Verify it: `/check verify data model & tenancy`
- [x] Test it: `/test data model & tenancy`
- [x] Review it (fresh model): `/check review data model & tenancy`
- [x] Document it: `/document data model & tenancy`
- [x] Amend it from the legal review (spec): `/architect data model & tenancy: amend spec 0002 from the legal review`
- [x] Build the amendment: `/develop data model & tenancy`
  - [x] Thin thread: the platform reads `user` only through `platform_user`, never names (AC-9)
  - [x] Core rules: retention, last faglig leder, handover, closed school access, landing fallback (AC-5, AC-6, AC-7, AC-8, AC-15, AC-16, AC-18)
  - [x] Member schema and platform write limits: `deactivated_at`, `invited_by_member_id`, the leader indexes, closed is final, the platform policies (AC-6, AC-7, AC-17, AC-18)
  - [x] Tenancy helpers, seed, and integration tests: read only closed schools, `listMySchools` access, accept as handover (AC-5, AC-6, AC-8, AC-15, AC-18)
- [x] Verify the amendment: `/check verify data model & tenancy`
- [x] Test the amendment: `/test data model & tenancy`
- [x] Review the amendment (fresh model): `/check review data model & tenancy`
- [x] Document the amendment: `/document data model & tenancy`
- [x] Amend it again from the PR #2 review (spec): `/architect data model & tenancy: amend spec 0002 from the PR #2 review` (four leader gaps: a successor invite that goes stale when the leader hands over to an active teacher; a platform invite nobody can withdraw once its leader has left; reactivating a member beside a pending invite; read only enforced only inside `withSchool`)
- [x] Build the second amendment: `/develop data model & tenancy`
  - [x] Thin thread: the open school rule, restrictive policies on every school table, `school` for both roles, and the stricter catalog guard (AC-10, AC-22)
  - [x] Platform member policies: no writes in a closed school, withdraw or relink an invite whose leader has left (AC-17, AC-20, AC-22)
  - [x] Core rules and `lockLeaderContext`: handover withdraws the waiting invite, reactivate refuses beside one, and the leader scenarios end to end (AC-19, AC-20, AC-21)
- [x] Review the second amendment (fresh model): `/check review data model & tenancy`
- [x] Verify the second amendment: `/check verify data model & tenancy`, see [verify.md](../specs/0002-data-model-tenancy/verify.md#second-amendment-2026-09-29-build-tasks-14-to-17)
- [x] Test the second amendment: `/test data model & tenancy` (adds the closed school delete on `case_person`)
- [x] Document the second amendment: `/document data model & tenancy` (the [changelog](../../CHANGELOG.md))

### 4. One case model · done
The shared case spine (F-087) that every case type builds on: reference, type, title, owner, one severity scale, shared status stages with type specific sub steps, due date, class, people involved, links, and one append only timeline (F-083). Includes safe concurrent editing (F-084) with a friendly "someone changed this" message.
**Done when:** a new case type can be added by declaring its sub steps and sections only; timeline entries can never be edited or removed; reason required changes (deadline, reopen) demand a reason; two people saving the same case never silently overwrite each other.
spec [0003](../specs/0003-case-model/index.md) · code in `packages/core/src/cases/`, `packages/db/src/`, `packages/db/migrations/`
- [x] Design it (spec): `/architect one case model`
- [x] Build it: `/develop one case model`
  - [x] Thin thread: create a deviation and move it, four tables with the append only trigger, the counter, notify, and the first tenancy test (AC-2, AC-3, AC-4, AC-7, AC-12, AC-14, AC-15, AC-16)
  - [x] Spine rules: field changes, reasons, freeze, cancel and reopen, owner rules, due dates (AC-3, AC-4, AC-5, AC-6, AC-17, AC-18)
  - [x] Sections, entries, notes and people (AC-9, AC-13, AC-19)
  - [x] Conflicts, double submits and redaction (AC-7, AC-8, AC-10, AC-11)
  - [x] Guards and a second type: `validateCaseType`, a fixture type, the catalog guard rules (AC-1, AC-7, AC-12, AC-13)
- [x] Verify it: `/check verify one case model`
- [x] Test it: `/test one case model`
- [x] Review it (fresh model): `/check review one case model`, [findings](../reviews/2026-09-30-feat-case-model.md)

### 5. Permission model · done · GA
Who can see and do what: four roles, deputy lead scope per area (MC, AM146, Traktor), per case visibility (standard or extended team), per section edit rights (hospitering voices), sensitive items hidden from office staff, and facts shared one by one with an affected teacher. Rules as data or in code is the call to make.
**Done when:** every read and write goes through one check, the role table in `docs/domain-research/roles-and-data.md` is expressible, and a denied action never leaks the existence of a hidden case.
spec [0004](../specs/0004-permission-model/index.md) · code in `packages/core/src/access/`, `packages/db/src/`, `packages/db/migrations/`, `apps/web/src/features/access/`
- [x] Design it (spec): `/architect permission model`
- [x] Build it: `/develop permission model`
  - [x] Thin thread: a hidden case stays hidden, `audience`, `app_case_visible` and the `_app_visible` policies, `app.actor`, `readCase` and `can` for `changeStep` (AC-3, AC-4, AC-5, AC-14)
  - [x] Deputy areas: `deputy_area_assignment`, the deputy branch, `scope.deputyAreas` (AC-3, AC-6, AC-16)
  - [x] Declarations and action rights: `creators`, audiences, readers and writers, `changeAudience`, `can` for every case action (AC-7, AC-8, AC-9, AC-10, AC-11)
  - [x] Reading and sharing: `caseView`, masking, `shareEntry`, `allowed` (AC-10, AC-11, AC-12, AC-13, AC-14, AC-15)
  - [x] School matrix, `schoolHandler` and the guards, the role table test (AC-1, AC-2, AC-5, AC-16, AC-17)
- [x] Verify it: `/check verify permission model`
- [x] Test it: `/test permission model`
- [x] Review it (fresh model): `/check review permission model`, [findings](../reviews/2026-09-30-feat-permission-model.md)
- [x] Document it: `/document permission model`

### 6. Design system & UI foundation · done
Visual language, layout, and base components for a calm, trustworthy tool: plain bokmål labels (no role codes or spec IDs in the UI), strings in one place, sections with one save each instead of giant pages, empty states that lead somewhere, and layouts that work on a phone.
**Done when:** `design.md` covers type, colour, spacing, and components; base components meet WCAG 2.1 AA with full keyboard use (Escape and click outside close menus); every page works at 390px wide without clipping.
spec [0005](../specs/0005-design-system-ui-foundation/index.md) · code in `packages/ui/`, `apps/web/src/features/shell/`, `apps/web/e2e/`, `design.md`
- [x] Design it (spec): `/architect design system & UI foundation`
- [x] Build it: `/develop design system & UI foundation`
  - [x] Thin thread: Tailwind v4, tokens, Public Sans, Button, minimal shell, theme cookie, Playwright and axe on `/` in CI (AC-1, AC-2, AC-3, AC-13, AC-14)
  - [x] Shell: sidebar and drawer, nav list, theme menu, focus on route change (AC-4, AC-5, AC-10)
  - [x] Form controls and fields (AC-5, AC-6, AC-11)
  - [x] Overlays and feedback: dialog, drawer, menu, tabs, toast, inline status (AC-5, AC-7, AC-12)
  - [x] Patterns: badge, card, table, empty state, section; then the full styleguide and `design.md` (AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14)
- [x] Verify it: `/check verify design system & UI foundation`
- [x] Test it: `/test design system & UI foundation`

### 49. Secrets from Bitwarden Secrets Manager · done
Move every secret out of the password manager and into Bitwarden Secrets Manager, read locally by Varlock through a machine account token in the login keyring, and pushed from there to GitHub Actions and Coolify. No master password prompt blocks hooks or scripts.
**Done when:** `.env.schema` fetches every secret from Secrets Manager, `pnpm db:rotate`, `pnpm secrets:github` and `pnpm secrets:coolify` read and write it, and the specs and runbooks no longer point at the old vault flow.
spec [0001](../specs/0001-stack-architecture/index.md) · runbook [secrets manager](../runbooks/secrets-manager.md) · code in `.env.schema`, `scripts/`
- [x] Build it: `/develop secrets from Bitwarden Secrets Manager` (PR #4)
- [x] Review it (fresh model): `/check review #4`, approved with nits, see [the review](../reviews/2026-09-30-feat-secrets-manager.md)

### 50. Local development and Railway environments · in-progress
Development runs only on your machine against Postgres in Docker with no secrets; staging and production run on Railway from one image, each with its own Neon branch and its own read only Bitwarden token. CI needs no secrets. Coolify, the Hetzner server, the self hosted runner and the helper scripts go away.
**Done when:** a fresh clone runs with Docker alone, staging deploys itself after CI on `main`, production deploys by hand from Railway, every check in the bootstrap runbook passes, and the old setup is removed.
spec [0012](../specs/0012-local-dev-railway-environments/index.md) · from spec 0012 · replaces part of #1 and #49 · code in `docker-compose.yml`, `.env.*`, `packages/db/src/setup.ts`, `apps/*/Dockerfile`, `ops/backup/`, `.github/workflows/check.yml` · runbook [backups](../runbooks/backups.md)
- [x] Design it (spec)
- [x] Build it: `/develop local development and Railway environments`
  - [x] Local development and CI on Docker Postgres, `db:setup`, Coolify frozen (AC-1 to AC-7a, AC-11a, AC-19, AC-20)
  - [x] Images that run anywhere, bundled commands and the bootstrap runbook (AC-8 to AC-13, AC-15, AC-17, AC-18, AC-26)
  - [x] Staging on Railway, checked (AC-14, AC-16, AC-21 to AC-25; Cloudflare Access, AC-23, set up with the product domain `grontlys.haugestol.com` in runbook step 8)
  - [x] Production on Railway and the old setup retired (AC-10, AC-14, AC-28; the Hetzner server stays for other work, nothing of this app runs there)
  - [x] Nightly backups, before real school data (AC-27; first run and restore drill 2026-10-17)
- [ ] Verify it: `/check verify local development and Railway environments`
- [ ] Test it: `/test local development and Railway environments`

### 52. Demo data for development and staging · done
One command fills development and staging with a product that looks lived in, so you can demo every built page and every role without clicking data in first: admins, faglige ledere, teachers and office staff, filled in schools and classes, teacher cards with a few warnings, and cases in every inbox group. Safe to run again; it only adds what is missing.
**Done when:** `pnpm db:seed` (and `bin/seed.mjs` on staging) gives the full demo on an empty database and on one seeded by the old script, a second run adds nothing, and production is still refused.
spec [0017](../specs/0017-demo-seed.md) · grows spec 0012's AC-17 seed · code in `packages/db/src/seed/`, `packages/db/src/scripts/seed.ts`
- [x] Design it (spec)
- [x] Build it: `/develop demo data for development and staging` (PR #65)
  - [x] The fill in seed with admins, people, schools, classes, cards, two factor and cases (AC-1 to AC-11)
- [x] Verify it: `/check verify demo data for development and staging` (run by hand in the app, confirmed by Kasper 2026-10-16)
- [x] Test it: `/test demo data for development and staging`
