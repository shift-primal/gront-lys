# packages/core (`@gront-lys/core`)

## Overview

The functional core: business rules as pure functions over immutable data. The db package, web, and worker import it; it imports nothing from them.

## Key files

| File | Owns |
|---|---|
| `src/result.ts` | `Result<T, E>` with `ok` and `err`, exported as `@gront-lys/core/result` |
| `src/tenancy/index.ts` | Tenancy entry, exported as `@gront-lys/core/tenancy` |
| `src/tenancy/values.ts` | Role, member status, school status and deputy area lists plus their Zod schemas |
| `src/tenancy/access.ts` | `schoolAccess`: whether a member may enter a school, in full or read only (a closed school, for its faglig leder only) |
| `src/tenancy/member.ts` | `memberTransition`: the member lifecycle (invite, accept, revoke, deactivate, reactivate, anonymise), and `handover` of the faglig leder role |
| `src/tenancy/retention.ts` | `retainedUntil`, `isPastRetention`: 31 December of the fifth year after leaving or closing, counted in Europe/Oslo |
| `src/tenancy/landing.ts` | `landingTarget`: which school, the picker, or no school after sign in |
| `src/tenancy/validate.ts` | Slug and organisasjonsnummer (mod 11) checks and schemas |
| `src/cases/index.ts` | Cases entry, exported as `@gront-lys/core/cases` ([spec 0003](../../docs/specs/0003-case-model/index.md)) |
| `src/cases/case.ts` | The case actions (`createCase`, `changeStep`, `changeFields`, `cancel`, `reopen`, `saveSection`, `addEntry`, `addNote`, people, `redact`), each returning the new state plus the events to append |
| `src/cases/define.ts` | `defineCaseType`: a type's steps, fields, person roles, sections, and who creates, reads and writes each part (`creators`, `defaultAudience`, section `readers` and `writers`, `shareTo`, `notesReaders`, `peopleReaders`) |
| `src/cases/registry.ts` | The registered types, `validateCaseType`, `caseReference`, and the type and step lists the CHECKs are generated from |
| `src/cases/types/` | One file per case type (`deviation.ts` so far) |
| `src/cases/values.ts` | Stages, severities, event kinds, redactable kinds, person roles, section kinds, plus their Zod schemas |
| `src/cases/due.ts` | `daysLeft`, `isOverdue` |
| `src/access/index.ts` | Permissions entry, exported as `@gront-lys/core/access` ([spec 0004](../../docs/specs/0004-permission-model/index.md)) |
| `src/access/can.ts` | `can`: the only permission decision (school actions, create, case actions), and `canChange` for what a change really does |
| `src/access/case.ts` | `isCaseLeader` (the faglig leder, or a deputy in their area on a case that is not restricted), `inAudience` |
| `src/access/school.ts` | `schoolActions`: the role matrix for everything outside cases |
| `src/access/view.ts` | `caseView`: the sections, notes, people and events a member reads, masked actors, and `allowed` |
| `src/auth/index.ts` | Auth entry, exported as `@gront-lys/core/auth` ([spec 0006](../../docs/specs/0006-sign-in-sessions/index.md)) |
| `src/auth/throttle.ts` | Throttle kinds, windows, limits and key prefixes, `throttleVerdict`, `retryMinutes`: fixed windows a refused attempt never moves |
| `src/auth/return-path.ts` | `safeReturnPath`: the only check a `til` return path passes |
| `src/auth/browser.ts` | `browserLabel`: browser and operating system from a user agent, for the session list |
| `src/auth/values.ts` | Account event kinds, sign in failure reasons, password length and session lifetimes |
| `src/oslo.ts` | `osloDay`: the calendar date in Europe/Oslo, shared by retention and due dates |

## Commands

```bash
pnpm --filter @gront-lys/core typecheck
```

## Conventions

- Only Zod as a dependency. No framework, db, or I/O imports, and no reading the clock or randomness; pass `now` and ids in.
- Expected failures return `err('<code>')` with a string literal code; callers map it at the edge.
- One subpath export per domain (`./tenancy`, `./cases` and so on), each with an `index.ts` barrel. Add the export to `package.json` with the folder.
- The value lists in `values.ts` also generate the database CHECK constraints, so a change there needs a migration in the same change.
- A new case type is one `defineCaseType` file in `src/cases/types/`, added to `registered` in `src/cases/registry.ts`, then `pnpm db:generate` for the CHECKs it changes. `validateCaseType` must accept it; no other code changes.
- Access refusals return `not_found` for everything except `paused`, so a denial never reveals that a school exists.
- Permission rules live in two places only: who may see a case at all is `app_case_visible` in SQL (packages/db), everything else is `can` and `caseView` here. A new case type declares its permissions; it never writes permission code.
- A `MemberChange` key set to `undefined` means "write null"; write it through `memberColumns` in `@gront-lys/db`, since Drizzle's `.set()` skips undefined keys.

_Drafted by /sync from the introducing change, worth a quick human pass._
