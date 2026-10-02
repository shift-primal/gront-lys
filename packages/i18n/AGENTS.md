# packages/i18n (`@gront-lys/i18n`)

## Overview

Paraglide JS project holding every UI string. Bokmål (`nb`) only for now; more locales can be added later without touching components.

## Key files

| File | Owns |
|---|---|
| `messages/nb.json` | All message keys and bokmål text |
| `project.inlang/` | Paraglide settings |
| `src/paraglide/` | Generated, git ignored; never edit |

## Commands

```bash
pnpm i18n:compile   # from root; dev, build, and typecheck already run it first
```

## Conventions

- Import messages from `@gront-lys/i18n/messages`. A missing key fails the build, which is the point.
- Plain bokmål labels: no role codes or spec IDs in user facing text.
- `project.inlang/settings.json` loads the message format plugin from `node_modules` (`@inlang/plugin-message-format`), not a CDN, so compiling works offline and in CI.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
