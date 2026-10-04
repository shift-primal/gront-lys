# Applying the new palette to gront-lys-app

> **Applied** in the design system build. `packages/ui/src/styles/tokens.css` is the source now; one shade differs from this file on purpose (`--c-primary-active`, see [screens.md](../screens.md#where-the-build-differs-from-the-handoff)).

Three steps. Only `packages/ui` changes.

## 1. Replace the tokens

Copy `tokens.css` from this folder over `packages/ui/src/styles/tokens.css`.

The two dark blocks are still identical, so the test that keeps them equal still passes.

What changed:
- New colour values, light and dark.
- Four new tokens: `--c-ok-bd`, `--c-warning-bd`, `--c-danger-bd`, `--c-info-bd`. These hold the bright brand shades (#4cbc9a, #fec64f, #fb6c58) for borders and fills.
- `--c-on-primary` is now dark (#08261d) in light mode too. White on #4cbc9a is only about 2.3:1, below WCAG AA.

## 2. Expose the new tokens to Tailwind

In `packages/ui/src/styles/base.css`, inside `@theme inline`, add these lines after the matching `-bg` lines:

```css
  --color-ok-bd: var(--c-ok-bd);
  --color-warning-bd: var(--c-warning-bd);
  --color-danger-bd: var(--c-danger-bd);
  --color-info-bd: var(--c-info-bd);
```

## 3. Use the new border tokens in Badge

In `packages/ui/src/components/badge.tsx`, change the border classes:

```diff
-  ok: { icon: Check, className: 'border-ok bg-ok-bg text-ok' },
+  ok: { icon: Check, className: 'border-ok-bd bg-ok-bg text-ok' },
   warning: {
     icon: TriangleAlert,
-    className: 'border-warning bg-warning-bg text-warning',
+    className: 'border-warning-bd bg-warning-bg text-warning',
   },
   danger: {
     icon: CircleAlert,
-    className: 'border-danger bg-danger-bg text-danger',
+    className: 'border-danger-bd bg-danger-bg text-danger',
   },
-  info: { icon: Info, className: 'border-info bg-info-bg text-info' },
+  info: { icon: Info, className: 'border-info-bd bg-info-bg text-info' },
```

Then search the repo for other status borders and fills, and switch any that should show the brand shade:

```
grep -rnE "(border|bg)-(ok|warning|danger|info)\b" apps packages --include=*.tsx
```

Rule of thumb: text and icons use `text-ok`, `text-warning` and so on. Borders, progress bars and countdown segments use the `-bd` tokens.

## Check afterwards

- Primary buttons now have dark text. Look for any place that hard-codes white text on `bg-primary`.
- Run the tests and the visual or axe checks, if you have them, in both themes.
