# packages/core (`@gront-lys/core`)

## Overview

The functional core: business rules as pure functions over immutable data. The db package, web, and worker import it; it imports nothing from them.

## Key files

| File | Owns |
|---|---|
| `src/result.ts` | `Result<T, E>` with `ok` and `err`, exported as `@gront-lys/core/result` |
| `src/tenancy/index.ts` | Tenancy entry, exported as `@gront-lys/core/tenancy` |
| `src/tenancy/values.ts` | Role, member status, school status and deputy area lists plus their Zod schemas |
| `src/tenancy/access.ts` | `schoolAccess`: whether a member may enter a school |
| `src/tenancy/member.ts` | `memberTransition`: the member lifecycle (invite, accept, revoke, deactivate, reactivate, anonymise) |
| `src/tenancy/landing.ts` | `landingTarget`: which school, the picker, or no school after sign in |
| `src/tenancy/validate.ts` | Slug and organisasjonsnummer (mod 11) checks and schemas |

## Commands

```bash
pnpm --filter @gront-lys/core typecheck
```

## Conventions

- Only Zod as a dependency. No framework, db, or I/O imports, and no reading the clock or randomness; pass `now` and ids in.
- Expected failures return `err('<code>')` with a string literal code; callers map it at the edge.
- One subpath export per domain (`./tenancy`, later `./cases` and so on), each with an `index.ts` barrel. Add the export to `package.json` with the folder.
- The value lists in `values.ts` also generate the database CHECK constraints, so a change there needs a migration in the same change.
- Access refusals return `not_found` for everything except `paused`, so a denial never reveals that a school exists.

_Drafted by /sync from the introducing change, worth a quick human pass._
