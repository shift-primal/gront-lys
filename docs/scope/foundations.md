# Epic: Foundations

The ground every slice stands on. Back to [the scope index](index.md).

## Foundation

### 1. Stack & architecture · in-progress
Decide the whole stack once (framework, language, database, hosting in Norway or the EU, how background jobs and PDFs will run) and scaffold a runnable project. Install only what Slice 1 needs; each later feature adds its own libraries.
**Done when:** the stack is recorded in a spec, data residency fits GDPR, and the empty scaffold boots locally and passes build.
spec [0001](../specs/0001-stack-architecture/index.md) · code in `apps/`, `packages/`
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Scaffold from the decision: `/develop stack & architecture`
- [ ] Verify it: `/check verify stack & architecture`
- [ ] Test it: `/test stack & architecture`

### 2. Coding standards & tooling · in-progress
Capture conventions and tooling from the real scaffolded project, then install lint, format, type strictness, pre commit hooks, and CI.
**Done when:** root `AGENTS.md` reflects the real stack, and lint, format, and pre commit run clean.
code in `biome.json`, `lefthook.yml`, `vitest.config.ts`, `.github/workflows/`
- [ ] Capture conventions and tooling choices: `/audit`

### 3. Data model & tenancy · needs a decision · GA
Core entities (school, person, membership, teacher profile, class, class offered) and how each school's data, roles, and audit trail stay separate while one person keeps one login across schools (F-080). The costliest thing to redo, so it comes first.
**Done when:** one person can hold memberships in two schools with different roles, no query can read across schools, and later slices (cases, plans, reports) fit without a breaking migration.
- [ ] Design it (spec): `/architect data model & tenancy`

### 4. One case model · needs a decision
The shared case spine (F-087) that every case type builds on: reference, type, title, owner, one severity scale, shared status stages with type specific sub steps, due date, class, people involved, links, and one append only timeline (F-083). Includes safe concurrent editing (F-084) with a friendly "someone changed this" message.
**Done when:** a new case type can be added by declaring its sub steps and sections only; timeline entries can never be edited or removed; reason required changes (deadline, reopen) demand a reason; two people saving the same case never silently overwrite each other.
- [ ] Design it (spec): `/architect one case model`

### 5. Permission model · needs a decision · GA
Who can see and do what: four roles, deputy lead scope per area (MC, AM146, Traktor), per case visibility (standard or extended team), per section edit rights (hospitering voices), sensitive items hidden from office staff, and facts shared one by one with an affected teacher. Rules as data or in code is the call to make.
**Done when:** every read and write goes through one check, the role table in the domain research's `data-and-roles.md` is expressible, and a denied action never leaks the existence of a hidden case.
- [ ] Design it (spec): `/architect permission model`

### 6. Design system & UI foundation · needs a decision
Visual language, layout, and base components for a calm, trustworthy tool: plain bokmål labels (no role codes or spec IDs in the UI), strings in one place, sections with one save each instead of giant pages, empty states that lead somewhere, and layouts that work on a phone.
**Done when:** `design.md` covers type, colour, spacing, and components; base components meet WCAG 2.1 AA with full keyboard use (Escape and click outside close menus); every page works at 390px wide without clipping.
- [ ] Design it (spec): `/architect design system & UI foundation`
