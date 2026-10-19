# Epic: Foundations

The ground every slice stands on. Back to [the scope index](./index.md).

## Foundation

### 1. Stack & architecture · done
Decide the whole stack once (framework, language, database, hosting in Norway or the EU, how background jobs and PDFs will run) and scaffold a runnable project. Install only what Slice 1 needs; each later feature adds its own libraries. Done · spec [0001](../specs/0001-stack-architecture/index.md) · code in `apps/`, `packages/`

### 2. Coding standards & tooling · done
Capture conventions and tooling from the real scaffolded project, then install lint, format, type strictness, pre commit hooks, and CI. Done · code in `biome.json`, `lefthook.yml`, `vitest.config.ts`, `.github/workflows/`

### 3. Data model & tenancy · done · GA
Core entities (school, person, membership, teacher profile, class, class offered) and how each school's data, roles, and audit trail stay separate while one person keeps one login across schools (F-080). The costliest thing to redo, so it comes first. Done · spec [0002](../specs/0002-data-model-tenancy/index.md) · code in `packages/core/src/tenancy/`, `packages/db/src/`, `packages/db/migrations/`

### 4. One case model · done
The shared case spine (F-087) that every case type builds on: reference, type, title, owner, one severity scale, shared status stages with type specific sub steps, due date, class, people involved, links, and one append only timeline (F-083). Includes safe concurrent editing (F-084) with a friendly "someone changed this" message. Done · spec [0003](../specs/0003-case-model/index.md) · code in `packages/core/src/cases/`, `packages/db/src/`, `packages/db/migrations/`

### 5. Permission model · done · GA
Who can see and do what: four roles, deputy lead scope per area (MC, AM146, Traktor), per case visibility (standard or extended team), per section edit rights (hospitering voices), sensitive items hidden from office staff, and facts shared one by one with an affected teacher. Rules as data or in code is the call to make. Done · spec [0004](../specs/0004-permission-model/index.md) · code in `packages/core/src/access/`, `packages/db/src/`, `packages/db/migrations/`, `apps/web/src/features/access/`

### 6. Design system & UI foundation · done
Visual language, layout, and base components for a calm, trustworthy tool: plain bokmål labels (no role codes or spec IDs in the UI), strings in one place, sections with one save each instead of giant pages, empty states that lead somewhere, and layouts that work on a phone. Done · spec [0005](../specs/0005-design-system-ui-foundation/index.md) · code in `packages/ui/`, `apps/web/src/features/shell/`, `apps/web/e2e/`, `design.md`

### 49. Secrets from Bitwarden Secrets Manager · done
Move every secret out of the password manager and into Bitwarden Secrets Manager, read locally by Varlock through a machine account token in the login keyring, and pushed from there to GitHub Actions and Coolify. No master password prompt blocks hooks or scripts. Done · spec [0001](../specs/0001-stack-architecture/index.md) · runbook [secrets manager](../runbooks/secrets-manager.md) · code in `.env.schema`, `scripts/`

### 54. Redaction and retention, wired · done
"Fjern innhold" on the case page for the faglig leder, and a nightly job that pseudonymises leavers and purges closed schools after five years. Done · spec [0024](../specs/0024-redaction-retention/index.md) · code in `packages/db/src/retention.ts`, `apps/worker/src/tasks/retention.ts`, `apps/web/src/features/cases/`

### 50. Local development and Railway environments · done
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
- [x] Verify it: called done on 2026-10-18 instead of a `/check verify` run: staging smoke passes after every staging deploy, and the restore drill passed on 2026-10-17
- [x] Test it: the same; CI builds and starts every image with a backup and restore round trip

### 52. Demo data for development and staging · done
One command fills development and staging with a product that looks lived in, so you can demo every built page and every role without clicking data in first: admins, faglige ledere, teachers and office staff, filled in schools and classes, teacher cards with a few warnings, and cases in every inbox group. Safe to run again; it only adds what is missing. Done · spec [0017](../specs/0017-demo-seed.md) · code in `packages/db/src/seed/`, `packages/db/src/scripts/seed.ts`
