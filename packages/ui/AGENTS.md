# packages/ui (`@gront-lys/ui`)

## Overview

The shared UI kit: design tokens, base styles, and the components every page is built from. Governed by [spec 0005](../../docs/specs/0005-design-system-ui-foundation/index.md) and the art direction in [design.md](../../design.md). Built on Base UI primitives, styled with Tailwind v4 and `class-variance-authority`, icons from Lucide.

## Key files

| File | Owns |
|---|---|
| `src/styles/tokens.css` | Every token value (colour pairs for light and dark, sizes, radii). The only place a raw value may live |
| `src/styles/base.css` | Tailwind import, font, base element styles; `apps/web/src/styles.css` imports it |
| `src/styles/contrast-pairs.ts` | The colour pairs that must reach AA; `tests/styles/contrast.test.ts` checks them in both modes |
| `src/components/*.tsx` | One component per file, exported as `@gront-lys/ui/<name>` |
| `src/strings.tsx` | `UiStrings`, `UiStringsProvider`, `useUiStrings`: the fixed words components need, filled by `apps/web` |
| `src/icons.ts` | The Lucide icons the app may use; `apps/web` imports icons from here, never from `lucide-react` |
| `src/lib/cn.ts` | `cn`, class merging that knows the token font sizes |

## Commands

```bash
pnpm --filter @gront-lys/ui typecheck
pnpm test                               # from root; the ui tests run with the rest
```

## Conventions

- No text in components. Words come from props or `useUiStrings()`; `tests/no-text.test.ts` fails on a hardcoded string.
- Tokens only: no hex, rgb, hsl or arbitrary Tailwind value (`w-[37px]`) outside `tokens.css`; `tests/styles/no-literals.test.ts` scans for them.
- Change a colour only through `contrast-pairs.ts` and its test.
- Call sites restyle a component only within its `no-restyle` contract (root AGENTS.md, Tooling); any other look (padding, colour, shape, type) is a variant here, like Button `nav` for the sidebar.
- `TableCell` takes `label` (the column name beside the value on a phone, where each row is a card) and `wideOnly` (left out of that card, for a column it can do without).
- `SectionLabel` takes `stacked` when its section is a `gap` column that spaces its own children, so its in flow margins do not add to the gaps.
- `Dialog` takes `onClosed`, run once a close has finished and focus has returned, so a link inside a dialog can then move focus to where it points.
- Add a new export path in `package.json` `exports` when adding a file outside `src/components/`.
- Tailwind does not scan linked packages, so `apps/web/src/styles.css` points `@source` at `packages/ui/src`. A package this kit imports that pulls in CommonJS `require('react')` (like `@base-ui/react`) must also be a dependency of `apps/web` (see its AGENTS.md).

_Drafted by /sync from the introducing change, worth a quick human pass._
