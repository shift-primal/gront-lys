# 0005 rationale: Design system and UI foundation

## Context

Spec 0001 chose shadcn/ui on Base UI with Tailwind v4 and a `packages/ui` package, but nothing is built. The app has one placeholder page with a system font and no styles. Every feature from the inbox onward needs forms, tables, dialogs, status marks and a layout, and the product has hard constraints: WCAG 2.1 AA, full keyboard use, a phone at 390px wide, and bokmål strings kept in one place. The audience is a faglig leder who is not a technical person and who needs to trust the tool.

If the foundation is decided feature by feature, every page invents its own spacing, colours and focus handling, accessibility gets fixed page by page, and a rebrand touches everything. Deciding it once, with automated proof, is cheaper than fixing it later.

The scope row asks for plain bokmål labels (no role codes or spec IDs in the UI), strings in one place, sections with one save each instead of giant pages, empty states that lead somewhere, and layouts that work on a phone.

## Options considered

### Option 1: `packages/ui` on shadcn and Base UI, tokens in one CSS file (chosen)

Components copied in with shadcn, styled with Tailwind v4 from a hand written token file, shell and app patterns in `apps/web`.

**Pros**:
- Matches spec 0001, no new decision on tools.
- Base UI gives tested keyboard and focus behaviour; we own the code.
- One token file serves both modes and any later rebrand.

**Cons**:
- We own upgrades and fixes of copied components.
- Building about 20 components before need.

### Option 2: Build every component on plain HTML and CSS

**Pros**: No dependency, full control.

**Cons**: Menus, dialogs, selects and focus traps are the usual source of accessibility bugs; hand writing them repeats work Base UI already tests.

### Option 3: Install a full component library (for example a complete themed kit)

**Pros**: Fast start, many components.

**Cons**: Fights spec 0001, harder to restyle to a calm look, ships what we do not use.

## Sub decisions and runners up

| Decision | Pick | Why | Runner up |
|---|---|---|---|
| Design source | No design yet, a direction is proposed | There is no design tool file or brand | Figma later through a design MCP |
| Brand colour | Calm green | Matches the name | Neutral slate with green only for status |
| Modes | Light and dark with a toggle (engineer's choice) | User preference matters for long reading sessions | Light only first |
| Shell | Left sidebar, drawer below 1024px | Room for six areas, familiar on desktop | Bottom bar on phone (five items or fewer) |
| Drawer over bottom bar | Drawer | The nav list will grow past five areas | Bottom bar |
| Typeface | Public Sans (engineer's choice), self hosted | Clear, neutral, covers æ ø å; no third party call (GDPR) | Inter |
| Theme storage | Cookie read on the server | No flash, no inline script, no personal data | localStorage with inline script |
| Scope | Tokens, shell, about 20 components | Covers what the first features need | Tokens and shell only |
| Proof | Dev only styleguide plus Playwright and axe | Sees real layout, focus and contrast, cheap to extend | Unit tests only |
| Icons | Lucide | shadcn default, tree shakeable | Phosphor |
| Section edit | Read view, Rediger, edit in place | Calm by default, fits conflict handling from 0003 | Always editable fields |
| Feedback | Inline first; toasts for low importance results (engineer's choice) | Inline stays with the action and works for screen readers | Toasts for everything |
| Nav | Typed list of built routes only | No dead links | Disabled planned items |
| Strings in `packages/ui` | None, all by props | Keeps the package free of the i18n dependency and the strings in one place | `packages/ui` imports Paraglide |
| Table on phone | Stacked cards below 768px | No sideways scroll or clipping | Scroll container with a focusable region |
| Tooltips | None | Hover only fails keyboard and touch | Base UI tooltip with focus support |
| Focus on route change | Move to `main` | Screen reader and keyboard users land at the new page | Announce title only |

## Rationale

The stack is already fixed, so the decision is about the shape of the system: one token file, components that take text as props, and proof in CI. Tokens in plain CSS variables make dark mode a value swap and let a test compute contrast without a build step. A cookie read on the server is the one theme method that avoids a flash without inline scripts, and it holds no personal data.

Inline status first, with toasts only for low stakes results, follows from WCAG: a toast can vanish before a screen reader or a slow reader gets to it, so the result that matters must live next to the action. The Section pattern turns the scope's "one save each" into a component, so no feature builds a giant page, and it already knows the conflict case from spec 0003.

Tracer Bullet is the project default and fits here: the risky part is the whole chain (Tailwind in a workspace package, Base UI, self hosted fonts, a cookie theme, Playwright in CI), so slice 1 runs that chain on one component and one page, and later slices only add components.

## References

None recorded (References level `none`).
