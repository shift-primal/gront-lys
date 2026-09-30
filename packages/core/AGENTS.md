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
| `src/cases/define.ts` | `defineCaseType`: a type's steps, fields, person roles and sections |
| `src/cases/registry.ts` | The registered types, `validateCaseType`, `caseReference`, and the type and step lists the CHECKs are generated from |
| `src/cases/types/` | One file per case type (`deviation.ts` so far) |
| `src/cases/values.ts` | Stages, severities, event kinds, redactable kinds, person roles, section kinds, plus their Zod schemas |
| `src/cases/due.ts` | `daysLeft`, `isOverdue` |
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
- A `MemberChange` key set to `undefined` means "write null"; write it through `memberColumns` in `@gront-lys/db`, since Drizzle's `.set()` skips undefined keys.

_Drafted by /sync from the introducing change, worth a quick human pass._
